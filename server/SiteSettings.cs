using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace FriendsQuiz;

internal enum SiteKind { Number, Switch, Choice, Flags }

// One adjustable setting. Number and Switch have fixed bounds, Choice and Flags a fixed list of options. Flags hold the options that are
// switched off (so an option that is added later starts enabled), and their default is always an empty list.
internal sealed record SiteField(string Key, string Section, SiteKind Kind, object Default, long Min = 0, long Max = 0, string[]? Options = null);

internal static class SiteFields
{
    public const string Access = "access", Game = "game", Features = "features", Assistant = "assistant", Chat = "chat", Limits = "limits";
    public static readonly string[] Sections = [Access, Game, Features, Assistant, Chat, Limits];

    // The per-minute limits of Program.cs, per endpoint group, with what each had before they became adjustable.
    public static readonly (string Group, int Default, int Min)[] RateGroups =
    [
        ("join", 90, 1), ("create", 12, 1), ("hostauth", 12, 3), ("hostredeem", 12, 1), ("hostmanage", 12, 6), ("hostrequest", 4, 1),
        ("inviteemail", 6, 1), ("feedback", 6, 1), ("assistant", 12, 1), ("contact", 20, 1), ("screenpair", 12, 1), ("vote", 240, 1),
        ("supportchat", 240, 1), ("pilotfeedback", 20, 1), ("readiness", 12, 1),
    ];

    public static string Rate(string group) => "rate." + group;

    private static SiteField Number(string key, string section, long fallback, long min, long max) => new(key, section, SiteKind.Number, fallback, min, max);
    private static SiteField Switch(string key, string section, bool fallback) => new(key, section, SiteKind.Switch, fallback);

    public static readonly SiteField[] All =
    [
        Number("maxOpenRequests", Access, 50, 1, 1000),
        Number("accessPerIpHour", Access, AccessLimits.DefaultRequestsPerIpHour, 1, 10_000),
        Number("accessPerEmailDay", Access, AccessLimits.DefaultRequestsPerEmailDay, 1, 100),
        Number("accessResendsDay", Access, AccessLimits.DefaultResendsPerEmailDay, 1, 100),
        Number("accessTokenAttemptsHour", Access, AccessLimits.DefaultTokenAttemptsPerIpHour, 1, 10_000),
        Number("confirmationDays", Access, 7, 1, 30),
        Number("setupDays", Access, 7, 1, 30),

        Number("maxPlayers", Game, 50, 2, 100),
        Number("retentionLiveDays", Game, 7, 1, 30),
        Number("retentionFinishedDays", Game, 90, 7, 365),
        Number("scoreboardDefaultHours", Game, ScoreboardTokens.DefaultHours, 1, 168),
        Number("scoreboardMaxHours", Game, ScoreboardTokens.MaxHours, 1, 168),
        // The per-quiz limits can only be lowered: the builder and the stored quizzes are designed for the current maximum.
        Number("quizMaxRounds", Game, 12, 1, 12),
        Number("quizMaxQuestions", Game, 60, 1, 60),
        Number("quizMaxTeams", Game, 6, 2, 6),
        Number("quizMaxMemoryPhotos", Game, 6, 0, 6),
        new("miniGamesOff", Game, SiteKind.Flags, Array.Empty<string>(), Options: [.. MiniGames.Library.Select(game => game.Id)]),
        new("answerStylesOff", Game, SiteKind.Flags, Array.Empty<string>(), Options: [.. QuizRules.AnswerStyles.Skip(1)]),
        new("revealStylesOff", Game, SiteKind.Flags, Array.Empty<string>(), Options: [.. QuizRules.RevealStyles.Skip(1)]),

        Switch("reactions", Features, true),
        Switch("cast", Features, true),
        Switch("contactForm", Features, true),
        Switch("pilotFeedback", Features, true),
        Switch("pauseRooms", Features, false),
        Switch("pauseJoining", Features, false),
        Switch("pauseMiniGames", Features, false),
        Switch("pauseContact", Features, false),

        Number("assistantDailyRequests", Assistant, 30, 1, 100_000),
        Number("assistantDailyTokens", Assistant, 400_000, 1000, 1_000_000_000),
        Number("assistantGlobalRequests", Assistant, 500, 1, 100_000),
        Number("assistantGlobalTokens", Assistant, 4_000_000, 10_000, 10_000_000_000),
        new("assistantReasoning", Assistant, SiteKind.Choice, "medium", Options: ["minimal", "low", "medium", "high"]),

        Number("chatMaxText", Chat, SupportChatRules.DefaultMaxText, 50, 2000),
        Number("chatMaxMessages", Chat, SupportChatRules.DefaultMaxMessages, 20, 240),
        Number("chatBurst", Chat, SupportChatRules.DefaultBurstLimit, 2, 60),
        Number("mailHourly", Chat, 6, 1, 1000),

        .. RateGroups.Select(rate => Number(Rate(rate.Group), Limits, rate.Default, rate.Min, 10_000)),
    ];

    private static readonly Dictionary<string, SiteField> ByKey = All.ToDictionary(field => field.Key, StringComparer.Ordinal);

    public static SiteField? Find(string? key) => key is not null && ByKey.TryGetValue(key, out var field) ? field : null;

    public static SiteField Get(string key) => ByKey[key];
}

internal sealed record SiteChange(string Key, string Section, string Old, string New);

// What the app settings (environment) say, so a setting that is not overridden keeps following them. Without any app setting these are
// the fixed values from before settings existed.
internal static class SiteBaseline
{
    public static IReadOnlyDictionary<string, object> From(IConfiguration configuration, bool development)
    {
        var access = AccessLimits.From(configuration, development);
        var assistant = AssistantLimits.From(configuration);
        var baseline = new Dictionary<string, object>
        {
            ["accessPerIpHour"] = (long)access.RequestsPerIpHour,
            ["accessPerEmailDay"] = (long)access.RequestsPerEmailDay,
            ["accessResendsDay"] = (long)access.ResendsPerEmailDay,
            ["accessTokenAttemptsHour"] = (long)access.TokenAttemptsPerIpHour,
            ["assistantDailyRequests"] = (long)assistant.DailyRequests,
            ["assistantDailyTokens"] = assistant.DailyTokens,
            ["assistantGlobalRequests"] = (long)assistant.GlobalRequests,
            ["assistantGlobalTokens"] = assistant.GlobalTokens,
            ["mailHourly"] = (long)ContactRules.HourlyMail(configuration),
        };
        if (configuration["FRIENDSQUIZ_ASSISTANT_REASONING"] is { } effort && effort is "minimal" or "low" or "medium" or "high")
            baseline["assistantReasoning"] = effort;
        if (configuration.GetValue<int?>("Scoreboard:TokenHours") is > 0 and var hours)
            baseline["scoreboardDefaultHours"] = (long)Math.Min(hours, ScoreboardTokens.MaxHours);
        return baseline;
    }
}

// The effective settings: what the administrator overrode, on top of the defaults (the fixed values from before settings existed, and
// the app settings that can still adjust them). With nothing overridden every value is its default, so nothing changes.
internal sealed class SiteSettings
{
    private readonly IReadOnlyDictionary<string, object> _overrides;
    private readonly IReadOnlyDictionary<string, object> _baseline;

    public SiteSettings(IReadOnlyDictionary<string, object>? overrides = null, IReadOnlyDictionary<string, object>? baseline = null)
    {
        _overrides = overrides ?? new Dictionary<string, object>();
        _baseline = baseline ?? new Dictionary<string, object>();
    }

    public IReadOnlyDictionary<string, object> Overrides => _overrides;

    public object Default(string key) => _baseline.TryGetValue(key, out var value) ? value : SiteFields.Get(key).Default;

    public object Value(string key) => _overrides.TryGetValue(key, out var value) ? value : Default(key);

    public bool Overridden(string key) => _overrides.ContainsKey(key);

    public int Int(string key) => (int)Math.Min((long)Value(key), int.MaxValue);
    public long Long(string key) => (long)Value(key);
    public bool On(string key) => (bool)Value(key);
    public string Choice(string key) => (string)Value(key);
    public string[] Set(string key) => (string[])Value(key);

    public int MaxOpenRequests => Int("maxOpenRequests");
    public AccessLimits Access => new(Int("accessPerIpHour"), Int("accessPerEmailDay"), Int("accessResendsDay"), Int("accessTokenAttemptsHour"));
    public TimeSpan ConfirmationLifetime => TimeSpan.FromDays(Int("confirmationDays"));
    public TimeSpan SetupLifetime => TimeSpan.FromDays(Int("setupDays"));
    public int MaxPlayers => Int("maxPlayers");
    public int RetentionLiveDays => Int("retentionLiveDays");
    public int RetentionFinishedDays => Int("retentionFinishedDays");
    public int ScoreboardDefaultHours => Int("scoreboardDefaultHours");
    public int ScoreboardMaxHours => Int("scoreboardMaxHours");
    public int QuizMaxRounds => Int("quizMaxRounds");
    public int QuizMaxQuestions => Int("quizMaxQuestions");
    public int QuizMaxTeams => Int("quizMaxTeams");
    public int QuizMaxMemoryPhotos => Int("quizMaxMemoryPhotos");
    public bool MiniGameOff(string? id) => id is not null && Set("miniGamesOff").Contains(id);
    public bool AnswerStyleOff(string? style) => style is not null && Set("answerStylesOff").Contains(style);
    public bool RevealStyleOff(string? style) => style is not null && Set("revealStylesOff").Contains(style);
    public bool ReactionsOn => On("reactions");
    public bool CastOn => On("cast");
    public bool ContactFormOn => On("contactForm");
    public bool PilotFeedbackOn => On("pilotFeedback");
    public bool PauseRooms => On("pauseRooms");
    public bool PauseJoining => On("pauseJoining");
    public bool PauseMiniGames => On("pauseMiniGames");
    public bool PauseContact => On("pauseContact");
    public AssistantLimits Assistant => new(Int("assistantDailyRequests"), Long("assistantDailyTokens"), Int("assistantGlobalRequests"), Long("assistantGlobalTokens"));
    public string AssistantReasoning => Choice("assistantReasoning");
    public int ChatMaxText => Int("chatMaxText");
    public int ChatMaxMessages => Int("chatMaxMessages");
    public int ChatBurst => Int("chatBurst");
    public int MailHourly => Int("mailHourly");
    public int RateLimit(string group) => Int(SiteFields.Rate(group));

    private static GameError Invalid(string key, string reason) => new(400, $"Ongeldige waarde voor {key}: {reason}.", "setting-invalid");

    // Turns one submitted value into the stored type, or refuses it. The bounds are the field's own.
    public static object Parse(SiteField field, JsonElement value)
    {
        switch (field.Kind)
        {
            case SiteKind.Number:
                if (value.ValueKind != JsonValueKind.Number || !value.TryGetInt64(out var number)) throw Invalid(field.Key, "geen geheel getal");
                if (number < field.Min || number > field.Max) throw Invalid(field.Key, $"kies een waarde van {field.Min} tot {field.Max}");
                return number;
            case SiteKind.Switch:
                return value.ValueKind is JsonValueKind.True or JsonValueKind.False ? value.GetBoolean() : throw Invalid(field.Key, "kies aan of uit");
            case SiteKind.Choice:
                return value.ValueKind == JsonValueKind.String && field.Options!.Contains(value.GetString()) ? value.GetString()!
                    : throw Invalid(field.Key, "onbekende keuze");
            default:
                if (value.ValueKind != JsonValueKind.Array) throw Invalid(field.Key, "geen lijst");
                var chosen = new List<string>();
                foreach (var item in value.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.String || !field.Options!.Contains(item.GetString())) throw Invalid(field.Key, "onbekende optie");
                    if (!chosen.Contains(item.GetString()!)) chosen.Add(item.GetString()!);
                }
                chosen.Sort(StringComparer.Ordinal);
                return chosen.ToArray();
        }
    }

    // The stored row, read leniently: a value that is no longer valid is ignored, so a bad row can never stop the site.
    public static IReadOnlyDictionary<string, object> ParseStored(string? json)
    {
        var overrides = new Dictionary<string, object>();
        if (string.IsNullOrWhiteSpace(json)) return overrides;
        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object) return overrides;
            foreach (var pair in document.RootElement.EnumerateObject())
            {
                if (SiteFields.Find(pair.Name) is not { } field) continue;
                try { overrides[field.Key] = Parse(field, pair.Value); }
                catch (GameError) { /* ignored */ }
            }
        }
        catch (JsonException) { /* an unreadable row counts as no overrides */ }
        return overrides;
    }

    public static string Serialize(IReadOnlyDictionary<string, object> overrides) =>
        JsonSerializer.Serialize(overrides.OrderBy(pair => pair.Key, StringComparer.Ordinal).ToDictionary(pair => pair.Key, pair => pair.Value));

    public static string Describe(object value) => value switch
    {
        string[] list => list.Length == 0 ? "-" : string.Join(", ", list),
        bool flag => flag ? "aan" : "uit",
        _ => value.ToString() ?? "",
    };

    // Applies one section's changes (a null value resets to the default) and returns the new settings with what really changed.
    public (SiteSettings Settings, List<SiteChange> Changes) Apply(string section, IReadOnlyDictionary<string, JsonElement> changes)
    {
        if (!SiteFields.Sections.Contains(section)) throw new GameError(404, "Onbekende sectie.");
        var next = _overrides.ToDictionary(pair => pair.Key, pair => pair.Value);
        foreach (var (key, raw) in changes)
        {
            if (SiteFields.Find(key) is not { } field || field.Section != section) throw Invalid(key, "onbekende instelling in deze sectie");
            if (raw.ValueKind == JsonValueKind.Null) next.Remove(key);
            else
            {
                var value = Parse(field, raw);
                if (Describe(value) == Describe(Default(key))) next.Remove(key);
                else next[key] = value;
            }
        }
        var result = new SiteSettings(next, _baseline);
        if (result.ScoreboardDefaultHours > result.ScoreboardMaxHours)
            throw Invalid("scoreboardDefaultHours", "de standaardduur mag niet langer zijn dan het maximum");
        var list = new List<SiteChange>();
        foreach (var key in changes.Keys)
        {
            var field = SiteFields.Get(key);
            var before = Describe(Value(key));
            var after = Describe(result.Value(key));
            if (before != after) list.Add(new(key, field.Section, before, after));
        }
        return (result, list);
    }
}

// The settings every part of the server reads. It is replaced as a whole, so a reader never sees a half-applied change, and reading it
// never waits on storage: the store publishes a fresh copy when it saves and every few seconds from storage.
internal static class Site
{
    private static IReadOnlyDictionary<string, object> _baseline = new Dictionary<string, object>();
    private static volatile SiteSettings _current = new();

    public static SiteSettings Current => _current;
    public static IReadOnlyDictionary<string, object> Baseline => _baseline;

    public static void Configure(IReadOnlyDictionary<string, object> baseline)
    {
        _baseline = baseline;
        _current = new(_current.Overrides, baseline);
    }

    public static void Publish(IReadOnlyDictionary<string, object> overrides) => _current = new(overrides, _baseline);

    // Back to the defaults; for tests that change the settings.
    public static void Reset()
    {
        _baseline = new Dictionary<string, object>();
        _current = new();
    }
}
