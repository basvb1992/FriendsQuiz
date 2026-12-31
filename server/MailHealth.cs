namespace FriendsQuiz;

internal enum MailQueueState { Queued, Retry, Sending, Sent, Failed }

// One mail in a queue as the health summary sees it: its state, when it may be sent and how often it was tried, never who it is for.
internal readonly record struct MailQueueItem(MailQueueState State, DateTimeOffset? DueUtc, int Attempts = 0)
{
    // Quizmaster mail sits on the account row. A lease that ran out means the worker died mid-send, so the mail is due again.
    public static MailQueueItem? FromAccount(string? status, string? kind, string? accountState, DateTimeOffset? dueUtc,
        DateTimeOffset? leaseUtc, DateTimeOffset now, int attempts = 0) => status switch
    {
        "queued" => new(MailQueueState.Queued, dueUtc, attempts),
        "retry" => new(MailQueueState.Retry, dueUtc, attempts),
        "sending" when leaseUtc is { } lease && lease > now => new(MailQueueState.Sending, dueUtc, attempts),
        "sending" => new(MailQueueState.Queued, leaseUtc ?? dueUtc, attempts),
        "accepted" => new(MailQueueState.Sent, null),
        // A failed mail only matters while someone can still act on it: the approval mail of an active account, the mail with the
        // password link of an approved request, or the confirmation of a request that is still open.
        "failed" when kind == "approved" && accountState == "active" || kind == "setup" && accountState == "pending" ||
            kind == "confirm" && accountState == "requested" => new(MailQueueState.Failed, null),
        _ => null,
    };

    // Contact mail sits on the contact row and leaves no trace once it went out or was given up.
    // A mail due later with no failed attempt yet is leased by the worker; with failed attempts it waits out a backoff.
    public static MailQueueItem? FromContact(bool pending, DateTimeOffset? nextUtc, int attempts, DateTimeOffset now)
    {
        if (!pending) return null;
        if (nextUtc is { } next && next > now)
            return new(attempts == 0 ? MailQueueState.Sending : MailQueueState.Retry, next, attempts);
        return new(attempts > 0 ? MailQueueState.Retry : MailQueueState.Queued, nextUtc, attempts);
    }
}

internal sealed record MailMarks(DateTimeOffset? LastSentUtc, DateTimeOffset? LastFailedUtc, string? LastFailureReason);

internal sealed record MailHealthCounts(int Pending, int Retrying, int Sending, int Sent, int Failed);

// Everything the administrator's mail card shows. State is "ok", "attention" or "problem"; Reasons are fixed codes
// ("not-configured", "failed", "stuck", "delayed", "budget", "retrying", "recent-failure") that the client words in its own language.
internal sealed record MailHealthSummary(DateTimeOffset GeneratedUtc, string State, string[] Reasons, bool Configured,
    MailHealthCounts Counts, int? OldestPendingSeconds, DateTimeOffset? LastSentUtc, DateTimeOffset? LastFailedUtc,
    string? LastFailureReason, int UsedThisHour, int HourlyCap, string Transport = MailTransports.Acs)
{
    public static readonly TimeSpan Delayed = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan Stuck = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan RecentFailure = TimeSpan.FromHours(24);

    public static MailHealthSummary Build(IEnumerable<MailQueueItem> queue, MailMarks marks, bool configured, int usedThisHour,
        int hourlyCap, DateTimeOffset now, string transport = MailTransports.Acs)
    {
        var items = queue.ToList();
        var waiting = items.Where(item => item.State is MailQueueState.Queued or MailQueueState.Retry).ToList();
        var counts = new MailHealthCounts(waiting.Count, items.Count(item => item.State == MailQueueState.Retry),
            items.Count(item => item.State == MailQueueState.Sending), items.Count(item => item.State == MailQueueState.Sent),
            items.Count(item => item.State == MailQueueState.Failed));

        // A retry that is still backing off is not late; only mail that is already due can be.
        var due = waiting.Where(item => item.DueUtc is not { } at || at <= now).Select(item => item.DueUtc ?? now).ToList();
        TimeSpan? oldest = due.Count == 0 ? null : TimeSpan.FromTicks(Math.Max(0, (now - due.Min()).Ticks));
        var limited = hourlyCap > 0 && usedThisHour >= hourlyCap && due.Count > 0;

        var problems = new List<string>();
        var attention = new List<string>();
        if (!configured) problems.Add("not-configured");
        if (counts.Failed > 0) problems.Add("failed");
        if (limited) attention.Add("budget");
        else if (oldest >= Stuck) problems.Add("stuck");
        else if (oldest >= Delayed) attention.Add("delayed");
        if (counts.Retrying > 0) attention.Add("retrying");
        if (marks.LastFailedUtc is { } failed && now - failed < RecentFailure &&
            (marks.LastSentUtc is not { } sent || failed > sent)) attention.Add("recent-failure");

        return new(now, problems.Count > 0 ? "problem" : attention.Count > 0 ? "attention" : "ok", [.. problems, .. attention],
            configured, counts, oldest is { } age ? (int)age.TotalSeconds : null, marks.LastSentUtc, marks.LastFailedUtc,
            MailFailure.Known(marks.LastFailureReason), usedThisHour, hourlyCap, transport);
    }

    // What the anonymous uptime check counts as down: mail waiting too long while nothing goes out, or sends that keep failing
    // without any success since. One failure that may still recover, or one bad address, is not an outage.
    public bool Outage(IEnumerable<MailQueueItem> queue) =>
        Reasons.Contains("stuck") && (LastSentUtc is not { } sent || GeneratedUtc - sent >= Stuck) ||
        Reasons.Contains("recent-failure") && LastFailureReason != "address" &&
            (Counts.Failed > 0 || queue.Any(item => item.State == MailQueueState.Retry && item.Attempts >= 2));
}

// Why a send failed, as one fixed word. Message text, addresses and provider responses never reach the summary or the log.
internal static class MailFailure
{
    private static readonly string[] Reasons = ["not-configured", "address", "auth", "refused", "throttled", "provider", "timeout", "other"];
    private const string Prefix = "mail-";

    public static string Reason(Exception error)
    {
        if (error is not GameError failure) return "other";
        if (failure.Code is { } code && Known(code.StartsWith(Prefix, StringComparison.Ordinal) ? code[Prefix.Length..] : null) is { } known)
            return known;
        return failure.Status switch { 503 => "not-configured", 400 => "address", 504 => "timeout", _ => "provider" };
    }

    public static string? Known(string? reason) => reason is not null && Reasons.Contains(reason) ? reason : null;
}
