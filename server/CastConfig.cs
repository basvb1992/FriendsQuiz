using System.Text.RegularExpressions;

namespace FriendsQuiz;

// Chromecast is optional: it is enabled only when Cast:ApplicationId (env Cast__ApplicationId) holds a valid id.
internal static partial class CastConfig
{
    public const string Namespace = "urn:x-cast:app.roundmates.pairing";

    [GeneratedRegex(@"^[A-Za-z0-9]{8}\z")]
    private static partial Regex ApplicationIdPattern();

    public static string? ApplicationId(IConfiguration configuration)
    {
        var id = configuration["Cast:ApplicationId"]?.Trim();
        return id is not null && ApplicationIdPattern().IsMatch(id) ? id : null;
    }

    public static void Map(WebApplication app)
    {
        var applicationId = ApplicationId(app.Configuration);
        if (applicationId is null && !string.IsNullOrWhiteSpace(app.Configuration["Cast:ApplicationId"]))
            app.Logger.LogWarning("Cast:ApplicationId is not a valid 8-character Cast application id; Chromecast support is disabled.");

        // No secrets: only the public application id and the message namespace. The id is read once at startup.
        app.MapGet("/api/cast/config", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var enabled = applicationId is not null && Site.Current.CastOn;
            return Results.Ok(new { enabled, applicationId = enabled ? applicationId : null, @namespace = Namespace });
        });
    }
}
