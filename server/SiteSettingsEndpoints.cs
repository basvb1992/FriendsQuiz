using System.Text.Json;

namespace FriendsQuiz;

// The site settings: the administrator's read and per-section save, the trail of changes, and the small public read the client uses
// to hide what is switched off. Everything here that is not public needs the administrator; the group's filter adds the same-origin
// header to every write.
internal static class SiteSettingsEndpoints
{
    public static void Map(RouteGroupBuilder host)
    {
        SiteNoticeEndpoints.Map(host);
        host.MapGet("/admin/settings", async (HttpContext http, HostAccess access, SiteSettingsStore store, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(Describe(await store.Read(ct)));
        }).RequireRateLimiting("hostmanage");
        host.MapPut("/admin/settings/{section}", async (string section, SiteSectionUpdate update, HttpContext http, HostAccess access,
            SiteSettingsStore store, CancellationToken ct) =>
        {
            var actor = access.RequireAdministrator(http);
            var saved = await store.Save(section, update.Values ?? [], http.Request.Headers.IfMatch, actor, ct);
            return Results.Ok(Describe(saved));
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/settings/audit", async (HttpContext http, HostAccess access, SiteSettingsStore store, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await store.Audit(ct));
        }).RequireRateLimiting("hostmanage");
    }

    // What every visitor may know: what is on or off, never an account, a limit or a count.
    public static void MapPublic(WebApplication app)
    {
        app.MapGet("/api/site", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "public, max-age=15";
            return Results.Ok(PublicView(Site.Current, Notices.Current, DateTimeOffset.UtcNow));
        });
    }

    internal static object PublicView(SiteSettings settings, SiteNotice notice, DateTimeOffset now) => new
    {
        notice = SiteNoticeEndpoints.PublicNotice(notice, now),
        maintenance = SiteNoticeEndpoints.PublicMaintenance(notice, now),
        miniGamesOff = settings.Set("miniGamesOff"),
        answerStylesOff = settings.Set("answerStylesOff"),
        revealStylesOff = settings.Set("revealStylesOff"),
        reactions = settings.ReactionsOn,
        cast = settings.CastOn,
        contactForm = settings.ContactFormOn && !settings.PauseContact,
        pilotFeedback = settings.PilotFeedbackOn,
        pauseRooms = settings.PauseRooms,
        pauseJoining = settings.PauseJoining,
        pauseMiniGames = settings.PauseMiniGames,
    };

    private static object Describe(SavedSiteSettings saved)
    {
        var settings = new SiteSettings(saved.Overrides, Site.Baseline);
        return new
        {
            version = saved.Version,
            fields = SiteFields.All.Select(field => new
            {
                key = field.Key,
                section = field.Section,
                kind = field.Kind.ToString().ToLowerInvariant(),
                value = settings.Value(field.Key),
                @default = settings.Default(field.Key),
                overridden = settings.Overridden(field.Key),
                min = field.Kind == SiteKind.Number ? field.Min : (long?)null,
                max = field.Kind == SiteKind.Number ? field.Max : (long?)null,
                options = field.Options,
            }),
        };
    }

    private sealed record SiteSectionUpdate(Dictionary<string, JsonElement>? Values);
}
