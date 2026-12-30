using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;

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
        endpoints.MapFallbackToFile("index.html");
    }

    // The name becomes part of a route template, so only plain lower-case segments are used.
    private static bool IsRouteSegment(string name) =>
        name.Length > 0 && name.All(ch => ch is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');
}
