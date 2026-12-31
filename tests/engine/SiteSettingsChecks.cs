using System.Text.Json;
using FriendsQuiz;
using Microsoft.Extensions.Configuration;

// The site settings: defaults equal what was hard-coded before, every field keeps to its bounds, a change is applied and audited with
// old and new value, a reset returns to the default, the gates refuse with a stable code, and a lowered limit or a switched-off style
// applies to new choices only, so a stored quiz stays valid.
internal static class SiteSettingsChecks
{
    public static void Run()
    {
        try
        {
            Defaults();
            Bounds();
            Applying();
            Stored();
            Baseline();
            Gates();
            QuizLimits();
            Styles();
            Live();
        }
        finally
        {
            Site.Reset();
        }
    }

    private static Dictionary<string, JsonElement> Changes(params (string Key, string Json)[] values) =>
        values.ToDictionary(pair => pair.Key, pair => JsonDocument.Parse(pair.Json).RootElement.Clone());

    private static SiteSettings With(params (string Key, string Json)[] values)
    {
        var current = new SiteSettings();
        foreach (var group in values.GroupBy(pair => SiteFields.Get(pair.Key).Section))
            current = current.Apply(group.Key, Changes([.. group])).Settings;
        return current;
    }

    private static void Defaults()
    {
        Site.Reset();
        var site = Site.Current;
        Check(site.MaxOpenRequests == 50 && site.MaxPlayers == 50 && site.RetentionLiveDays == 7 && site.RetentionFinishedDays == 90 &&
            site.ScoreboardDefaultHours == 12 && site.ScoreboardMaxHours == 72, "The room and request defaults must equal the former fixed values.");
        Check(site.QuizMaxRounds == 12 && site.QuizMaxQuestions == 60 && site.QuizMaxTeams == 6 && site.QuizMaxMemoryPhotos == 6,
            "The quiz limits must default to the former maximum.");
        Check(site.Access == new AccessLimits(15, 3, 6, 30) && site.ConfirmationLifetime == TimeSpan.FromDays(7) &&
            site.SetupLifetime == TimeSpan.FromDays(7), "The access defaults must equal the former values.");
        Check(site.Assistant == new AssistantLimits(30, 400_000, 500, 4_000_000) && site.AssistantReasoning == "medium",
            "The assistant defaults must equal the former values.");
        Check(SupportChatRules.MaxText == 1000 && SupportChatRules.MaxMessages == 200 && SupportChatRules.BurstLimit == 10 && site.MailHourly == 6,
            "The chat and mail defaults must equal the former values.");
        Check(site.ReactionsOn && site.CastOn && site.ContactFormOn && site.PilotFeedbackOn && !site.PauseRooms && !site.PauseJoining &&
            !site.PauseMiniGames && !site.PauseContact, "Nothing is switched off or paused by default.");
        Check(site.Set("miniGamesOff").Length == 0 && site.Set("answerStylesOff").Length == 0 && site.Set("revealStylesOff").Length == 0,
            "Every mini-game and style is enabled by default.");
        var expected = new Dictionary<string, int>
        {
            ["join"] = 90, ["create"] = 12, ["hostauth"] = 12, ["hostredeem"] = 12, ["hostmanage"] = 12, ["hostrequest"] = 4, ["inviteemail"] = 6,
            ["feedback"] = 6, ["assistant"] = 12, ["contact"] = 20, ["screenpair"] = 12, ["vote"] = 240, ["supportchat"] = 240,
            ["pilotfeedback"] = 20, ["readiness"] = 12,
        };
        Check(expected.All(pair => site.RateLimit(pair.Key) == pair.Value) && SiteFields.RateGroups.Length == expected.Count,
            "Every rate limit must default to its former value.");
        Check(SiteFields.All.Select(field => field.Key).Distinct().Count() == SiteFields.All.Length, "Setting keys must be unique.");
        foreach (var field in SiteFields.All.Where(field => field.Kind == SiteKind.Number))
            Check((long)field.Default >= field.Min && (long)field.Default <= field.Max, $"The default of {field.Key} must lie within its bounds.");
        Check(SiteFields.Get("miniGamesOff").Options!.Length == MiniGames.Library.Length &&
            !SiteFields.Get("answerStylesOff").Options!.Contains(QuizRules.AnswerStyles[0]) &&
            !SiteFields.Get("revealStylesOff").Options!.Contains(QuizRules.RevealStyles[0]),
            "Every mini-game can be switched off, but never the default style.");
    }

    private static void Bounds()
    {
        foreach (var field in SiteFields.All.Where(field => field.Kind == SiteKind.Number))
        {
            Check(SiteSettings.Parse(field, JsonDocument.Parse(field.Min.ToString()).RootElement) is long min && min == field.Min &&
                SiteSettings.Parse(field, JsonDocument.Parse(field.Max.ToString()).RootElement) is long max && max == field.Max,
                $"The bounds of {field.Key} must be accepted.");
            Refuse(field, (field.Min - 1).ToString());
            Refuse(field, (field.Max + 1).ToString());
            Refuse(field, "\"5\"");
            Refuse(field, "1.5");
            Refuse(field, "true");
        }
        Refuse(SiteFields.Get("pauseRooms"), "1");
        Refuse(SiteFields.Get("pauseRooms"), "\"true\"");
        Refuse(SiteFields.Get("assistantReasoning"), "\"extreme\"");
        Refuse(SiteFields.Get("assistantReasoning"), "3");
        Refuse(SiteFields.Get("miniGamesOff"), "[\"nonsense\"]");
        Refuse(SiteFields.Get("miniGamesOff"), "\"clock\"");
        Refuse(SiteFields.Get("answerStylesOff"), "[\"classic\"]");
        Refuse(SiteFields.Get("revealStylesOff"), "[\"bars\"]");
        var sorted = (string[])SiteSettings.Parse(SiteFields.Get("miniGamesOff"), JsonDocument.Parse("[\"mole\",\"clock\",\"mole\"]").RootElement);
        Check(sorted.SequenceEqual(["clock", "mole"]), "A list must be sorted and free of duplicates.");
        Check(SiteFields.Get("quizMaxRounds").Max == 12 && SiteFields.Get("quizMaxQuestions").Max == 60 && SiteFields.Get("quizMaxTeams").Max == 6 &&
            SiteFields.Get("quizMaxMemoryPhotos").Max == 6 && SiteFields.Get("maxPlayers").Max <= 100,
            "The quiz limits can only be lowered, and the room size stays within what a screen can show.");
        Check(SiteFields.Get("rate.hostmanage").Min >= 6 && SiteFields.Get("rate.hostauth").Min >= 3,
            "The limits of the administrator's own calls must keep a floor so they cannot lock the console.");
    }

    private static void Applying()
    {
        var site = new SiteSettings();
        var (changed, list) = site.Apply("game", Changes(("maxPlayers", "20"), ("quizMaxRounds", "4")));
        Check(changed.MaxPlayers == 20 && changed.QuizMaxRounds == 4 && changed.Overridden("maxPlayers") && !changed.Overridden("retentionLiveDays"),
            "A saved value must take effect.");
        Check(list.Count == 2 && list.Any(change => change is { Key: "maxPlayers", Section: "game", Old: "50", New: "20" }) &&
            list.Any(change => change is { Key: "quizMaxRounds", Old: "12", New: "4" }), "A change must name the field, the old and the new value.");
        Check(site.MaxPlayers == 50, "Applying a change must leave the earlier settings untouched.");

        var (same, none) = changed.Apply("game", Changes(("maxPlayers", "20")));
        Check(none.Count == 0 && same.MaxPlayers == 20, "Saving the same value must not be a change.");
        var (reset, resets) = changed.Apply("game", Changes(("maxPlayers", "null")));
        Check(reset.MaxPlayers == 50 && !reset.Overridden("maxPlayers") && reset.QuizMaxRounds == 4 &&
            resets.Single() is { Key: "maxPlayers", Old: "20", New: "50" }, "A reset must return the field to its default and nothing else.");
        var (toDefault, _) = changed.Apply("game", Changes(("maxPlayers", "50")));
        Check(!toDefault.Overridden("maxPlayers"), "A value equal to the default is stored as no override.");

        var (flags, flagChange) = site.Apply("game", Changes(("miniGamesOff", "[\"mole\",\"clock\"]")));
        Check(flags.MiniGameOff("clock") && flags.MiniGameOff("mole") && !flags.MiniGameOff("banana") && flagChange.Single().New == "clock, mole",
            "Switched-off mini-games must be reported by name.");
        var (paused, _) = site.Apply("features", Changes(("pauseRooms", "true"), ("reactions", "false")));
        Check(paused.PauseRooms && !paused.ReactionsOn && !paused.PauseJoining, "Switches must apply on their own.");

        Reject(400, () => site.Apply("game", Changes(("maxPlayers", "1"))));
        Reject(400, () => site.Apply("game", Changes(("maxPlayers", "101"))));
        Reject(400, () => site.Apply("game", Changes(("pauseRooms", "true"))));
        Reject(400, () => site.Apply("game", Changes(("doesNotExist", "1"))));
        Reject(404, () => site.Apply("nowhere", Changes(("maxPlayers", "20"))));
        Reject(400, () => site.Apply("game", Changes(("maxPlayers", "20"), ("scoreboardDefaultHours", "100"))));
        Check(site.MaxPlayers == 50, "A refused save must change nothing, not even the fields before the bad one.");
        Reject(400, () => site.Apply("game", Changes(("scoreboardMaxHours", "6"))));
        Check(site.Apply("game", Changes(("scoreboardMaxHours", "6"), ("scoreboardDefaultHours", "4"))).Settings is { ScoreboardMaxHours: 6, ScoreboardDefaultHours: 4 },
            "The default scoreboard duration may not exceed the maximum, but both can be lowered together.");
        Check(SiteSettings.Describe(true) == "aan" && SiteSettings.Describe(false) == "uit" && SiteSettings.Describe(new string[0]) == "-",
            "Audit values are short readable settings, never free text.");
    }

    private static void Stored()
    {
        var json = SiteSettings.Serialize(With(("maxPlayers", "20"), ("pauseRooms", "true"), ("miniGamesOff", "[\"clock\"]")).Overrides);
        var again = new SiteSettings(SiteSettings.ParseStored(json));
        Check(again.MaxPlayers == 20 && again.PauseRooms && again.MiniGameOff("clock"), "Stored settings must read back.");
        var lenient = new SiteSettings(SiteSettings.ParseStored("{\"maxPlayers\":9999,\"gone\":1,\"pauseRooms\":\"yes\",\"maxOpenRequests\":10}"));
        Check(lenient.MaxPlayers == 50 && !lenient.PauseRooms && lenient.MaxOpenRequests == 10,
            "A stored value that is no longer valid must be ignored without stopping the rest.");
        Check(SiteSettings.ParseStored("not json").Count == 0 && SiteSettings.ParseStored(null).Count == 0 && SiteSettings.ParseStored("[1]").Count == 0,
            "An unreadable row counts as no overrides.");
    }

    private static void Baseline()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["FRIENDSQUIZ_ACCESS_REQUESTS_PER_IP_HOUR"] = "5", ["FRIENDSQUIZ_ASSISTANT_DAILY_LIMIT"] = "7",
            ["FRIENDSQUIZ_CONTACT_HOURLY_MAIL"] = "40", ["FRIENDSQUIZ_ASSISTANT_REASONING"] = "low",
        }).Build();
        var baseline = SiteBaseline.From(configuration, false);
        var site = new SiteSettings(null, baseline);
        Check(site.Access.RequestsPerIpHour == 5 && site.Assistant.DailyRequests == 7 && site.MailHourly == 40 && site.AssistantReasoning == "low",
            "Without an override the app settings stay in force.");
        Check(site.Default("accessPerIpHour") is 5L && !site.Overridden("accessPerIpHour"), "The default shown is the one the app settings give.");
        var overridden = site.Apply("access", Changes(("accessPerIpHour", "9"))).Settings;
        Check(overridden.Access.RequestsPerIpHour == 9, "An override wins over the app setting.");
        Check(overridden.Apply("access", Changes(("accessPerIpHour", "null"))).Settings.Access.RequestsPerIpHour == 5,
            "A reset returns to the app setting.");
        Check(overridden.Apply("access", Changes(("accessPerIpHour", "5"))).Settings.Overridden("accessPerIpHour") == false,
            "The value of the app setting counts as the default.");
        Check(SiteBaseline.From(new ConfigurationBuilder().Build(), false)["accessPerIpHour"] is 15L, "Without app settings the baseline is the former value.");
    }

    private static void Gates()
    {
        Site.Reset();
        SiteGate.RequireNewRooms();
        SiteGate.RequireJoining();
        SiteGate.RequireMiniGames();
        SiteGate.RequireContact();
        SiteGate.RequirePilotFeedback();
        Site.Publish(With(("pauseRooms", "true"), ("pauseJoining", "true"), ("pauseMiniGames", "true"), ("pauseContact", "true")).Overrides);
        Refuse(503, "paused-rooms", SiteGate.RequireNewRooms);
        Refuse(503, "paused-joining", SiteGate.RequireJoining);
        Refuse(503, "paused-minigames", SiteGate.RequireMiniGames);
        Refuse(503, "paused-contact", SiteGate.RequireContact);
        Site.Publish(With(("contactForm", "false"), ("pilotFeedback", "false")).Overrides);
        Refuse(503, "paused-contact", SiteGate.RequireContact);
        Refuse(503, "feature-off", SiteGate.RequirePilotFeedback);
        SiteGate.RequireNewRooms();
        Site.Reset();
        SiteGate.RequireNewRooms();
    }

    private static Quiz Build(int rounds, int perRound = 1, string? answerStyle = null, string? questionStyle = null, string? revealStyle = null,
        string? miniGame = null, string[]? teams = null, int photos = 0)
    {
        QuizQuestion Question(int index) =>
            miniGame is not null ? new("Mini", 60, false, false, [], [], "minigame", MiniGame: miniGame)
            : index < photos ? new("Foto", 20, false, false, [], [], Media: new("memory", "", "Herinnering"))
            : new("Wie?", 20, false, false, [], [], AnswerStyle: questionStyle);
        var list = Enumerable.Range(0, rounds).Select(round => new QuizRound($"Ronde {round + 1}", "", 1,
            [.. Enumerable.Range(0, perRound).Select(Question)])).ToArray();
        return new("Quiz", "party", true, true, false, false, list, teams, AnswerStyle: answerStyle, RevealStyle: revealStyle);
    }

    private static void QuizLimits()
    {
        Site.Reset();
        Check(QuizRules.Validate(Build(12, 5)).Rounds.Length == 12, "A quiz at the former maximum must stay valid by default.");
        Reject(400, () => QuizRules.Validate(Build(13)));
        Reject(400, () => QuizRules.Validate(Build(12, 6)));
        var big = QuizRules.Validate(Build(12, 5));
        var oldTeams = QuizRules.Validate(Build(1, teams: ["A", "B", "C", "D"]));
        var oldPhotos = QuizRules.Validate(Build(1, 3, photos: 3));

        Site.Publish(With(("quizMaxRounds", "3"), ("quizMaxQuestions", "6"), ("quizMaxTeams", "2"), ("quizMaxMemoryPhotos", "1")).Overrides);
        Check(QuizRules.Validate(Build(3, 2)).Rounds.Length == 3, "A quiz within the lowered limits must be saved.");
        Reject(400, () => QuizRules.Validate(Build(4)));
        Reject(400, () => QuizRules.Validate(Build(3, 3)));
        Reject(400, () => QuizRules.Validate(Build(1, 2, teams: ["A", "B", "C"])));
        Reject(400, () => QuizRules.Validate(Build(1, 3, photos: 2)));
        var message = Capture(() => QuizRules.Validate(Build(4)));
        Check(message.Contains('3') && message.Contains('6'), "The refusal must name the limits that apply now.");

        Check(QuizRules.Validate(Build(12, 5), big).Rounds.Length == 12, "A stored quiz above the lowered limits must still be saved as it is.");
        Check(QuizRules.Validate(Build(10, 5), big).Rounds.Length == 10, "A stored quiz may shrink.");
        Reject(400, () => QuizRules.Validate(Build(13, 5), big));
        Check(QuizRules.Validate(oldTeams, oldTeams).Teams!.Length == 4, "A stored quiz keeps the teams it already has.");
        Reject(400, () => QuizRules.Validate(oldTeams));
        Check(QuizRules.Validate(oldPhotos, oldPhotos).Rounds[0].Questions.Length == 3, "A stored quiz keeps the memory photos it already has.");
        Reject(400, () => QuizRules.Validate(oldPhotos));
        Site.Reset();
    }

    private static void Styles()
    {
        Site.Reset();
        var stored = QuizRules.Validate(Build(1, answerStyle: "gameshow", questionStyle: "arcade", revealStyle: "podium"));
        Site.Publish(With(("answerStylesOff", "[\"gameshow\",\"arcade\"]"), ("revealStylesOff", "[\"podium\"]"), ("miniGamesOff", "[\"clock\"]")).Overrides);
        Reject(400, () => QuizRules.Validate(Build(1, answerStyle: "gameshow")));
        Reject(400, () => QuizRules.Validate(Build(1, questionStyle: "arcade")));
        Reject(400, () => QuizRules.Validate(Build(1, revealStyle: "podium")));
        Check(Capture(() => QuizRules.Validate(Build(1, answerStyle: "gameshow"))).Length > 0 &&
            CodeOf(() => QuizRules.Validate(Build(1, answerStyle: "gameshow"))) == "style-off", "A refused style must carry a stable code.");
        Check(QuizRules.Validate(Build(1, answerStyle: "bubbles", revealStyle: "bars")).AnswerStyle == "bubbles", "Styles that stay on are accepted.");
        Check(QuizRules.Validate(Build(1, answerStyle: "classic")).AnswerStyle == "classic" && QuizRules.Validate(Build(1)).AnswerStyle == "classic",
            "The default style is always available.");
        Check(QuizRules.Validate(Build(1, answerStyle: "surprise")).AnswerStyle == "surprise", "Surprise stays available.");
        Check(QuizRules.Validate(stored, stored).AnswerStyle == "gameshow", "A quiz that already used a switched-off style can still be saved.");

        Check(QuizRules.EffectiveStyle(null, "gameshow", QuizRules.AnswerStyles, 1) == "classic" &&
            QuizRules.EffectiveStyle("arcade", null, QuizRules.AnswerStyles, 1) == "classic" &&
            QuizRules.EffectiveStyle(null, "podium", QuizRules.RevealStyles, 1) == "bars",
            "A switched-off style must fall back to the default on screen.");
        Check(QuizRules.EffectiveStyle(null, "bubbles", QuizRules.AnswerStyles, 1) == "bubbles", "A style that stays on must be shown.");
        for (var number = 0; number < 12; number++)
        {
            var surprise = QuizRules.EffectiveStyle(null, "surprise", QuizRules.AnswerStyles, number);
            Check(surprise is "bubbles" or "wanted", "Surprise must only rotate through the styles that are on.");
            var reveal = QuizRules.EffectiveStyle(null, "surprise", QuizRules.RevealStyles, number);
            Check(reveal != "podium" && reveal != "bars" && reveal != "surprise", "Surprise must skip a switched-off reveal.");
        }
        Site.Publish(With(("answerStylesOff", "[\"gameshow\",\"bubbles\",\"wanted\",\"arcade\"]")).Overrides);
        Check(QuizRules.EffectiveStyle(null, "surprise", QuizRules.AnswerStyles, 5) == "classic", "With every other style off surprise falls back to the default.");

        Site.Publish(With(("miniGamesOff", "[\"clock\"]")).Overrides);
        Reject(400, () => QuizRules.Validate(Build(1, miniGame: "clock")));
        Check(CodeOf(() => QuizRules.Validate(Build(1, miniGame: "clock"))) == "minigame-off", "A refused mini-game must carry a stable code.");
        Check(QuizRules.Validate(Build(1, miniGame: "mole")).Rounds[0].Questions[0].MiniGame == "mole", "Other mini-games stay available.");
        Site.Reset();
        var withClock = QuizRules.Validate(Build(1, miniGame: "clock"));
        Site.Publish(With(("miniGamesOff", "[\"clock\"]")).Overrides);
        Check(QuizRules.Validate(withClock, withClock).Rounds[0].Questions[0].MiniGame == "clock", "A quiz that already has a switched-off mini-game can still be saved.");
        Site.Reset();
    }

    private static void Live()
    {
        Site.Reset();
        var game = new Game("test", 120, false, false, Tokens.Hash("host"), Tokens.Hash("screen"));
        Site.Publish(With(("maxPlayers", "2")).Overrides);
        game.Join(new(Guid.NewGuid(), "Anna", Tokens.Hash("anna")));
        game.Join(new(Guid.NewGuid(), "Bram", Tokens.Hash("bram")));
        Reject(409, () => game.Join(new(Guid.NewGuid(), "Cato", Tokens.Hash("cato"))));
        Site.Reset();
        game.Join(new(Guid.NewGuid(), "Cato", Tokens.Hash("cato")));

        Site.Publish(With(("chatMaxText", "100"), ("chatMaxMessages", "30"), ("chatBurst", "3")).Overrides);
        Check(SupportChatRules.MaxText == 100 && SupportChatRules.MaxMessages == 30 && SupportChatRules.BurstLimit == 3,
            "The support chat limits must follow the settings.");
        Site.Reset();
        Check(SupportChatRules.MaxText == 1000, "A reset must restore the support chat limit.");

        Site.Publish(With(("scoreboardDefaultHours", "5"), ("scoreboardMaxHours", "8")).Overrides);
        Check(ScoreboardTokens.Lifetime(null) == TimeSpan.FromHours(5) && ScoreboardTokens.Lifetime(100) == TimeSpan.FromHours(8) &&
            ScoreboardTokens.Lifetime(2) == TimeSpan.FromHours(2), "The scoreboard lifetime must follow the settings.");
        Site.Reset();

        var moment = new DateTimeOffset(2026, 5, 1, 12, 0, 0, TimeSpan.Zero);
        var limiter = new AccessLimiter(new AccessLimits(100, 100, 100, 100), () => moment, () => Site.Current.Access);
        Check(limiter.TryRequestFromNetwork("1.1.1.1") && limiter.TryRequestFromNetwork("1.1.1.1") && limiter.TryRequestFromNetwork("1.1.1.1"),
            "The live limits start at the defaults.");
        Site.Publish(With(("accessPerIpHour", "3")).Overrides);
        Check(!limiter.TryRequestFromNetwork("1.1.1.1"), "A lowered limit must apply to the next request.");
        Site.Reset();
        Check(limiter.TryRequestFromNetwork("1.1.1.1"), "A reset must apply to the next request.");

        var budgetSetting = 2;
        var budget = new MailBudget(2, TimeSpan.Zero, () => budgetSetting);
        Check(budget.Reserve(moment) == TimeSpan.Zero && budget.Reserve(moment.AddSeconds(15)) == TimeSpan.Zero &&
            budget.Reserve(moment.AddSeconds(30)) > TimeSpan.Zero, "The mail budget must hold at its setting.");
        budgetSetting = 4;
        Check(budget.PerHour == 4 && budget.Reserve(moment.AddSeconds(45)) == TimeSpan.Zero, "A raised mail budget must apply at once.");
    }

    private static void Refuse(SiteField field, string json)
    {
        try
        {
            SiteSettings.Parse(field, JsonDocument.Parse(json).RootElement);
        }
        catch (GameError error) when (error.Status == 400 && error.Code == "setting-invalid")
        {
            return;
        }
        throw new InvalidOperationException($"{field.Key} must refuse {json}.");
    }

    private static void Refuse(int status, string code, Action gate)
    {
        try
        {
            gate();
        }
        catch (GameError error) when (error.Status == status && error.Code == code && error.Message.Length > 0)
        {
            return;
        }
        throw new InvalidOperationException($"The gate must refuse with {status} and {code}.");
    }

    private static string Capture(Action action)
    {
        try { action(); }
        catch (GameError error) { return error.Message; }
        throw new InvalidOperationException("The action must be refused.");
    }

    private static string? CodeOf(Action action)
    {
        try { action(); }
        catch (GameError error) { return error.Code; }
        throw new InvalidOperationException("The action must be refused.");
    }

    private static void Reject(int status, Action action)
    {
        try { action(); }
        catch (GameError error) when (error.Status == status) { return; }
        throw new InvalidOperationException($"The action must be refused with {status}.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
