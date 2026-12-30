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

    // The language pages of the home page are exact: /en/ and /es/ are pages, anything below them is not.
    private static readonly string[] ExactEntries = ["en", "es"];

    public static void MapFallbacks(IEndpointRouteBuilder endpoints, string? webRoot)
    {
        foreach (var name in Find(webRoot))
            endpoints.MapFallbackToFile(ExactEntries.Contains(name) ? name : $"{name}/{{**path:nonfile}}", $"{name}/index.html");
        endpoints.MapFallbackToFile("index.html");
    }

    // The name becomes part of a route template, so only plain lower-case segments are used.
    private static bool IsRouteSegment(string name) =>
        name.Length > 0 && name.All(ch => ch is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');
}
