using System.Globalization;
using System.Text;

namespace FriendsQuiz;

// The anonymous feedback after an evening: what may be stored, how often a room may send it and how it is summarized for the admin console.
// Nothing here knows a room code, a player, a host, an address or a device; a row holds only the answers, the role, the language and the day.
internal static class PilotFeedbackRules
{
    public const int MaxText = 300;
    public const int RetentionDays = 90;
    public const int WeeksShown = 8;
    public const int MaxComments = 100;
    public const string Host = "host";
    public const string Player = "player";
    public static readonly string[] Repeats = ["yes", "maybe", "no"];
    public static readonly string[] Sources = ["friend", "search", "other"];

    public static string Day(DateTimeOffset at) => at.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    // Every question is optional, but an empty form is not feedback. The source question exists for hosts only.
    public static PilotFeedbackAnswers Clean(PilotFeedbackInput input, string role)
    {
        if (input.Language is null || !ContactRules.Languages.Contains(input.Language)) throw new GameError(400, "Kies een geldige taal.");
        if (input.Rating is < 1 or > 5) throw new GameError(400, "Kies een waardering van 1 tot 5.");
        var repeat = Choice(input.Repeat, Repeats);
        var source = role == Host ? Choice(input.Source, Sources) : null;
        var improve = Text(input.Improve);
        var troubleText = Text(input.TroubleText);
        // Someone who describes a problem has had one, whatever the yes/no above it says.
        bool? trouble = troubleText is not null ? true : input.Trouble;
        if (input.Rating is null && repeat is null && source is null && improve is null && trouble is null)
            throw new GameError(400, "Beantwoord minstens één vraag.");
        return new(input.Language, input.Rating, repeat, improve, trouble, troubleText, source);
    }

    // Plain text on one line: no control characters, no characters that hide or reorder text, no lone surrogates.
    public static string? Text(string? text)
    {
        var builder = new StringBuilder();
        foreach (var rune in (text ?? "").EnumerateRunes())
        {
            var category = Rune.GetUnicodeCategory(rune);
            if (rune.Value == 0xFFFD || category is UnicodeCategory.Format or UnicodeCategory.Surrogate or UnicodeCategory.PrivateUse) continue;
            if (Rune.IsWhiteSpace(rune) || category == UnicodeCategory.Control) builder.Append(' ');
            else builder.Append(rune.ToString());
        }
        var cleaned = string.Join(' ', builder.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
        if (cleaned.Length > MaxText) throw new GameError(400, $"Gebruik maximaal {MaxText} tekens per antwoord.");
        return cleaned.Length == 0 ? null : cleaned;
    }

    private static string? Choice(string? value, string[] allowed)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return allowed.Contains(value) ? value : throw new GameError(400, "Kies een van de antwoorden.");
    }

    // A row is found again by its day and a random key, which is all an administrator needs to remove one that holds personal details.
    public static string Id(string day, string row) => $"{day}_{row}";

    public static bool TryId(string? id, out string day, out string row)
    {
        day = row = "";
        var parts = id?.Split('_');
        if (parts is not [var date, var key] || key.Length != 32 || !key.All(Uri.IsHexDigit) ||
            !DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) return false;
        (day, row) = (date, key);
        return true;
    }

    public static PilotFeedbackSummary Summarize(IEnumerable<PilotFeedbackEntry> entries, DateTimeOffset now)
    {
        var all = entries.OrderByDescending(entry => entry.Day, StringComparer.Ordinal).ThenBy(entry => entry.Id, StringComparer.Ordinal).ToArray();
        var hosts = all.Where(entry => entry.Role == Host).ToArray();
        var players = all.Where(entry => entry.Role == Player).ToArray();
        var comments = all.SelectMany(entry => new[] { ("improve", entry.Answers.Improve), ("trouble", entry.Answers.TroubleText) }
                .Where(text => text.Item2 is not null)
                .Select(text => new PilotFeedbackComment(Id(entry.Day, entry.Id), entry.Day, entry.Role, entry.Answers.Language, text.Item1, text.Item2!)))
            .Take(MaxComments).ToArray();
        return new(now, RetentionDays, all.Length, Role(hosts), Role(players),
            new(Count(all, "nl"), Count(all, "en"), Count(all, "es")),
            new(hosts.Count(entry => entry.Answers.Source == "friend"), hosts.Count(entry => entry.Answers.Source == "search"),
                hosts.Count(entry => entry.Answers.Source == "other"), hosts.Count(entry => entry.Answers.Source is null)),
            Weeks(all, now), comments);
    }

    private static int Count(PilotFeedbackEntry[] entries, string language) => entries.Count(entry => entry.Answers.Language == language);

    private static PilotFeedbackRole Role(PilotFeedbackEntry[] entries)
    {
        var ratings = entries.Select(entry => entry.Answers.Rating).OfType<int>().Order().ToArray();
        var median = ratings.Length == 0 ? (double?)null
            : ratings.Length % 2 == 1 ? ratings[ratings.Length / 2] : (ratings[ratings.Length / 2 - 1] + ratings[ratings.Length / 2]) / 2.0;
        return new(entries.Length, ratings.Length, ratings.Length == 0 ? null : ratings.Average(), median,
            Enumerable.Range(1, 5).Select(value => ratings.Count(rating => rating == value)).ToArray(),
            new(entries.Count(entry => entry.Answers.Repeat == "yes"), entries.Count(entry => entry.Answers.Repeat == "maybe"),
                entries.Count(entry => entry.Answers.Repeat == "no")),
            new(entries.Count(entry => entry.Answers.Trouble == true), entries.Count(entry => entry.Answers.Trouble == false)));
    }

    // The last weeks, Monday to Sunday, oldest first, with empty weeks included so a quiet week is visible as such.
    private static PilotFeedbackWeek[] Weeks(PilotFeedbackEntry[] entries, DateTimeOffset now)
    {
        var current = WeekStart(DateOnly.FromDateTime(now.UtcDateTime));
        var starts = Enumerable.Range(0, WeeksShown).Select(back => current.AddDays(-7 * (WeeksShown - 1 - back))).ToArray();
        var counts = starts.ToDictionary(start => start, _ => (Host: 0, Player: 0));
        foreach (var entry in entries)
        {
            if (!DateOnly.TryParseExact(entry.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)) continue;
            var start = WeekStart(day);
            if (!counts.TryGetValue(start, out var seen)) continue;
            counts[start] = entry.Role == Host ? (seen.Host + 1, seen.Player) : (seen.Host, seen.Player + 1);
        }
        return [.. starts.Select(start => new PilotFeedbackWeek(start.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), counts[start].Host, counts[start].Player))];
    }

    private static DateOnly WeekStart(DateOnly day) => day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
}

// The throttle lives in memory only, so what a room has sent is forgotten after an hour and never reaches the store.
// A host sends the form once (with room for a second try), the players share a larger allowance.
internal sealed class PilotFeedbackThrottle
{
    public const int HostPerHour = 3;
    public const int PlayersPerHour = 60;
    private static readonly TimeSpan Window = TimeSpan.FromHours(1);
    private readonly Dictionary<string, Queue<DateTimeOffset>> hits = new(StringComparer.Ordinal);
    private readonly object gate = new();

    public bool TryTake(string room, string role, DateTimeOffset now)
    {
        var limit = role == PilotFeedbackRules.Host ? HostPerHour : PlayersPerHour;
        lock (gate)
        {
            if (hits.Count > 2000)
                foreach (var stale in hits.Where(pair => pair.Value.Count == 0 || now - pair.Value.Peek() >= Window).Select(pair => pair.Key).ToArray())
                    hits.Remove(stale);
            var key = $"{room}:{role}";
            if (!hits.TryGetValue(key, out var queue)) hits[key] = queue = new();
            while (queue.Count > 0 && now - queue.Peek() >= Window) queue.Dequeue();
            if (queue.Count >= limit) return false;
            queue.Enqueue(now);
            return true;
        }
    }
}

internal sealed record PilotFeedbackInput(string? Language, int? Rating, string? Repeat, string? Improve, bool? Trouble, string? TroubleText, string? Source);
internal sealed record PilotFeedbackAnswers(string Language, int? Rating, string? Repeat, string? Improve, bool? Trouble, string? TroubleText, string? Source);
internal sealed record PilotFeedbackEntry(string Day, string Id, string Role, PilotFeedbackAnswers Answers);

internal sealed record PilotFeedbackSummary(DateTimeOffset GeneratedUtc, int RetentionDays, int Total, PilotFeedbackRole Host, PilotFeedbackRole Player,
    PilotFeedbackLanguages Languages, PilotFeedbackSources Sources, PilotFeedbackWeek[] Weeks, PilotFeedbackComment[] Comments);
internal sealed record PilotFeedbackRole(int Count, int Rated, double? Average, double? Median, int[] Ratings, PilotFeedbackRepeat Repeat, PilotFeedbackTrouble Trouble);
internal sealed record PilotFeedbackRepeat(int Yes, int Maybe, int No);
internal sealed record PilotFeedbackTrouble(int Yes, int No);
internal sealed record PilotFeedbackLanguages(int Nl, int En, int Es);
internal sealed record PilotFeedbackSources(int Friend, int Search, int Other, int Unanswered);
internal sealed record PilotFeedbackWeek(string Start, int Host, int Player);
internal sealed record PilotFeedbackComment(string Id, string Date, string Role, string Language, string Kind, string Text);
