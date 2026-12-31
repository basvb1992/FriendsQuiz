using System.Globalization;
using FriendsQuiz;

// The Insights tab rules over fixed data: periods and deltas, the quizmaster funnel, evening quality, Europe/Amsterdam hours around daylight
// saving, the minimum group size and the CSV export.
internal static class InsightsChecks
{
    // A Wednesday at 14:00 in Amsterdam.
    private static readonly DateTimeOffset Now = At("2026-05-13T12:00");
    private static readonly string FirstGame = MiniGames.Library[0].Id;
    private static readonly string SecondGame = MiniGames.Library[1].Id;

    public static void Run()
    {
        Time();
        Periods();
        Quality();
        Heat();
        Content();
        Quizmasters();
        Funnel();
        Privacy();
        Export();
        Empty();
    }

    private static void Time()
    {
        Check(AmsterdamTime.Offset(At("2026-03-29T00:59")) == TimeSpan.FromHours(1) && AmsterdamTime.Offset(At("2026-03-29T01:00")) == TimeSpan.FromHours(2),
            "Summer time starts at 01:00 UTC on the last Sunday of March.");
        Check(AmsterdamTime.Offset(At("2026-10-25T00:59")) == TimeSpan.FromHours(2) && AmsterdamTime.Offset(At("2026-10-25T01:00")) == TimeSpan.FromHours(1),
            "Winter time starts at 01:00 UTC on the last Sunday of October.");
        Check(AmsterdamTime.Weekday(At("2026-03-28T23:30")) == 6 && AmsterdamTime.Local(At("2026-03-28T23:30")).Hour == 0,
            "23:30 UTC on Saturday is 00:30 on Sunday in Amsterdam, and Monday is weekday 0.");
        Check(AmsterdamTime.Weekday(At("2026-05-11T10:00")) == 0 && AmsterdamTime.Weekday(At("2026-05-13T12:00")) == 2, "Weeks start on Monday.");

        var spring = InsightsRules.Window.Of(At("2026-03-30T10:00"), 7);
        Check(spring.Start == At("2026-03-23T10:00") && spring.End == At("2026-03-30T10:00") && spring.PreviousStart == At("2026-03-16T10:00") &&
              spring.First == new DateOnly(2026, 3, 23) && spring.Last == new DateOnly(2026, 3, 30) && spring.DayCount == 8,
            "A period is the last N x 24 hours, whatever the clock changes in between, and covers the local days those hours touch.");

        var evenings = new[]
        {
            Evening("a", "2026-03-28T23:05", 30, 4, "Zondag"), Evening("a", "2026-03-28T23:30", 30, 4, "Zondag"), Evening("a", "2026-03-28T23:55", 30, 4, "Zondag"),
            Evening("a", "2026-03-29T01:10", 30, 4, "Zondag"), Evening("a", "2026-03-29T01:30", 30, 4, "Zondag"), Evening("a", "2026-03-29T01:50", 30, 4, "Zondag"),
            Evening("a", "2026-03-29T21:59", 30, 4, "Zondag"), Evening("a", "2026-03-29T22:01", 30, 4, "Maandag"),
        };
        var snapshot = InsightsRules.Build(Input(evenings), At("2026-03-30T10:00"), 7);
        Check(snapshot.Period.From == "2026-03-23" && snapshot.Period.To == "2026-03-30", "The local days of the period run from the day it starts to today.");
        Check(Kpi(snapshot.Quality.Kpis, "evenings").Value == 8, "All eight evenings fall in the last seven times 24 hours.");
        Check(snapshot.HeatMap.Cells[6][0] == 3 && snapshot.HeatMap.Cells[6][3] == 3 && snapshot.HeatMap.Cells[6][1] == 0 && snapshot.HeatMap.Cells[6][2] == 0,
            "Evenings at 00:05-00:55 and, after the clocks jump, 03:10-03:50 on that Sunday land in local hours 0 and 3.");
        Check(snapshot.Quality.Daily.Length == 8 && snapshot.Quality.Daily[6] is { Date: "2026-03-29", Evenings: 7 } && snapshot.Quality.Daily[5].Evenings == 0 &&
              snapshot.Quality.Daily[7] is { Date: "2026-03-30", Evenings: 1 },
            "The short Sunday holds the seven evenings before local midnight; the one at 00:01 belongs to Monday.");

        var fall = new[]
        {
            Evening("a", "2026-10-25T00:30", 30, 4, "Zondag"), Evening("a", "2026-10-25T01:30", 30, 4, "Zondag"), Evening("a", "2026-10-25T01:45", 30, 4, "Zondag"),
        };
        var autumnSnapshot = InsightsRules.Build(Input(fall), At("2026-10-27T10:00"), 7);
        Check(autumnSnapshot.HeatMap.Cells[6][2] == 3 && autumnSnapshot.Quality.Daily[5] is { Date: "2026-10-25", Evenings: 3 },
            "Both passes through 02:00-03:00 on the 25-hour day count as hour 2 of the same day.");
    }

    private static void Periods()
    {
        var week = InsightsRules.Build(Dataset(), Now, 7);
        Check(week.Period is { Days: 7, From: "2026-05-06", To: "2026-05-13", PreviousFrom: "2026-04-29", PreviousTo: "2026-05-06" } &&
              week.Period.StartUtc == At("2026-05-06T12:00") && week.Period.EndUtc == Now && week.Period.PreviousStartUtc == At("2026-04-29T12:00"),
            "A week is the last 7 x 24 hours including today, compared with the 7 x 24 hours before it.");
        var finished = Kpi(week.Quality.Kpis, "finished");
        Check(finished is { Value: 4, Previous: 1, Delta: 3, Percent: 300, Direction: "up", Trend: "good" }, "Four finished evenings against one is up 3, 300 %, good.");
        Check(Kpi(week.Quality.Kpis, "realEvenings") is { Value: 4, Previous: 1, Delta: 3 }, "Evenings that reached the North Star bar are compared too.");
        Check(Kpi(week.Quality.Kpis, "evenings") is { Value: 6, Previous: null, Delta: null, Direction: "none", Trend: "none" } &&
              Kpi(week.Quality.Kpis, "completion") is { Value: 66.7, Previous: null, Direction: "none" } &&
              Kpi(week.Quality.Kpis, "abandoned") is { Value: 1, Previous: null, Direction: "none" } &&
              Kpi(week.Quality.Kpis, "opened") is { Value: 7, Previous: null, Direction: "none" },
            "Rooms that were never finished are removed after a week, so evenings begun, completion, abandoned and opened rooms have no comparison.");
        Check(InsightsRules.Kpi("finished", "count", 4, 4, true) is { Delta: 0, Direction: "flat", Trend: "neutral" }, "An unchanged figure is flat.");
        Check(InsightsRules.Kpi("abandoned", "count", 3, 1, true) is { Direction: "up", Trend: "bad" } &&
              InsightsRules.Kpi("avgDuration", "minutes", 60, 40, true).Trend == "neutral", "More abandoned evenings is bad news; a longer evening is neither.");
        Check(InsightsRules.Kpi("finished", "count", 0, 4, true) is { Delta: -4, Percent: -100, Direction: "down", Trend: "bad" } &&
              InsightsRules.Kpi("finished", "count", 3, null, true) is { Delta: null, Direction: "none", Trend: "none" } &&
              InsightsRules.Kpi("finished", "count", 3, 4, false) is { Previous: null, Delta: null, Direction: "none" },
            "A fall is down and bad; no previous figure, or an incomplete previous period, gives no direction.");
        Check(week.Limits is { MinGroup: 3, PreviousComplete: true, UnfinishedComplete: true, AssistantComplete: true, AssistantPreviousComplete: true, Truncated: false, RoomsScanned: 11 },
            "The limits say what the figures can be trusted for.");

        var fortnight = InsightsRules.Build(Dataset(), Now, 14);
        Check(fortnight.Limits is { PreviousComplete: true, UnfinishedComplete: false, AssistantPreviousComplete: true } &&
              Kpi(fortnight.Quality.Kpis, "finished") is { Value: 5, Previous: 0, Delta: 5, Percent: null },
            "Beyond a week the unfinished rooms of the period itself are incomplete as well; a change from nothing has no percentage.");
        var quarter = InsightsRules.Build(Dataset(), Now, 90);
        Check(quarter.Limits is { PreviousComplete: false, AssistantComplete: false } && Kpi(quarter.Quality.Kpis, "finished") is { Value: 6, Previous: null, Delta: null, Direction: "none" } &&
              Kpi(quarter.Quality.Kpis, "evenings").Value == 9,
            "Ninety days has no complete previous period, because finished rooms are kept 90 days; the delta is hidden.");
        var month = InsightsRules.Build(Dataset(), Now, 30);
        Check(Kpi(month.Assistmate.Kpis, "users") is { Previous: null, Delta: null } && Kpi(month.Quality.Kpis, "finished").Delta is not null,
            "Assistmate usage is kept 35 days, so thirty days has no comparison for it, while the rooms do.");
        Check(InsightsRules.Build(Dataset() with { Truncated = true }, Now, 7).Limits.Truncated, "A truncated scan is reported.");
        Check(Throws(() => InsightsRules.Build(Dataset(), Now, 5)) && !InsightsRules.IsPeriod(8) && InsightsRules.IsPeriod(14), "Only 7, 14, 30 and 90 days are periods.");
    }

    private static void Quality()
    {
        var quality = InsightsRules.Build(Dataset(), Now, 7).Quality;
        Check(Kpi(quality.Kpis, "finished").Value == 4 && Kpi(quality.Kpis, "realEvenings") is { Value: 4, Previous: 1 }, "Four finished evenings; four reached the North Star evening bar.");
        Check(Kpi(quality.Kpis, "avgPlayers") is { Value: 7.5, Previous: 5 } && Kpi(quality.Kpis, "medianPlayers") is { Value: 7, Previous: 5 },
            "Players per finished evening: mean 7.5 and median 7 over 4, 6, 8 and 12.");
        Check(Kpi(quality.Kpis, "avgDuration") is { Value: 52.5, Previous: 60 } && Kpi(quality.Kpis, "medianDuration") is { Value: 50, Previous: 60 },
            "Durations 60, 40, 80 and 30 minutes give 52.5 and 50.");
        Check(quality.Peak == new InsightPeak(18, At("2026-05-06T18:55")) && Kpi(quality.Kpis, "peakConcurrent") is { Value: 18, Previous: 5, Delta: 13 },
            "Three evenings overlap on Wednesday evening: 4 + 6 + 8 players at 18:55.");
        Check(quality.Rehearsals == 1, "The administrator's own evening is a rehearsal and stays out of every figure.");
        Check(quality.Players.Where(bucket => bucket.Count > 0).ToArray() is [{ From: 1, To: 4, Count: 3 }, { From: 5, To: 12, Count: 3 }] && quality.PlayersHidden == 0,
            "The spread of player counts over all begun evenings merges groups smaller than three into their neighbours.");
        Check(quality.Daily.Select(day => day.Evenings).SequenceEqual([3, 0, 0, 1, 1, 0, 0, 1]) && quality.Daily[0] == new InsightDay("2026-05-06", 3, 3, 18),
            "The daily series has one entry per local day from the start of the period to today.");
        Check(quality.UnknownDuration == 0, "Every finished evening of the dataset has a start moment.");
        var old = Evening("a", "2026-05-08T10:00", 30, 4, "Oud") with { Started = null };
        Check(InsightsRules.Build(Dataset() with { Rooms = [.. Dataset().Rooms, old] }, Now, 7).Quality.UnknownDuration == 1,
            "A finished evening from before the start moment was stored has no duration, and is counted as unknown.");
        Check(InsightsRules.Median([1, 2, 3, 4]) == 2.5 && InsightsRules.Median([5]) == 5 && InsightsRules.Median([]) is null, "Median of an even, single and empty set.");
    }

    private static void Heat()
    {
        var heat = InsightsRules.Build(Dataset(), Now, 7).HeatMap;
        Check(heat.Cells.Length == 7 && heat.Cells.All(day => day.Length == 24), "A heat map is seven weekdays by 24 hours.");
        Check(heat.Cells[2][20] == 3 && heat.Cells[2][19] == 0, "Three evenings on Wednesday at 20:xx local time (18:xx UTC in summer) show.");
        Check(heat.Cells[5][21] is null && heat.Cells[6][12] is null && heat.Cells[2][12] is null && heat.Hidden == 3 && heat.Total == 6,
            "Cells with one or two evenings are hidden, not shown as a number, and counted as hidden.");
    }

    private static void Content()
    {
        var content = InsightsRules.Build(Dataset(), Now, 7).Content;
        Check(content.Titles.Length == 1 && content.Titles[0] == new InsightTitle("Pubquiz", 3, 3) && content.TitlesHidden == 3,
            "Titles group regardless of case and spacing, show only from three evenings and fold the rest into a hidden count.");
        Check(content.AverageQuestions == 10 && content.MedianQuestions == 10 && content.QuestionsKnown == 4, "Question counts come from the four rooms that store them.");
        Check(content.ContentKnown == 4 && content.ContentUnknown == 2, "Rooms from before the content columns count as unknown.");
        Check(content.Languages.Items is [{ Key: "nl", Count: 3 }] && content.Languages.Hidden == 1 && content.Languages.Other == 0 && content.Languages.Known == 4,
            "One evening in English is too few to show.");
        Check(content.Themes.Items is [{ Key: "sunset", Count: 3 }] && content.Themes.Hidden == 1, "Themes are suppressed in the same way.");
        Check(content.AnswerStyles.Items is [{ Key: "classic", Count: 4 }] && content.RevealStyles.Items is [{ Key: "bars", Count: 4 }], "Answer and reveal styles.");
        Check(content.MiniGames.Length == 1 && content.MiniGames[0] is { Evenings: 3, Plays: 4, Participants: 11, Completed: 8, SuccessPercent: 72.7 } && content.MiniGames[0].Id == FirstGame &&
              content.MiniGamesHidden == 1 && content.MiniEvenings == 4,
            "A mini-game used in three evenings shows its plays and success rate; one used once is hidden.");
        Check(content.MiniGames[0].English == MiniGames.Library[0].EnglishName && content.MiniGames[0].Spanish == MiniGames.Library[0].SpanishName, "Mini-games carry their names in each language.");
    }

    private static void Quizmasters()
    {
        var master = InsightsRules.Build(Dataset(), Now, 7);
        var kpis = master.Quizmasters.Kpis;
        Check(Kpi(kpis, "active") is { Value: 3, Previous: 1, Delta: 2 } && Kpi(kpis, "new") is { Value: 1, Previous: 0 } && Kpi(kpis, "returning") is { Value: 2, Previous: 1 },
            "Three quizmasters finished an evening, one of them joined in the period.");
        Check(Kpi(kpis, "perHost") is { Value: 1.3, Previous: 1 }, "Finished evenings per active quizmaster: 4 / 3 = 1.33, shown as 1.3.");
        Check(master.Quizmasters.Inactive == new InsightInactive(7, 2, 1, 1, 1), "Of seven active accounts two have been idle for 14 days or more, one for 30 and 60, and one never did anything.");
        var hosts = master.Quizmasters.Hosts;
        Check(master.Quizmasters.HostsTotal == 3 && hosts.Select(host => host.Name).SequenceEqual(["bravo", "alpha", "charlie"]),
            "Quizmasters with an evening are ordered by evenings, then finished evenings; a lobby that never started does not count.");
        Check(hosts[1] is { Evenings: 2, Finished: 1, Opened: 2, AveragePlayers: 3.5, Quizzes: 3, NewInPeriod: false, AssistantRequests: 7 } && hosts[1].Daily.SequenceEqual([1, 0, 0, 1, 0, 0, 0, 0]) &&
              hosts[0] is { NewInPeriod: true, Quizzes: 0, AveragePlayers: 9, AssistantRequests: 3 } && hosts[2] is { Evenings: 2, Finished: 1, Opened: 2 },
            "The drill-down has evenings per day, quizzes and Assistmate requests, and nothing about players.");

        var assist = master.Assistmate;
        Check(Kpi(assist.Kpis, "users") is { Value: 2, Previous: 2 } && Kpi(assist.Kpis, "adoption") is { Value: 66.7, Previous: 100 },
            "Two of the three quizmasters in reach used Assistmate; before, both of two.");
        Check(Kpi(assist.Kpis, "requests") is { Value: 10, Previous: 5 } && Kpi(assist.Kpis, "cost") is { Value: 3.5, Previous: 1.7 } &&
              Kpi(assist.Kpis, "costPerActive") is { Value: 1.17, Previous: 0.85 },
            "Cost is the sum of the usage rows in cents, per quizmaster reached; the total row is not counted again.");
        Check(assist.Users == 2, "Users of Assistmate in the period.");
    }

    private static void Funnel()
    {
        var snapshot = InsightsRules.Build(FunnelInput(), Now, 30);
        var steps = snapshot.Funnel.Steps;
        Check(steps.Select(step => step.Key).SequenceEqual(["requested", "confirmed", "approved", "quiz", "evening", "finished", "repeat"]), "The funnel has seven steps.");
        Check(steps.Select(step => step.Count).SequenceEqual([7, 5, 4, 3, 3, 2, 1]),
            "Of 7 requests (invitations stay out): 5 confirmed, 4 approved, 3 with a quiz, 3 with an evening, 2 finished and 1 repeated.");
        Check(steps.Skip(1).Select(step => step.FromPrevious).SequenceEqual([71.4, 80, 75, 100, 66.7, 100]),
            "Conversions are relative to the previous step; the repeat step leaves out the quizmaster whose 28 days are not over.");
        Check(steps[6].Overall == 14.3 && steps[0].FromPrevious is null && steps[0].Overall == 100, "Overall conversion is relative to the requests.");
        Check(snapshot.Funnel.Maturing == 1, "One quizmaster has not had 28 days yet to come back.");
        Check(steps[0].Previous == 1 && steps[2].Previous == 1 && steps[3].Previous == 0, "The cohort before it gives each step a previous figure.");
        Check(InsightsRules.Build(FunnelInput(), Now, 90).Funnel.Steps.All(step => step.Previous is null), "Ninety days has no complete previous cohort.");
    }

    private static void Privacy()
    {
        var buckets = new InsightBucket[] { new(1, 2, 2), new(3, 4, 0), new(5, 6, 5), new(7, 8, 1), new(9, 12, 0), new(13, null, 0) };
        var (merged, hidden) = InsightsRules.MergeSmall(buckets);
        Check(hidden == 0 && merged.Sum(bucket => bucket.Count) == 8 && merged.All(bucket => bucket.Count == 0 || bucket.Count >= InsightsRules.MinGroup) &&
              merged.Where(bucket => bucket.Count > 0).Single() is { From: 1, To: 8, Count: 8 }, "Small buckets merge into their closest neighbour until none is below three.");
        var (alone, aloneHidden) = InsightsRules.MergeSmall([new(1, 2, 2), new(3, 4, 0), new(5, null, 0)]);
        Check(aloneHidden == 2 && alone.All(bucket => bucket.Count == 0), "A single group of two cannot be merged and is hidden.");
        var (steady, steadyHidden) = InsightsRules.MergeSmall([new(1, 2, 4), new(3, null, 3)]);
        Check(steadyHidden == 0 && steady.Select(bucket => bucket.Count).SequenceEqual([4, 3]), "Buckets of three or more stay as they are.");

        var split = InsightsRules.Categories(["nl", "nl", "nl", "en", "es", "es", "es", "de"]);
        Check(split.Items is [{ Key: "es", Count: 3 }, { Key: "nl", Count: 3 }] && split.Other == 0 && split.Hidden == 2 && split.Known == 8, "Values below three evenings hide when they would still be too few together.");
        var folded = InsightsRules.Categories(["nl", "nl", "nl", "en", "es", "de", null, ""]);
        Check(folded.Items is [{ Key: "nl", Count: 3 }] && folded.Other == 3 && folded.Hidden == 0 && folded.Known == 6, "Small values fold into 'other' once together they reach three; unknown values are left out.");

        var snapshot = InsightsRules.Build(Dataset(), Now, 7);
        var text = System.Text.Json.JsonSerializer.Serialize(snapshot);
        Check(!text.Contains("Zomerquiz") && !text.Contains("Familie") && !text.Contains("Vandaag") && text.Contains("Pubquiz"), "A title that fewer than three evenings used appears nowhere in the response.");
    }

    private static void Export()
    {
        var csv = InsightsExport.Csv(InsightsRules.Build(Dataset(), Now, 7));
        var lines = csv.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        Check(lines[0] == InsightsExport.Header && lines.Skip(1).All(line => line.Split("\",\"").Length == 6), "Every row has the six columns.");
        Check(csv.Contains("\"quality\",\"finished\",\"count\",\"4\",\"1\",\"3\"") && csv.Contains("\"heatmap\",\"evenings\",\"wed 20:00\",\"3\"") &&
              csv.Contains("\"content\",\"title\",\"Pubquiz\",\"3\"") && csv.Contains("\"assistmate\",\"cost\",\"cents\",\"3.5\",\"1.7\",\"1.8\""),
            "The export holds what the tab shows, with stable English keys.");
        Check(!csv.Contains("Zomerquiz") && !csv.Contains("Familie"), "Suppressed titles are not exported.");

        var tricky = Enumerable.Range(0, 3).Select(index => Evening("a", $"2026-05-0{6 + index}T18:00", 30, 4, "=HYPERLINK(\"x\")")).ToArray();
        var guarded = InsightsExport.Csv(InsightsRules.Build(Input([.. tricky, Evening("a", "2026-05-01T18:00", 30, 4, "Vorige"), Evening("a", "2026-05-02T18:00", 30, 4, "Vorige")]), Now, 7));
        Check(guarded.Contains("\"'=HYPERLINK(\"\"x\"\")\"") && !guarded.Contains("\"=HYPERLINK"), "A title that looks like a formula is neutralised and quotes are doubled.");
        var falling = InsightsExport.Csv(InsightsRules.Build(Input([Evening("a", "2026-05-01T18:00", 30, 4, "Vorige"), Evening("a", "2026-05-02T18:00", 30, 4, "Vorige")]), Now, 7));
        Check(falling.Contains("\"quality\",\"finished\",\"count\",\"0\",\"2\",\"-2\""), "A negative delta stays a number and is not mistaken for a formula.");
    }

    private static void Empty()
    {
        var empty = InsightsRules.Build(Input([]), Now, 7);
        Check(empty.Quality.Kpis.All(kpi => kpi.Value is null or 0) && Kpi(empty.Quality.Kpis, "avgPlayers").Value is null && Kpi(empty.Quality.Kpis, "completion").Value is null,
            "An empty period gives zeros and no averages, never an error.");
        Check(Kpi(empty.Quality.Kpis, "finished") is { Value: 0, Previous: 0, Delta: 0, Direction: "flat" }, "Nothing against nothing is flat.");
        Check(empty.Funnel.Steps.All(step => step.Count == 0 && step.FromPrevious is null && step.Overall is null) && empty.Funnel.Maturing == 0, "The funnel of an empty period is empty.");
        Check(empty.HeatMap.Total == 0 && empty.HeatMap.Hidden == 0 && empty.Content.Titles.Length == 0 && empty.Content.AverageQuestions is null &&
              empty.Quizmasters.Hosts.Length == 0 && empty.Quality.Daily.Length == 8 && empty.Quality.Peak == new InsightPeak(0, null),
            "Every block copes with no data.");
        Check(InsightsExport.Csv(empty).StartsWith(InsightsExport.Header), "An empty period still exports.");
    }

    // 11 rooms: the week up to 13 May 2026 12:00 UTC, the week before it, an evening still going on and one older.
    private static InsightInput Dataset()
    {
        var minis = (string id, int plays, int participants, int completed) => new[] { new InsightMini(id, plays, participants, completed) };
        InsightRoom[] rooms =
        [
            Evening("a", "2026-05-06T18:35", 60, 4, "Pubquiz", 10, "nl", "sunset", minis(FirstGame, 2, 6, 4)),
            Evening("b", "2026-05-06T18:40", 40, 6, "Pubquiz", 12, "nl", "sunset", minis(FirstGame, 1, 3, 3)),
            Evening("c", "2026-05-06T18:55", 80, 8, "pubquiz ", 8, "en", "sunset", minis(FirstGame, 1, 2, 1)),
            Evening("a", "2026-05-09T19:00", null, 3, "Zomerquiz", 10, "nl", "forest", minis(SecondGame, 1, 1, 0), lastActive: "2026-05-09T19:30"),
            Evening("b", "2026-05-10T10:00", 30, 12, "Familie"),
            new("d", false, At("2026-05-11T09:00"), null, null, At("2026-05-11T09:00"), false, "Lobby", 0, false),
            new("adm", true, At("2026-05-12T10:00"), At("2026-05-12T10:00"), At("2026-05-12T11:00"), At("2026-05-12T11:00"), true, "Repetitie", 5, false),
            Evening("c", "2026-05-13T10:00", null, 2, "Vandaag"),
            Evening("a", "2026-05-01T17:00", 60, 5, "Oud"),
            Evening("b", "2026-05-02T18:00", null, 3, "Oud", lastActive: "2026-05-02T19:00"),
            Evening("a", "2026-03-01T10:00", 30, 4, "Ver weg"),
        ];
        InsightAccount[] accounts =
        [
            Account("a", "alpha", "active", "2026-04-01T09:00", "2026-04-02T09:00"), Account("b", "bravo", "active", "2026-05-07T09:00", "2026-05-08T09:00"),
            Account("c", "charlie", "active", "2026-03-10T09:00", "2026-03-11T09:00"), Account("d", "delta", "active", "2026-04-20T09:00", "2026-04-21T09:00"),
            Account("x", "x-ray", "active", "2026-01-10T09:00", "2026-01-11T09:00", requested: false), Account("y", "yankee", "active", "2026-01-10T09:00", "2026-01-11T09:00", requested: false),
            Account("z", "zulu", "active", "2026-01-10T09:00", "2026-01-11T09:00", requested: false),
        ];
        InsightQuiz[] quizzes = [new("a", 3, At("2026-05-01T10:00")), new("x", 2, At("2026-04-20T10:00")), new("z", 1, At("2026-03-01T10:00"))];
        InsightAssistant[] assistant =
        [
            new("20260507", "a", 5, 2000), new("20260508", "b", 3, 1000), new("20260510", "a", 2, 500), new("20260507", "_total", 8, 3500),
            new("20260501", "a", 4, 1500), new("20260502", "c", 1, 200), new("20260502", "_total", 5, 1700),
        ];
        return new(rooms, accounts, quizzes, assistant);
    }

    private static InsightInput FunnelInput()
    {
        InsightAccount[] accounts =
        [
            Account("h1", "h1", "active", "2026-04-14T10:00", "2026-04-15T10:00", "2026-04-14T10:30"),
            Account("h2", "h2", "active", "2026-04-15T10:00", "2026-04-16T10:00", "2026-04-15T10:30"),
            Account("h3", "h3", "requested", "2026-04-16T10:00"),
            Account("h4", "h4", "pending", "2026-04-17T10:00", null, "2026-04-17T11:00"),
            Account("h5", "h5", "active", "2026-04-18T10:00", "2026-04-19T10:00", "2026-04-18T10:30"),
            Account("h6", "h6", "active", "2026-05-05T10:00", "2026-05-05T12:00", "2026-05-05T10:30"),
            Account("h7", "h7", "active", "2026-04-14T10:00", "2026-04-14T10:00", requested: false),
            Account("h8", "h8", "declined", "2026-04-14T10:00", "2026-04-15T10:00"),
            Account("h9", "h9", "active", "2026-03-20T10:00", "2026-03-21T10:00", "2026-03-20T10:30"),
        ];
        InsightRoom[] rooms =
        [
            Evening("h1", "2026-04-20T18:00", 60, 4, "A"), Evening("h1", "2026-05-01T18:00", 60, 4, "A"),
            Evening("h2", "2026-04-25T18:00", null, 3, "B"), Evening("h6", "2026-05-06T18:00", 60, 4, "C"),
        ];
        return new(rooms, accounts, [new("h1", 3, At("2026-04-10T10:00")), new("h2", 1, At("2026-04-10T10:00")), new("h6", 2, At("2026-05-05T10:00"))], []);
    }

    private static InsightInput Input(InsightRoom[] rooms) => new(rooms, [], [], []);

    private static InsightAccount Account(string owner, string name, string state, string created, string? decided = null, string? confirmed = null, bool requested = true) =>
        new(owner, name, name[..1].ToUpperInvariant() + name[1..], state, At(created), decided is null ? null : At(decided), confirmed is null ? null : At(confirmed), requested);

    private static InsightRoom Evening(string owner, string start, int? minutes, int peak, string title, int? questions = null, string? language = null,
        string? theme = null, InsightMini[]? mini = null, string? lastActive = null)
    {
        var started = At(start);
        DateTimeOffset? finished = minutes is { } length ? started.AddMinutes(length) : null;
        return new(owner, false, started.AddMinutes(-5), started, finished, finished ?? (lastActive is null ? started : At(lastActive)), true, title, peak,
            finished is not null && peak >= 3, questions, language, theme, language is null ? null : "classic", language is null ? null : "bars", mini);
    }

    private static InsightKpi Kpi(InsightKpi[] kpis, string key) => kpis.Single(kpi => kpi.Key == key);

    private static DateTimeOffset At(string moment) => DateTimeOffset.Parse(moment + ":00Z", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal);

    private static bool Throws(Action action)
    {
        try { action(); return false; }
        catch (ArgumentOutOfRangeException) { return true; }
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
