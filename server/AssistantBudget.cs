using System.Globalization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace FriendsQuiz;

// Prices and the default monthly cap of the assistant. Every euro figure here is an ESTIMATE made from the token counts the model
// reports and from list prices that are configured, not from the Azure invoice: the real cost is in Azure Cost Management.
// Money is counted in millicents (1/1000 of a euro cent) so that one cheap call is not rounded away, and always rounded up.
internal sealed record AssistantBudgetSettings(decimal InputEuroPerMillion, decimal OutputEuroPerMillion, long DefaultCapCents)
{
    public const long MillisPerCent = 1000;
    public const long MaxCapCents = 10_000;
    // The most one model call can produce (max_completion_tokens); reasoning tokens are billed as output.
    public const long MaxOutputTokens = 12_000;

    // The gpt-5-mini list price in USD, used one to one as euro: a deliberately cautious reading of a cheap model.
    public const decimal DefaultInput = 0.25m;
    public const decimal DefaultOutput = 2.00m;
    public const decimal DefaultCapEuro = 12m;

    public static AssistantBudgetSettings From(IConfiguration config) => new(
        Price(config, "FRIENDSQUIZ_ASSISTANT_PRICE_INPUT", DefaultInput),
        Price(config, "FRIENDSQUIZ_ASSISTANT_PRICE_OUTPUT", DefaultOutput),
        Cap(config["FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET"]));

    // Cost of a call in millicents. Prompt tokens are all priced as fresh input, which never underestimates cached input.
    public long Milli(long prompt, long completion) =>
        (long)Math.Ceiling((prompt * InputEuroPerMillion + completion * OutputEuroPerMillion) / 10m);

    public long CapMilli(AssistantBudgetSwitches switches) => (switches.CapCents ?? DefaultCapCents) * MillisPerCent;

    public static string Month(DateTimeOffset moment) => moment.UtcDateTime.ToString("yyyyMM", CultureInfo.InvariantCulture);

    public static int Percent(long spentMilli, long capMilli) =>
        capMilli <= 0 ? 100 : (int)Math.Min(int.MaxValue, spentMilli * 100 / capMilli);

    // "stopped" once the cap is reached; the warnings start at 50% and 80%.
    public static string Level(long spentMilli, long capMilli) => Percent(spentMilli, capMilli) switch
    {
        >= 100 => "stopped",
        >= 80 => "warn80",
        >= 50 => "warn50",
        _ => "ok",
    };

    private static decimal Price(IConfiguration config, string name, decimal fallback) =>
        string.IsNullOrWhiteSpace(config[name]) ? fallback
        : decimal.TryParse(config[name], NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var price) && price is > 0 and <= 1000
            ? price : throw new InvalidOperationException($"{name} must be a price in euro per million tokens, above 0 and at most 1000.");

    private static long Cap(string? value)
    {
        var euro = string.IsNullOrWhiteSpace(value) ? DefaultCapEuro
            : decimal.TryParse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var parsed) ? parsed : -1;
        var cents = (long)Math.Round(euro * 100, MidpointRounding.AwayFromZero);
        return cents is >= 1 and <= MaxCapCents ? cents
            : throw new InvalidOperationException("FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET must be an amount in euro from 0.01 to 100.");
    }
}

// The month's estimated spend. SpentMilli includes what in-flight calls have reserved. Warned is the highest warning level (50, 80, 100)
// that was already logged this month.
internal sealed class AssistantBudgetMonth
{
    public long SpentMilli { get; set; }
    public long Calls { get; set; }
    public long PromptTokens { get; set; }
    public long CompletionTokens { get; set; }
    public long Refusals { get; set; }
    public int Warned { get; set; }
}

// What the administrator changes at run time: the kill switch and an optional cap that replaces the configured default.
internal sealed class AssistantBudgetSwitches
{
    public long? CapCents { get; set; }
    public bool Paused { get; set; }
    public DateTimeOffset? ChangedUtc { get; set; }
}

// Durable storage of the ledger. A change is read-modify-write with an optimistic concurrency check, so the function passed to
// ChangeMonth and ChangeSwitches may run more than once and must not have side effects.
internal interface IAssistantBudgetStorage
{
    Task<AssistantBudgetSwitches> Switches(CancellationToken ct);
    Task<T> ChangeSwitches<T>(Func<AssistantBudgetSwitches, T> change, CancellationToken ct);
    Task<AssistantBudgetMonth> Month(string month, CancellationToken ct);
    Task<T> ChangeMonth<T>(string month, Func<AssistantBudgetMonth, T> change, CancellationToken ct);
}

// One reservation. It is settled exactly once; a second settle or release is ignored, so a retry can never refund twice.
internal sealed class AssistantBudgetHold(string month, long reservedMilli)
{
    private int _done;
    public string Month { get; } = month;
    public long ReservedMilli { get; } = reservedMilli;
    internal bool Complete() => Interlocked.Exchange(ref _done, 1) == 0;
}

internal sealed record AssistantBudgetDay(DateOnly Date, double CostCents);

// The administrator's view. Amounts are euro cents; they are estimates.
internal sealed record AssistantBudgetView(string Month, double SpentCents, long CapCents, long DefaultCapCents, bool CapOverridden,
    int Percent, string State, bool Paused, long Calls, long PromptTokens, long CompletionTokens, long Refusals,
    decimal InputEuroPerMillion, decimal OutputEuroPerMillion)
{
    public AssistantBudgetDay[] Days { get; init; } = [];
}

// The assistant's monthly euro budget. Before every model call the worst case of that call is reserved against the cap with an atomic
// conditional update; afterwards the reservation is replaced by what the model reported. A call whose outcome is unknown (timeout,
// dropped connection, cancelled request, a failed settle) keeps its worst case charged, and when the ledger cannot be read or written
// the call is refused: the budget fails closed. The kill switch is read from storage on every call, so it works at once on every instance.
internal sealed class AssistantBudget(IAssistantBudgetStorage storage, AssistantBudgetSettings prices, Func<DateTimeOffset>? clock = null)
{
    public AssistantBudgetSettings Prices => prices;

    private DateTimeOffset Now() => clock?.Invoke() ?? DateTimeOffset.UtcNow;

    public async Task<AssistantBudgetView> View(CancellationToken ct)
    {
        var month = AssistantBudgetSettings.Month(Now());
        var switches = await storage.Switches(ct);
        return Describe(month, switches, await storage.Month(month, ct));
    }

    // The first check, before the daily allowance is counted, so a stop does not use up anyone's questions. A reservation always
    // holds at least the largest possible answer, so a call that cannot fit even that is refused here instead of after the allowance.
    public async Task Check(string language, ILogger logger, CancellationToken ct)
    {
        var month = AssistantBudgetSettings.Month(Now());
        AssistantBudgetSwitches switches;
        AssistantBudgetMonth row;
        try
        {
            switches = await storage.Switches(ct);
            row = await storage.Month(month, ct);
        }
        catch (Exception error) when (error is not OperationCanceledException) { throw Unverifiable(language, error, logger); }
        if (switches.Paused) throw Refusal("paused", language);
        if (row.SpentMilli + prices.Milli(0, AssistantBudgetSettings.MaxOutputTokens) <= prices.CapMilli(switches)) return;
        await CountRefusal(month, logger);
        throw Refusal("budget", language);
    }

    // Counting a refusal must never hide the refusal itself, so a failing write is only logged.
    private async Task CountRefusal(string month, ILogger logger)
    {
        int crossed;
        try { crossed = await storage.ChangeMonth(month, row => { row.Refusals++; return Crossed(row, 100); }, CancellationToken.None); }
        catch (Exception error)
        {
            logger.LogWarning("Assistant budget could not count a refusal ({Reason}).", error.GetType().Name);
            return;
        }
        if (crossed > 0) logger.LogWarning("Assistant monthly budget reached {Percent}% of its cap ({Month}).", crossed, month);
    }

    // Reserves the worst case of one model call: the estimated prompt plus the largest possible answer.
    public async Task<AssistantBudgetHold> Reserve(string language, long promptTokens, ILogger logger, CancellationToken ct)
    {
        var reserved = prices.Milli(promptTokens, AssistantBudgetSettings.MaxOutputTokens);
        var month = AssistantBudgetSettings.Month(Now());
        (string? Refusal, int Crossed) result;
        try
        {
            var switches = await storage.Switches(ct);
            var cap = prices.CapMilli(switches);
            result = switches.Paused ? ("paused", 0) : await storage.ChangeMonth<(string?, int)>(month, row =>
            {
                if (row.SpentMilli + reserved > cap)
                {
                    row.Refusals++;
                    return ("budget", Crossed(row, 100));
                }
                row.SpentMilli += reserved;
                row.Calls++;
                return ((string?)null, Crossed(row, AssistantBudgetSettings.Percent(row.SpentMilli, cap)));
            }, ct);
        }
        catch (Exception error) when (error is not OperationCanceledException) { throw Unverifiable(language, error, logger); }
        if (result.Crossed > 0)
            logger.LogWarning("Assistant monthly budget reached {Percent}% of its cap ({Month}).", result.Crossed, month);
        if (result.Refusal is { } code) throw Refusal(code, language);
        return new(month, reserved);
    }

    // Replaces the reservation by the tokens the model reported.
    public Task Settle(AssistantBudgetHold hold, long promptTokens, long completionTokens, ILogger logger) =>
        Adjust(hold, prices.Milli(promptTokens, completionTokens), promptTokens, completionTokens, logger);

    // The model certainly did not process the call, so nothing is charged.
    public Task Release(AssistantBudgetHold hold, ILogger logger) => Adjust(hold, 0, 0, 0, logger);

    // Never throws: the answer exists already. When the write fails the worst case simply stays charged.
    private async Task Adjust(AssistantBudgetHold hold, long actualMilli, long prompt, long completion, ILogger logger)
    {
        if (!hold.Complete()) return;
        try
        {
            await storage.ChangeMonth(hold.Month, row =>
            {
                row.SpentMilli = Math.Max(0, row.SpentMilli - hold.ReservedMilli + actualMilli);
                row.PromptTokens += prompt;
                row.CompletionTokens += completion;
                return 0;
            }, CancellationToken.None);
        }
        catch (Exception error)
        {
            logger.LogWarning("Assistant budget could not be settled ({Reason}); the worst case stays charged.", error.GetType().Name);
        }
    }

    // The kill switch and the cap. A null argument leaves that setting as it is; resetCap returns to the configured default.
    public async Task<AssistantBudgetView> Update(bool? paused, long? capCents, bool resetCap, ILogger logger, CancellationToken ct)
    {
        if (paused is null && capCents is null && !resetCap || capCents is not null && resetCap)
            throw new GameError(400, "Geef aan wat je wilt wijzigen: de pauzeknop of het maandbudget.");
        if (capCents is < 1 or > AssistantBudgetSettings.MaxCapCents)
            throw new GameError(400, "Kies een maandbudget van minimaal 1 cent en maximaal € 100.");
        var now = Now();
        await storage.ChangeSwitches(switches =>
        {
            if (paused is { } value) switches.Paused = value;
            if (resetCap) switches.CapCents = null;
            else if (capCents is { } cap) switches.CapCents = cap;
            switches.ChangedUtc = now;
            return 0;
        }, ct);
        logger.LogInformation("Assistant budget settings changed by the administrator: paused {Paused}, cap {Cap}.",
            paused?.ToString() ?? "unchanged", resetCap ? "default" : capCents?.ToString(CultureInfo.InvariantCulture) ?? "unchanged");
        return await View(ct);
    }

    // The estimated cost per day from the daily token counters and the current prices.
    public AssistantBudgetDay Day(DateOnly date, long promptTokens, long completionTokens) =>
        new(date, prices.Milli(promptTokens, completionTokens) / (double)AssistantBudgetSettings.MillisPerCent);

    private AssistantBudgetView Describe(string month, AssistantBudgetSwitches switches, AssistantBudgetMonth row)
    {
        var cap = prices.CapMilli(switches);
        return new($"{month[..4]}-{month[4..]}", row.SpentMilli / (double)AssistantBudgetSettings.MillisPerCent,
            cap / AssistantBudgetSettings.MillisPerCent, prices.DefaultCapCents, switches.CapCents is not null,
            AssistantBudgetSettings.Percent(row.SpentMilli, cap), AssistantBudgetSettings.Level(row.SpentMilli, cap), switches.Paused,
            row.Calls, row.PromptTokens, row.CompletionTokens, row.Refusals, prices.InputEuroPerMillion, prices.OutputEuroPerMillion);
    }

    // The warning level that was newly reached, or 0. Runs inside the conditional update, so it only changes the row it is given.
    private static int Crossed(AssistantBudgetMonth row, int percent)
    {
        var level = percent >= 100 ? 100 : percent >= 80 ? 80 : percent >= 50 ? 50 : 0;
        if (level <= row.Warned) return 0;
        row.Warned = level;
        return level;
    }

    private static GameError Unverifiable(string language, Exception error, ILogger logger)
    {
        logger.LogWarning("Assistant budget could not be verified ({Reason}); the call is refused.", error.GetType().Name);
        return Refusal("ledger", language);
    }

    // A refusal is a friendly sentence in the language of the request. The quiz night itself is never affected.
    internal static GameError Refusal(string code, string language) => new(503, (code, language) switch
    {
        ("budget", "en") => "The assistant's monthly budget is used up. Your quizzes and quiz nights keep working as usual; the assistant is back next month.",
        ("budget", "es") => "Se ha agotado el presupuesto mensual del asistente. Tus concursos y noches de quiz siguen funcionando con normalidad; el asistente volverá el mes que viene.",
        ("budget", _) => "Het maandbudget van de assistent is op. Je quizzen en quizavonden werken gewoon door; de assistent is volgende maand weer beschikbaar.",
        ("paused", "en") => "The assistant is switched off for now. Your quizzes and quiz nights keep working as usual. Please try again later.",
        ("paused", "es") => "El asistente está desactivado por ahora. Tus concursos y noches de quiz siguen funcionando con normalidad. Inténtalo de nuevo más tarde.",
        ("paused", _) => "De assistent staat tijdelijk uit. Je quizzen en quizavonden werken gewoon door. Probeer het later opnieuw.",
        (_, "en") => "The assistant cannot check its budget right now, so it is paused. Please try again in a moment.",
        (_, "es") => "El asistente no puede comprobar su presupuesto ahora mismo y se ha pausado. Vuelve a intentarlo en un momento.",
        _ => "De assistent kan het budget even niet controleren en pauzeert daarom. Probeer het zo opnieuw.",
    }, code);
}
