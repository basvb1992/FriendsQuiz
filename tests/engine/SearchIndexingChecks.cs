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
            ("/en/", ""), ("/es/", ""), ("/en", ""), ("/vriendenavond/", ""), ("/vriendenavond", ""), ("/vriendenavond/", "?utm_source=x"), ("/en/game-night/", ""), ("/en/game-night", ""), ("/es/noche-de-amigos/", ""), ("/es/noche-de-amigos", ""), ("/en/game-night/", "?utm_source=x"), ("/en/", "?utm_source=x&fbclid=y"), ("/es/", "?ref=vriend"), ("/privacy/", ""), ("/privacy", ""), ("/voorwaarden/", ""), ("/contact/", "?utm_source=x"), ("/contact", ""),
            ("/assets/app.js", ""), ("/brand/share/og-roundmates.jpg", ""), ("/favicon.svg", ""), ("/manifest.webmanifest", ""),
        })
            Check(!NoIndex(path, query), $"{path}{query} is public and must stay indexable.");

        foreach (var (path, query) in new[]
        {
            ("/", "?room=ABC123"), ("/", "?room=ABC123&utm_source=whatsapp"), ("/", "?utm_source=x&room=ABC123"), ("/", "?join=1"),
            ("/", "?host=dashboard"), ("/", "?host=admin&tab=requests"), ("/", "?host=ABC123"), ("/", "?screen=ABC123"),
            ("/", "?scoreboard=ABC123"), ("/", "?tv=1"), ("/", "?tv=check"), ("/", "?account=confirm"), ("/", "?account=setup"), ("/", "?contact=confirm&token=x"),
            ("/", "?minigame=odd&level=hard"), ("/", "?preview=frame&view=tv"), ("/", "?demo=1"), ("/", "?ROOM=ABC123"),
            ("/", "?ro%6Fm=ABC123"), ("/", "?room="), ("/borrel/", "?host=dashboard&topic=social"),
            ("/tv", ""), ("/tv/", ""), ("/TV", ""), ("/cast-receiver/", ""), ("/cast-receiver/?screen=ABC123", ""),
            ("/api/appearance", ""), ("/api/rooms/ABC123", ""), ("/live", ""), ("/live/negotiate", ""), ("/health/ready", ""),
            ("/rooms/ABC123", ""), ("/host/dashboard", ""), ("/ontdekken", ""), ("/borrel/deep/link", ""), ("/en/", "?room=ABC123"), ("/es/", "?demo=1"), ("/en/", "?join=1&utm_source=x"), ("/en/game-night/", "?room=ABC123"), ("/vriendenavond/", "?join=1"), ("/vriendenavond/deep/link", ""), ("/es/noche-de-amigos/", "?demo=1"),
            ("/en/deep/link", ""), ("/home.html", ""), ("/index.html", ""), ("/en/index.html", ""),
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
        const string Alternates = "<xhtml:link rel=\"alternate\" hreflang=\"nl\" href=\"https://roundmates.net/\"/><xhtml:link rel=\"alternate\" hreflang=\"en\" href=\"https://roundmates.net/en/\"/>" +
            "<xhtml:link rel=\"alternate\" hreflang=\"es\" href=\"https://roundmates.net/es/\"/><xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"https://roundmates.net/\"/>";
        const string OccasionAlternates = "<xhtml:link rel=\"alternate\" hreflang=\"nl\" href=\"https://roundmates.net/vriendenavond/\"/><xhtml:link rel=\"alternate\" hreflang=\"en\" href=\"https://roundmates.net/en/game-night/\"/><xhtml:link rel=\"alternate\" hreflang=\"es\" href=\"https://roundmates.net/es/noche-de-amigos/\"/><xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"https://roundmates.net/vriendenavond/\"/>";
        Check(SearchIndexing.Sitemap(Origin) == """
            <?xml version="1.0" encoding="UTF-8"?>
            <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
              <url><loc>https://roundmates.net/</loc>{Alternates}</url>
              <url><loc>https://roundmates.net/en/</loc>{Alternates}</url>
              <url><loc>https://roundmates.net/es/</loc>{Alternates}</url>
              <url><loc>https://roundmates.net/borrel/</loc></url>
              <url><loc>https://roundmates.net/vriendenavond/</loc>{OccasionAlternates}</url>
              <url><loc>https://roundmates.net/en/game-night/</loc>{OccasionAlternates}</url>
              <url><loc>https://roundmates.net/es/noche-de-amigos/</loc>{OccasionAlternates}</url>
              <url><loc>https://roundmates.net/privacy/</loc></url>
              <url><loc>https://roundmates.net/voorwaarden/</loc></url>
              <url><loc>https://roundmates.net/contact/</loc></url>
            </urlset>

            """.ReplaceLineEndings("\n").Replace("{Alternates}", Alternates).Replace("{OccasionAlternates}", OccasionAlternates), "The sitemap lists the home page in three languages with mutual alternates, /borrel/, the nl/en/es friends' night trio with its own alternates and x-default (/borrel/ none) and the legal pages and nothing that redirects, has a query or belongs to the app.");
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
            foreach (var directory in new[] { "", "ontdek", "borrel", "cast-receiver", "privacy", "voorwaarden", "contact", "en", "es", "en/game-night", "es/noche-de-amigos", "vriendenavond" })
            {
                Directory.CreateDirectory(Path.Combine(webRoot, directory));
                File.WriteAllText(Path.Combine(webRoot, directory, "index.html"), $"<!doctype html><title>{directory}</title>");
            }
            Directory.CreateDirectory(Path.Combine(webRoot, "assets"));
            File.WriteAllText(Path.Combine(webRoot, "assets", "app.js"), "// asset");
            File.WriteAllText(Path.Combine(webRoot, "home.html"), "<!doctype html><title>home</title>");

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
                "/?room=ABC123", "/?host=dashboard", "/?minigame=odd", "/?tv=1&utm_source=x", "/tv", "/cast-receiver/",
                "/cast-receiver/?screen=ABC123",
            })
                Check(Robots(await Get(path)) == "noindex, nofollow", $"{path} must carry X-Robots-Tag: noindex, nofollow.");
            Check(Robots(await Get("/rooms/ABC123", HttpStatusCode.NotFound)) == "noindex, nofollow", "Unknown paths are noindex.");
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

            async Task<string> Page(string path, HttpStatusCode status = HttpStatusCode.OK) => await (await Get(path, status)).Content.ReadAsStringAsync();
            foreach (var path in new[] { "/", "/?utm_source=whatsapp&fbclid=x", "/?unknown=1" })
                { var body = await Page(path); Check(body.Contains("<title>home</title>"), $"{path} must be the prerendered home page, got {body}."); }
            foreach (var path in new[] { "/?room=ABC123", "/?join=1", "/?demo=1", "/?ROOM=ABC123", "/?host=dashboard&utm_source=x" })
                Check((await Page(path)).Contains("<title></title>"), $"{path} must be the app shell.");
            foreach (var (path, title) in new[] { ("/en/", "en"), ("/es/", "es"), ("/en/?utm_source=x", "en"), ("/en/?room=ABC123", "en") })
                Check((await Page(path)).Contains($"<title>{title}</title>"), $"{path} must be the {title} page.");
            Check(Robots(await Get("/en/?room=ABC123")) == "noindex, nofollow", "/en/?room=ABC123 must carry X-Robots-Tag: noindex, nofollow.");
            foreach (var path in new[] { "/rooms/ABC123", "/en/deep/link", "/es/deep" })
            {
                using var response = await Get(path, HttpStatusCode.NotFound);
                Check(Robots(response) == "noindex, nofollow", $"{path} must carry X-Robots-Tag: noindex, nofollow.");
                Check((await response.Content.ReadAsStringAsync()).Contains("<title></title>"), $"{path} is not a page and must be the app shell.");
            }
            Check(Robots(await Get("/home.html")) == "noindex, nofollow", "home.html is a duplicate of / and must be noindex.");
            using (var head = await Get("/", method: HttpMethod.Head)) Check(head.Content.Headers.ContentLength > 0, "HEAD / answers like GET.");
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
