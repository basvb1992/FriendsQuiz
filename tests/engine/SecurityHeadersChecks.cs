using FriendsQuiz;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

// Runs the production pipeline order of server/Program.cs (security headers first, then the redirects, the static files and the
// fallbacks) against a fake web root, because the browser tests run against the Vite dev server and never see a server-made policy.
// It pins which policy each kind of page gets; tests/security-headers.spec.ts checks the real server with the built client.
internal static class SecurityHeadersChecks
{
    public static async Task Run()
    {
        var webRoot = Directory.CreateTempSubdirectory("roundmates-webroot-").FullName;
        try
        {
            void Page(string directory, string name = "index.html")
            {
                Directory.CreateDirectory(Path.Combine(webRoot, directory));
                File.WriteAllText(Path.Combine(webRoot, directory, name), "<!doctype html><title>page</title>");
            }
            Page(""); Page("", "home.html"); Page("cast-receiver"); Page("en"); Page("privacy"); Page("vriendenavond");
            File.WriteAllText(Path.Combine(webRoot, "theme-init.js"), "// theme");
            File.WriteAllText(Path.Combine(webRoot, "app-icon.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"/>");

            foreach (var reportOnly in new[] { false, true })
            {
                var builder = WebApplication.CreateBuilder(new WebApplicationOptions { WebRootPath = webRoot, ContentRootPath = webRoot });
                builder.WebHost.UseUrls("http://127.0.0.1:0");
                builder.Logging.ClearProviders();
                await using var app = builder.Build();
                SecurityHeaders.Use(app, reportOnly);
                SearchIndexing.Use(app);
                app.UseDefaultFiles();
                app.UseStaticFiles();
                app.MapGet("/api/data", () => Results.Json(new { ok = true }));
                app.Map("/api/{**path}", () => Results.NotFound());
                SearchIndexing.Map(app, new CanonicalHost(null));
                StaticEntries.MapFallbacks(app, app.Environment.WebRootPath);
                await app.StartAsync();
                using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { BaseAddress = new Uri(app.Urls.First()) };
                var header = reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";

                async Task<HttpResponseMessage> Get(string path)
                {
                    var response = await client.GetAsync(path);
                    Check(!reportOnly || !Has(response, "Content-Security-Policy"), $"{path}: report-only mode must not enforce a policy.");
                    return response;
                }
                async Task<string> Csp(string path)
                {
                    using var response = await Get(path);
                    return Value(response, header) ?? throw new InvalidOperationException($"{path} has no {header}.");
                }
                // The receiver reports instead of blocking, whatever the setting: it cannot be tried on a Chromecast in CI.
                async Task<string> ReceiverCsp()
                {
                    using var response = await Get("/cast-receiver/");
                    Check(!Has(response, "Content-Security-Policy"), "The Cast receiver must not enforce a policy yet.");
                    return Value(response, "Content-Security-Policy-Report-Only") ?? throw new InvalidOperationException("The Cast receiver has no report-only policy.");
                }
                async Task None(string path)
                {
                    using var response = await Get(path);
                    Check(!Has(response, "Content-Security-Policy") && !Has(response, "Content-Security-Policy-Report-Only"),
                        $"{path} is not a page and must not get a page policy.");
                }

                foreach (var path in new[] { "/", "/?utm_source=ad", "/?room=ABC123", "/?preview=frame&view=host", "/en/", "/privacy/",
                    "/rooms/ABC123", "/api/data", "/api/missing", "/assets/missing.js", "/theme-init.js", "/app-icon.svg", "/cast-receiver/",
                    "/ontdek", "/robots.txt", "/live" })
                {
                    using var response = await client.GetAsync(path);
                    Check(Value(response, "X-Content-Type-Options") == "nosniff", $"{path} must say nosniff.");
                    Check(Value(response, "Referrer-Policy") == SecurityHeaders.ReferrerPolicy, $"{path} must set a Referrer-Policy.");
                    Check(Value(response, "Permissions-Policy") is { } permissions && permissions.Contains("camera=(self)") &&
                        permissions.Contains("microphone=()") && permissions.Contains("geolocation=()"), $"{path} must set a restrictive Permissions-Policy.");
                    Check(Value(response, "Cross-Origin-Opener-Policy") == "same-origin", $"{path} must set a Cross-Origin-Opener-Policy.");
                }

                var shell = await Csp("/?room=ABC123");
                var pages = new Dictionary<string, string>
                {
                    ["the app shell"] = shell, ["an app path"] = await Csp("/rooms/ABC123"), ["the preview frame"] = await Csp("/?preview=frame&view=host"),
                    ["the public home page"] = await Csp("/"), ["a campaign link"] = await Csp("/?utm_source=ad"), ["/en/"] = await Csp("/en/"),
                    ["/privacy/"] = await Csp("/privacy/"), ["the Cast receiver"] = await ReceiverCsp(),
                };
                foreach (var (name, policy) in pages)
                {
                    var scripts = Directive(policy, "script-src");
                    Check(!scripts.Contains("unsafe-inline") && !scripts.Contains("unsafe-eval") && !scripts.Split(' ').Any(source => source is "*" or "https:" or "http:" or "data:" or "blob:"),
                        $"{name}: script-src must stay free of inline, eval and wildcard sources: {scripts}");
                    Check(scripts.StartsWith("script-src 'self'"), $"{name}: script-src starts from 'self'.");
                    Check(Directive(policy, "default-src") == "default-src 'self'", $"{name}: default-src must be 'self'.");
                    Check(Directive(policy, "object-src") == "object-src 'none'" && Directive(policy, "base-uri") == "base-uri 'self'" &&
                        Directive(policy, "form-action") == "form-action 'self'", $"{name}: object-src, base-uri and form-action must be locked.");
                    Check(!Directive(policy, "style-src").Contains("unsafe-inline"), $"{name}: style elements must not be inline.");
                }
                Check(pages["the app shell"] == pages["an app path"] && pages["the public home page"] == pages["a campaign link"],
                    "Paths of one kind get the same policy.");
                Check(shell.Contains("frame-ancestors 'none'") && shell.Contains("upgrade-insecure-requests") &&
                    Directive(shell, "connect-src") == "connect-src 'self'", "The app shell cannot be framed and only talks to itself.");
                Check(Directive(shell, "img-src").Contains("data:") && Directive(shell, "img-src").Contains("blob:") && Directive(shell, "img-src").Contains("https:"),
                    "The app shows photos (data: and blob:) and the https images of quiz questions.");
                Check(Directive(shell, "script-src").Contains("https://www.youtube.com/iframe_api") && Directive(shell, "script-src").Contains("cast_sender.js") &&
                    Directive(shell, "frame-src") == "frame-src 'self' https://www.youtube-nocookie.com", "The app shell allows YouTube and the Cast sender, nothing broader.");
                Check(!shell.Contains("localhost") && !shell.Contains("caf_receiver") && !Directive(shell, "script-src").Contains("/cast/sdk/libs/ "),
                    "The Cast receiver exception must not leak into the app shell.");
                var preview = pages["the preview frame"];
                Check(preview.Contains("frame-ancestors 'self'") && !preview.Contains("frame-ancestors 'none'") &&
                    preview.Replace("frame-ancestors 'self'", "frame-ancestors 'none'") == shell, "Only the preview frame may be framed, and only by itself.");
                var home = pages["the public home page"];
                Check(Directive(home, "frame-src") == "frame-src 'none'" && !Directive(home, "img-src").Contains("https:") &&
                    !Directive(home, "script-src").Contains("youtube") && !Directive(home, "script-src").Contains("gstatic") && Directive(home, "media-src") == "media-src 'self'",
                    "Public pages get no third parties, frames or remote media.");
                Check(pages["/en/"] == home && pages["/privacy/"] == home, "Every public page gets the public policy.");
                var receiver = pages["the Cast receiver"];
                Check(Directive(receiver, "script-src").Contains("https://www.gstatic.com/cast/sdk/libs/") && Directive(receiver, "connect-src") == "connect-src 'self' ws://localhost:8008" &&
                    !receiver.Contains("upgrade-insecure-requests") && receiver.Contains("frame-ancestors 'none'") && !Directive(receiver, "script-src").Contains("cast_sender.js"),
                    "The Cast receiver gets the receiver SDK and the device's message bus, and nothing for the sender.");

                using (var api = await Get("/api/data"))
                    Check(Value(api, header) == "default-src 'none'; frame-ancestors 'none'", "API JSON gets the empty policy.");
                Check(await Csp("/api/missing") == "default-src 'none'; frame-ancestors 'none'", "An API error gets the empty policy too.");
                Check(await Csp("/live") == "default-src 'none'; frame-ancestors 'none'", "SignalR gets the empty policy.");
                await None("/theme-init.js");
                await None("/app-icon.svg");
                await None("/assets/missing.js");
                await None("/robots.txt");
                using (var redirect = await Get("/ontdek"))
                    Check((int)redirect.StatusCode == 301 && Value(redirect, "X-Content-Type-Options") == "nosniff", "A redirect carries the security headers.");
                foreach (var (path, expected) in new[] { ("/", "DENY"), ("/en/", "DENY"), ("/cast-receiver/", "DENY"), ("/?preview=frame&view=host", "SAMEORIGIN") })
                {
                    using var response = await Get(path);
                    Check(Value(response, "X-Frame-Options") == expected, $"{path} must send X-Frame-Options: {expected}.");
                }
                await app.StopAsync();
            }
        }
        finally
        {
            Directory.Delete(webRoot, true);
        }
    }

    private static bool Has(HttpResponseMessage response, string name) => Value(response, name) is not null;

    private static string? Value(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values) || response.Content.Headers.TryGetValues(name, out values) ? string.Join(", ", values) : null;

    private static string Directive(string policy, string name) =>
        policy.Split("; ").FirstOrDefault(directive => directive == name || directive.StartsWith(name + " ")) ?? "";

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
