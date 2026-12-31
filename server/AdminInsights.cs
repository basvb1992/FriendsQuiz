using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record InsightScan(InsightRoom[] Rooms, bool Truncated);

// What the Insights tab needs on the room row, written next to the North Star flags. Every column is optional: rooms from before they
// existed simply have no language, theme, question count or mini-game use, and count as "unknown" in the dashboard.
internal static class InsightsRoomColumns
{
    private const string RowKey = "game";
    private static readonly string[] Columns =
    [
        "OwnerKey", "Title", "Phase", "CreatedUtc", "FinishedUtc", "ExpiresUtc", "PeakPlayers", "NorthStar",
        "StartedUtc", "Lang", "Theme", "Questions", "AnswerStyle", "RevealStyle", "Mini",
    ];

    public static void Write(TableEntity entity, Game game)
    {
        // The first write after the lobby is the moment the evening started; later writes keep it.
        if (game.Stage != Phase.Lobby && entity.GetDateTimeOffset("StartedUtc") is null) entity["StartedUtc"] = DateTimeOffset.UtcNow;
        if (game.Quiz is not { } quiz) return;
        entity["Lang"] = quiz.Language ?? "nl";
        entity["Theme"] = quiz.Theme;
        entity["Questions"] = game.TotalQuestions;
        entity["AnswerStyle"] = quiz.AnswerStyle ?? QuizRules.AnswerStyles[0];
        entity["RevealStyle"] = quiz.RevealStyle ?? QuizRules.RevealStyles[0];
        var mini = Mini(game);
        if (mini.Length > 0) entity["Mini"] = mini;
        else entity.Remove("Mini");
    }

    // "id:plays:participants:completed", one entry per mini-game that was played, joined by semicolons.
    public static string Mini(Game game)
    {
        var questions = game.Quiz?.Rounds.SelectMany(round => round.Questions).ToArray() ?? [];
        var played = game.History.Where(item => item.IsMiniGame && item.Answers?.MiniGame is not null && item.Number >= 0 && item.Number < questions.Length)
            .Select(item => (Id: questions[item.Number].MiniGame, Result: item.Answers!.MiniGame!)).Where(item => !string.IsNullOrEmpty(item.Id));
        return string.Join(';', played.GroupBy(item => item.Id!).Select(group =>
            $"{group.Key}:{group.Count()}:{group.Sum(item => item.Result.Participants)}:{group.Sum(item => item.Result.Completed)}"));
    }

    public static InsightMini[] ParseMini(string? stored) => string.IsNullOrEmpty(stored) ? [] : [.. stored.Split(';', StringSplitOptions.RemoveEmptyEntries)
        .Select(part => part.Split(':')).Where(parts => parts.Length == 4 && parts.Skip(1).All(value => int.TryParse(value, out _)))
        .Select(parts => new InsightMini(parts[0], int.Parse(parts[1]), int.Parse(parts[2]), int.Parse(parts[3])))];

    // Reads the light columns only, never the saved payload, and stops at the cap so a very large table cannot slow the live game.
    public static async Task<InsightScan> Scan(TableClient table, Func<string, bool>? isAdministrator, DateTimeOffset now, int cap, CancellationToken ct)
    {
        var since = now.AddDays(-2 * InsightsRules.FinishedRoomDays - 1);
        var rooms = new List<InsightRoom>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"RowKey eq {RowKey} and CreatedUtc ge {since}"), maxPerPage: 1000, select: Columns, cancellationToken: ct))
        {
            if (rooms.Count >= cap) return new([.. rooms], true);
            var owner = entity.GetString("OwnerKey") ?? "";
            var created = entity.GetDateTimeOffset("CreatedUtc") ?? DateTimeOffset.MinValue;
            var finished = entity.GetDateTimeOffset("FinishedUtc");
            // Every write renews the seven-day expiry of an unfinished room, so it dates the last activity.
            var lastActive = finished ?? entity.GetDateTimeOffset("ExpiresUtc")?.AddDays(-InsightsRules.OpenRoomDays) ?? created;
            rooms.Add(new(owner, isAdministrator?.Invoke(owner) == true, created, entity.GetDateTimeOffset("StartedUtc"), finished,
                lastActive < created ? created : lastActive, finished is not null || (entity.GetString("Phase") ?? nameof(Phase.Lobby)) != nameof(Phase.Lobby),
                entity.GetString("Title") ?? "", entity.GetInt32("PeakPlayers") ?? 0,
                ((NorthStarStep)(entity.GetInt32("NorthStar") ?? 0)).HasFlag(NorthStarStep.Evening),
                entity.GetInt32("Questions"), entity.GetString("Lang"), entity.GetString("Theme"), entity.GetString("AnswerStyle"),
                entity.GetString("RevealStyle"), ParseMini(entity.GetString("Mini"))));
        }
        return new([.. rooms], false);
    }
}

// The Insights tab: figures over a period, computed from light table columns only and kept for a minute, so opening or switching
// periods never costs the live game more than one bounded scan per minute.
internal sealed class AdminInsights(HostAccess access, HostAccountStore accounts, GameStore games, QuizStore quizzes,
    AssistantUsageStore usage, AssistantBudget budget, IConfiguration configuration)
{
    public const int RoomCap = 20_000;
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(20);
    // A minute by default; the end-to-end suite sets FRIENDSQUIZ_INSIGHTS_CACHE_SECONDS=0 so a test sees the rooms it just played.
    private readonly TimeSpan Fresh = TimeSpan.FromSeconds(
        int.TryParse(configuration["FRIENDSQUIZ_INSIGHTS_CACHE_SECONDS"], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var seconds) && seconds <= 300 ? seconds : 60);
    private readonly SemaphoreSlim _gate = new(1);
    private readonly Dictionary<int, InsightsSnapshot> _snapshots = [];
    private (DateTimeOffset At, InsightInput Input)? _input;

    public async Task<InsightsSnapshot> Snapshot(int days, CancellationToken ct)
    {
        if (!InsightsRules.IsPeriod(days)) throw new GameError(400, "Kies een periode van 7, 14, 30 of 90 dagen.");
        await _gate.WaitAsync(ct);
        try
        {
            var now = DateTimeOffset.UtcNow;
            if (_snapshots.TryGetValue(days, out var cached) && now - cached.GeneratedUtc < Fresh) return cached;
            if (_input is not { } held || now - held.At >= Fresh)
            {
                _snapshots.Clear();
                held = (now, await Load(now, ct));
                _input = held;
            }
            return _snapshots[days] = InsightsRules.Build(held.Input, held.At, days);
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<InsightInput> Load(DateTimeOffset now, CancellationToken ct)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(Limit);
        try
        {
            var scanTask = games.Insights(now, RoomCap, limit.Token);
            var directoryTask = accounts.Directory(limit.Token);
            var quizTask = quizzes.Census(limit.Token);
            var usageTask = usage.Range(InsightsRules.AssistantDays, limit.Token);
            await Task.WhenAll(scanTask, directoryTask, quizTask, usageTask);
            var directory = directoryTask.Result.Select(account => new InsightAccount(account.Owner, account.Name, account.DisplayName, account.State,
                account.CreatedUtc, account.DecidedUtc, account.EmailConfirmedUtc, account.Message is not null || account.RequestId is not null)).ToArray();
            var assistant = usageTask.Result.Where(row => row.Owner != AssistantUsageStore.Total && !access.IsAdministratorOwner(row.Owner))
                .Select(row => new InsightAssistant(row.Day, row.Owner, row.Counters.Requests,
                    budget.Prices.Milli(row.Counters.PromptTokens, row.Counters.CompletionTokens))).ToArray();
            return new(scanTask.Result.Rooms, directory, [.. quizTask.Result.Select(count => new InsightQuiz(count.Owner, count.Count, count.LastUpdatedUtc))],
                assistant, scanTask.Result.Truncated);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new GameError(503, "De inzichten kosten nu te veel tijd. Probeer het over een minuut opnieuw.");
        }
    }
}
