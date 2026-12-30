using Microsoft.AspNetCore.Http;

namespace FriendsQuiz;

// With the public origin https://example.com, a visitor who arrives on www.example.com is sent to the origin. Rooms, join links and
// sign-ins then live on one address (browser storage is per origin). Without a usable origin, as in development and the browser
// tests, nothing is redirected. Every other host name, such as the azurewebsites.net address the Cast receiver is registered on,
// is served as it is. So are the /.well-known paths: certificate validation, including the renewal of the free App Service
// certificate of the www host, asks the very host it validates.
internal sealed class CanonicalHost
{
    private readonly string _origin = "";
    private readonly string _alias = "";

    public CanonicalHost(string? publicOrigin)
    {
        if (!Uri.TryCreate(publicOrigin, UriKind.Absolute, out var origin) || origin.Scheme != Uri.UriSchemeHttps ||
            origin.HostNameType != UriHostNameType.Dns || !origin.Host.Contains('.') ||
            origin.Host.StartsWith("www.", StringComparison.Ordinal)) return;
        _origin = origin.GetLeftPart(UriPartial.Authority);
        _alias = $"www.{origin.Host}";
    }

    // The public origin without a path, or null when none is usable: robots.txt and the sitemap need absolute URLs.
    public string? Origin => _origin.Length > 0 ? _origin : null;

    public string? RedirectTarget(HttpRequest request) =>
        _alias.Length > 0 && request.Host.Host.Equals(_alias, StringComparison.OrdinalIgnoreCase) &&
        !request.Path.StartsWithSegments("/.well-known", StringComparison.OrdinalIgnoreCase)
            ? $"{_origin}{request.PathBase.ToUriComponent()}{request.Path.ToUriComponent()}{request.QueryString.ToUriComponent()}"
            : null;
}
