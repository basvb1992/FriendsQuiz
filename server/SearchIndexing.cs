using System.Security;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace FriendsQuiz;

// What search engines may index. Only the public pages are indexable: the home page (with or without campaign parameters such as
// utm_*, fbclid or ref, which all canonicalise to the page itself), its language versions /en/ and /es/, /borrel/, the friends' night pages /vriendenavond/, /en/game-night/ and /es/noche-de-amigos/ and the legal pages /privacy/, /voorwaarden/ and /contact/
// (drafts, but meant to be found). Everything else the server answers is part of the
// app: functional query parameters (room, host, screen, ...), /tv, the Cast receiver, the API, the SignalR hub and every other
// path that is served the app shell. Those get X-Robots-Tag: noindex, nofollow. The header, not robots.txt, keeps app pages out of
// the index, because a crawler that is not allowed to fetch a page never sees its noindex. robots.txt therefore only closes the
// endpoints that are no pages at all.
internal static class SearchIndexing
{
    public const string NoIndexValue = "noindex, nofollow";

    // The pages that exist, answer 200 and are meant to be found. /ontdek/ is not one of them: it redirects to /.
    private static readonly string[] SitemapPaths = ["/", "/en/", "/es/", "/borrel/", "/vriendenavond/", "/en/game-night/", "/es/noche-de-amigos/", "/privacy/", "/voorwaarden/", "/contact/"];

    // The home page in its three languages; every one of them lists all three as alternates.
    private static readonly (string Language, string Path)[] HomeLanguages = [("nl", "/"), ("en", "/en/"), ("es", "/es/")];

    // The friends' night in its three languages: /vriendenavond/, /en/game-night/ and /es/noche-de-amigos/, each written separately with
    // its own copy and questions. They are real equivalents of each other, so each lists all three plus x-default (the Dutch page, like
    // the home page). /borrel/ is an 18+ drinks quiz and no equivalent, so it carries no alternates.
    private static readonly (string Language, string Path)[] OccasionLanguages = [("nl", "/vriendenavond/"), ("en", "/en/game-night/"), ("es", "/es/noche-de-amigos/")];

    private static readonly string[] PublicPaths = ["", "/en", "/es", "/borrel", "/vriendenavond", "/en/game-night", "/es/noche-de-amigos", "/privacy", "/voorwaarden", "/contact"];

    private static readonly string[] AppPaths = ["/api", "/live", "/health", "/tv", "/cast-receiver"];

    // Parameters that open an app screen or room (client/src/App.tsx and its sub-pages). Campaign parameters are deliberately absent.
    private static readonly HashSet<string> FunctionalParameters = new(StringComparer.OrdinalIgnoreCase)
    {
        "room", "host", "screen", "scoreboard", "tv", "account", "contact", "token", "minigame", "join", "demo", "preview",
        "stage", "test", "tab", "topic", "quiz", "invite", "activate", "request", "game", "level", "view",
    };

    public static bool NoIndex(PathString path, QueryString query)
    {
        foreach (var key in QueryKeys(query))
            if (FunctionalParameters.Contains(key)) return true;
        var value = (path.Value ?? "").TrimEnd('/');
        if (PublicPaths.Contains(value, StringComparer.OrdinalIgnoreCase)) return false;
        foreach (var app in AppPaths)
            if (path.StartsWithSegments(app, StringComparison.OrdinalIgnoreCase)) return true;
        // Files (assets, images, robots.txt, the sitemap) stay as they are; any other path is the app shell, not a page. The HTML files
        // behind the pages (home.html, .../index.html) are duplicates of their pages and are kept out.
        var extension = Path.GetExtension(value);
        return extension.Length == 0 || extension.Equals(".html", StringComparison.OrdinalIgnoreCase);
    }

    // The public home page is its own, prerendered HTML file (home.html); the app shell answers every other request for /. Anything
    // with an app parameter, such as ?room=, ?join=1 or ?demo=1, is the app. Campaign parameters and unknown ones keep the home page.
    public static bool IsPublicHome(HttpRequest request) =>
        (HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method)) &&
        (request.Path.Value ?? "").TrimEnd('/').Length == 0 &&
        !QueryKeys(request.QueryString).Any(FunctionalParameters.Contains);

    // /ontdek/ was a second home page with the same content. The home page replaces it; campaign parameters travel along.
    public static string? Redirect(HttpRequest request) =>
        request.Path.StartsWithSegments("/ontdek", StringComparison.OrdinalIgnoreCase)
            ? $"{request.PathBase.ToUriComponent()}/{request.QueryString.ToUriComponent()}"
            : null;

    public static string Robots(string? origin)
    {
        var text = new StringBuilder("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /cast-receiver/\nDisallow: /live\nDisallow: /tv\n");
        if (origin is not null) text.Append($"\nSitemap: {origin}/sitemap.xml\n");
        return text.ToString();
    }

    // Without a configured public origin there are no absolute URLs to list, so there is no sitemap.
    public static string? Sitemap(string? origin)
    {
        if (origin is null) return null;
        var text = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:xhtml=\"http://www.w3.org/1999/xhtml\">\n");
        foreach (var path in SitemapPaths)
        {
            text.Append($"  <url><loc>{SecurityElement.Escape(origin + path)}</loc>");
            var group = HomeLanguages.Any(home => home.Path == path) ? HomeLanguages : OccasionLanguages.Any(page => page.Path == path) ? OccasionLanguages : null;
            if (group is not null)
            {
                foreach (var (language, alternate) in group)
                    text.Append($"<xhtml:link rel=\"alternate\" hreflang=\"{language}\" href=\"{SecurityElement.Escape(origin + alternate)}\"/>");
                if (group == HomeLanguages) text.Append($"<xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"{SecurityElement.Escape(origin + "/")}\"/>");
                else text.Append($"<xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"{SecurityElement.Escape(origin + group[0].Path)}\"/>");
            }
            text.Append("</url>\n");
        }
        return text.Append("</urlset>\n").ToString();
    }

    public static void Use(IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        if (Redirect(context.Request) is { } target)
        {
            context.Response.Redirect(target, permanent: true);
            return;
        }
        if (NoIndex(context.Request.Path, context.Request.QueryString)) context.Response.Headers["X-Robots-Tag"] = NoIndexValue;
        await next(context);
    });

    public static void Map(IEndpointRouteBuilder endpoints, CanonicalHost host)
    {
        string[] methods = ["GET", "HEAD"];
        endpoints.MapMethods("/", methods, (HttpContext context) =>
        {
            var files = context.RequestServices.GetRequiredService<IWebHostEnvironment>().WebRootFileProvider;
            var file = IsPublicHome(context.Request) ? files.GetFileInfo("home.html") : files.GetFileInfo("index.html");
            if (!file.Exists) file = files.GetFileInfo("index.html");
            return file.Exists ? Results.File(file.CreateReadStream(), "text/html; charset=utf-8") : Results.NotFound();
        });
        endpoints.MapMethods("/robots.txt", methods, (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "public, max-age=3600";
            return Results.Text(Robots(host.Origin), "text/plain", Encoding.UTF8);
        });
        endpoints.MapMethods("/sitemap.xml", methods, (HttpContext context) =>
        {
            if (Sitemap(host.Origin) is not { } xml) return Results.NotFound();
            context.Response.Headers.CacheControl = "public, max-age=3600";
            return Results.Text(xml, "application/xml", Encoding.UTF8);
        });
    }

    private static IEnumerable<string> QueryKeys(QueryString query) =>
        Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseNullableQuery(query.Value) is { } parsed ? parsed.Keys : [];
}
