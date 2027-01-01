using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace FriendsQuiz;

// The security headers of every response and the Content-Security-Policy (CSP) of the HTML pages: the one place where they are
// defined. docs/security-headers.md explains how to read a violation and how to add an origin.
//
// The policy is built around two decisions:
//  * No inline scripts and no inline style elements. The theme scripts of the pages and the Cast receiver are files in client/public,
//    so script-src needs neither 'unsafe-inline' nor hashes or nonces, and every page is the same static file for every visitor.
//  * The server decides per response which policy goes with it, from the request and the content type, because one server answers
//    very different pages: the public pages, the app shell, the builder's preview frame and the Chromecast receiver.
//
// FRIENDSQUIZ_CSP_REPORT_ONLY=1 sends the policy as Content-Security-Policy-Report-Only: the browser then only logs violations in its
// console and blocks nothing. It is the owner's safety valve if a policy ever breaks a feature in production.
internal static class SecurityHeaders
{
    public const string ReportOnlySetting = "FRIENDSQUIZ_CSP_REPORT_ONLY";

    public static bool IsReportOnly(string? setting) =>
        setting is not null && (setting.Trim() == "1" || setting.Trim().Equals("true", StringComparison.OrdinalIgnoreCase));

    // What kind of response this is decides which policy it gets.
    internal enum Surface
    {
        None,      // Not a page: static assets (scripts, styles, images, robots.txt, ...) only get the headers every response gets.
        Api,       // /api, /live (SignalR) and /health: JSON or plain text that no browser has any reason to render.
        Public,    // The public pages (home, language versions, occasion pages, legal pages): no media, no frames, no third parties.
        App,       // The app shell: host console, TV screen, player screen, builder, practice round, admin console, ...
        Preview,   // The app shell inside the builder's own preview frame (/?preview=frame): the only page that may be framed, by itself.
        Receiver,  // The Chromecast receiver (/cast-receiver/): the quiz TV view plus Google's Cast receiver SDK.
    }

    // The Cast receiver runs on a Chromecast, where a WebSocket to the device's own message bus (ws://localhost:8008) is how the
    // SDK talks to the sender. The framework opens exactly this address.
    private const string CastDeviceBus = "ws://localhost:8008";

    // Third-party scripts. Each is limited to the path the client loads (and what that loads in turn), not to the whole host:
    // www.gstatic.com and www.youtube.com serve far more than these libraries.
    // * YouTube's IFrame API for the music fragments (client/src/musicFragments.ts): iframe_api loads the player API from /s/player/.
    private const string YouTubeScripts = "https://www.youtube.com/iframe_api https://www.youtube.com/s/player/";
    // * The Cast sender (client/src/cast/sender.ts), loaded when the host presses the cast button: cast_sender.js loads cast_framework.js
    //   and the browser's sender implementation from /eureka/clank/<version>/.
    private const string CastSenderScripts =
        "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js https://www.gstatic.com/cast/sdk/libs/sender/ https://www.gstatic.com/eureka/clank/";
    // * The Cast receiver framework (client/cast-receiver and client/public/cast-receiver), which loads its parts from the same folder.
    private const string CastReceiverScripts = "https://www.gstatic.com/cast/sdk/libs/";

    // Quiz questions can show a YouTube video (client/src/App.tsx) and a music fragment is played in a YouTube frame. Both use the
    // privacy-friendly youtube-nocookie.com host.
    private const string YouTubeFrames = "https://www.youtube-nocookie.com";

    public const string ReferrerPolicy = "strict-origin-when-cross-origin";

    // Camera for this origin only: a player can take a selfie. The file input behind it (capture="user") does not even need the
    // permission, but it is the one feature the app has a reason to use. What the app does not use is switched off for the page and
    // for every frame in it. Left out on purpose: fullscreen, autoplay and encrypted-media (the YouTube frames are given those
    // through their allow attribute, and listing a feature here would take that away), clipboard-write, screen-wake-lock and web-share.
    // bluetooth and browsing-topics are not listed either: Chromium reports them as unrecognised features (browsing-topics since the
    // Topics API was removed).
    public const string PermissionsPolicy =
        "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=(), " +
        "display-capture=(), accelerometer=(), gyroscope=(), magnetometer=(), gamepad=(), idle-detection=(), " +
        "xr-spatial-tracking=(), clipboard-read=()";

    // Cross-Origin-Opener-Policy: same-origin cuts the page off from any window it did not open itself. Nothing relies on that:
    // signing in with Microsoft Entra is a full-page navigation to /.auth/login/aad and back (no popup), the app never calls
    // window.open and the builder's preview frames are same-origin frames, which the header does not touch.
    public const string OpenerPolicy = "same-origin";

    // An API response is data. If one is ever opened in a tab or a frame, it may not load or run anything.
    private const string ApiPolicy = "default-src 'none'; frame-ancestors 'none'";

    // The path is the one the visitor asked for: the default-files middleware rewrites /privacy/ to /privacy/index.html later on.
    public static Surface Classify(PathString path, HttpRequest request, string? contentType)
    {
        foreach (var api in new[] { "/api", "/live", "/health" })
            if (path.StartsWithSegments(api, StringComparison.OrdinalIgnoreCase)) return Surface.Api;
        if (contentType is null || !contentType.StartsWith("text/html", StringComparison.OrdinalIgnoreCase)) return Surface.None;
        if (path.StartsWithSegments("/cast-receiver", StringComparison.OrdinalIgnoreCase)) return Surface.Receiver;
        if (request.Query["preview"] == "frame") return Surface.Preview;
        return SearchIndexing.NoIndex(path, request.QueryString) ? Surface.App : Surface.Public;
    }

    public static string? Policy(Surface surface) => surface switch
    {
        Surface.Api => ApiPolicy,
        Surface.Public => Join(
            "default-src 'self'",
            "script-src 'self'",
            StyleSources,
            "img-src 'self' data:",
            "media-src 'self'",
            "font-src 'self'",
            "connect-src 'self'",
            "frame-src 'none'",
            Common, "frame-ancestors 'none'", "upgrade-insecure-requests"),
        Surface.App or Surface.Preview => Join(
            "default-src 'self'",
            $"script-src 'self' {YouTubeScripts} {CastSenderScripts}",
            StyleSources,
            AppMedia,
            "font-src 'self'",
            // The app talks to its own origin only: the API with fetch and SignalR on /live (a WebSocket on the same host, which
            // 'self' covers, with long polling on the same origin as the fallback). Entra sign-in is a navigation, not a request.
            "connect-src 'self'",
            $"frame-src 'self' {YouTubeFrames}",
            Common,
            // Only the builder's preview frame is framed, and only by the app itself.
            surface == Surface.Preview ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
            "upgrade-insecure-requests"),
        Surface.Receiver => Join(
            "default-src 'self'",
            $"script-src 'self' {CastReceiverScripts} {YouTubeScripts}",
            StyleSources,
            AppMedia,
            "font-src 'self'",
            $"connect-src 'self' {CastDeviceBus}",
            $"frame-src {YouTubeFrames}",
            Common, "frame-ancestors 'none'"
            // No upgrade-insecure-requests: it could turn the SDK's ws://localhost into wss://localhost, which does not exist.
        ),
        _ => null,
    };

    // The part of every page policy that does not differ per page.
    private static readonly string Common = Join(
        // A <base> cannot send relative URLs elsewhere.
        "base-uri 'self'",
        // No plugins. <object>, <embed> and <applet> are not used.
        "object-src 'none'",
        // The forms of the app only submit to the app (the promo page's join form is a GET to /); Entra is a link, not a form post.
        "form-action 'self'",
        "manifest-src 'self'");

    // Styles come from the built stylesheet only. 'unsafe-inline' is allowed for style *attributes* alone (style-src-attr): the
    // prerendered public pages carry inline style="" attributes, and a style attribute cannot run script. Style elements and
    // style sheets from anywhere else stay blocked, which is the part that matters for injected markup.
    private const string StyleSources = "style-src 'self'; style-src-attr 'unsafe-inline'";

    // Quiz questions can show an image, audio or video from a public https address that the host pastes in (the server checks that
    // it is https and public), and music fragments can use one. That is why https: is allowed for images and media: a quiz about
    // your own friends needs pictures from anywhere. data: is for profile photos and the avatars, which are stored as data URLs,
    // and blob: for photos that are resized and previewed in the browser (client/src/photoCompression.ts).
    private const string AppMedia = "img-src 'self' data: blob: https:; media-src 'self' blob: https:";

    private static string Join(params string[] directives) => string.Join("; ", directives);

    // Headers set on every response. The CSP is added for pages and API responses; assets get the first four.
    public static void Apply(PathString path, HttpRequest request, HttpResponse response, bool reportOnly)
    {
        var headers = response.Headers;
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = ReferrerPolicy;
        headers["Permissions-Policy"] = PermissionsPolicy;
        headers["Cross-Origin-Opener-Policy"] = OpenerPolicy;
        var surface = Classify(path, request, response.ContentType);
        if (Policy(surface) is not { } policy) return;
        // The receiver only ever runs on a Chromecast, where Google's framework loads from gstatic and cannot be tried out in CI.
        // Its policy therefore reports to the device's console instead of blocking, until it has been checked on real hardware.
        var report = reportOnly || surface == Surface.Receiver;
        headers[report ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy"] = policy;
        // The frame-ancestors of a report-only policy is not enforced, and old browsers do not know it: X-Frame-Options keeps pages
        // from being framed in both cases.
        if (surface is Surface.Public or Surface.App or Surface.Receiver) headers.XFrameOptions = "DENY";
        else if (surface == Surface.Preview) headers.XFrameOptions = "SAMEORIGIN";
    }

    // The first middleware, so that redirects, errors and rejected requests carry the headers too. The policy depends on the content
    // type, which is only known when the response starts.
    public static void Use(IApplicationBuilder app, bool reportOnly) => app.Use((context, next) =>
    {
        var path = context.Request.Path;
        context.Response.OnStarting(() =>
        {
            Apply(path, context.Request, context.Response, reportOnly);
            return Task.CompletedTask;
        });
        return next(context);
    });
}
