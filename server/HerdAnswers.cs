using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace FriendsQuiz;

// What a same-answer question is scored with: one option per group of equal typed answers, and every player's vote for their own group.
internal sealed record HerdGroups(PlayerOption[] Options, Dictionary<Guid, Guid> Votes);

// Same-answer questions: players type a short answer, and answers that only differ in capitals, accents, punctuation, spacing or a
// leading article count as the same answer.
internal static class HerdAnswers
{
    private static readonly Dictionary<string, string[]> Articles = new()
    {
        ["nl"] = ["de", "het", "een"],
        ["en"] = ["the", "a", "an"],
        ["es"] = ["el", "la", "los", "las", "un", "una"],
    };

    public static string Key(string answer, string? language)
    {
        var plain = new StringBuilder();
        foreach (var character in answer.Normalize(NormalizationForm.FormKD))
            if (CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark)
                plain.Append(char.IsLetterOrDigit(character) ? char.ToLowerInvariant(character) : ' ');
        var words = plain.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        // An answer without a single letter or digit, such as an emoji, is compared as it was typed.
        if (words.Length == 0) return string.Join(' ', answer.Split(' ', StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();
        if (words.Length > 1 && Articles.TryGetValue(language ?? "nl", out var articles) && articles.Contains(words[0])) words = words[1..];
        return string.Join(' ', words);
    }

    // The groups, largest first. The most common spelling names a group; on a tie the plainest does (not shouted, then the shortest),
    // so "Rood" beats "ROOD" and "De rood!". Equally big groups are listed alphabetically.
    public static HerdGroups Group(IReadOnlyDictionary<Guid, string> typed, string? language)
    {
        var groups = typed.GroupBy(entry => Key(entry.Value, language)).Select(group => (
                Id: new Guid(SHA256.HashData(Encoding.UTF8.GetBytes(group.Key))[..16]),
                Label: group.GroupBy(entry => entry.Value, StringComparer.Ordinal).OrderByDescending(spelling => spelling.Count())
                    .ThenBy(spelling => spelling.Key.Length > 1 && spelling.Key == spelling.Key.ToUpperInvariant())
                    .ThenBy(spelling => spelling.Key.Length).ThenBy(spelling => spelling.Key, StringComparer.Ordinal).First().Key,
                Players: group.Select(entry => entry.Key).ToArray()))
            .OrderByDescending(group => group.Players.Length).ThenBy(group => group.Label, StringComparer.OrdinalIgnoreCase)
            .ThenBy(group => group.Label, StringComparer.Ordinal).ToArray();
        return new([.. groups.Select(group => new PlayerOption(group.Id, group.Label, ""))],
            groups.SelectMany(group => group.Players.Select(player => (Player: player, group.Id))).ToDictionary(pair => pair.Player, pair => pair.Id));
    }
}
