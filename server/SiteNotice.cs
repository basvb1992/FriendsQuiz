using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace FriendsQuiz;

// An announcement for the visitors: a short plain text per language, who should see it and during which period.
internal sealed record NoticeAnnouncement(IReadOnlyDictionary<string, string> Text, string Severity, string Audience,
    DateTimeOffset? StartsUtc, DateTimeOffset? EndsUtc)
{
    // A short fingerprint of what is shown, so the trail can tell a changed text from an unchanged one without storing the text.
    public string Revision => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\u001f',
        NoticeRules.Languages.Select(language => Text.GetValueOrDefault(language, "")).Append(Severity).Append(Audience))))).ToLowerInvariant()[..6];

    public string Status(DateTimeOffset now) => StartsUtc > now ? "scheduled" : EndsUtc <= now ? "ended" : "live";
}

// Maintenance mode: new rooms and new access requests are refused until it is stopped or its end time passes.
internal sealed record NoticeMaintenance(DateTimeOffset SinceUtc, DateTimeOffset? UntilUtc)
{
    public bool Active(DateTimeOffset now) => UntilUtc is null || now < UntilUtc;
}

internal sealed record SiteNotice(NoticeAnnouncement? Announcement, NoticeMaintenance? Maintenance)
{
    public static SiteNotice None { get; } = new(null, null);

    public NoticeAnnouncement? Live(DateTimeOffset now) => Announcement is { } announcement && announcement.Status(now) == "live" ? announcement : null;

    public NoticeMaintenance? ActiveMaintenance(DateTimeOffset now) => Maintenance is { } maintenance && maintenance.Active(now) ? maintenance : null;
}

// The announcement and maintenance state every part of the server reads. It is replaced as a whole and reading it never waits on storage.
internal static class Notices
{
    private static volatile SiteNotice _current = SiteNotice.None;

    public static SiteNotice Current => _current;

    public static void Publish(SiteNotice notice) => _current = notice;

    public static void Reset() => _current = SiteNotice.None;
}

// How the notice is stored (one JSON value in one table row) and how a change reads in the trail. The trail never carries the text.
internal static class NoticeStorage
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private sealed record StoredAnnouncement(Dictionary<string, string> Text, string Severity, string Audience, DateTimeOffset? StartsUtc, DateTimeOffset? EndsUtc);
    private sealed record StoredMaintenance(DateTimeOffset SinceUtc, DateTimeOffset? UntilUtc);
    private sealed record Stored(StoredAnnouncement? Announcement, StoredMaintenance? Maintenance);

    public static string Serialize(SiteNotice notice) => JsonSerializer.Serialize(new Stored(
        notice.Announcement is { } a ? new(new Dictionary<string, string>(a.Text), a.Severity, a.Audience, a.StartsUtc, a.EndsUtc) : null,
        notice.Maintenance is { } m ? new(m.SinceUtc, m.UntilUtc) : null), Json);

    // A damaged or unknown value shows nothing rather than something half-valid.
    public static SiteNotice Parse(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return SiteNotice.None;
        var value = JsonSerializer.Deserialize<Stored>(stored, Json) ?? throw new InvalidDataException("Site notice is empty.");
        NoticeAnnouncement? announcement = null;
        if (value.Announcement is { } a && a.Text is { } text && NoticeRules.Severities.Contains(a.Severity) && NoticeRules.Audiences.Contains(a.Audience)
            && text.TryGetValue("nl", out var dutch) && dutch.Length is > 0 and <= NoticeRules.MaxText)
            announcement = new(text.Where(pair => NoticeRules.Languages.Contains(pair.Key) && pair.Value.Length <= NoticeRules.MaxText)
                .ToDictionary(pair => pair.Key, pair => pair.Value), a.Severity, a.Audience, a.StartsUtc, a.EndsUtc);
        return new(announcement, value.Maintenance is { } m ? new(m.SinceUtc, m.UntilUtc) : null);
    }

    // What changed, as short language-neutral lines for the trail.
    public static List<SiteChange> Changes(SiteNotice before, SiteNotice after)
    {
        var list = new List<SiteChange>();
        var (oldAnnouncement, newAnnouncement) = (Summary(before.Announcement), Summary(after.Announcement));
        if (oldAnnouncement != newAnnouncement) list.Add(new("status", "announcement", oldAnnouncement, newAnnouncement));
        var (oldMaintenance, newMaintenance) = (Summary(before.Maintenance), Summary(after.Maintenance));
        if (oldMaintenance != newMaintenance) list.Add(new("status", "maintenance", oldMaintenance, newMaintenance));
        return list;
    }

    public static string Summary(NoticeAnnouncement? announcement)
    {
        if (announcement is null) return "uit";
        var parts = new List<string> { "aan", announcement.Audience, announcement.Severity,
            string.Join('/', NoticeRules.Languages.Where(announcement.Text.ContainsKey).Select(language => language.ToUpperInvariant())) };
        if (announcement.StartsUtc is not null || announcement.EndsUtc is not null)
            parts.Add($"{Moment(announcement.StartsUtc)} → {Moment(announcement.EndsUtc)}");
        parts.Add($"#{announcement.Revision}");
        return string.Join(" · ", parts);
    }

    public static string Summary(NoticeMaintenance? maintenance) =>
        maintenance is null ? "uit" : maintenance.UntilUtc is null ? "aan · open-ended" : $"aan · until {Moment(maintenance.UntilUtc)}";

    private static string Moment(DateTimeOffset? value) =>
        value is null ? "…" : value.Value.UtcDateTime.ToString("yyyy-MM-dd HH:mm'Z'", CultureInfo.InvariantCulture);
}

// What an announcement may contain. The text is plain: no markup, no links, no addresses, so it can never act as an injection point.
internal static partial class NoticeRules
{
    public const int MaxText = 280;
    public static readonly IReadOnlyList<string> Languages = ["nl", "en", "es"];
    public static readonly IReadOnlyList<string> Severities = ["info", "warning"];
    public static readonly IReadOnlyList<string> Audiences = ["quizmasters", "players", "everyone"];
    public static readonly TimeSpan Horizon = TimeSpan.FromDays(365);
    public static readonly TimeSpan MaintenanceHorizon = TimeSpan.FromDays(14);

    [GeneratedRegex(@"(://|\bwww\.|\b(?:https?|ftp|mailto|javascript|data|vbscript|file)\s*:|@|\b[a-z0-9-]+\.(?:com|nl|org|net|io|app|be|de|eu|es|uk|co|info|dev|me|ly|gg|xyz|online|site|ai)\b)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Link();

    public static NoticeAnnouncement Announcement(IReadOnlyDictionary<string, string?>? text, string? severity, string? audience,
        DateTimeOffset? startsUtc, DateTimeOffset? endsUtc, DateTimeOffset now)
    {
        var clean = new Dictionary<string, string>();
        foreach (var (language, raw) in text ?? new Dictionary<string, string?>())
        {
            if (!Languages.Contains(language)) throw Invalid("Onbekende taal in de tekst.");
            if (Plain(language, raw) is { Length: > 0 } value) clean[language] = value;
        }
        if (!clean.ContainsKey("nl")) throw Invalid("Vul de Nederlandse tekst in; die wordt getoond als een taal geen eigen tekst heeft.");
        if (severity is null || !Severities.Contains(severity)) throw Invalid("Kies als ernst info of waarschuwing.");
        if (audience is null || !Audiences.Contains(audience)) throw Invalid("Kies als doelgroep quizmasters, spelers of iedereen.");
        if (endsUtc is { } end)
        {
            if (end <= now) throw Invalid("De einddatum ligt in het verleden.");
            if (end > now + Horizon) throw Invalid("De einddatum ligt te ver weg (maximaal een jaar).");
            if (startsUtc is { } begin && end <= begin) throw Invalid("De einddatum moet na de begindatum liggen.");
        }
        if (startsUtc > now + Horizon) throw Invalid("De begindatum ligt te ver weg (maximaal een jaar).");
        return new(clean, severity, audience, startsUtc?.ToUniversalTime(), endsUtc?.ToUniversalTime());
    }

    public static DateTimeOffset? MaintenanceEnd(DateTimeOffset? untilUtc, DateTimeOffset now)
    {
        if (untilUtc is not { } until) return null;
        if (until <= now) throw Invalid("De eindtijd van het onderhoud ligt in het verleden.");
        if (until > now + MaintenanceHorizon) throw Invalid("De eindtijd van het onderhoud ligt te ver weg (maximaal 14 dagen).");
        return until.ToUniversalTime();
    }

    // Whitespace (including line breaks) becomes a single space; anything that could be markup, a link or an address is refused.
    internal static string Plain(string language, string? raw)
    {
        var value = string.Join(' ', (raw ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        var name = language.ToUpperInvariant();
        if (value.Length > MaxText) throw Invalid($"De {name}-tekst is te lang (maximaal {MaxText} tekens).");
        if (value.Contains('<') || value.Contains('>')) throw Invalid($"De {name}-tekst mag geen HTML bevatten.");
        if (value.Any(character => char.IsControl(character) || character is >= '\u202a' and <= '\u202e' or >= '\u2066' and <= '\u2069'))
            throw Invalid($"De {name}-tekst bevat tekens die niet zijn toegestaan.");
        if (Link().IsMatch(value)) throw Invalid($"De {name}-tekst mag geen links of e-mailadressen bevatten.");
        return value;
    }

    private static GameError Invalid(string message) => new(400, message, "notice-invalid");
}
