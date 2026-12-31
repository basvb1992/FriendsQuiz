using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace FriendsQuiz;

// The frontend has several Vite entries: the app itself, the promo pages and the Chromecast receiver. Every entry except the app
// is a directory with its own index.html. The route that serves the app shell is matched as an endpoint before the static file
// middleware runs, so without a route per directory those pages would all be answered with the app shell.
internal static class StaticEntries
{
    public static string[] Find(string? webRoot)
    {
        if (webRoot is null || !Directory.Exists(webRoot)) return [];
        return [.. Directory.EnumerateDirectories(webRoot)
            .Select(directory => Path.GetFileName(directory))
            .Where(name => IsRouteSegment(name) && File.Exists(Path.Combine(webRoot, name, "index.html")))
            .Order(StringComparer.Ordinal)];
    }

    // The language pages of the home page and the Dutch friends' night page are exact: /en/, /es/ and /vriendenavond/ are pages, anything below them is not.
    private static readonly string[] ExactEntries = ["en", "es", "vriendenavond"];

    // The occasion pages inside those directories; like the language pages they are exact, and without the trailing slash they are
    // answered with the page instead of the app shell.
    private static readonly string[] OccasionPages = ["en/game-night", "es/noche-de-amigos"];

    public static void MapFallbacks(IEndpointRouteBuilder endpoints, string? webRoot)
    {
        foreach (var name in Find(webRoot))
            endpoints.MapFallbackToFile(ExactEntries.Contains(name) ? name : $"{name}/{{**path:nonfile}}", $"{name}/index.html");
        foreach (var page in OccasionPages)
            if (webRoot is not null && File.Exists(Path.Combine(webRoot, page, "index.html"))) endpoints.MapFallbackToFile(page, $"{page}/index.html");
        // The app lives on / (and /tv). Any other path still gets the app shell, but with status 404 so it is not a "soft 404".
        endpoints.MapFallbackToFile("/", "index.html");
        endpoints.MapFallbackToFile("tv", "index.html");
        endpoints.MapFallback(NotFoundShell).WithMetadata(new HttpMethodMetadata([HttpMethods.Get, HttpMethods.Head]));
    }

    private static Task NotFoundShell(HttpContext context)
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        var shell = context.RequestServices.GetRequiredService<IWebHostEnvironment>().WebRootFileProvider.GetFileInfo("index.html");
        if (!shell.Exists) return Task.CompletedTask;
        context.Response.ContentType = "text/html; charset=utf-8";
        context.Response.ContentLength = shell.Length;
        return HttpMethods.IsHead(context.Request.Method) ? Task.CompletedTask : context.Response.SendFileAsync(shell, context.RequestAborted);
    }

    // The static file middleware leaves out directories that start with a dot, so /.well-known/security.txt would fall through to the
    // app shell. It is mapped as an endpoint instead, and served as UTF-8 plain text as RFC 9116 asks.
    public static void MapWellKnown(IEndpointRouteBuilder endpoints, string? webRoot)
    {
        if (webRoot is null) return;
        var file = Path.Combine(Path.GetFullPath(webRoot), ".well-known", "security.txt");
        if (!File.Exists(file)) return;
        endpoints.MapMethods("/.well-known/security.txt", ["GET", "HEAD"], () => Results.File(file, "text/plain; charset=utf-8"));
    }

    // The name becomes part of a route template, so only plain lower-case segments are used.
    private static bool IsRouteSegment(string name) =>
        name.Length > 0 && name.All(ch => ch is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');
}
