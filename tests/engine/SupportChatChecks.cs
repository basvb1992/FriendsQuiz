using FriendsQuiz;

// The support chat is plain text between a quizmaster and the administrators: nothing in a message may hide, reorder or break
// text, a message and a thread have a size, one person cannot flood a thread, and "new" means the other side wrote last.
internal static class SupportChatChecks
{
    public static void Run()
    {
        Check(SupportChatRules.Clean("  Hallo\r\nwereld\tdaar  ") == "Hallo\nwereld daar", "Line endings are normalized, tabs become spaces and the ends are trimmed.");
        Check(SupportChatRules.Clean("a\u0000b\u0007c\u001bd") == "abcd", "Control characters are removed.");
        Check(SupportChatRules.Clean("ab\u202Ecd\u2066ef\u200Bgh\uFEFF\u061Cij") == "abcdefghij", "Characters that reorder or hide text are removed.");
        Check(SupportChatRules.Clean("een\n\n\n\n\ntwee") == "een\n\ntwee", "Runs of blank lines collapse.");
        Check(SupportChatRules.Clean("a\uD800b\uDC00c") == "abc", "A lone surrogate is dropped.");
        Check(SupportChatRules.Clean("<b>vet</b> & \"quotes\"") == "<b>vet</b> & \"quotes\"", "Markup stays plain text; it is escaped when shown.");
        Check(SupportChatRules.Clean("😀 ok") == "😀 ok", "A valid surrogate pair survives.");
        Check(SupportChatRules.Clean(new string('x', SupportChatRules.MaxText)).Length == SupportChatRules.MaxText, "The longest message is accepted.");
        Fails(() => SupportChatRules.Clean(new string('x', SupportChatRules.MaxText + 1)), 400, "A message over the limit is refused.");
        Fails(() => SupportChatRules.Clean(null), 400, "A missing message is refused.");
        Fails(() => SupportChatRules.Clean(" \u0000\u200B\r\n\t "), 400, "A message that is empty after cleaning is refused.");

        Check(SupportChatRules.CleanName("  Ada\u202E Lovelace\u0000 ") == "Ada Lovelace", "A name loses control characters and hidden marks.");
        Check(SupportChatRules.CleanName(new string('n', 200)).Length == SupportChatRules.MaxName, "A long name is cut.");
        Check(SupportChatRules.Snippet("een\n\n  twee\tdrie") == "een twee drie", "A snippet is one line.");
        var snippet = SupportChatRules.Snippet(new string('s', 400));
        Check(snippet.Length == SupportChatRules.SnippetLength + 1 && snippet.EndsWith('…'), "A long snippet is cut and marked.");
        Check(SupportChatRules.Snippet(new string('s', SupportChatRules.SnippetLength - 1) + "😀😀") == new string('s', SupportChatRules.SnippetLength - 1) + "…",
            "A snippet is never cut in the middle of a surrogate pair.");

        var start = new DateTimeOffset(2026, 3, 1, 12, 0, 0, TimeSpan.Zero);
        var first = SupportChatRules.RowKey(start, Guid.NewGuid());
        var second = SupportChatRules.RowKey(start.AddMilliseconds(1), Guid.Empty);
        var same = SupportChatRules.RowKey(start, Guid.NewGuid());
        Check(string.CompareOrdinal(first, second) < 0, "Row keys sort in time order.");
        Check(first != same, "Two messages in the same instant keep separate rows.");
        Check(SupportChatRules.TryTime(first, out var parsed) && parsed == start, "The time can be read back from a row key.");
        Check(!SupportChatRules.TryTime("nope", out _) && !SupportChatRules.TryTime(new string('9', 19) + "_x", out _), "A row key that is not a time is rejected.");
        Check(string.CompareOrdinal(SupportChatRules.RowKeyAfter(start), first) < 0 &&
              string.CompareOrdinal(SupportChatRules.RowKeyAfter(start.AddMinutes(1)), first) > 0,
            "A poll starts a little before the newest message it has and skips what is older than that.");
        Check(SupportChatRules.RowKeyAfter(null) == new string('0', 19), "Without a known message everything is read.");

        var now = start.AddMinutes(5);
        var rows = Enumerable.Range(0, SupportChatRules.BurstLimit)
            .Select(index => ("ada", SupportChatRules.RowKey(now.AddSeconds(-index), Guid.NewGuid()))).ToArray();
        Check(SupportChatRules.Bursting(rows, "ada", now), "An author at the limit within a minute is throttled.");
        Check(!SupportChatRules.Bursting(rows, "bob", now), "Another author is not throttled by it.");
        Check(!SupportChatRules.Bursting(rows.Skip(1), "ada", now), "One message under the limit is allowed.");
        Check(!SupportChatRules.Bursting(rows, "ada", now.AddMinutes(2)), "The limit lapses after a minute.");

        var written = start;
        Check(SupportChatRules.Unread("admin", "owner", written, null), "A message from the other side that was never read is new.");
        Check(!SupportChatRules.Unread("owner", "owner", written, null), "Your own message is never new for you.");
        Check(!SupportChatRules.Unread("admin", "owner", written, written.AddSeconds(1)), "A message read afterwards is no longer new.");
        Check(SupportChatRules.Unread("admin", "owner", written.AddSeconds(2), written.AddSeconds(1)), "A message after the last read is new.");
        Check(!SupportChatRules.Unread("admin", null, null, null), "A thread without messages has nothing new.");
        Check(SupportChatRules.IsText(SupportChatRules.Message) && !SupportChatRules.IsText(SupportChatRules.Stopped) &&
              !SupportChatRules.IsText(SupportChatRules.Requested), "Only messages count against the limits; events do not.");
    }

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
