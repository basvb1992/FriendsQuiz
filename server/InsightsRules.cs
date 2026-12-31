using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace FriendsQuiz;

internal sealed record InsightMini(string Id, int Plays, int Participants, int Completed);

// One room as the dashboard sees it: the light columns of the room row, never the players, answers or the saved payload.
internal sealed record InsightRoom(string Owner, bool Administrator, DateTimeOffset Created, DateTimeOffset? Started,
    DateTimeOffset? Finished, DateTimeOffset LastActive, bool Begun, string Title, int Peak, bool Evening,
    int? Questions = null, string? Language = null, string? Theme = null, string? AnswerStyle = null, string? RevealStyle = null,
    InsightMini[]? Mini = null)
{
    // Rooms from before the start moment was stored fall back to the moment they were opened.
    public DateTimeOffset EventTime => Started ?? Created;
}

internal sealed record InsightAccount(string Owner, string Name, string DisplayName, string State, DateTimeOffset Created,
    DateTimeOffset? Decided, DateTimeOffset? EmailConfirmed, bool Requested);

internal sealed record InsightQuiz(string Owner, int Count, DateTimeOffset LastUpdatedUtc);

internal sealed record InsightAssistant(string Day, string Owner, long Requests, long Milli);

internal sealed record InsightInput(InsightRoom[] Rooms, InsightAccount[] Accounts, InsightQuiz[] Quizzes, InsightAssistant[] Assistant,
    bool Truncated = false);

internal sealed record InsightKpi(string Key, string Unit, double? Value, double? Previous, double? Delta, double? Percent,
    string Direction, string Trend);
internal sealed record InsightPeriod(int Days, string From, string To, string PreviousFrom, string PreviousTo, string TimeZone,
    DateTimeOffset StartUtc, DateTimeOffset EndUtc, DateTimeOffset PreviousStartUtc);
internal sealed record InsightLimits(int MinGroup, int RoomsScanned, bool Truncated, bool PreviousComplete, bool UnfinishedComplete,
    bool AssistantComplete, bool AssistantPreviousComplete, int OpenRoomDays, int FinishedRoomDays, int AssistantDays);
internal sealed record InsightFunnelStep(string Key, int Count, int? Previous, double? FromPrevious, double? Overall);
internal sealed record InsightFunnel(InsightFunnelStep[] Steps, int Maturing);
internal sealed record InsightDay(string Date, int Evenings, int Finished, int Players);
internal sealed record InsightBucket(int From, int? To, int Count);
internal sealed record InsightPeak(int Players, DateTimeOffset? AtUtc);
internal sealed record InsightQuality(InsightKpi[] Kpis, InsightBucket[] Players, int PlayersHidden, InsightDay[] Daily, InsightPeak Peak,
    int Rehearsals, int UnknownDuration);
internal sealed record InsightHeat(int?[][] Cells, int Total, int Hidden);
internal sealed record InsightCount(string Key, int Count);
internal sealed record InsightBreakdown(InsightCount[] Items, int Other, int Hidden, int Known);
internal sealed record InsightTitle(string Title, int Evenings, int Finished);
internal sealed record InsightMiniGame(string Id, string Dutch, string English, string Spanish, int Evenings, int Plays, int Participants,
    int Completed, double? SuccessPercent);
internal sealed record InsightContent(InsightTitle[] Titles, int TitlesHidden, double? AverageQuestions, double? MedianQuestions,
    int QuestionsKnown, InsightBreakdown AnswerStyles, InsightBreakdown RevealStyles, InsightBreakdown Themes, InsightBreakdown Languages,
    InsightMiniGame[] MiniGames, int MiniGamesHidden, int MiniEvenings, int ContentKnown, int ContentUnknown);
internal sealed record InsightHost(string Name, string DisplayName, string State, int Evenings, int Finished, int Opened,
    double? AveragePlayers, int Quizzes, DateTimeOffset? LastActiveUtc, bool NewInPeriod, long AssistantRequests, int[] Daily);
internal sealed record InsightInactive(int Active, int Days14, int Days30, int Days60, int Never);
internal sealed record InsightQuizmasters(InsightKpi[] Kpis, InsightInactive Inactive, InsightHost[] Hosts, int HostsTotal);
internal sealed record InsightAssistmate(InsightKpi[] Kpis, int Users);
internal sealed record InsightsSnapshot(DateTimeOffset GeneratedUtc, InsightPeriod Period, InsightLimits Limits, InsightFunnel Funnel,
    InsightQuality Quality, InsightHeat HeatMap, InsightContent Content, InsightQuizmasters Quizmasters, InsightAssistmate Assistmate);

// Europe/Amsterdam without the time zone database, so every machine, test and daylight saving boundary gives the same answer:
// summer time runs from 01:00 UTC on the last Sunday of March to 01:00 UTC on the last Sunday of October.
internal static class AmsterdamTime
{
    public static TimeSpan Offset(DateTimeOffset utc)
    {
        var moment = utc.UtcDateTime;
        return moment >= Transition(moment.Year, 3) && moment < Transition(moment.Year, 10) ? TimeSpan.FromHours(2) : TimeSpan.FromHours(1);
    }

    public static DateTime Local(DateTimeOffset utc) => utc.UtcDateTime + Offset(utc);

    public static DateOnly Day(DateTimeOffset utc) => DateOnly.FromDateTime(Local(utc));

    // Monday is 0, because weeks start on Monday here.
    public static int Weekday(DateTimeOffset utc) => ((int)Local(utc).DayOfWeek + 6) % 7;

    private static DateTime Transition(int year, int month)
    {
        var last = new DateTime(year, month, 31, 1, 0, 0, DateTimeKind.Utc);
        return last.AddDays(-(int)last.DayOfWeek);
    }
}

// The rule maths of the Insights tab. Everything is a pure function of the rooms, accounts, quiz counts and Assistmate usage it is
// given, so a fixed dataset reproduces every figure. Privacy: no figure holds a player name, answer or other personal data, and a
// breakdown that covers fewer than MinGroup evenings is merged into its neighbour, folded into "other" or hidden.
internal static partial class InsightsRules
{
    // The smallest group a breakdown may show: a bucket, heat map cell, title, style, theme, language or mini-game that covers fewer
    // evenings is suppressed. Totals and the quizmaster account counts stay exact.
    public const int MinGroup = 3;
    public const int OpenRoomDays = 7;
    public const int FinishedRoomDays = 90;
    public const int AssistantDays = 35;
    public const int RepeatDays = 28;
    public const int MaxHosts = 25;
    public const int MaxTitles = 10;
    public static readonly int[] Periods = [7, 14, 30, 90];
    public static readonly TimeSpan AbandonedAfter = TimeSpan.FromHours(6);
    // An evening that seems to last longer was probably never closed, so it counts for no duration.
    public static readonly TimeSpan MaxEvening = TimeSpan.FromHours(12);
    private static readonly int[] PlayerBounds = [1, 3, 5, 7, 9, 13];
    private static readonly string[] FunnelKeys = ["requested", "confirmed", "approved", "quiz", "evening", "finished", "repeat"];

    public static bool IsPeriod(int days) => Array.IndexOf(Periods, days) >= 0;

    // The most recent N x 24 hours, compared with the N x 24 hours before them, so both periods are equally long and today counts.
    // Evenings are placed on Europe/Amsterdam days and hours only afterwards, which is where daylight saving matters.
    public sealed record Window(DateOnly First, DateOnly Last, DateTimeOffset Start, DateTimeOffset End, DateTimeOffset PreviousStart, int Days)
    {
        public int DayCount => Last.DayNumber - First.DayNumber + 1;
        public bool In(DateTimeOffset moment) => moment >= Start && moment <= End;
        public bool InPrevious(DateTimeOffset moment) => moment >= PreviousStart && moment < Start;

        public static Window Of(DateTimeOffset now, int days) =>
            new(AmsterdamTime.Day(now.AddDays(-days)), AmsterdamTime.Day(now), now.AddDays(-days), now, now.AddDays(-2 * days), days);
    }

    public static InsightsSnapshot Build(InsightInput input, DateTimeOffset now, int days)
    {
        if (!IsPeriod(days)) throw new ArgumentOutOfRangeException(nameof(days), days, "Choose 7, 14, 30 or 90 days.");
        var window = Window.Of(now, days);
        // Unfinished rooms vanish after a week and finished ones after 90 days, so the period before a long one is incomplete.
        var previousComplete = 2 * days <= FinishedRoomDays;
        var assistantComplete = days <= AssistantDays;
        var assistantPreviousComplete = 2 * days <= AssistantDays;

        var real = input.Rooms.Where(room => !room.Administrator).ToArray();
        var current = real.Where(room => window.In(room.EventTime)).ToArray();
        var previous = real.Where(room => window.InPrevious(room.EventTime)).ToArray();
        var present = Measure(current, now);
        var before = Measure(previous, now);

        var known = input.Accounts.GroupBy(account => account.Owner).ToDictionary(group => group.Key, group => group.First());
        // Assistmate usage is stored per UTC day, so its periods are whole UTC days that end today.
        var utcToday = DateOnly.FromDateTime(now.UtcDateTime);
        var usageFirst = utcToday.AddDays(1 - days);
        var usagePreviousFirst = utcToday.AddDays(1 - 2 * days);
        var assistant = input.Assistant.Where(row => !row.Owner.StartsWith('_'))
            .Select(row => (Row: row, Day: DateOnly.ParseExact(row.Day, "yyyyMMdd", CultureInfo.InvariantCulture))).ToArray();
        var assistantNow = assistant.Where(item => item.Day >= usageFirst && item.Day <= utcToday).ToArray();
        var assistantBefore = assistant.Where(item => item.Day >= usagePreviousFirst && item.Day < usageFirst).ToArray();
        var usersNow = assistantNow.Where(item => item.Row.Requests > 0).Select(item => item.Row.Owner).ToHashSet();
        var usersBefore = assistantBefore.Where(item => item.Row.Requests > 0).Select(item => item.Row.Owner).ToHashSet();

        var newNow = NewHosts(present.Hosts, known, window.Start, window.End);
        var newBefore = NewHosts(before.Hosts, known, window.PreviousStart, window.Start);
        var daily = Daily(current, window);
        var (players, playersHidden) = MergeSmall(PlayerBuckets(current.Where(room => room.Begun && room.Peak > 0).Select(room => room.Peak)));

        // Rooms that were never finished are removed a week after their last use, so what the previous period held of them is gone:
        // only figures over finished evenings are compared with it.
        var quality = new InsightQuality(
        [
            Kpi("opened", "count", present.Opened, null, false),
            Kpi("evenings", "count", present.Evenings, null, false),
            Kpi("finished", "count", present.Finished, before.Finished, previousComplete),
            Kpi("completion", "percent", Rate(present.Finished, present.Evenings), null, false),
            Kpi("abandoned", "count", present.Abandoned, null, false),
            Kpi("realEvenings", "count", present.Real, before.Real, previousComplete),
            Kpi("avgPlayers", "players", Average(present.Players), Average(before.Players), previousComplete),
            Kpi("medianPlayers", "players", Median(present.Players), Median(before.Players), previousComplete),
            Kpi("avgDuration", "minutes", Average(present.Durations), Average(before.Durations), previousComplete),
            Kpi("medianDuration", "minutes", Median(present.Durations), Median(before.Durations), previousComplete),
            Kpi("peakConcurrent", "players", present.PeakPlayers, before.PeakPlayers, previousComplete),
        ], players, playersHidden, daily, new(present.PeakPlayers, present.PeakAt), input.Rooms.Count(room => room.Administrator && window.In(room.EventTime)),
        current.Count(room => room.Begun && room.Finished is not null && Duration(room) is null));

        var reachNow = present.Hosts.Union(usersNow).Count();
        var reachBefore = before.Hosts.Union(usersBefore).Count();
        var centsNow = assistantNow.Sum(item => item.Row.Milli) / 1000d;
        var centsBefore = assistantBefore.Sum(item => item.Row.Milli) / 1000d;
        var assistmate = new InsightAssistmate(
        [
            Kpi("users", "count", usersNow.Count, usersBefore.Count, assistantPreviousComplete),
            Kpi("adoption", "percent", Rate(usersNow.Count, reachNow), Rate(usersBefore.Count, reachBefore), assistantPreviousComplete),
            Kpi("requests", "count", assistantNow.Sum(item => item.Row.Requests), assistantBefore.Sum(item => item.Row.Requests), assistantPreviousComplete),
            Kpi("cost", "cents", Round(centsNow, 2), Round(centsBefore, 2), assistantPreviousComplete),
            Kpi("costPerActive", "cents", reachNow == 0 ? null : Round(centsNow / reachNow, 2),
                reachBefore == 0 ? null : Round(centsBefore / reachBefore, 2), assistantPreviousComplete),
        ], usersNow.Count);

        var quizmasters = new InsightQuizmasters(
        [
            Kpi("active", "count", present.Hosts.Count, before.Hosts.Count, previousComplete),
            Kpi("new", "count", newNow, newBefore, previousComplete),
            Kpi("returning", "count", present.Hosts.Count - newNow, before.Hosts.Count - newBefore, previousComplete),
            Kpi("perHost", "players", present.Hosts.Count == 0 ? null : Round((double)present.Finished / present.Hosts.Count, 1),
                before.Hosts.Count == 0 ? null : Round((double)before.Finished / before.Hosts.Count, 1), previousComplete),
        ], Inactive(input, now), HostRows(real, current, input, known, assistantNow, window, out var hostsTotal), hostsTotal);

        return new(now, new(days, Date(window.First), Date(window.Last), Date(AmsterdamTime.Day(window.PreviousStart)), Date(window.First), "Europe/Amsterdam",
                window.Start, window.End, window.PreviousStart),
            new(MinGroup, input.Rooms.Length, input.Truncated, previousComplete, days <= OpenRoomDays, assistantComplete, assistantPreviousComplete,
                OpenRoomDays, FinishedRoomDays, AssistantDays),
            Funnel(input, window, now, previousComplete), quality, HeatMap(current), Content(current), quizmasters, assistmate);
    }

    // Players, durations, peak and quizmasters are measured over finished evenings, because those are kept long enough to compare.
    private sealed record Figures(int Opened, int Evenings, int Finished, int Abandoned, int Real, double[] Players, double[] Durations,
        int PeakPlayers, DateTimeOffset? PeakAt, HashSet<string> Hosts);

    private static Figures Measure(InsightRoom[] rooms, DateTimeOffset now)
    {
        var begun = rooms.Where(room => room.Begun).ToArray();
        var done = begun.Where(room => room.Finished is not null).ToArray();
        var (peak, at) = Concurrent(done);
        return new(rooms.Length, begun.Length, done.Length,
            begun.Count(room => room.Finished is null && now - room.LastActive > AbandonedAfter), rooms.Count(room => room.Evening),
            [.. done.Where(room => room.Peak > 0).Select(room => (double)room.Peak)],
            [.. done.Select(Duration).Where(minutes => minutes is not null).Select(minutes => minutes!.Value)],
            peak, at, done.Select(room => room.Owner).Where(owner => owner.Length > 0).ToHashSet());
    }

    private static double? Duration(InsightRoom room)
    {
        if (room.Started is not { } started || room.Finished is not { } finished) return null;
        var length = finished - started;
        return length > TimeSpan.Zero && length <= MaxEvening ? Round(length.TotalMinutes, 1) : null;
    }

    // The most players that can have been playing at once, taking each evening's own peak as present from its start to its end.
    private static (int Players, DateTimeOffset? At) Concurrent(IEnumerable<InsightRoom> evenings)
    {
        var moments = new List<(DateTimeOffset At, int Delta)>();
        foreach (var room in evenings.Where(room => room.Peak > 0))
        {
            var start = room.EventTime;
            var end = room.Finished ?? room.LastActive;
            if (end > start + MaxEvening) end = start + MaxEvening;
            if (end <= start) end = start.AddMinutes(1);
            moments.Add((start, room.Peak));
            moments.Add((end, -room.Peak));
        }
        int running = 0, best = 0;
        DateTimeOffset? at = null;
        foreach (var moment in moments.OrderBy(item => item.At).ThenBy(item => item.Delta))
        {
            running += moment.Delta;
            if (running <= best) continue;
            best = running;
            at = moment.At;
        }
        return (best, at);
    }

    private static InsightDay[] Daily(InsightRoom[] current, Window window)
    {
        var byDay = current.Where(room => room.Begun).ToLookup(room => AmsterdamTime.Day(room.EventTime));
        return [.. Enumerable.Range(0, window.DayCount).Select(offset =>
        {
            var day = window.First.AddDays(offset);
            var rooms = byDay[day].ToArray();
            return new InsightDay(Date(day), rooms.Length, rooms.Count(room => room.Finished is not null), rooms.Sum(room => room.Peak));
        })];
    }

    private static InsightHeat HeatMap(InsightRoom[] current)
    {
        var counts = new int[7, 24];
        foreach (var room in current.Where(room => room.Begun))
        {
            var local = AmsterdamTime.Local(room.EventTime);
            counts[AmsterdamTime.Weekday(room.EventTime), local.Hour]++;
        }
        var hidden = 0;
        var cells = new int?[7][];
        for (var day = 0; day < 7; day++)
        {
            cells[day] = new int?[24];
            for (var hour = 0; hour < 24; hour++)
            {
                var count = counts[day, hour];
                if (count is > 0 and < MinGroup) hidden += count;
                else cells[day][hour] = count;
            }
        }
        return new(cells, current.Count(room => room.Begun), hidden);
    }

    private static InsightContent Content(InsightRoom[] current)
    {
        var evenings = current.Where(room => room.Begun).ToArray();
        var titles = evenings.Select(room => (Title: Tidy(room.Title), Room: room)).Where(item => item.Title.Length > 0)
            .GroupBy(item => item.Title.ToLowerInvariant()).Select(group => new InsightTitle(
                group.GroupBy(item => item.Title).OrderByDescending(spelling => spelling.Count()).ThenBy(spelling => spelling.Key, StringComparer.Ordinal).First().Key,
                group.Count(), group.Count(item => item.Room.Finished is not null))).ToArray();
        var shownTitles = titles.Where(title => title.Evenings >= MinGroup).OrderByDescending(title => title.Evenings)
            .ThenBy(title => title.Title, StringComparer.Ordinal).Take(MaxTitles).ToArray();
        var questions = evenings.Where(room => room.Questions is > 0).Select(room => (double)room.Questions!.Value).ToArray();
        var knownContent = evenings.Where(room => room.Language is not null).ToArray();

        var games = knownContent.SelectMany(room => room.Mini ?? [], (room, mini) => mini).GroupBy(mini => mini.Id).ToArray();
        var gameEvenings = knownContent.SelectMany(room => (room.Mini ?? []).Select(mini => (room, mini.Id)))
            .GroupBy(item => item.Id).ToDictionary(group => group.Key, group => group.Select(item => item.room).Distinct().Count());
        var allGames = games.Select(group =>
        {
            var definition = MiniGames.Library.FirstOrDefault(game => game.Id == group.Key);
            var participants = group.Sum(mini => mini.Participants);
            var completed = group.Sum(mini => mini.Completed);
            return new InsightMiniGame(group.Key, definition?.Name ?? group.Key, definition?.EnglishName ?? group.Key,
                definition?.SpanishName ?? group.Key, gameEvenings[group.Key], group.Sum(mini => mini.Plays), participants, completed,
                participants == 0 ? null : Round(100d * completed / participants, 1));
        }).ToArray();

        return new(shownTitles, titles.Where(title => title.Evenings < MinGroup).Sum(title => title.Evenings),
            questions.Length == 0 ? null : Round(questions.Average(), 1), Median(questions), questions.Length,
            Categories(knownContent.Select(room => room.AnswerStyle)), Categories(knownContent.Select(room => room.RevealStyle)),
            Categories(knownContent.Select(room => room.Theme)), Categories(knownContent.Select(room => room.Language)),
            [.. allGames.Where(game => game.Evenings >= MinGroup).OrderByDescending(game => game.Evenings).ThenBy(game => game.Id, StringComparer.Ordinal)],
            allGames.Count(game => game.Evenings < MinGroup), knownContent.Count(room => room.Mini is { Length: > 0 }),
            knownContent.Length, evenings.Length - knownContent.Length);
    }

    private static string Tidy(string? title) => Whitespace().Replace(title ?? "", " ").Trim();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();

    // Counts per value; a value that covers fewer than MinGroup evenings is folded into "other", and when that is still too small hidden.
    public static InsightBreakdown Categories(IEnumerable<string?> values)
    {
        var counts = values.Where(value => !string.IsNullOrEmpty(value)).GroupBy(value => value!).Select(group => (Key: group.Key, Count: group.Count())).ToArray();
        var shown = counts.Where(item => item.Count >= MinGroup).OrderByDescending(item => item.Count).ThenBy(item => item.Key, StringComparer.Ordinal)
            .Select(item => new InsightCount(item.Key, item.Count)).ToArray();
        var rest = counts.Where(item => item.Count < MinGroup).Sum(item => item.Count);
        return rest >= MinGroup ? new(shown, rest, 0, counts.Sum(item => item.Count)) : new(shown, 0, rest, counts.Sum(item => item.Count));
    }

    private static InsightBucket[] PlayerBuckets(IEnumerable<int> peaks)
    {
        var counts = new int[PlayerBounds.Length];
        foreach (var peak in peaks) counts[Math.Max(0, Array.FindLastIndex(PlayerBounds, bound => peak >= bound))]++;
        return [.. PlayerBounds.Select((bound, index) => new InsightBucket(bound, index == PlayerBounds.Length - 1 ? null : PlayerBounds[index + 1] - 1, counts[index]))];
    }

    // Merges every non-empty bucket below MinGroup into its closest non-empty neighbour; a lone group that stays too small is hidden.
    public static (InsightBucket[] Buckets, int Hidden) MergeSmall(InsightBucket[] buckets)
    {
        var items = buckets.ToList();
        while (true)
        {
            var smallest = -1;
            for (var index = 0; index < items.Count; index++)
                if (items[index].Count is > 0 and < MinGroup && (smallest < 0 || items[index].Count < items[smallest].Count)) smallest = index;
            if (smallest < 0) return ([.. items], 0);
            var left = LastFilled(items, smallest - 1);
            var right = FirstFilled(items, smallest + 1);
            if (left < 0 && right < 0) return ([.. items.Select(bucket => bucket with { Count = 0 })], items[smallest].Count);
            var target = left < 0 ? right : right < 0 ? left : items[right].Count < items[left].Count ? right : left;
            var (low, high) = (Math.Min(smallest, target), Math.Max(smallest, target));
            var merged = new InsightBucket(items[low].From, items[high].To, items.Skip(low).Take(high - low + 1).Sum(bucket => bucket.Count));
            items.RemoveRange(low, high - low + 1);
            items.Insert(low, merged);
        }
    }

    private static int LastFilled(List<InsightBucket> items, int from)
    {
        for (var index = from; index >= 0; index--) if (items[index].Count > 0) return index;
        return -1;
    }

    private static int FirstFilled(List<InsightBucket> items, int from)
    {
        for (var index = from; index < items.Count; index++) if (items[index].Count > 0) return index;
        return -1;
    }

    // The quizmaster funnel counts accounts that asked for access in the period, so invitations from the administrator stay out.
    private static InsightFunnel Funnel(InsightInput input, Window window, DateTimeOffset now, bool previousComplete)
    {
        var rooms = input.Rooms.Where(room => !room.Administrator && room.Begun).ToLookup(room => room.Owner);
        var quizzes = input.Quizzes.GroupBy(count => count.Owner).ToDictionary(group => group.Key, group => group.Sum(count => count.Count));
        var requests = input.Accounts.Where(account => account.Requested).ToArray();
        var (counts, maturing) = Reach(requests.Where(account => window.In(account.Created)), rooms, quizzes, now);
        int[]? older = previousComplete
            ? Reach(requests.Where(account => window.InPrevious(account.Created)), rooms, quizzes, now).Counts
            : null;
        var steps = new InsightFunnelStep[FunnelKeys.Length];
        for (var index = 0; index < steps.Length; index++)
        {
            var count = counts[index];
            // The repeat step only counts accounts whose 28 days are over, or that already came back.
            var basis = index == 0 ? 0 : index == steps.Length - 1 ? counts[index - 1] - maturing : counts[index - 1];
            steps[index] = new(FunnelKeys[index], count, older?[index], index == 0 || basis <= 0 ? null : Round(100d * count / basis, 1),
                counts[0] == 0 ? null : Round(100d * count / counts[0], 1));
        }
        return new(steps, maturing);
    }

    private static (int[] Counts, int Maturing) Reach(IEnumerable<InsightAccount> cohort, ILookup<string, InsightRoom> rooms,
        Dictionary<string, int> quizzes, DateTimeOffset now)
    {
        var counts = new int[FunnelKeys.Length];
        var maturing = 0;
        foreach (var account in cohort)
        {
            var evenings = rooms[account.Owner].OrderBy(room => room.EventTime).ToArray();
            var approved = account.Decided is not null && account.State != "declined";
            var returned = evenings.Length >= 2 && evenings[1].EventTime - evenings[0].EventTime <= TimeSpan.FromDays(RepeatDays);
            var reached = new[]
            {
                true, account.EmailConfirmed is not null || approved, approved,
                quizzes.GetValueOrDefault(account.Owner) > 0 || evenings.Length > 0, evenings.Length > 0,
                evenings.Any(room => room.Finished is not null), returned,
            };
            var step = 0;
            while (step < reached.Length && reached[step]) counts[step++]++;
            if (step == reached.Length - 1 && now - evenings[0].EventTime < TimeSpan.FromDays(RepeatDays)) maturing++;
        }
        return (counts, maturing);
    }

    private static int NewHosts(HashSet<string> hosts, Dictionary<string, InsightAccount> known, DateTimeOffset start, DateTimeOffset end) =>
        hosts.Count(owner => known.TryGetValue(owner, out var account) && (account.Decided ?? account.Created) is var joined && joined >= start && joined < end);

    private static InsightInactive Inactive(InsightInput input, DateTimeOffset now)
    {
        var rooms = input.Rooms.Where(room => !room.Administrator).GroupBy(room => room.Owner).ToDictionary(group => group.Key, group => group.Max(room => room.LastActive));
        var quizzes = input.Quizzes.GroupBy(count => count.Owner).ToDictionary(group => group.Key, group => group.Max(count => count.LastUpdatedUtc));
        var active = input.Accounts.Where(account => account.State == "active").ToArray();
        DateTimeOffset? Last(string owner)
        {
            var moments = new List<DateTimeOffset>();
            if (rooms.TryGetValue(owner, out var room)) moments.Add(room);
            if (quizzes.TryGetValue(owner, out var quiz)) moments.Add(quiz);
            return moments.Count == 0 ? null : moments.Max();
        }
        var idle = active.Select(account => Last(account.Owner)).ToArray();
        return new(active.Length, idle.Count(last => last is { } moment && now - moment >= TimeSpan.FromDays(14)),
            idle.Count(last => last is { } moment && now - moment >= TimeSpan.FromDays(30)),
            idle.Count(last => last is { } moment && now - moment >= TimeSpan.FromDays(60)), idle.Count(last => last is null));
    }

    private static InsightHost[] HostRows(InsightRoom[] real, InsightRoom[] current, InsightInput input, Dictionary<string, InsightAccount> known,
        (InsightAssistant Row, DateOnly Day)[] assistant, Window window, out int total)
    {
        var quizzes = input.Quizzes.GroupBy(count => count.Owner).ToDictionary(group => group.Key, group => (Count: group.Sum(count => count.Count), Last: group.Max(count => count.LastUpdatedUtc)));
        var lastRoom = real.GroupBy(room => room.Owner).ToDictionary(group => group.Key, group => group.Max(room => room.LastActive));
        var groups = current.Where(room => known.ContainsKey(room.Owner)).GroupBy(room => room.Owner).Where(group => group.Any(room => room.Begun)).ToArray();
        total = groups.Length;
        return [.. groups.Select(group =>
        {
            var account = known[group.Key];
            var begun = group.Where(room => room.Begun).ToArray();
            var peaks = begun.Where(room => room.Peak > 0).Select(room => (double)room.Peak).ToArray();
            var moments = new List<DateTimeOffset>();
            if (lastRoom.TryGetValue(group.Key, out var room)) moments.Add(room);
            if (quizzes.TryGetValue(group.Key, out var saved)) moments.Add(saved.Last);
            var days = new int[window.DayCount];
            foreach (var evening in begun) days[AmsterdamTime.Day(evening.EventTime).DayNumber - window.First.DayNumber]++;
            var joined = account.Decided ?? account.Created;
            return new InsightHost(account.Name, account.DisplayName, account.State, begun.Length, begun.Count(room => room.Finished is not null),
                group.Count(), Average(peaks), quizzes.TryGetValue(group.Key, out var count) ? count.Count : 0,
                moments.Count == 0 ? null : moments.Max(), window.In(joined),
                assistant.Where(item => item.Row.Owner == group.Key).Sum(item => item.Row.Requests), days);
        }).OrderByDescending(host => host.Evenings).ThenByDescending(host => host.Finished).ThenBy(host => host.Name, StringComparer.Ordinal).Take(MaxHosts)];
    }

    public static InsightKpi Kpi(string key, string unit, double? value, double? previous, bool comparable)
    {
        var delta = comparable && value is { } now && previous is { } before ? Round(now - before, unit == "cents" ? 2 : 1) : (double?)null;
        var direction = delta is not { } change ? "none" : Math.Abs(change) < (unit == "cents" ? 0.005 : 0.05) ? "flat" : change > 0 ? "up" : "down";
        var percent = delta is { } difference && previous is { } basis && basis != 0 && unit != "percent" ? Round(100 * difference / basis, 1) : (double?)null;
        return new(key, unit, value, comparable ? previous : null, delta, percent, direction, Trend(key, direction));
    }

    // Whether a rise is good news depends on the figure: more abandoned evenings is bad, a longer evening is neither.
    private static string Trend(string key, string direction)
    {
        if (direction == "none") return "none";
        if (direction == "flat") return "neutral";
        var better = key switch
        {
            "abandoned" => "down",
            "avgDuration" or "medianDuration" or "cost" or "costPerActive" or "opened" or "perHost" => "neutral",
            _ => "up",
        };
        return better == "neutral" ? "neutral" : better == direction ? "good" : "bad";
    }

    private static double? Rate(int part, int whole) => whole == 0 ? null : Round(100d * part / whole, 1);

    private static double? Average(double[] values) => values.Length == 0 ? null : Round(values.Average(), 1);

    public static double? Median(double[] values)
    {
        if (values.Length == 0) return null;
        var sorted = values.Order().ToArray();
        var middle = sorted.Length / 2;
        return Round(sorted.Length % 2 == 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2, 1);
    }

    private static double Round(double value, int digits) => Math.Round(value, digits, MidpointRounding.AwayFromZero);

    private static string Date(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}

// The displayed figures as a CSV file: one row per figure, with stable English keys so the file does not depend on the language of the page.
internal static class InsightsExport
{
    public const string Header = "block,metric,detail,value,previous,delta";

    public static string Csv(InsightsSnapshot snapshot)
    {
        var text = new StringBuilder(Header).Append("\r\n");
        void Row(string block, string metric, string detail, object? value, object? previous = null, object? delta = null) =>
            text.Append(Cell(block)).Append(',').Append(Cell(metric)).Append(',').Append(Cell(detail)).Append(',').Append(Cell(value)).Append(',')
                .Append(Cell(previous)).Append(',').Append(Cell(delta)).Append("\r\n");
        void Kpis(string block, InsightKpi[] kpis)
        {
            foreach (var kpi in kpis) Row(block, kpi.Key, kpi.Unit, kpi.Value, kpi.Previous, kpi.Delta);
        }
        void Breakdown(string metric, InsightBreakdown breakdown)
        {
            foreach (var item in breakdown.Items) Row("content", metric, item.Key, item.Count);
            if (breakdown.Other > 0) Row("content", metric, "other", breakdown.Other);
            if (breakdown.Hidden > 0) Row("content", metric, "hidden", breakdown.Hidden);
        }

        var period = snapshot.Period;
        Row("period", "days", $"{period.From}..{period.To}", period.Days);
        Row("period", "previous", $"{period.PreviousFrom}..{period.PreviousTo}", null);
        Row("period", "min_group", "evenings", snapshot.Limits.MinGroup);
        Kpis("quality", snapshot.Quality.Kpis);
        foreach (var step in snapshot.Funnel.Steps)
        {
            Row("funnel", step.Key, "accounts", step.Count, step.Previous, step.Previous is { } before ? step.Count - before : null);
            Row("funnel", step.Key, "percent_of_previous_step", step.FromPrevious);
            Row("funnel", step.Key, "percent_of_requests", step.Overall);
        }
        foreach (var day in snapshot.Quality.Daily)
        {
            Row("daily", "evenings", day.Date, day.Evenings);
            Row("daily", "finished", day.Date, day.Finished);
        }
        foreach (var bucket in snapshot.Quality.Players) Row("players", "evenings", bucket.To is { } to ? $"{bucket.From}-{to}" : $"{bucket.From}+", bucket.Count);
        if (snapshot.Quality.PlayersHidden > 0) Row("players", "evenings", "hidden", snapshot.Quality.PlayersHidden);
        string[] weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
        for (var day = 0; day < snapshot.HeatMap.Cells.Length; day++)
            for (var hour = 0; hour < snapshot.HeatMap.Cells[day].Length; hour++)
                if (snapshot.HeatMap.Cells[day][hour] is { } count && count > 0) Row("heatmap", "evenings", $"{weekdays[day]} {hour:00}:00", count);
        if (snapshot.HeatMap.Hidden > 0) Row("heatmap", "evenings", "hidden", snapshot.HeatMap.Hidden);
        var content = snapshot.Content;
        foreach (var title in content.Titles)
        {
            Row("content", "title", title.Title, title.Evenings);
            Row("content", "title_finished", title.Title, title.Finished);
        }
        if (content.TitlesHidden > 0) Row("content", "title", "hidden", content.TitlesHidden);
        Row("content", "questions_average", "questions", content.AverageQuestions);
        Row("content", "questions_median", "questions", content.MedianQuestions);
        Breakdown("answer_style", content.AnswerStyles);
        Breakdown("reveal_style", content.RevealStyles);
        Breakdown("theme", content.Themes);
        Breakdown("language", content.Languages);
        foreach (var game in content.MiniGames)
        {
            Row("content", "minigame", game.Id, game.Evenings);
            Row("content", "minigame_plays", game.Id, game.Plays);
            Row("content", "minigame_success_percent", game.Id, game.SuccessPercent);
        }
        Row("content", "minigame_evenings", "of_known_content", content.MiniEvenings);
        Row("content", "known_content", "evenings", content.ContentKnown);
        Row("content", "unknown_content", "evenings", content.ContentUnknown);
        Kpis("quizmasters", snapshot.Quizmasters.Kpis);
        var inactive = snapshot.Quizmasters.Inactive;
        Row("quizmasters", "inactive", "14_days", inactive.Days14);
        Row("quizmasters", "inactive", "30_days", inactive.Days30);
        Row("quizmasters", "inactive", "60_days", inactive.Days60);
        Row("quizmasters", "inactive", "never", inactive.Never);
        Row("quizmasters", "inactive", "active_accounts", inactive.Active);
        foreach (var host in snapshot.Quizmasters.Hosts)
        {
            Row("host", host.Name, "evenings", host.Evenings);
            Row("host", host.Name, "finished", host.Finished);
            Row("host", host.Name, "average_players", host.AveragePlayers);
        }
        Kpis("assistmate", snapshot.Assistmate.Kpis);
        return text.ToString();
    }

    private static string Cell(object? value)
    {
        switch (value)
        {
            case null: return "\"\"";
            case double number: return $"\"{number.ToString("0.##", CultureInfo.InvariantCulture)}\"";
            case IFormattable formattable when value is not string: return $"\"{formattable.ToString(null, CultureInfo.InvariantCulture)}\"";
        }
        var text = value.ToString() ?? "";
        // A title or name that starts with a formula character must not run as one in a spreadsheet.
        return $"\"{(text.Length > 0 && text[0] is '=' or '+' or '-' or '@' ? "'" : "")}{text.Replace("\"", "\"\"")}\"";
    }
}
