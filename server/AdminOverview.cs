namespace FriendsQuiz;

internal static class AdminOverview
{
    private static readonly TimeSpan LiveWindow = TimeSpan.FromHours(2);

    public static async Task<AdminSnapshot> Build(HostAccess access, HostAccountStore accounts, GameStore games,
        QuizStore quizzes, FeedbackStore feedback, AccessSettings settings, CancellationToken ct)
    {
        var directoryTask = accounts.Directory(ct);
        var roomsTask = games.Activity(ct);
        var quizTask = quizzes.Census(ct);
        var feedbackTask = feedback.ListAll(ct);
        var openTask = settings.RequestsOpen(ct);
        await Task.WhenAll(directoryTask, roomsTask, quizTask, feedbackTask, openTask);
        var directory = directoryTask.Result;
        var rooms = roomsTask.Result;
        var quizCounts = quizTask.Result;
        var now = DateTimeOffset.UtcNow;

        var known = directory.ToDictionary(account => account.Owner);
        string Key(string owner) => access.IsAdministratorOwner(owner) ? "administrator" : known.ContainsKey(owner) ? owner : "unknown";
        var sessionsByKey = rooms.ToLookup(room => Key(room.Owner));
        var quizzesByKey = quizCounts.ToLookup(count => Key(count.Owner));

        HostActivity Row(string kind, string? name, string? state, string key, string? displayName = null)
        {
            var played = sessionsByKey[key].ToArray();
            var saved = quizzesByKey[key].ToArray();
            var moments = played.Select(room => room.LastActiveUtc).Concat(saved.Select(count => count.LastUpdatedUtc)).ToArray();
            return new(kind, name, state, saved.Sum(count => count.Count), played.Length, played.Sum(room => room.PlayerCount),
                moments.Length == 0 ? null : moments.Max(), displayName);
        }

        var hosts = new List<HostActivity> { Row("administrator", null, null, "administrator") };
        foreach (var account in directory.Where(account => account.State == "active" || sessionsByKey[account.Owner].Any() ||
            quizzesByKey[account.Owner].Any()))
            hosts.Add(Row("quizmaster", account.Name, account.State, account.Owner, account.DisplayName));
        if (sessionsByKey["unknown"].Any() || quizzesByKey["unknown"].Any())
            hosts.Add(Row("unknown", null, null, "unknown"));

        var today = now.UtcDateTime.Date;
        var days = Enumerable.Range(0, 14).Select(offset =>
        {
            var date = today.AddDays(offset - 13);
            var created = rooms.Where(room => room.CreatedUtc.UtcDateTime.Date == date).ToArray();
            return new AdminDay(DateOnly.FromDateTime(date), created.Length, created.Sum(room => room.PlayerCount));
        }).ToArray();

        return new(now, openTask.Result,
            new(directory.Count(account => account.State == "active"), directory.Count(account => account.State == "pending"),
                directory.Count(account => account.State == "requested"), directory.Count(account => account.State == "declined"),
                directory.Count(account => account.State == "revoked")),
            new(quizCounts.Sum(count => count.Count), rooms.Length,
                rooms.Count(room => room.FinishedUtc is null && now - room.LastActiveUtc < LiveWindow),
                rooms.Count(room => room.FinishedUtc is not null), rooms.Sum(room => room.PlayerCount),
                feedbackTask.Result.Count(item => item.Status == "new")),
            hosts.Count(host => host.Kind != "unknown" && host.LastActiveUtc is { } last && now - last < TimeSpan.FromDays(7)),
            days,
            [.. hosts.OrderByDescending(host => host.LastActiveUtc ?? DateTimeOffset.MinValue).ThenBy(host => host.Name)]);
    }
}

internal sealed record AdminSnapshot(DateTimeOffset GeneratedUtc, bool RequestsOpen, QuizmasterCounts Quizmasters,
    AdminTotals Totals, int ActiveHosts, AdminDay[] Days, HostActivity[] Hosts);
internal sealed record QuizmasterCounts(int Active, int Invited, int Requested, int Declined, int Revoked);
internal sealed record AdminTotals(int Quizzes, int Sessions, int LiveSessions, int FinishedSessions, int Players, int NewFeedback);
internal sealed record AdminDay(DateOnly Date, int Sessions, int Players);
internal sealed record HostActivity(string Kind, string? Name, string? State, int Quizzes, int Sessions, int Players,
    DateTimeOffset? LastActiveUtc, string? DisplayName = null);
