using FriendsQuiz;
using Microsoft.AspNetCore.Http;

// The www alias of the public origin must send visitors to the origin and nothing else may be redirected: not the origin itself, not
// the azurewebsites.net address the Cast receiver and the deployment check use, and nothing at all without a usable origin.
internal static class CanonicalHostChecks
{
    public static void Run()
    {
        string? Target(string? origin, string host, string path = "/", string query = "")
        {
            var context = new DefaultHttpContext();
            context.Request.Host = new HostString(host);
            context.Request.Path = path;
            context.Request.QueryString = new QueryString(query);
            return new CanonicalHost(origin).RedirectTarget(context.Request);
        }

        const string Origin = "https://roundmates.net";
        Check(Target(Origin, "www.roundmates.net") == "https://roundmates.net/", "The www alias must go to the origin.");
        Check(Target(Origin, "WWW.RoundMates.NET", "/", "?room=ABC123") == "https://roundmates.net/?room=ABC123",
            "The host name is compared without regard to case and the query string is kept.");
        Check(Target(Origin + "/", "www.roundmates.net", "/ontdek/", "?a=1&b=%C3%A9") == "https://roundmates.net/ontdek/?a=1&b=%C3%A9",
            "The path and the escaped query string are kept, with or without a slash on the origin.");
        Check(Target(Origin, "www.roundmates.net:443", "/borrel/") == "https://roundmates.net/borrel/", "A port on the host header is ignored.");
        Check(Target(Origin, "www.roundmates.net", "/.well-known/pki-validation/token") is null &&
              Target(Origin, "www.roundmates.net", "/.WELL-KNOWN/acme-challenge/token") is null,
            "Certificate validation paths on the www alias are answered there, not redirected.");
        Check(Target(Origin, "www.roundmates.net", "/.well-known-not") == "https://roundmates.net/.well-known-not",
            "Only the /.well-known segment is exempt, not every path that starts with those characters.");
        Check(Target(Origin, "roundmates.net") is null, "The origin itself is not redirected.");
        Check(Target(Origin, "friendsquiz-basvb1992.azurewebsites.net") is null, "The default azurewebsites.net host is served as it is.");
        Check(Target(Origin, "www.other.example") is null && Target(Origin, "www.roundmates.net.evil.example") is null,
            "Only the www alias of the origin is redirected.");
        Check(Target("https://www.roundmates.net", "www.roundmates.net") is null, "An origin that is itself a www host does not redirect to itself.");
        foreach (var origin in new[] { null, "", "not a url", "http://roundmates.net", "https://localhost", "https://127.0.0.1" })
            Check(Target(origin, "www.roundmates.net") is null, $"Nothing is redirected without a usable origin ({origin ?? "unset"}).");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
