using System.Net;
using FriendsQuiz;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

// What search engines are told: the public pages are indexable, every app route is noindex, robots.txt and the sitemap carry the
// absolute public origin, and /ontdek/ is replaced by the home page. The browser tests run against the Vite dev server, which serves
// none of this, so the production pipeline is run here against a fake web root.
internal static class SearchIndexingChecks
{
    public static async Task Run()
    {
        bool NoIndex(string path, string query = "") => SearchIndexing.NoIndex(path, new QueryString(query));

        foreach (var (path, query) in new[]
        {
            ("/", ""), ("/borrel/", ""), ("/borrel", ""), ("/", "?utm_source=whatsapp&utm_medium=chat&utm_campaign=beta"),
            ("/", "?fbclid=IwAR123"), ("/", "?gclid=abc&msclkid=def"), ("/", "?ref=vriend&source=whatsapp"),
            ("/", "?_ga=1.2.3&unknown=1"), ("/borrel/", "?utm_source=x"), ("/robots.txt", ""), ("/sitemap.xml", ""),
            ("/privacy/", ""), ("/privacy", ""), ("/voorwaarden/", ""), ("/contact/", "?utm_source=x"), ("/contact", ""),
            ("/assets/app.js", ""), ("/brand/share/og-roundmates.jpg", ""), ("/favicon.svg", ""), ("/manifest.webmanifest", ""),
        })
            Check(!NoIndex(path, query), $"{path}{query} is public and must stay indexable.");

        foreach (var (path, query) in new[]
        {
            ("/", "?room=ABC123"), ("/", "?room=ABC123&utm_source=whatsapp"), ("/", "?utm_source=x&room=ABC123"), ("/", "?join=1"),
            ("/", "?host=dashboard"), ("/", "?host=admin&tab=requests"), ("/", "?host=ABC123"), ("/", "?screen=ABC123"),
            ("/", "?scoreboard=ABC123"), ("/", "?tv=1"), ("/", "?tv=check"), ("/", "?account=confirm"), ("/", "?contact=confirm&token=x"),
            ("/", "?minigame=odd&level=hard"), ("/", "?preview=frame&view=tv"), ("/", "?demo=1"), ("/", "?ROOM=ABC123"),
            ("/", "?ro%6Fm=ABC123"), ("/", "?room="), ("/borrel/", "?host=dashboard&topic=social"),
            ("/tv", ""), ("/tv/", ""), ("/TV", ""), ("/cast-receiver/", ""), ("/cast-receiver/?screen=ABC123", ""),
            ("/api/appearance", ""), ("/api/rooms/ABC123", ""), ("/live", ""), ("/live/negotiate", ""), ("/health/ready", ""),
            ("/rooms/ABC123", ""), ("/host/dashboard", ""), ("/ontdekken", ""), ("/borrel/deep/link", ""),
        })
            Check(NoIndex(path, query), $"{path}{query} belongs to the app and must be noindex.");

        string? Target(string path, string query = "", string pathBase = "")
        {
            var context = new DefaultHttpContext();
            context.Request.PathBase = pathBase;
            context.Request.Path = path;
            context.Request.QueryString = new QueryString(query);
            return SearchIndexing.Redirect(context.Request);
        }
        Check(Target("/ontdek/") == "/" && Target("/ontdek") == "/" && Target("/ONTDEK/") == "/" && Target("/ontdek/index.html") == "/" &&
              Target("/ontdek/deep/link") == "/", "Every /ontdek/ path goes to the home page.");
        Check(Target("/ontdek/", "?utm_source=audit&utm_campaign=a%20b") == "/?utm_source=audit&utm_campaign=a%20b",
            "Campaign parameters travel along, escaped as they came.");
        Check(Target("/ontdek/", "", "/app") == "/app/", "A path base is kept.");
        Check(Target("/") is null && Target("/ontdekken") is null && Target("/borrel/") is null && Target("/api/ontdek") is null,
            "Only /ontdek and what is below it is redirected.");

        const string Origin = "https://roundmates.net";
        var robots = SearchIndexing.Robots(Origin);
        Check(robots.StartsWith("User-agent: *\nAllow: /\n") && robots.Contains("\nDisallow: /api/\n") &&
              robots.Contains("\nDisallow: /tv\n") && robots.Contains("\nDisallow: /cast-receiver/\n") &&
              robots.Contains("\nDisallow: /live\n") && robots.EndsWith("\nSitemap: https://roundmates.net/sitemap.xml\n"),
            "robots.txt allows the public pages, closes the app endpoints and names the sitemap on the public origin.");
        Check(!SearchIndexing.Robots(null).Contains("Sitemap:") && SearchIndexing.Robots(null).Contains("Disallow: /api/"),
            "Without a public origin robots.txt has the rules but no sitemap line.");
        Check(SearchIndexing.Sitemap(null) is null, "Without a public origin there is no sitemap.");
        Check(SearchIndexing.Sitemap(Origin) == """
            <?xml version="1.0" encoding="UTF-8"?>
            <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
              <url><loc>https://roundmates.net/</loc></url>
              <url><loc>https://roundmates.net/borrel/</loc></url>
              <url><loc>https://roundmates.net/privacy/</loc></url>
              <url><loc>https://roundmates.net/voorwaarden/</loc></url>
              <url><loc>https://roundmates.net/contact/</loc></url>
            </urlset>

            """.ReplaceLineEndings("\n"), "The sitemap lists the home page, /borrel/ and the legal pages and nothing that redirects, has a query or belongs to the app.");
        Check(new CanonicalHost("https://roundmates.net/some/path?q=1").Origin == Origin && new CanonicalHost("https://roundmates.net/").Origin == Origin,
            "The public origin is the scheme and host only.");
        Check(new CanonicalHost(null).Origin is null && new CanonicalHost("http://roundmates.net").Origin is null &&
              new CanonicalHost("https://localhost").Origin is null && new CanonicalHost("https://www.roundmates.net").Origin is null,
            "An unusable origin gives no absolute URLs.");

        await Serve(Origin);
    }

    private static async Task Serve(string origin)
    {
        var webRoot = Directory.CreateTempSubdirectory("roundmates-seo-").FullName;
        try
        {
            foreach (var directory in new[] { "", "ontdek", "borrel", "cast-receiver", "privacy", "voorwaarden", "contact" })
            {
                Directory.CreateDirectory(Path.Combine(webRoot, directory));
                File.WriteAllText(Path.Combine(webRoot, directory, "index.html"), $"<!doctype html><title>{directory}</title>");
            }
            Directory.CreateDirectory(Path.Combine(webRoot, "assets"));
            File.WriteAllText(Path.Combine(webRoot, "assets", "app.js"), "// asset");

            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { WebRootPath = webRoot, ContentRootPath = webRoot });
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();
            await using var app = builder.Build();
            // The same order as server/Program.cs.
            SearchIndexing.Use(app);
            app.UseDefaultFiles();
            app.UseStaticFiles();
            SearchIndexing.Map(app, new CanonicalHost(origin));
            app.Map("/api/{**path}", () => Results.NotFound());
            StaticEntries.MapFallbacks(app, app.Environment.WebRootPath);
            await app.StartAsync();
            using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { BaseAddress = new Uri(app.Urls.First()) };

            async Task<HttpResponseMessage> Get(string path, HttpStatusCode status = HttpStatusCode.OK, HttpMethod? method = null)
            {
                var response = await client.SendAsync(new HttpRequestMessage(method ?? HttpMethod.Get, path));
                Check(response.StatusCode == status, $"{path} answered {(int)response.StatusCode}, expected {(int)status}.");
                return response;
            }
            string? Robots(HttpResponseMessage response) =>
                response.Headers.TryGetValues("X-Robots-Tag", out var values) ? string.Join(",", values) : null;

            foreach (var path in new[] { "/", "/?utm_source=whatsapp&fbclid=x", "/borrel/", "/borrel/?utm_source=x", "/assets/app.js", "/privacy/", "/privacy", "/voorwaarden/", "/contact/" })
                Check(Robots(await Get(path)) is null, $"{path} must not carry X-Robots-Tag.");
            foreach (var path in new[]
            {
                "/?room=ABC123", "/?host=dashboard", "/?minigame=odd", "/?tv=1&utm_source=x", "/tv", "/rooms/ABC123", "/cast-receiver/",
                "/cast-receiver/?screen=ABC123",
            })
                Check(Robots(await Get(path)) == "noindex, nofollow", $"{path} must carry X-Robots-Tag: noindex, nofollow.");
            Check(Robots(await Get("/api/missing", HttpStatusCode.NotFound)) == "noindex, nofollow", "API answers are noindex.");

            foreach (var (path, location) in new[]
            {
                ("/ontdek/", "/"), ("/ontdek", "/"), ("/ontdek/?utm_source=audit", "/?utm_source=audit"), ("/ontdek/deep/link", "/"),
            })
            {
                using var response = await Get(path, HttpStatusCode.MovedPermanently);
                Check(response.Headers.Location?.OriginalString == location, $"{path} must go to {location}.");
            }

            using var robots = await Get("/robots.txt");
            Check(robots.Content.Headers.ContentType?.MediaType == "text/plain" && Robots(robots) is null, "robots.txt is plain text and indexable.");
            Check(await robots.Content.ReadAsStringAsync() == SearchIndexing.Robots(origin), "robots.txt is what SearchIndexing.Robots returns.");
            using var sitemap = await Get("/sitemap.xml");
            Check(sitemap.Content.Headers.ContentType?.MediaType == "application/xml", "The sitemap is XML.");
            Check((await sitemap.Content.ReadAsStringAsync()).Contains("<loc>https://roundmates.net/borrel/</loc>"), "The sitemap names /borrel/.");
            foreach (var path in new[] { "/robots.txt", "/sitemap.xml" })
            {
                using var head = await Get(path, method: HttpMethod.Head);
                Check(head.Content.Headers.ContentType is not null, $"HEAD {path} answers like GET.");
            }
            await app.StopAsync();
        }
        finally
        {
            Directory.Delete(webRoot, true);
        }

        var bare = WebApplication.CreateBuilder();
        bare.WebHost.UseUrls("http://127.0.0.1:0");
        bare.Logging.ClearProviders();
        await using var withoutOrigin = bare.Build();
        SearchIndexing.Map(withoutOrigin, new CanonicalHost(null));
        await withoutOrigin.StartAsync();
        using var plain = new HttpClient { BaseAddress = new Uri(withoutOrigin.Urls.First()) };
        using var noSitemap = await plain.GetAsync("/sitemap.xml");
        Check(noSitemap.StatusCode == HttpStatusCode.NotFound, "Without a public origin /sitemap.xml is a 404.");
        Check(!(await plain.GetStringAsync("/robots.txt")).Contains("Sitemap:"), "Without a public origin robots.txt names no sitemap.");
        await withoutOrigin.StopAsync();
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
