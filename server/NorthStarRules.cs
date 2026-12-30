using System.Globalization;

namespace FriendsQuiz;

// The steps of a real evening, each counted once per room. A room reaches a step only through the earlier ones.
[Flags]
internal enum NorthStarStep { None = 0, Created = 1, Joined = 2, Revealed = 4, Finale = 8, Evening = 16 }

// One day of server-side counters. It holds counts only: no room code, player, host or time of day.
internal sealed record NorthStarDay(string Day, int Created, int Joined, int Revealed, int Finale, int Evenings, int[] PlayerCounts)
{
    public static NorthStarDay Empty(string day) => new(day, 0, 0, 0, 0, 0, new int[NorthStarRules.PlayerBuckets]);
}

internal sealed record NorthStarFunnel(int Created, int Joined, int Revealed, int Finale, int Evenings);
internal sealed record NorthStarMedian(double? Value, int Evenings);
internal sealed record NorthStarPoint(string Period, int Evenings);
internal sealed record NorthStarSummary(DateTimeOffset GeneratedUtc, int MinPlayers, int MinReveals, int WindowDays,
    NorthStarFunnel Funnel, NorthStarMedian Players, NorthStarPoint[] Daily, NorthStarPoint[] Weekly, NorthStarPoint[] Monthly);

// The North Star: a real group evening, meaning at least three players, at least five revealed scoring questions and the
// finale reached. Rooms without a quiz are the local test rooms of the development server and never count.
internal static class NorthStarRules
{
    public const int MinPlayers = 3;
    public const int MinReveals = 5;
    public const int WindowDays = 28;
    public const int Weeks = 8;
    public const int Months = 6;
    public const int RetentionDays = 200;
    // Player counts are kept as a small histogram from MinPlayers up; the last bucket holds that many or more.
    public const int PlayerBuckets = 10;

    public static NorthStarStep Reached(bool testRoom, int peakPlayers, int revealedQuestions, bool finished)
    {
        if (testRoom) return NorthStarStep.None;
        var steps = NorthStarStep.Created;
        if (peakPlayers < MinPlayers) return steps;
        steps |= NorthStarStep.Joined;
        if (revealedQuestions < 1) return steps;
        steps |= NorthStarStep.Revealed;
        if (!finished) return steps;
        steps |= NorthStarStep.Finale;
        return revealedQuestions >= MinReveals ? steps | NorthStarStep.Evening : steps;
    }

    public static int Bucket(int players) => Math.Clamp(players, MinPlayers, MinPlayers + PlayerBuckets - 1) - MinPlayers;

    public static string Day(DateTimeOffset moment) => moment.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    // Counters are kept per month partition; this is the oldest month the summary shows.
    public static string FirstMonth(DateTimeOffset now) =>
        new DateTime(now.UtcDateTime.Year, now.UtcDateTime.Month, 1).AddMonths(-(Months - 1)).ToString("yyyy-MM", CultureInfo.InvariantCulture);

    // The middle of the player counts of the evenings, with how many evenings it rests on.
    public static NorthStarMedian Median(IEnumerable<NorthStarDay> days)
    {
        var buckets = new int[PlayerBuckets];
        foreach (var day in days)
            for (var i = 0; i < PlayerBuckets && i < day.PlayerCounts.Length; i++) buckets[i] += day.PlayerCounts[i];
        var total = buckets.Sum();
        if (total == 0) return new(null, 0);
        int At(int rank)
        {
            var seen = 0;
            for (var i = 0; i < PlayerBuckets; i++)
            {
                seen += buckets[i];
                if (seen > rank) return MinPlayers + i;
            }
            return MinPlayers + PlayerBuckets - 1;
        }
        return new(total % 2 == 1 ? At(total / 2) : (At(total / 2 - 1) + At(total / 2)) / 2.0, total);
    }

    public static NorthStarSummary Summarize(IEnumerable<NorthStarDay> rows, DateTimeOffset now)
    {
        var byDay = rows.GroupBy(row => row.Day).ToDictionary(group => group.Key, group => group.First());
        int Evenings(string day) => byDay.TryGetValue(day, out var row) ? row.Evenings : 0;
        var today = now.UtcDateTime.Date;

        var window = Enumerable.Range(0, WindowDays).Select(offset => today.AddDays(offset - (WindowDays - 1))).ToArray();
        var inWindow = window.Select(date => byDay.GetValueOrDefault(Day(date))).OfType<NorthStarDay>().ToArray();
        var funnel = new NorthStarFunnel(inWindow.Sum(row => row.Created), inWindow.Sum(row => row.Joined),
            inWindow.Sum(row => row.Revealed), inWindow.Sum(row => row.Finale), inWindow.Sum(row => row.Evenings));
        var daily = window.Select(date => new NorthStarPoint(Day(date), Evenings(Day(date)))).ToArray();

        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var weekly = Enumerable.Range(0, Weeks).Select(offset => monday.AddDays(7 * (offset - (Weeks - 1)))).Select(start =>
            new NorthStarPoint(Day(start), Enumerable.Range(0, 7).Sum(add => Evenings(Day(start.AddDays(add)))))).ToArray();

        var firstMonth = new DateTime(today.Year, today.Month, 1).AddMonths(-(Months - 1));
        var monthly = Enumerable.Range(0, Months).Select(offset => firstMonth.AddMonths(offset)).Select(month =>
            new NorthStarPoint(month.ToString("yyyy-MM", CultureInfo.InvariantCulture),
                byDay.Where(pair => pair.Key.StartsWith(month.ToString("yyyy-MM", CultureInfo.InvariantCulture), StringComparison.Ordinal))
                    .Sum(pair => pair.Value.Evenings))).ToArray();

        return new(now, MinPlayers, MinReveals, WindowDays, funnel, Median(inWindow), daily, weekly, monthly);
    }
}
