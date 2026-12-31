namespace FriendsQuiz;

// The administrator's side of the announcement and maintenance mode: read, preview, publish, start maintenance and the one stop.
// Everything needs the administrator; the group's filter adds the same-origin header to every write.
internal static class SiteNoticeEndpoints
{
    public static void Map(RouteGroupBuilder host)
    {
        host.MapGet("/admin/notice", async (HttpContext http, HostAccess access, SiteNoticeStore store, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(Describe(await store.Read(ct)));
        }).RequireRateLimiting("hostmanage");
        // Checks a draft exactly as publishing would, without saving anything, so the console can show it before it goes live.
        host.MapPost("/admin/notice/announcement/preview", (AnnouncementDraft draft, HttpContext http, HostAccess access) =>
        {
            access.RequireAdministrator(http);
            var now = DateTimeOffset.UtcNow;
            return Results.Ok(Announcement(draft.Validate(now), now));
        }).RequireRateLimiting("hostmanage");
        host.MapPut("/admin/notice/announcement", async (AnnouncementDraft draft, HttpContext http, HostAccess access, SiteNoticeStore store,
            CancellationToken ct) =>
        {
            var actor = access.RequireAdministrator(http);
            var announcement = draft.Validate(DateTimeOffset.UtcNow);
            return Results.Ok(Describe(await store.Publish(announcement, http.Request.Headers.IfMatch, actor, ct)));
        }).RequireRateLimiting("hostmanage");
        host.MapPut("/admin/notice/maintenance", async (MaintenanceDraft draft, HttpContext http, HostAccess access, SiteNoticeStore store,
            CancellationToken ct) =>
        {
            var actor = access.RequireAdministrator(http);
            var until = NoticeRules.MaintenanceEnd(draft.UntilUtc, DateTimeOffset.UtcNow);
            return Results.Ok(Describe(await store.StartMaintenance(until, http.Request.Headers.IfMatch, actor, ct)));
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/admin/notice/stop", async (HttpContext http, HostAccess access, SiteNoticeStore store, CancellationToken ct) =>
        {
            var actor = access.RequireAdministrator(http);
            return Results.Ok(Describe(await store.StopAll(actor, ct)));
        }).RequireRateLimiting("hostmanage");
    }

    // What every visitor may know: the announcement that is live right now and whether maintenance is on, never who set it.
    internal static object? PublicNotice(SiteNotice notice, DateTimeOffset now) => notice.Live(now) is { } live
        ? new { text = live.Text, severity = live.Severity, audience = live.Audience, endsUtc = live.EndsUtc, revision = live.Revision } : null;

    internal static object? PublicMaintenance(SiteNotice notice, DateTimeOffset now) => notice.ActiveMaintenance(now) is { } maintenance
        ? new { untilUtc = maintenance.UntilUtc } : null;

    private static object? Announcement(NoticeAnnouncement? announcement, DateTimeOffset now) => announcement is null ? null : new
    {
        text = announcement.Text,
        severity = announcement.Severity,
        audience = announcement.Audience,
        startsUtc = announcement.StartsUtc,
        endsUtc = announcement.EndsUtc,
        revision = announcement.Revision,
        status = announcement.Status(now),
    };

    private static object Describe(SavedNotice saved)
    {
        var now = DateTimeOffset.UtcNow;
        return new
        {
            version = saved.Version,
            maxText = NoticeRules.MaxText,
            announcement = Announcement(saved.Notice.Announcement, now),
            maintenance = saved.Notice.Maintenance is { } maintenance
                ? new { sinceUtc = maintenance.SinceUtc, untilUtc = maintenance.UntilUtc, active = maintenance.Active(now) } : null,
        };
    }

    private sealed record AnnouncementDraft(Dictionary<string, string?>? Text, string? Severity, string? Audience, DateTimeOffset? StartsUtc, DateTimeOffset? EndsUtc)
    {
        public NoticeAnnouncement Validate(DateTimeOffset now) => NoticeRules.Announcement(Text, Severity, Audience, StartsUtc, EndsUtc, now);
    }

    private sealed record MaintenanceDraft(DateTimeOffset? UntilUtc);
}
