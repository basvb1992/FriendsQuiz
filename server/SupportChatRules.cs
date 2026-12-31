using System.Globalization;
using System.Text;

namespace FriendsQuiz;

// The rules of the support chat that need no storage: what a message may contain, how long a thread may grow and who has read what.
internal static class SupportChatRules
{
    public const int DefaultMaxText = 1000;
    public const int DefaultMaxMessages = 200;
    public const int MaxRows = 260;
    public const int DefaultBurstLimit = 10;
    public static int MaxText => Site.Current.ChatMaxText;
    public static int MaxMessages => Site.Current.ChatMaxMessages;
    public static int BurstLimit => Site.Current.ChatBurst;
    public const int SnippetLength = 160;
    public const int MaxName = 60;
    public static readonly TimeSpan BurstWindow = TimeSpan.FromMinutes(1);
    // A poll asks for what came after the newest message it knows, a little earlier, so a message that was stored out of order is not missed.
    public static readonly TimeSpan ReadOverlap = TimeSpan.FromSeconds(5);

    public const string Owner = "owner";
    public const string Admin = "admin";
    public const string Message = "message";
    public const string Requested = "requested";
    public const string Stopped = "stopped";
    public const string Resolved = "resolved";
    public const string Reopened = "reopened";
    public const string Open = "open";

    public static bool IsText(string kind) => kind == Message;

    // Plain text only: no control characters, no characters that reorder or hide text, and a bounded length.
    public static string Clean(string? text)
    {
        var builder = new StringBuilder();
        var value = (text ?? "").Replace("\r\n", "\n").Replace('\r', '\n');
        for (var index = 0; index < value.Length; index++)
        {
            var current = value[index];
            if (char.IsHighSurrogate(current) && index + 1 < value.Length && char.IsLowSurrogate(value[index + 1]))
            {
                builder.Append(current).Append(value[++index]);
                continue;
            }
            if (char.IsSurrogate(current) || Hidden(current)) continue;
            builder.Append(current is '\t' ? ' ' : current);
        }
        var lines = builder.ToString().Split('\n').Select(line => line.TrimEnd());
        var cleaned = string.Join('\n', lines);
        while (cleaned.Contains("\n\n\n")) cleaned = cleaned.Replace("\n\n\n", "\n\n");
        cleaned = cleaned.Trim();
        if (cleaned.Length == 0) throw new GameError(400, "Schrijf eerst een bericht.");
        if (cleaned.Length > MaxText) throw new GameError(400, $"Een bericht mag maximaal {MaxText} tekens bevatten.");
        return cleaned;
    }

    public static string CleanName(string? name)
    {
        var cleaned = string.Concat((name ?? "").Where(character => !char.IsControl(character) && !Hidden(character) && !char.IsSurrogate(character)))
            .Trim();
        return cleaned.Length > MaxName ? cleaned[..MaxName].TrimEnd() : cleaned;
    }

    public static string Snippet(string text)
    {
        var single = string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (single.Length <= SnippetLength) return single;
        var end = char.IsHighSurrogate(single[SnippetLength - 1]) ? SnippetLength - 1 : SnippetLength;
        return single[..end].TrimEnd() + "…";
    }

    // Rows sort by time, with a random tail so two messages in the same tick keep both.
    public static string RowKey(DateTimeOffset at, Guid unique) =>
        $"{at.UtcTicks.ToString("D19", CultureInfo.InvariantCulture)}_{unique:N}";

    public static string RowKeyAfter(DateTimeOffset? after) =>
        (after is { } moment ? Math.Max(0, (moment - ReadOverlap).UtcTicks) : 0).ToString("D19", CultureInfo.InvariantCulture);

    public static bool TryTime(string rowKey, out DateTimeOffset at)
    {
        at = default;
        var digits = rowKey.AsSpan(0, Math.Min(19, rowKey.Length));
        if (digits.Length != 19 || !long.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out var ticks) ||
            ticks < 0 || ticks > DateTime.MaxValue.Ticks) return false;
        at = new DateTimeOffset(ticks, TimeSpan.Zero);
        return true;
    }

    // Whether this author already wrote as many messages in the last minute as one person may.
    public static bool Bursting(IEnumerable<(string Author, string RowKey)> rows, string author, DateTimeOffset now) =>
        rows.Count(row => row.Author == author && TryTime(row.RowKey, out var at) && now - at < BurstWindow) >= BurstLimit;

    // New for the viewer when the other side wrote last and the viewer has not opened the thread since.
    public static bool Unread(string viewer, string? lastRole, DateTimeOffset? lastUtc, DateTimeOffset? readUtc) =>
        lastRole is { Length: > 0 } && lastRole != viewer && lastUtc is { } last && (readUtc is null || last > readUtc);

    private static bool Hidden(char character) => char.IsControl(character) && character is not '\n' && character is not '\t' ||
        character is '\u061C' or '\u200B' or '\u200E' or '\u200F' or '\u2060' or '\uFEFF' or '\u00AD' or '\u180E' ||
        character is >= '\u202A' and <= '\u202E' || character is >= '\u2066' and <= '\u2069' || character is >= '\u2061' and <= '\u2064';
}
