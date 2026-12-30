using FriendsQuiz;

// The anonymous feedback after an evening: answers are optional but never empty, text is plain and short, only hosts answer the source
// question, a room is throttled per role, and the admin summary shows counts, averages and comments without any room code.
internal static class PilotFeedbackChecks
{
    public static void Run()
    {
        var full = Clean(new("nl", 4, "yes", "  Sneller\r\nstarten\t", false, null, "friend"), PilotFeedbackRules.Host);
        Check(full.Rating == 4 && full.Repeat == "yes" && full.Improve == "Sneller starten" && full.Trouble == false && full.Source == "friend",
            "A complete host answer is kept, with the text on one line.");
        var player = Clean(new("en", 5, "maybe", null, null, null, "friend"), PilotFeedbackRules.Player);
        Check(player.Source is null, "Only the host answers the source question.");
        Check(Clean(new("es", null, "no", null, null, null, null), PilotFeedbackRules.Player).Rating is null, "Every question is optional.");
        Check(Clean(new("nl", null, null, null, null, "De muziek was te hard", null), PilotFeedbackRules.Player) is { Trouble: true, TroubleText: "De muziek was te hard" },
            "Someone who describes a problem has had one.");
        Check(Clean(new("nl", 3, "", " ", null, "", ""), PilotFeedbackRules.Host) is { Repeat: null, Improve: null, TroubleText: null, Source: null },
            "Blank answers count as not answered.");
        Check(Clean(new("nl", 1, null, "a\u0000b\u202Ec\uD800d\uFFFD<b>e</b>", null, null, null), PilotFeedbackRules.Player).Improve == "a bcd<b>e</b>",
            "Control characters become spaces, direction characters and lone surrogates are removed; markup stays plain text.");
        Check(Clean(new("nl", 2, null, new string('x', PilotFeedbackRules.MaxText), null, null, null), PilotFeedbackRules.Player).Improve!.Length == PilotFeedbackRules.MaxText,
            "The longest text is accepted.");

        Fails(() => Clean(new("nl", null, null, null, null, null, null), PilotFeedbackRules.Host), 400, "An empty form is refused.");
        Fails(() => Clean(new("nl", null, null, " \u200B\t", null, null, "other-but-ignored"), PilotFeedbackRules.Player), 400, "A form with only blanks is not feedback.");
        Fails(() => Clean(new("fr", 3, null, null, null, null, null), PilotFeedbackRules.Host), 400, "An unknown language is refused.");
        Fails(() => Clean(new(null, 3, null, null, null, null, null), PilotFeedbackRules.Host), 400, "A missing language is refused.");
        Fails(() => Clean(new("nl", 0, null, null, null, null, null), PilotFeedbackRules.Host), 400, "A rating of 0 is refused.");
        Fails(() => Clean(new("nl", 6, null, null, null, null, null), PilotFeedbackRules.Host), 400, "A rating of 6 is refused.");
        Fails(() => Clean(new("nl", 3, "ja", null, null, null, null), PilotFeedbackRules.Host), 400, "An unknown repeat answer is refused.");
        Fails(() => Clean(new("nl", 3, null, null, null, null, "ads"), PilotFeedbackRules.Host), 400, "An unknown source is refused.");
        Fails(() => Clean(new("nl", 3, null, new string('x', PilotFeedbackRules.MaxText + 1), null, null, null), PilotFeedbackRules.Player), 400, "Text over the limit is refused.");
        Fails(() => Clean(new("nl", 3, null, null, null, new string('x', PilotFeedbackRules.MaxText + 1), null), PilotFeedbackRules.Player), 400, "A problem description over the limit is refused.");

        var id = PilotFeedbackRules.Id("2026-03-02", new string('a', 32));
        Check(PilotFeedbackRules.TryId(id, out var day, out var row) && day == "2026-03-02" && row == new string('a', 32), "An id is read back as its day and row.");
        Check(!PilotFeedbackRules.TryId(null, out _, out _) && !PilotFeedbackRules.TryId("2026-03-02", out _, out _) &&
              !PilotFeedbackRules.TryId("2026-13-02_" + new string('a', 32), out _, out _) && !PilotFeedbackRules.TryId("2026-03-02_" + new string('g', 32), out _, out _) &&
              !PilotFeedbackRules.TryId("2026-03-02_abc", out _, out _) && !PilotFeedbackRules.TryId("x_2026-03-02_" + new string('a', 32), out _, out _),
            "An id that is not a day plus a row key is rejected.");

        var now = new DateTimeOffset(2026, 3, 11, 20, 0, 0, TimeSpan.Zero); // Wednesday
        Check(PilotFeedbackRules.Day(new DateTimeOffset(2026, 3, 11, 1, 0, 0, TimeSpan.FromHours(2))) == "2026-03-10", "The day is the UTC day.");
        var empty = PilotFeedbackRules.Summarize([], now);
        Check(empty.Total == 0 && empty.Host.Average is null && empty.Player.Median is null && empty.Comments.Length == 0 && empty.Weeks.Length == PilotFeedbackRules.WeeksShown &&
              empty.Weeks.All(week => week.Host + week.Player == 0) && empty.RetentionDays == 90, "Without feedback everything is empty and the weeks are still listed.");
        Check(empty.Weeks[^1].Start == "2026-03-09" && empty.Weeks[0].Start == "2026-01-19", "The weeks start on Monday, oldest first, ending with the current week.");

        var entries = new[]
        {
            Entry("2026-03-10", 1, PilotFeedbackRules.Host, new("nl", 4, "yes", "Sneller starten", false, null, "friend")),
            Entry("2026-03-09", 2, PilotFeedbackRules.Host, new("nl", 2, "no", null, true, "Telefoon liep vast", null)),
            Entry("2026-03-08", 3, PilotFeedbackRules.Player, new("en", 5, "yes", "More music", false, null, null)),
            Entry("2026-03-08", 4, PilotFeedbackRules.Player, new("en", 4, "maybe", null, null, null, null)),
            Entry("2026-03-08", 5, PilotFeedbackRules.Player, new("es", 3, null, "Menos texto", true, "Nadie vio el marcador", null)),
            Entry("2026-01-05", 6, PilotFeedbackRules.Player, new("nl", 1, "no", null, null, null, null)),
            Entry("2026-03-01", 7, PilotFeedbackRules.Host, new("nl", null, null, null, null, null, "search")),
        };
        var summary = PilotFeedbackRules.Summarize(entries, now);
        Check(summary.Total == 7 && summary.Host.Count == 3 && summary.Player.Count == 4, "Entries are counted per role.");
        Check(summary.Host.Rated == 2 && summary.Host.Average == 3 && summary.Host.Median == 3, "A host average and median use only the rated entries.");
        Check(summary.Player.Rated == 4 && summary.Player.Average == 3.25 && summary.Player.Median == 3.5, "A player average and median over an even number of ratings.");
        Check(summary.Player.Ratings.SequenceEqual([1, 0, 1, 1, 1]) && summary.Host.Ratings.SequenceEqual([0, 1, 0, 1, 0]), "The distribution has one slot per rating.");
        Check(summary.Player.Repeat == new PilotFeedbackRepeat(1, 1, 1) && summary.Host.Repeat == new PilotFeedbackRepeat(1, 0, 1), "Play-again answers are counted.");
        Check(summary.Player.Trouble == new PilotFeedbackTrouble(1, 1) && summary.Host.Trouble == new PilotFeedbackTrouble(1, 1), "Problems are counted next to the answers that said none.");
        Check(summary.Languages == new PilotFeedbackLanguages(4, 2, 1), "Every language has its own sample size.");
        Check(summary.Sources == new PilotFeedbackSources(1, 1, 0, 1), "The source counts include the hosts who did not answer.");
        Check(summary.Weeks[^1] == new PilotFeedbackWeek("2026-03-09", 2, 0), "Weeks are assigned by Monday.");
        Check(summary.Weeks[^2] == new PilotFeedbackWeek("2026-03-02", 0, 3) && summary.Weeks[^3] == new PilotFeedbackWeek("2026-02-23", 1, 0),
            "A Sunday belongs to the week that started the Monday before.");
        Check(summary.Weeks.Sum(week => week.Host + week.Player) == 6, "An entry older than the weeks shown is left out of the weeks only.");
        Check(summary.Comments.Select(comment => comment.Text).SequenceEqual(["Sneller starten", "Telefoon liep vast", "More music", "Menos texto", "Nadie vio el marcador"]),
            "Comments are listed newest first with their kind.");
        Check(summary.Comments[1].Kind == "trouble" && summary.Comments[0].Kind == "improve" && summary.Comments[0].Date == "2026-03-10" && summary.Comments[0].Role == "host",
            "A comment shows its kind, date and role.");
        var shown = System.Text.Json.JsonSerializer.Serialize(summary);
        Check(!shown.Contains("Ip", StringComparison.Ordinal) && !shown.Contains("Room", StringComparison.OrdinalIgnoreCase) && !shown.Contains("Token", StringComparison.OrdinalIgnoreCase) &&
              !shown.Contains("Code", StringComparison.OrdinalIgnoreCase), "The summary holds no room code, token or address.");

        var many = Enumerable.Range(0, 150).Select(i => Entry("2026-03-10", i, PilotFeedbackRules.Player, new("nl", 3, null, $"Tip {i}", null, null, null))).ToArray();
        Check(PilotFeedbackRules.Summarize(many, now).Comments.Length == PilotFeedbackRules.MaxComments, "The comment list is capped.");

        var throttle = new PilotFeedbackThrottle();
        for (var i = 0; i < PilotFeedbackThrottle.HostPerHour; i++)
            Check(throttle.TryTake("ABCD", PilotFeedbackRules.Host, now.AddMinutes(i)), "A host may send a few times.");
        Check(!throttle.TryTake("ABCD", PilotFeedbackRules.Host, now.AddMinutes(10)), "A host is stopped after that.");
        Check(throttle.TryTake("ABCD", PilotFeedbackRules.Player, now.AddMinutes(10)), "The players of the same room have their own allowance.");
        Check(throttle.TryTake("WXYZ", PilotFeedbackRules.Host, now.AddMinutes(10)), "Another room is not affected.");
        Check(throttle.TryTake("ABCD", PilotFeedbackRules.Host, now.AddMinutes(61)), "The allowance comes back after an hour.");
        var crowd = new PilotFeedbackThrottle();
        for (var i = 0; i < PilotFeedbackThrottle.PlayersPerHour; i++) Check(crowd.TryTake("ABCD", PilotFeedbackRules.Player, now), "A room's players share a large allowance.");
        Check(!crowd.TryTake("ABCD", PilotFeedbackRules.Player, now.AddMinutes(1)), "The players of a room are stopped after that.");
    }

    private static PilotFeedbackAnswers Clean(PilotFeedbackInput input, string role) => PilotFeedbackRules.Clean(input, role);

    private static PilotFeedbackEntry Entry(string day, int n, string role, PilotFeedbackAnswers answers) => new(day, n.ToString("x32"), role, answers);

    private static void Fails(Action action, int status, string message)
    {
        try { action(); }
        catch (GameError error) when (error.Status == status) { return; }
        throw new InvalidOperationException(message);
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
