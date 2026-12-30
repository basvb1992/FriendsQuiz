using FriendsQuiz;

// The North Star: at least three players, five revealed scoring questions and the finale, never in a test room.
internal static class NorthStarChecks
{
    private static readonly DateTimeOffset Now = new(2026, 5, 13, 12, 0, 0, TimeSpan.Zero);

    public static void Run()
    {
        var real = NorthStarRules.Reached(false, 4, 6, true);
        Check(real == (NorthStarStep.Created | NorthStarStep.Joined | NorthStarStep.Revealed | NorthStarStep.Finale | NorthStarStep.Evening),
            "A finished evening of four players with six reveals reaches every step.");
        Check(NorthStarRules.Reached(false, 3, 5, true).HasFlag(NorthStarStep.Evening), "Three players and five reveals is the minimum.");
        Check(!NorthStarRules.Reached(false, 2, 8, true).HasFlag(NorthStarStep.Evening), "Two players are not an evening.");
        Check(NorthStarRules.Reached(false, 2, 8, true) == NorthStarStep.Created, "A room that never had three players only counts as created.");
        Check(!NorthStarRules.Reached(false, 5, 4, true).HasFlag(NorthStarStep.Evening) &&
              NorthStarRules.Reached(false, 5, 4, true).HasFlag(NorthStarStep.Finale), "Four reveals reach the finale but are no evening.");
        Check(!NorthStarRules.Reached(false, 5, 9, false).HasFlag(NorthStarStep.Finale), "An unfinished room has no finale.");
        Check(NorthStarRules.Reached(false, 5, 0, false) == (NorthStarStep.Created | NorthStarStep.Joined), "Before the first reveal only joining counts.");
        Check(NorthStarRules.Reached(true, 6, 9, true) == NorthStarStep.None, "A test room reaches nothing, however it was played.");
        var rehearsal = NorthStarRules.Reached(false, 4, 6, true, administrator: true);
        Check(rehearsal.HasFlag(NorthStarStep.Rehearsal) && !rehearsal.HasFlag(NorthStarStep.Evening) && rehearsal.HasFlag(NorthStarStep.Finale),
            "A full evening hosted by the administrator is a rehearsal, not an evening.");
        Check(NorthStarRules.Reached(false, 2, 6, true, administrator: true) == NorthStarStep.Created &&
              !NorthStarRules.Reached(false, 5, 4, true, administrator: true).HasFlag(NorthStarStep.Rehearsal),
            "A rehearsal also needs three players, five reveals and the finale.");

        var requests = new[]
        {
            Account("a", "requested", Now.AddDays(-2), null, "Waarom"),
            Account("b", "active", Now.AddDays(-5), Now.AddDays(-5).AddHours(10), "Waarom"),
            Account("c", "active", Now.AddDays(-9), Now.AddDays(-9).AddHours(2), "Waarom"),
            Account("d", "active", Now.AddDays(-9), Now.AddDays(-8), "Waarom"),
            Account("e", "declined", Now.AddDays(-3), Now.AddDays(-3).AddHours(1), "Waarom"),
            Account("f", "active", Now.AddDays(-4), Now.AddDays(-4).AddHours(1), null),
            Account("g", "active", Now.AddDays(-60), Now.AddDays(-59), "Waarom"),
        };
        var funnel = NorthStarRules.Requests(requests, Now);
        Check(funnel == new NorthStarRequests(5, 3, 1, 1, 10, 24), "Requests count by creation in the window; invitations and old requests stay out; median 10 h, max 24 h.");
        Check(NorthStarRules.Requests([], Now) == new NorthStarRequests(0, 0, 0, 0, null, null), "No requests give zeros and no times.");

        PilotFeedbackEntry Entry(string day, int? rating, string? repeat, bool? trouble) =>
            new(day, Guid.NewGuid().ToString("N"), "player", new("nl", rating, repeat, null, trouble, null, null));
        var feedback = NorthStarRules.Feedback([Entry("2026-05-13", 4, "yes", false), Entry("2026-05-01", 2, "no", true),
            Entry("2026-04-10", 5, "yes", null), Entry("2026-04-16", null, "maybe", null)], Now);
        Check(feedback == new NorthStarFeedback(3, 2, 3, 1, 1), "Feedback of the last 28 days: total, rated, median rating, repeat and trouble.");
        Check(NorthStarRules.Feedback([], Now) == new NorthStarFeedback(0, 0, null, 0, 0), "No feedback gives zeros.");

        Check(NorthStarRules.Bucket(1) == 0 && NorthStarRules.Bucket(3) == 0 && NorthStarRules.Bucket(5) == 2 &&
              NorthStarRules.Bucket(99) == NorthStarRules.PlayerBuckets - 1, "Player counts fall in buckets from three up, the last one open-ended.");

        Check(NorthStarRules.Median([]) == new NorthStarMedian(null, 0), "With no evenings there is no median.");
        Check(NorthStarRules.Median([Day("2026-05-12", 1, 4)]) == new NorthStarMedian(4, 1), "One evening gives its own player count.");
        Check(NorthStarRules.Median([Day("2026-05-12", 1, 3), Day("2026-05-13", 1, 6)]) == new NorthStarMedian(4.5, 2),
            "Two evenings average the middle two player counts.");
        Check(NorthStarRules.Median([Day("2026-05-12", 2, 3), Day("2026-05-13", 1, 8)]).Value == 3, "The median is the middle evening, not the mean.");

        var rows = new[]
        {
            Day("2026-05-13", 2, 4) with { Created = 5, Joined = 3, Revealed = 3, Finale = 2 },
            Day("2026-05-11", 1, 6) with { Created = 2, Joined = 1, Revealed = 1, Finale = 1 },
            Day("2026-05-04", 1, 3),
            Day("2026-04-02", 3, 5),
            Day("2025-01-01", 9, 5),
        };
        var summary = NorthStarRules.Summarize(rows, Now);
        Check(summary.Funnel.Created == 7 && summary.Funnel.Joined == 4 && summary.Funnel.Revealed == 4 && summary.Funnel.Finale == 3,
            "The funnel steps add up over the window.");
        Check(summary.Funnel.Evenings == 4 && summary.Players.Evenings == 4, "Evenings in the window are 2 + 1 + 1 and the older ones stay out.");
        Check(summary.Daily.Length == 28 && summary.Daily[^1] == new NorthStarPoint("2026-05-13", 2) && summary.Daily[0].Period == "2026-04-16",
            "The daily series ends today and covers 28 days.");
        Check(summary.Weekly.Length == 8 && summary.Weekly[^1] == new NorthStarPoint("2026-05-11", 3) && summary.Weekly[^2] == new NorthStarPoint("2026-05-04", 1),
            "Weeks start on Monday and the current week counts what happened so far.");
        Check(summary.Monthly.Length == 6 && summary.Monthly[^1] == new NorthStarPoint("2026-05", 4) && summary.Monthly[^2] == new NorthStarPoint("2026-04", 3) &&
              summary.Monthly[0].Period == "2025-12", "Months run from the current month back six months; older days stay out.");
        Check(NorthStarRules.FirstMonth(Now) == "2025-12", "The oldest month that is read is five months back.");
        Check(NorthStarRules.Summarize([], Now) is { Funnel.Evenings: 0, Players.Value: null }, "An empty history gives zeros, not an error.");
    }

    private static NorthStarAccount Account(string name, string state, DateTimeOffset created, DateTimeOffset? decided, string? message) =>
        new(state, created, decided, message is not null);

    private static NorthStarDay Day(string day, int evenings, int players)
    {
        var counts = new int[NorthStarRules.PlayerBuckets];
        counts[NorthStarRules.Bucket(players)] = evenings;
        return new(day, 0, 0, 0, 0, evenings, counts);
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
