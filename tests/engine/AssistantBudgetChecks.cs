using FriendsQuiz;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

// The assistant's monthly euro budget: the estimate is rounded up, the cap is a hard stop that concurrent calls cannot overshoot,
// the kill switch works at once, an unknown outcome stays charged and an unreadable ledger refuses the call.
internal static class AssistantBudgetChecks
{
    private static readonly DateTimeOffset January = DateTimeOffset.Parse("2026-01-15T10:00:00Z");
    private const long Prompt = 20_000;
    // 20,000 prompt tokens plus the 12,000 possible answer tokens: 2.9 cents at the default prices.
    private const long Worst = 2_900;

    public static async Task Run()
    {
        Pricing();
        await Reservations();
        await Cap();
        await KillSwitch();
        await FailClosed();
        await Concurrency();
        Messages();
    }

    private static void Pricing()
    {
        var prices = Settings();
        Check(prices is { InputEuroPerMillion: 0.25m, OutputEuroPerMillion: 2.00m, DefaultCapCents: 1200 },
            "The budget must default to EUR 0.25 and EUR 2.00 per million tokens and EUR 12 a month.");
        Check(prices.Milli(1_000_000, 0) == 25_000 && prices.Milli(0, 1_000_000) == 200_000, "A million input tokens cost 25 cents and a million output tokens EUR 2.");
        Check(prices.Milli(120, 40) == 11 && prices.Milli(1, 0) == 1 && prices.Milli(0, 0) == 0, "The estimate is rounded up so that no call is free.");
        Check(prices.Milli(Prompt, AssistantBudgetSettings.MaxOutputTokens) == Worst, "The worst case of a call is its prompt plus the largest possible answer.");
        Check(Settings(("FRIENDSQUIZ_ASSISTANT_PRICE_INPUT", "0.3"), ("FRIENDSQUIZ_ASSISTANT_PRICE_OUTPUT", "2.4"),
                ("FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET", "7.5")) is { InputEuroPerMillion: 0.3m, OutputEuroPerMillion: 2.4m, DefaultCapCents: 750 },
            "Prices and the monthly budget can be set in the configuration.");
        foreach (var (name, value) in new[] { ("FRIENDSQUIZ_ASSISTANT_PRICE_INPUT", "abc"), ("FRIENDSQUIZ_ASSISTANT_PRICE_INPUT", "0"),
            ("FRIENDSQUIZ_ASSISTANT_PRICE_OUTPUT", "-1"), ("FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET", "0.004"),
            ("FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET", "100.01"), ("FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET", "twaalf") })
        {
            var rejected = false;
            try { Settings((name, value)); }
            catch (InvalidOperationException) { rejected = true; }
            Check(rejected, $"{name}={value} must stop the app at startup instead of silently removing the cap.");
        }
        Check(Settings(("FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET", "100")).DefaultCapCents == 10_000, "A budget of EUR 100 is the largest that is accepted.");

        Check(AssistantBudgetSettings.Month(DateTimeOffset.Parse("2026-01-31T23:59:59Z")) == "202601" &&
            AssistantBudgetSettings.Month(DateTimeOffset.Parse("2026-02-01T00:00:00Z")) == "202602" &&
            AssistantBudgetSettings.Month(DateTimeOffset.Parse("2026-02-01T01:00:00+02:00")) == "202601",
            "A month is a UTC month.");
        const long cap = 1_000_000;
        Check(AssistantBudgetSettings.Level(0, cap) == "ok" && AssistantBudgetSettings.Level(499_999, cap) == "ok" &&
            AssistantBudgetSettings.Level(500_000, cap) == "warn50" && AssistantBudgetSettings.Level(799_999, cap) == "warn50" &&
            AssistantBudgetSettings.Level(800_000, cap) == "warn80" && AssistantBudgetSettings.Level(999_999, cap) == "warn80" &&
            AssistantBudgetSettings.Level(1_000_000, cap) == "stopped" && AssistantBudgetSettings.Percent(2_000_000, cap) == 200,
            "The warnings start at 50% and 80% of the cap and the assistant stops at 100%.");
        Check(new AssistantBudget(new MemoryStorage(), prices).Day(new(2026, 1, 15), 1_000_000, 0) is { CostCents: 25.0 },
            "The daily trend prices the daily token counters at the configured prices.");
    }

    private static async Task Reservations()
    {
        var (budget, storage, clock) = Ledger();
        var logger = new CaptureLogger();
        Check(await budget.View(default) is { Month: "2026-01", SpentCents: 0, CapCents: 1200, DefaultCapCents: 1200, CapOverridden: false, Percent: 0, State: "ok", Paused: false },
            "A new month starts at zero, under the default cap, not paused.");

        var hold = await budget.Reserve("nl", Prompt, logger, default);
        Check(await budget.View(default) is { SpentCents: 2.9, Calls: 1 }, "A call reserves its worst case before the model is reached.");
        await budget.Settle(hold, 120, 40, logger);
        Check(await budget.View(default) is { SpentCents: 0.011, Calls: 1, PromptTokens: 120, CompletionTokens: 40 },
            "Settling replaces the reservation by what the model reported.");
        await budget.Settle(hold, 120, 40, logger);
        await budget.Release(hold, logger);
        Check(await Spent(storage) == 11, "A reservation is settled once; a repeat neither charges nor refunds again.");

        var twin = await budget.Reserve("nl", Prompt, logger, default);
        await Task.WhenAll(budget.Settle(twin, 1_000, 0, logger), budget.Settle(twin, 1_000, 0, logger));
        Check(await Spent(storage) == 11 + 25, "Two simultaneous settlements of one reservation count once.");

        var failed = await budget.Reserve("nl", Prompt, logger, default);
        await budget.Release(failed, logger);
        Check(await Spent(storage) == 36, "A call that the model never processed is released without a charge.");

        var unknown = await budget.Reserve("nl", Prompt, logger, default);
        Check(await Spent(storage) == 36 + Worst && unknown.ReservedMilli == Worst, "A call with an unknown outcome stays charged at its worst case.");

        clock.Now = DateTimeOffset.Parse("2026-02-01T00:00:01Z");
        Check(await budget.View(default) is { Month: "2026-02", SpentCents: 0, Calls: 0 } && await Spent(storage) == 36 + Worst,
            "A new month starts at zero and the old month stays in the ledger.");
        await budget.Settle(unknown, 500, 500, logger);
        Check(await Spent(storage) == 36 + 113 && (await budget.View(default)).SpentCents == 0,
            "A call that finishes after midnight is settled in the month it was reserved in.");
        Check(logger.Warnings.Count == 0, "Nothing is logged while the budget is far from its cap.");
    }

    private static async Task Cap()
    {
        var (budget, _, _) = Ledger();
        var logger = new CaptureLogger();
        var (small, _, _) = Ledger();
        var other = new CaptureLogger();
        await small.Update(null, 2, false, other, default);
        Check(await Rejected(() => small.Check("nl", other, default)) is { Code: "budget" } && (await small.View(default)).Refusals == 1,
            "A cap below the cost of the largest possible answer can never be used, so it is refused and counted.");
        await small.Update(null, 3, false, other, default);
        await small.Check("nl", other, default);
        var view = await budget.Update(null, 10, false, logger, default);
        Check(view is { CapCents: 10, DefaultCapCents: 1200, CapOverridden: true }, "The administrator's cap replaces the configured one.");

        var holds = new List<AssistantBudgetHold>();
        for (var call = 0; call < 3; call++) holds.Add(await budget.Reserve("nl", Prompt, logger, default));
        Check(await budget.View(default) is { SpentCents: 8.7, Percent: 87, State: "warn80" }, "Three calls fit under a cap of 10 cents.");
        Check(logger.Warnings.Count == 2 && logger.Warnings[0].Contains("50%") && logger.Warnings[1].Contains("80%"),
            "Crossing 50% and 80% is logged once each.");

        Check(await Rejected(() => budget.Check("nl", logger, default)) is { Status: 503, Code: "budget" },
            "A call that cannot fit the largest possible answer is refused at the first check, before the daily allowance is counted.");
        var refused = await Rejected(() => budget.Reserve("nl", Prompt, logger, default));
        Check(refused is { Status: 503, Code: "budget" }, "A call that could take the spend over the cap is refused instead of reaching the model.");
        Check(await budget.View(default) is { SpentCents: 8.7, Calls: 3, Refusals: 2 }, "Refused calls are not charged and are counted.");
        Check(logger.Warnings.Count == 3 && logger.Warnings[2].Contains("100%"), "Reaching the cap is logged.");
        await Rejected(() => budget.Reserve("nl", Prompt, logger, default));
        Check(logger.Warnings.Count == 3, "A level is logged once per month.");

        await budget.Settle(holds[0], 400_000, 0, logger);
        Check(await budget.View(default) is { State: "stopped", Percent: >= 100 }, "Spending that reaches the cap stops the assistant.");
        Check(await Rejected(() => budget.Check("en", logger, default)) is { Status: 503, Code: "budget" } stopped &&
            stopped.Message.Contains("monthly budget"), "A stopped assistant is refused before the daily allowance is touched.");

        Check(await budget.Update(null, 1200, false, logger, default) is { State: "ok", CapCents: 1200 }, "Raising the cap brings the assistant back at once.");
        await budget.Check("nl", logger, default);
        await budget.Update(null, 5, false, logger, default);
        Check(await budget.Update(null, null, true, logger, default) is { CapCents: 1200, CapOverridden: false },
            "Resetting the cap returns to the configured default.");

        foreach (var (paused, cents, reset) in new (bool?, long?, bool)[] { (null, 0, false), (null, -5, false), (null, 10_001, false), (null, null, false), (null, 50, true) })
            Check(await Rejected(() => budget.Update(paused, cents, reset, logger, default)) is { Status: 400 },
                $"Cap {cents?.ToString() ?? "none"} (reset {reset}) is not a valid change.");
        Check(await budget.Update(null, 10_000, false, logger, default) is { CapCents: 10_000 }, "The cap may be set up to EUR 100.");
    }

    private static async Task KillSwitch()
    {
        var (budget, storage, _) = Ledger();
        var logger = new CaptureLogger();
        await budget.Check("nl", logger, default);
        await budget.Update(null, 500, false, logger, default);

        Check(await budget.Update(true, null, false, logger, default) is { Paused: true, CapCents: 500 }, "The kill switch is on and leaves the cap alone.");
        Check(await Rejected(() => budget.Check("nl", logger, default)) is { Status: 503, Code: "paused" }, "A paused assistant is refused before the model is reached.");
        Check(await Rejected(() => budget.Reserve("en", Prompt, logger, default)) is { Status: 503, Code: "paused" } paused &&
            paused.Message.Contains("switched off") && await Spent(storage) == 0 && (await storage.Month("202601", default)).Calls == 0,
            "A call that gets past the first check is still stopped, without being charged.");

        Check(await budget.Update(false, null, false, logger, default) is { Paused: false, CapCents: 500 }, "Switching it off again restores the assistant.");
        await budget.Check("nl", logger, default);
        await budget.Release(await budget.Reserve("nl", Prompt, logger, default), logger);
        Check(await Rejected(() => budget.Update(null, null, false, logger, default)) is { Status: 400 }, "An empty change is refused.");
    }

    private static async Task FailClosed()
    {
        var (budget, storage, _) = Ledger();
        var logger = new CaptureLogger();
        var hold = await budget.Reserve("nl", Prompt, logger, default);

        storage.Broken = true;
        Check(await Rejected(() => budget.Check("nl", logger, default)) is { Status: 503, Code: "ledger" }, "When the ledger cannot be read the assistant pauses.");
        Check(await Rejected(() => budget.Reserve("nl", Prompt, logger, default)) is { Status: 503, Code: "ledger" }, "When the ledger cannot be written no call is made.");
        await budget.Settle(hold, 120, 40, logger);
        Check(logger.Warnings.Count == 3, "A settlement that cannot be written is logged, not thrown at the user.");
        storage.Broken = false;
        Check(await Spent(storage) == Worst, "An unsettled call stays charged at its worst case.");

        var cancelled = false;
        try { await budget.Reserve("nl", Prompt, logger, new CancellationToken(true)); }
        catch (OperationCanceledException) { cancelled = true; }
        Check(cancelled && await Spent(storage) == Worst, "A cancelled request is a cancellation, not a budget refusal, and is not charged.");

        storage.ForcedConflicts = 5;
        await budget.Release(await budget.Reserve("nl", Prompt, logger, default), logger);
        Check((await storage.Month("202601", default)).Calls == 2 && await Spent(storage) == Worst, "Retries after conflicts reserve exactly once.");
        storage.ForcedConflicts = 8;
        Check(await Rejected(() => budget.Reserve("nl", Prompt, logger, default)) is { Code: "ledger" } && await Spent(storage) == Worst,
            "A ledger that stays busy refuses the call without charging it.");
        storage.ForcedConflicts = 0;
    }

    private static async Task Concurrency()
    {
        var (budget, storage, _) = Ledger();
        var logger = new CaptureLogger();
        await budget.Update(null, 10, false, logger, default);
        var outcomes = await Task.WhenAll(Enumerable.Range(0, 40).Select(_ => Task.Run(async () =>
        {
            try { await budget.Reserve("nl", Prompt, logger, default); return "ok"; }
            catch (GameError error) { return error.Code!; }
        })));
        Check(outcomes.Count(outcome => outcome == "ok") == 3 && outcomes.All(outcome => outcome is "ok" or "budget" or "ledger"),
            "Forty simultaneous calls cannot overshoot a cap that fits three.");
        Check(await Spent(storage) == 3 * Worst && 3 * Worst <= 10_000, "The ledger holds exactly what was reserved.");
    }

    private static void Messages()
    {
        foreach (var code in new[] { "budget", "paused", "ledger" })
        {
            var nl = AssistantBudget.Refusal(code, "nl").Message;
            var en = AssistantBudget.Refusal(code, "en").Message;
            var es = AssistantBudget.Refusal(code, "es").Message;
            Check(nl != en && en != es && nl != es && AssistantBudget.Refusal(code, "fr").Message == nl && AssistantBudget.Refusal(code, "nl").Code == code,
                $"The {code} message exists in Dutch, English and Spanish and falls back to Dutch.");
        }
    }

    private static async Task<long> Spent(MemoryStorage storage) => (await storage.Month("202601", default)).SpentMilli;

    private static async Task<GameError> Rejected(Func<Task> action)
    {
        try { await action(); }
        catch (GameError error) { return error; }
        throw new InvalidOperationException("The call should have been refused.");
    }

    private static AssistantBudgetSettings Settings(params (string, string)[] values) =>
        AssistantBudgetSettings.From(new ConfigurationBuilder().AddInMemoryCollection(
            values.ToDictionary(pair => pair.Item1, pair => (string?)pair.Item2)).Build());

    private static (AssistantBudget Budget, MemoryStorage Storage, Clock Clock) Ledger()
    {
        var storage = new MemoryStorage();
        var clock = new Clock { Now = January };
        return (new AssistantBudget(storage, Settings(), () => clock.Now), storage, clock);
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private sealed class Clock { public DateTimeOffset Now { get; set; } }

    private sealed class CaptureLogger : ILogger
    {
        public List<string> Warnings { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (logLevel == LogLevel.Warning) lock (Warnings) Warnings.Add(formatter(state, exception));
        }
    }

    // A ledger with the same optimistic concurrency as the table: a change commits only if nobody committed in between.
    private sealed class MemoryStorage : IAssistantBudgetStorage
    {
        private readonly object _gate = new();
        private AssistantBudgetSwitches _switches = new();
        private readonly Dictionary<string, (AssistantBudgetMonth Row, int Version)> _months = [];
        public bool Broken { get; set; }
        public int ForcedConflicts { get; set; }

        private void Guard(CancellationToken ct)
        {
            ct.ThrowIfCancellationRequested();
            if (Broken) throw new InvalidOperationException("The ledger is down.");
        }

        public async Task<AssistantBudgetSwitches> Switches(CancellationToken ct)
        {
            Guard(ct);
            await Task.Yield();
            lock (_gate) return Copy(_switches);
        }

        public async Task<T> ChangeSwitches<T>(Func<AssistantBudgetSwitches, T> change, CancellationToken ct)
        {
            Guard(ct);
            await Task.Yield();
            lock (_gate)
            {
                var copy = Copy(_switches);
                var result = change(copy);
                _switches = copy;
                return result;
            }
        }

        public async Task<AssistantBudgetMonth> Month(string month, CancellationToken ct)
        {
            Guard(ct);
            await Task.Yield();
            lock (_gate) return Copy(_months.TryGetValue(month, out var found) ? found.Row : new());
        }

        public async Task<T> ChangeMonth<T>(string month, Func<AssistantBudgetMonth, T> change, CancellationToken ct)
        {
            for (var attempt = 0; attempt < 8; attempt++)
            {
                Guard(ct);
                AssistantBudgetMonth row;
                int version;
                lock (_gate)
                {
                    var found = _months.TryGetValue(month, out var existing) ? existing : (Row: new AssistantBudgetMonth(), Version: 0);
                    row = Copy(found.Row);
                    version = found.Version;
                }
                await Task.Yield();
                var result = change(row);
                lock (_gate)
                {
                    var current = _months.TryGetValue(month, out var existing) ? existing.Version : 0;
                    if (ForcedConflicts > 0) ForcedConflicts--;
                    else if (current == version)
                    {
                        _months[month] = (row, version + 1);
                        return result;
                    }
                }
            }
            throw new InvalidOperationException("The ledger is busy.");
        }

        private static AssistantBudgetSwitches Copy(AssistantBudgetSwitches source) =>
            new() { CapCents = source.CapCents, Paused = source.Paused, ChangedUtc = source.ChangedUtc };

        private static AssistantBudgetMonth Copy(AssistantBudgetMonth source) => new()
        {
            SpentMilli = source.SpentMilli, Calls = source.Calls, PromptTokens = source.PromptTokens,
            CompletionTokens = source.CompletionTokens, Refusals = source.Refusals, Warned = source.Warned,
        };
    }
}
