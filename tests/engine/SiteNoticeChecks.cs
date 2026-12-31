using FriendsQuiz;

// The announcement and the maintenance mode: plain text only, bounded dates, a live window that is decided by the clock, a stored value that
// survives a round trip (and a damaged one shows nothing), a trail that never carries the text, and the one gate that refuses new rooms and
// new access requests during maintenance while a pause switch still works next to it.
internal static class SiteNoticeChecks
{
    private static readonly DateTimeOffset Now = new(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);

    public static void Run()
    {
        try
        {
            Rules();
            PlainText();
            Window();
            Stored();
            Trail();
            Gate();
        }
        finally
        {
            Notices.Reset();
            Site.Reset();
        }
    }

    private static NoticeAnnouncement Make(string dutch = "Vanavond even onderhoud.", string? english = null, string severity = "info", string audience = "everyone",
        DateTimeOffset? starts = null, DateTimeOffset? ends = null) =>
        NoticeRules.Announcement(new Dictionary<string, string?> { ["nl"] = dutch, ["en"] = english }, severity, audience, starts, ends, Now);

    private static void Rules()
    {
        var announcement = Make("  Vanavond \n even   onderhoud. ", "Maintenance tonight.");
        Check(announcement.Text["nl"] == "Vanavond even onderhoud." && announcement.Text["en"] == "Maintenance tonight." && !announcement.Text.ContainsKey("es"),
            "The text is trimmed, whitespace collapses and an empty language is left out.");
        Reject("notice-invalid", () => NoticeRules.Announcement(new Dictionary<string, string?> { ["en"] = "Only English" }, "info", "everyone", null, null, Now));
        Reject("notice-invalid", () => NoticeRules.Announcement(null, "info", "everyone", null, null, Now));
        Reject("notice-invalid", () => NoticeRules.Announcement(new Dictionary<string, string?> { ["nl"] = "Hallo", ["fr"] = "Salut" }, "info", "everyone", null, null, Now));
        Reject("notice-invalid", () => Make(severity: "critical"));
        Reject("notice-invalid", () => Make(audience: "admins"));
        Reject("notice-invalid", () => Make(ends: Now.AddMinutes(-1)));
        Reject("notice-invalid", () => Make(ends: Now.AddDays(366)));
        Reject("notice-invalid", () => Make(starts: Now.AddDays(366)));
        Reject("notice-invalid", () => Make(starts: Now.AddHours(5), ends: Now.AddHours(4)));
        Check(Make(starts: Now.AddHours(1), ends: Now.AddHours(2)).StartsUtc == Now.AddHours(1), "A start before the end is accepted.");
        Check(Make(new string('a', NoticeRules.MaxText)).Text["nl"].Length == NoticeRules.MaxText, "A text of exactly the maximum length is accepted.");
        Reject("notice-invalid", () => Make(new string('a', NoticeRules.MaxText + 1)));
        Check(NoticeRules.MaintenanceEnd(null, Now) is null && NoticeRules.MaintenanceEnd(Now.AddHours(2), Now) == Now.AddHours(2),
            "Maintenance may be open-ended or have an end time.");
        Reject("notice-invalid", () => NoticeRules.MaintenanceEnd(Now.AddMinutes(-1), Now));
        Reject("notice-invalid", () => NoticeRules.MaintenanceEnd(Now.AddDays(15), Now));
    }

    private static void PlainText()
    {
        foreach (var bad in new[]
        {
            "<b>Let op</b>", "a < b", "<script>alert(1)</script>", "Kijk op https://example.com", "Ga naar www.example.nl", "Mail ons: iemand@example.com",
            "javascript:alert(1)", "Zie roundmates.app voor meer", "x\u0007y", "Tekst met \u202e omkering",
        })
            Reject("notice-invalid", () => Make(bad));
        foreach (var good in new[] { "Om 20:30 uur is het weer rustig.", "Tot ca. 21.30 uur.", "Quizzen & spelen kan gewoon door." })
            Check(Make(good).Text["nl"] == good, $"A plain sentence must be accepted: {good}");
    }

    private static void Window()
    {
        var live = Make();
        Check(live.Status(Now) == "live", "An announcement without dates is live.");
        var scheduled = Make(starts: Now.AddHours(1));
        Check(scheduled.Status(Now) == "scheduled" && scheduled.Status(Now.AddHours(1)) == "live", "It becomes live at its start.");
        var ending = Make(ends: Now.AddHours(1));
        Check(ending.Status(Now) == "live" && ending.Status(Now.AddHours(1)) == "ended" && ending.Status(Now.AddHours(2)) == "ended", "It ends at its end time.");
        var notice = new SiteNotice(ending, null);
        Check(notice.Live(Now) == ending && notice.Live(Now.AddHours(1)) is null && SiteNotice.None.Live(Now) is null, "Only a live announcement is shown.");
        var maintenance = new NoticeMaintenance(Now, Now.AddHours(1));
        var open = new NoticeMaintenance(Now, null);
        Check(maintenance.Active(Now) && !maintenance.Active(Now.AddHours(1)) && open.Active(Now.AddYears(1)), "Maintenance ends by itself at its end time.");
        Check(new SiteNotice(null, maintenance).ActiveMaintenance(Now.AddHours(2)) is null && new SiteNotice(null, open).ActiveMaintenance(Now) == open,
            "Expired maintenance no longer counts.");
    }

    private static void Stored()
    {
        var notice = new SiteNotice(Make("Nederlands", "English", "warning", "quizmasters", Now.AddHours(1), Now.AddHours(3)), new NoticeMaintenance(Now, Now.AddHours(2)));
        var again = NoticeStorage.Parse(NoticeStorage.Serialize(notice));
        Check(again.Announcement is { } a && a.Text["nl"] == "Nederlands" && a.Text["en"] == "English" && a.Severity == "warning" && a.Audience == "quizmasters" &&
            a.StartsUtc == Now.AddHours(1) && a.EndsUtc == Now.AddHours(3) && again.Maintenance == notice.Maintenance, "A stored notice must survive a round trip.");
        Check(NoticeStorage.Parse(null) == SiteNotice.None && NoticeStorage.Parse("") == SiteNotice.None && NoticeStorage.Parse("{}").Announcement is null,
            "Nothing stored means nothing is shown.");
        Check(NoticeStorage.Parse("""{"announcement":{"text":{"en":"no dutch"},"severity":"info","audience":"everyone"}}""").Announcement is null,
            "An announcement without Dutch text is not shown.");
        Check(NoticeStorage.Parse("""{"announcement":{"text":{"nl":"ok"},"severity":"loud","audience":"everyone"}}""").Announcement is null,
            "An announcement with an unknown severity is not shown.");
        Check(NoticeStorage.Parse("""{"announcement":{"text":{"nl":"ok","xx":"stray"},"severity":"info","audience":"everyone"}}""").Announcement is { } kept &&
            kept.Text.Count == 1, "An unknown language is dropped from a stored announcement.");
    }

    private static void Trail()
    {
        var before = SiteNotice.None;
        var announcement = Make("Geheim onderwerp", "Secret subject", "warning", "players", Now, Now.AddDays(1));
        var changes = NoticeStorage.Changes(before, new SiteNotice(announcement, null));
        Check(changes.Count == 1 && changes[0].Section == "announcement" && changes[0].Key == "status" && changes[0].Old == "uit" &&
            changes[0].New.StartsWith("aan · players · warning · NL/EN · ") && changes[0].New.EndsWith($"#{announcement.Revision}"), "Publishing is one line with who it is for.");
        Check(!changes[0].New.Contains("Geheim") && !changes[0].New.Contains("Secret"), "The trail never carries the announcement text.");
        Check(NoticeStorage.Changes(new SiteNotice(announcement, null), new SiteNotice(announcement, null)).Count == 0, "No change is no line.");
        var edited = Make("Ander onderwerp", "Secret subject", "warning", "players", Now, Now.AddDays(1));
        Check(NoticeStorage.Changes(new SiteNotice(announcement, null), new SiteNotice(edited, null)).Count == 1 && announcement.Revision != edited.Revision,
            "A changed text is a change with another revision.");
        var maintenance = NoticeStorage.Changes(SiteNotice.None, new SiteNotice(null, new NoticeMaintenance(Now, Now.AddHours(2))));
        Check(maintenance.Count == 1 && maintenance[0].Section == "maintenance" && maintenance[0].New == "aan · until 2026-06-01 14:00Z", "Maintenance is its own line.");
        var stopped = NoticeStorage.Changes(new SiteNotice(announcement, new NoticeMaintenance(Now, null)), SiteNotice.None);
        Check(stopped.Count == 2 && stopped.All(change => change.New == "uit"), "The one stop turns both off, one line each.");
    }

    private static void Gate()
    {
        Notices.Reset();
        Site.Reset();
        SiteGate.RequireNewRooms();
        SiteGate.RequireAccessRequests();
        Notices.Publish(new SiteNotice(null, new NoticeMaintenance(DateTimeOffset.UtcNow.AddMinutes(-1), null)));
        Check(Refuse(SiteGate.RequireNewRooms) is { Status: 503, Code: "maintenance", Until: null }, "Maintenance refuses new rooms with its own code.");
        Check(Refuse(SiteGate.RequireAccessRequests) is { Status: 503, Code: "maintenance" }, "Maintenance refuses new access requests.");
        SiteGate.RequireJoining();
        SiteGate.RequireMiniGames();
        SiteGate.RequireContact();
        var until = DateTimeOffset.UtcNow.AddHours(2);
        Notices.Publish(new SiteNotice(null, new NoticeMaintenance(DateTimeOffset.UtcNow, until)));
        Check(Refuse(SiteGate.RequireNewRooms).Until == until, "The refusal carries the end time so the client can name it.");
        Notices.Publish(new SiteNotice(null, new NoticeMaintenance(DateTimeOffset.UtcNow.AddHours(-2), DateTimeOffset.UtcNow.AddMinutes(-1))));
        SiteGate.RequireNewRooms();
        SiteGate.RequireAccessRequests();
        Notices.Publish(new SiteNotice(Make(), null));
        SiteGate.RequireNewRooms();
        Notices.Reset();
        Site.Publish(new SiteSettings().Apply("features", new Dictionary<string, System.Text.Json.JsonElement>
        {
            ["pauseRooms"] = System.Text.Json.JsonDocument.Parse("true").RootElement.Clone(),
        }).Settings.Overrides);
        Check(Refuse(SiteGate.RequireNewRooms).Code == "paused-rooms", "The pause switch and maintenance share one gate.");
        SiteGate.RequireAccessRequests();
    }

    private static GameError Refuse(Action action)
    {
        try { action(); }
        catch (GameError error) { return error; }
        throw new InvalidOperationException("The action must be refused.");
    }

    private static void Reject(string code, Action action)
    {
        try { action(); }
        catch (GameError error) when (error.Code == code) { return; }
        throw new InvalidOperationException($"The action must be refused with {code}.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
