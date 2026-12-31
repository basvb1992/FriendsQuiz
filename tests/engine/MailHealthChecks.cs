using System.Text.Json;
using FriendsQuiz;

// The administrator's mail card: counts by state, how late the oldest waiting mail is, and one of three verdicts.
// None of it may carry an address or free text, because only fixed words and times leave the server.
internal static class MailHealthChecks
{
    private static readonly DateTimeOffset Now = new(2026, 5, 1, 12, 0, 0, TimeSpan.Zero);
    private static readonly MailMarks NoMarks = new(null, null, null);

    public static void Run()
    {
        var quiet = Build([]);
        Check(quiet is { State: "ok", Reasons.Length: 0, OldestPendingSeconds: null, UsedThisHour: 0, HourlyCap: 6, Configured: true } &&
              quiet.Counts == new MailHealthCounts(0, 0, 0, 0, 0), "An empty queue with mail configured is healthy.");

        var mixed = Build([Item(MailQueueState.Queued, -1), Item(MailQueueState.Retry, 10), Item(MailQueueState.Sending, 5),
            new(MailQueueState.Sent, null), new(MailQueueState.Sent, null)]);
        Check(mixed.Counts == new MailHealthCounts(2, 1, 1, 2, 0), "Queued and retrying mail count as pending; sending and sent are counted apart.");
        Check(mixed.OldestPendingSeconds == 60, "The oldest pending age is how long the oldest due mail has been waiting.");
        Check(mixed is { State: "attention" } && mixed.Reasons.SequenceEqual(["retrying"]), "A mail that is retrying asks for attention.");

        var backoff = Build([Item(MailQueueState.Retry, 15)]);
        Check(backoff.OldestPendingSeconds is null, "A retry that is still backing off is not counted as late.");
        Check(Build([new(MailQueueState.Queued, null)]).OldestPendingSeconds == 0, "A queued mail without a due time is due now.");

        var ageing = Build([Item(MailQueueState.Queued, -11)]);
        Check(ageing is { State: "attention", OldestPendingSeconds: 660 } && ageing.Reasons.SequenceEqual(["delayed"]), "Mail pending for over ten minutes is delayed.");
        var edge = Build([Item(MailQueueState.Queued, -10)]);
        Check(edge.State == "attention", "Ten minutes exactly already counts as delayed.");
        var stuck = Build([Item(MailQueueState.Queued, -29), Item(MailQueueState.Queued, -30)]);
        Check(stuck is { State: "problem" } && stuck.Reasons.SequenceEqual(["stuck"]), "Mail pending for 30 minutes is a problem.");
        Check(Build([Item(MailQueueState.Queued, -29)]).State == "attention", "Mail pending for under 30 minutes is not yet a problem.");

        var failed = Build([new(MailQueueState.Failed, null), Item(MailQueueState.Retry, 5)]);
        Check(failed is { State: "problem" } && failed.Counts.Failed == 1 && failed.Reasons.SequenceEqual(["failed", "retrying"]),
            "A failed mail is a problem, listed before the attention notes.");

        var unset = Build([], configured: false);
        Check(unset is { State: "problem", Configured: false } && unset.Reasons.SequenceEqual(["not-configured"]), "Mail that is not configured is a problem.");

        var limited = Build([Item(MailQueueState.Queued, -45)], used: 6);
        Check(limited is { State: "attention", UsedThisHour: 6, HourlyCap: 6 } && limited.Reasons.SequenceEqual(["budget"]),
            "Mail waiting for an exhausted hourly budget is attention, not a stuck problem.");
        Check(Build([], used: 6).State == "ok", "A full budget with nothing waiting is fine.");
        Check(Build([Item(MailQueueState.Queued, -45)], used: 5).State == "problem", "With budget left, mail waiting 45 minutes is stuck.");

        var failure = new MailMarks(Now.AddHours(-3), Now.AddHours(-1), "auth");
        var recent = Build([], marks: failure);
        Check(recent is { State: "attention", LastFailureReason: "auth" } && recent.Reasons.SequenceEqual(["recent-failure"]),
            "A failure after the last success asks for attention and names its reason.");
        Check(Build([], marks: new(Now.AddMinutes(-5), Now.AddHours(-1), "auth")).State == "ok", "A success after the last failure clears the attention.");
        Check(Build([], marks: new(null, Now.AddDays(-2), "provider")).State == "ok", "An old failure no longer asks for attention.");
        Check(Build([], marks: new(null, Now.AddHours(-2), "provider")).State == "attention", "A recent failure without any success asks for attention.");

        var hostile = Build([], marks: new(null, Now.AddHours(-1), "someone@example.test <script>"));
        Check(hostile.LastFailureReason is null, "A failure reason that is not one of the fixed words is dropped.");
        var json = JsonSerializer.Serialize(hostile, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Check(!json.Contains('@') && !json.Contains("script", StringComparison.OrdinalIgnoreCase), "The summary carries no address or free text.");

        Check(MailFailure.Reason(new GameError(502, "to: ada@example.test", "mail-auth")) == "auth", "A coded send failure keeps its fixed word.");
        Check(MailFailure.Reason(new GameError(502, "x", "mail-throttled")) == "throttled" && MailFailure.Reason(new GameError(502, "x", "mail-refused")) == "refused" &&
              MailFailure.Reason(new GameError(504, "x", "mail-timeout")) == "timeout" && MailFailure.Reason(new GameError(502, "x", "mail-provider")) == "provider",
            "Every send failure code maps to its own word.");
        Check(MailFailure.Reason(new GameError(502, "ada@example.test")) == "provider" && MailFailure.Reason(new GameError(503, "x")) == "not-configured" &&
              MailFailure.Reason(new GameError(400, "ada@example.test")) == "address" && MailFailure.Reason(new GameError(504, "x")) == "timeout",
            "A failure without a code is worded by its status.");
        Check(MailFailure.Reason(new GameError(502, "x", "mail-<b>")) == "provider" && MailFailure.Reason(new GameError(502, "x", "auth")) == "provider",
            "An unknown code never becomes a reason.");
        Check(MailFailure.Reason(new InvalidOperationException("ada@example.test")) == "other", "Any other exception is just 'other'.");

        bool Outage(MailQueueItem[] queue, MailMarks? marks = null, bool configured = true, int used = 0) =>
            Build(queue, configured, used, marks).Outage(queue);
        var failing = new MailMarks(Now.AddHours(-3), Now.AddMinutes(-5), "auth");
        var retriedOnce = new MailQueueItem(MailQueueState.Retry, Now.AddMinutes(20), 1);
        var retriedTwice = new MailQueueItem(MailQueueState.Retry, Now.AddMinutes(40), 2);
        var gaveUp = new MailQueueItem(MailQueueState.Failed, null, 5);
        Check(!Outage([]) && !Outage([Item(MailQueueState.Queued, -29)]), "An empty or briefly waiting outbox is healthy.");
        Check(Outage([Item(MailQueueState.Queued, -30)]) && Outage([Item(MailQueueState.Queued, -40)], configured: false),
            "Mail waiting for 30 minutes while nothing goes out is an outage, also when mail is not configured.");
        Check(!Outage([Item(MailQueueState.Queued, -45)], new(Now.AddMinutes(-5), null, null)) &&
              !Outage([Item(MailQueueState.Queued, -45)], used: 6), "A backlog that is being sent or waits for the budget is not an outage.");
        Check(Outage([retriedTwice], failing) && Outage([gaveUp], failing), "Sends that keep failing without any success are an outage.");
        Check(!Outage([retriedOnce], failing) && !Outage([retriedTwice], failing with { LastFailureReason = "address" }) &&
              !Outage([gaveUp], failing with { LastSentUtc = Now.AddMinutes(-1) }) && !Outage([gaveUp], failing with { LastFailedUtc = Now.AddDays(-2), LastSentUtc = null }),
            "One failure, a bad address, a later success or an old failure is not an outage.");

        Check(MailQueueItem.FromAccount("queued", "confirm", "requested", Now, null, Now) == new MailQueueItem(MailQueueState.Queued, Now) &&
              MailQueueItem.FromAccount("retry", "approved", "active", Now.AddMinutes(20), null, Now) == new MailQueueItem(MailQueueState.Retry, Now.AddMinutes(20)),
            "Queued and retry account mail keep their due time.");
        Check(MailQueueItem.FromAccount("sending", "approved", "active", Now, Now.AddMinutes(5), Now)?.State == MailQueueState.Sending,
            "Account mail under a live lease is being sent.");
        Check(MailQueueItem.FromAccount("sending", "approved", "active", Now.AddMinutes(-20), Now.AddMinutes(-10), Now) == new MailQueueItem(MailQueueState.Queued, Now.AddMinutes(-10)),
            "Account mail whose lease ran out is due again, late since the lease ended.");
        Check(MailQueueItem.FromAccount("accepted", "approved", "active", null, null, Now)?.State == MailQueueState.Sent, "Accepted account mail counts as sent.");
        Check(MailQueueItem.FromAccount("failed", "approved", "active", null, null, Now)?.State == MailQueueState.Failed &&
              MailQueueItem.FromAccount("failed", "confirm", "requested", null, null, Now)?.State == MailQueueState.Failed,
            "A failed mail someone can still act on counts as failed.");
        Check(MailQueueItem.FromAccount("failed", "confirm", "active", null, null, Now) is null && MailQueueItem.FromAccount("failed", "approved", "declined", null, null, Now) is null &&
              MailQueueItem.FromAccount(null, null, "active", null, null, Now) is null && MailQueueItem.FromAccount("surprise", "approved", "active", null, null, Now) is null,
            "A failed mail nobody can act on, no mail and an unknown status are not counted.");
        Check(MailQueueItem.FromAccount("failed", "setup", "pending", null, null, Now)?.State == MailQueueState.Failed &&
              MailQueueItem.FromAccount("failed", "setup", "active", null, null, Now) is null &&
              MailQueueItem.FromAccount("queued", "setup", "pending", Now, null, Now)?.State == MailQueueState.Queued,
            "The mail with a password link counts as failed only while the approved request is still waiting for its password.");

        Check(MailQueueItem.FromContact(false, Now, 0, Now) is null, "A contact without pending mail is not in the queue.");
        Check(MailQueueItem.FromContact(true, Now, 0, Now) == new MailQueueItem(MailQueueState.Queued, Now) &&
              MailQueueItem.FromContact(true, null, 0, Now)?.State == MailQueueState.Queued, "A fresh contact mail is queued.");
        Check(MailQueueItem.FromContact(true, Now.AddMinutes(10), 0, Now)?.State == MailQueueState.Sending, "A contact mail under a lease is being sent.");
        Check(MailQueueItem.FromContact(true, Now.AddMinutes(40), 2, Now)?.State == MailQueueState.Retry &&
              MailQueueItem.FromContact(true, Now.AddMinutes(-1), 2, Now) == new MailQueueItem(MailQueueState.Retry, Now.AddMinutes(-1), 2),
            "A contact mail with failed attempts is a retry, and a late one is due.");

        var budget = new MailBudget(3, TimeSpan.Zero);
        Check(budget.Used(Now) == 0, "A new budget has used nothing.");
        budget.Reserve(Now);
        budget.Reserve(Now.AddMinutes(1));
        Check(budget.Used(Now.AddMinutes(2)) == 2 && budget.Used(Now.AddMinutes(2)) == 2, "Reading the budget does not use it up.");
        Check(budget.Used(Now.AddMinutes(60)) == 1 && budget.Used(Now.AddMinutes(61)) == 0, "Mail leaves the budget after an hour.");
    }

    private static MailQueueItem Item(MailQueueState state, int dueMinutes) => new(state, Now.AddMinutes(dueMinutes));

    private static MailHealthSummary Build(IEnumerable<MailQueueItem> queue, bool configured = true, int used = 0, MailMarks? marks = null) =>
        MailHealthSummary.Build(queue, marks ?? NoMarks, configured, used, 6, Now);

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
