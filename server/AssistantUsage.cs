using System.Globalization;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

// Durable daily counters for the assistant, so the limits survive restarts and are shared between instances.
// PartitionKey is the UTC day (yyyyMMdd); RowKey is the account owner, or "_total" for everyone. Only counts are stored.
internal sealed class AssistantUsageStore(TableClient table)
{
    public const string Total = "_total";
    private const int Attempts = 8;
    private static readonly TimeSpan Retention = TimeSpan.FromDays(35);

    // The administrator can change the limits at run time; the app settings are their default.
    public AssistantLimits Limits => Site.Current.Assistant;

    public static string Day(DateTimeOffset moment) => moment.UtcDateTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture);

    // Counts one request for the account and for everyone, or refuses it with a 429 and a machine-readable code.
    // Returns the account's counters as they stand after this request was counted.
    public async Task<AssistantCounters> Reserve(string owner, CancellationToken ct)
    {
        var limits = Limits;
        var now = DateTimeOffset.UtcNow;
        var day = Day(now);
        var (refusal, counters) = await Update(day, owner, row =>
        {
            var denied = row.Refusal(limits);
            if (denied is null)
            {
                row.Requests++;
                row.LastUtc = now;
            }
            else row.LimitHits++;
            return (denied, row.Clone());
        }, ct);
        if (refusal is not null) throw Refused(refusal);

        var exhausted = await Update(day, Total, row =>
        {
            if (row.GloballyExhausted(limits)) return true;
            row.Requests++;
            row.LastUtc = now;
            return false;
        }, ct);
        if (exhausted)
        {
            await Update(day, owner, row =>
            {
                row.Requests = Math.Max(0, row.Requests - 1);
                row.LimitHits++;
                return 0;
            }, CancellationToken.None);
            throw Refused("global");
        }
        return counters;
    }

    // Adds what a finished request cost. It never throws: the answer was already produced, losing a count must not hide it.
    public async Task Record(string owner, AssistantSpend spend, ILogger logger)
    {
        var now = DateTimeOffset.UtcNow;
        var day = Day(now);
        try
        {
            await Task.WhenAll(
                Update(day, owner, row => { row.Add(spend, now); return 0; }, CancellationToken.None),
                Update(day, Total, row => { row.Add(spend, now); return 0; }, CancellationToken.None));
        }
        catch (Exception error) when (error is RequestFailedException or GameError)
        {
            logger.LogWarning("Assistant usage of {Tokens} tokens could not be recorded.", spend.Tokens);
        }
    }

    public async Task<AssistantQuota> Quota(string owner, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var found = await table.GetEntityIfExistsAsync<TableEntity>(Day(now), owner, cancellationToken: ct);
        return AssistantQuota.Of(found.HasValue ? Read(found.Value!) : new(), Limits, now);
    }

    public async Task<AssistantUsageRow[]> Range(int days, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var from = Day(now.AddDays(1 - days));
        var to = Day(now);
        var rows = new List<AssistantUsageRow>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey ge {from} and PartitionKey le {to}"), cancellationToken: ct))
            rows.Add(new(entity.PartitionKey, entity.RowKey, Read(entity)));
        return [.. rows];
    }

    public async Task Prune(CancellationToken ct)
    {
        var cutoff = Day(DateTimeOffset.UtcNow - Retention);
        var stale = table.QueryAsync<TableEntity>(TableClient.CreateQueryFilter($"PartitionKey lt {cutoff}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct);
        await foreach (var entity in stale) await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, cancellationToken: ct);
    }

    private async Task<T> Update<T>(string day, string row, Func<AssistantCounters, T> change, CancellationToken ct)
    {
        for (var attempt = 0; attempt < Attempts; attempt++)
        {
            var found = await table.GetEntityIfExistsAsync<TableEntity>(day, row, cancellationToken: ct);
            var counters = found.HasValue ? Read(found.Value!) : new();
            var result = change(counters);
            var entity = Write(day, row, counters);
            try
            {
                if (found.HasValue) await table.UpdateEntityAsync(entity, found.Value!.ETag, TableUpdateMode.Replace, ct);
                else await table.AddEntityAsync(entity, ct);
                return result;
            }
            catch (RequestFailedException error) when (error.Status is 409 or 412)
            {
                await Task.Delay(Random.Shared.Next(10, 80), ct);
            }
        }
        throw new GameError(503, "De assistent is even druk. Probeer het over een minuut opnieuw.", "busy");
    }

    private static GameError Refused(string code) => code switch
    {
        "tokens" => new(429, "Je tekstbudget voor de assistent is voor vandaag op. Probeer het morgen opnieuw.", code),
        "global" => new(429, "De assistent is vandaag voor alle quizmasters op. Probeer het morgen opnieuw.", code),
        _ => new(429, "Het dagelijkse limiet van de assistent is bereikt. Probeer het morgen opnieuw.", code),
    };

    private static AssistantCounters Read(TableEntity entity) => new()
    {
        Requests = entity.GetInt64("Requests") ?? 0,
        ModelCalls = entity.GetInt64("ModelCalls") ?? 0,
        PromptTokens = entity.GetInt64("PromptTokens") ?? 0,
        CompletionTokens = entity.GetInt64("CompletionTokens") ?? 0,
        ReasoningTokens = entity.GetInt64("ReasoningTokens") ?? 0,
        LimitHits = entity.GetInt64("LimitHits") ?? 0,
        Failures = entity.GetInt64("Failures") ?? 0,
        Drafts = entity.GetInt64("Drafts") ?? 0,
        LastUtc = entity.GetDateTimeOffset("LastUtc"),
    };

    private static TableEntity Write(string day, string row, AssistantCounters counters) => new(day, row)
    {
        ["Requests"] = counters.Requests,
        ["ModelCalls"] = counters.ModelCalls,
        ["PromptTokens"] = counters.PromptTokens,
        ["CompletionTokens"] = counters.CompletionTokens,
        ["ReasoningTokens"] = counters.ReasoningTokens,
        ["LimitHits"] = counters.LimitHits,
        ["Failures"] = counters.Failures,
        ["Drafts"] = counters.Drafts,
        ["LastUtc"] = counters.LastUtc,
    };
}

internal sealed record AssistantUsageRow(string Day, string Owner, AssistantCounters Counters);

// The administrator's view of assistant use: totals, a 14 day trend and one row per account.
internal static class AssistantMonitor
{
    private const int Days = 14;

    public static async Task<AssistantSnapshot> Build(HostAccess access, HostAccountStore accounts, AssistantUsageStore usage,
        AssistantBudget budget, bool enabled, CancellationToken ct)
    {
        var directoryTask = accounts.Directory(ct);
        var rowsTask = usage.Range(Days, ct);
        var budgetTask = budget.View(ct);
        await Task.WhenAll(directoryTask, rowsTask, budgetTask);
        var known = directoryTask.Result.ToDictionary(account => account.Owner);
        var rows = rowsTask.Result;
        var limits = usage.Limits;
        var now = DateTimeOffset.UtcNow;
        var today = AssistantUsageStore.Day(now);

        var totals = rows.Where(row => row.Owner == AssistantUsageStore.Total).ToDictionary(row => row.Day, row => row.Counters);
        var byAccount = rows.Where(row => row.Owner != AssistantUsageStore.Total).ToLookup(row => row.Day);
        var days = Enumerable.Range(0, Days).Select(offset =>
        {
            var date = now.UtcDateTime.Date.AddDays(offset + 1 - Days);
            var key = AssistantUsageStore.Day(date);
            var total = totals.GetValueOrDefault(key) ?? new();
            var accountsThatDay = byAccount[key].Where(row => row.Counters.Requests > 0 || row.Counters.LimitHits > 0).ToArray();
            return new AssistantDay(DateOnly.FromDateTime(date), (int)total.Requests, (int)total.ModelCalls, total.Tokens,
                accountsThatDay.Length, (int)accountsThatDay.Sum(row => row.Counters.LimitHits), (int)total.Failures, (int)total.Drafts);
        }).ToArray();

        var accountRows = rows.Where(row => row.Owner != AssistantUsageStore.Total).GroupBy(row => row.Owner).Select(group =>
        {
            var todayRow = group.FirstOrDefault(row => row.Day == today)?.Counters ?? new();
            var kind = access.IsAdministratorOwner(group.Key) ? "administrator" : known.ContainsKey(group.Key) ? "quizmaster" : "unknown";
            var account = known.GetValueOrDefault(group.Key);
            var last = group.Select(row => row.Counters.LastUtc).Where(moment => moment is not null).DefaultIfEmpty().Max();
            return new AssistantAccount(kind, account?.Name, account?.DisplayName, account?.State,
                (int)todayRow.Requests, todayRow.Tokens, (int)todayRow.LimitHits, todayRow.Status(limits),
                (int)group.Sum(row => row.Counters.Requests), group.Sum(row => row.Counters.Tokens),
                (int)group.Sum(row => row.Counters.LimitHits), group.Count(row => row.Counters.LimitHits > 0), last);
        }).OrderByDescending(account => account.TodayTokens).ThenByDescending(account => account.Tokens14)
            .ThenBy(account => account.Name).ToArray();

        // The last seven days of estimated cost come from the same daily token counters, priced at today's prices.
        var trend = Enumerable.Range(0, 7).Select(offset =>
        {
            var date = now.UtcDateTime.Date.AddDays(offset - 6);
            var total = totals.GetValueOrDefault(AssistantUsageStore.Day(date)) ?? new();
            return budget.Day(DateOnly.FromDateTime(date), total.PromptTokens, total.CompletionTokens);
        }).ToArray();

        return new(now, enabled, limits, days[^1], days, accountRows) { Budget = budgetTask.Result with { Days = trend } };
    }
}

internal sealed record AssistantDay(DateOnly Date, int Requests, int ModelCalls, long Tokens, int Accounts, int LimitHits,
    int Failures, int Drafts);
internal sealed record AssistantAccount(string Kind, string? Name, string? DisplayName, string? State, int TodayRequests,
    long TodayTokens, int TodayLimitHits, string Status, int Requests14, long Tokens14, int LimitHits14, int DaysLimited,
    DateTimeOffset? LastUsedUtc);
internal sealed record AssistantSnapshot(DateTimeOffset GeneratedUtc, bool Enabled, AssistantLimits Limits, AssistantDay Today,
    AssistantDay[] Days, AssistantAccount[] Accounts)
{
    public required AssistantBudgetView Budget { get; init; }
}
