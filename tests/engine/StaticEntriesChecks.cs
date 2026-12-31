using FriendsQuiz;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

// Runs the production static-file pipeline of server/Program.cs against a fake web root: the extra Vite entries (promo pages and the
// Chromecast receiver) must be served as themselves and not as the app shell. The browser tests run against the Vite dev server,
// so they never exercise this.
internal static class StaticEntriesChecks
{
    public static async Task Run()
    {
        var webRoot = Directory.CreateTempSubdirectory("roundmates-webroot-").FullName;
        try
        {
            void Page(string directory, string title)
            {
                Directory.CreateDirectory(Path.Combine(webRoot, directory));
                File.WriteAllText(Path.Combine(webRoot, directory, "index.html"), $"<!doctype html><title>{title}</title>");
            }
            Page("", "shell");
            Page("ontdek", "promo");
            Page("borrel", "borrel");
            Page("cast-receiver", "receiver");
            Page("vriendenavond", "vriendenavond");
            Page("en/game-night", "game-night");
            Page("es/noche-de-amigos", "noche");
            Page("Not A Route", "ignored");
            Directory.CreateDirectory(Path.Combine(webRoot, "assets"));
            File.WriteAllText(Path.Combine(webRoot, "assets", "app.js"), "// asset");
            Directory.CreateDirectory(Path.Combine(webRoot, ".well-known"));
            File.WriteAllText(Path.Combine(webRoot, ".well-known", "security.txt"), "Contact: https://example.com/report\n");

            Check(string.Join(',', StaticEntries.Find(webRoot)) == "borrel,cast-receiver,ontdek,vriendenavond",
                "Only directories with an index.html and a plain name are entries.");
            Check(StaticEntries.Find(null).Length == 0 && StaticEntries.Find(Path.Combine(webRoot, "missing")).Length == 0,
                "A missing web root has no entries.");

            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { WebRootPath = webRoot, ContentRootPath = webRoot });
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();
            await using var app = builder.Build();
            app.UseDefaultFiles();
            app.UseStaticFiles();
            app.Map("/api/{**path}", () => Results.NotFound());
            StaticEntries.MapWellKnown(app, app.Environment.WebRootPath);
            StaticEntries.MapFallbacks(app, app.Environment.WebRootPath);
            await app.StartAsync();
            using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
            async Task<string> Get(string path, int status = 200)
            {
                using var response = await client.GetAsync(path);
                Check((int)response.StatusCode == status, $"{path} answered {(int)response.StatusCode}, expected {status}.");
                return await response.Content.ReadAsStringAsync();
            }
            async Task Serves(string path, string title) =>
                Check((await Get(path)).Contains($"<title>{title}</title>"), $"{path} must serve the {title} page.");
            async Task NotFoundShell(string path) =>
                Check((await Get(path, 404)).Contains("<title>shell</title>"), $"{path} must be a 404 with the app shell.");

            foreach (var path in new[] { "/", "/?room=ABC123", "/tv", "/tv/", "/TV" }) await Serves(path, "shell");
            foreach (var path in new[] { "/rooms/ABC123", "/host/dashboard", "/ontdekken", "/tv/other" }) await NotFoundShell(path);
            foreach (var path in new[] { "/cast-receiver/", "/cast-receiver", "/cast-receiver/index.html", "/cast-receiver/?screen=ABC123" })
                await Serves(path, "receiver");
            foreach (var path in new[] { "/ontdek/", "/ontdek/deep/link" }) await Serves(path, "promo");
            await Serves("/borrel/", "borrel");
            foreach (var path in new[] { "/en/game-night/", "/en/game-night" }) await Serves(path, "game-night");
            foreach (var path in new[] { "/es/noche-de-amigos/", "/es/noche-de-amigos" }) await Serves(path, "noche");
            await Serves("/vriendenavond/", "vriendenavond");
            await Serves("/vriendenavond", "vriendenavond");
            await NotFoundShell("/vriendenavond/deep/link");
            await NotFoundShell("/en/other");
            using (var head = await client.SendAsync(new HttpRequestMessage(HttpMethod.Head, "/nope")))
                Check((int)head.StatusCode == 404 && head.Content.Headers.ContentLength > 0, "HEAD of an unknown path is a 404 too.");
            Check(await Get("/assets/app.js") == "// asset", "Built assets are served as files.");
            using (var securityTxt = await client.GetAsync("/.well-known/security.txt"))
            {
                Check((int)securityTxt.StatusCode == 200 && securityTxt.Content.Headers.ContentType?.ToString() == "text/plain; charset=utf-8" &&
                    await securityTxt.Content.ReadAsStringAsync() == "Contact: https://example.com/report\n",
                    "/.well-known/security.txt must be served as the file, as UTF-8 plain text, not as the app shell.");
            }
            await Get("/.well-known/missing.txt", 404);
            await Get("/assets/missing.js", 404);
            await Get("/cast-receiver/missing.js", 404);
            await Get("/api/missing", 404);
            await app.StopAsync();
        }
        finally
        {
            Directory.Delete(webRoot, true);
        }
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
