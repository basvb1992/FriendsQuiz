using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;

namespace FriendsQuiz;

internal sealed class HostAccess
{
    public const string Cookie = "local-host";
    public const string LocalOwner = "local-host";
    private const string ObjectId = "http://schemas.microsoft.com/identity/claims/objectidentifier";
    private const string TenantId = "http://schemas.microsoft.com/identity/claims/tenantid";
    private readonly string? _localHash;
    private readonly Guid _tenant;
    private readonly HashSet<Guid> _hosts = [];

    public HostAccess(IHostEnvironment environment, IConfiguration settings)
    {
        if (environment.IsDevelopment())
        {
            var key = settings["FRIENDSQUIZ_HOST_KEY"];
            if (string.IsNullOrWhiteSpace(key) || key.Length is < 16 or > 256)
                throw new InvalidOperationException("Set FRIENDSQUIZ_HOST_KEY to a private 16-256 character value.");
            _localHash = Tokens.Hash(key);
        }
        else
        {
            if (string.IsNullOrWhiteSpace(settings["WEBSITE_SITE_NAME"]) ||
                !Guid.TryParse(settings["FRIENDSQUIZ_ENTRA_TENANT"], out _tenant))
                throw new InvalidOperationException("Production requires App Service Authentication and FRIENDSQUIZ_ENTRA_TENANT.");
            foreach (var host in (settings["FRIENDSQUIZ_HOST_OBJECT_IDS"] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                _hosts.Add(Guid.Parse(host));
            if (_hosts.Count == 0) throw new InvalidOperationException("Configure at least one approved host object ID.");
        }
    }

    public bool Development => _localHash is not null;

    public string? GetOwner(HttpContext context)
    {
        return GetAdministrator(context) ?? context.Items["FriendsQuiz.HostOwner"] as string;
    }

    public string? GetAdministrator(HttpContext context)
    {
        if (Development) return context.User.FindFirstValue(ClaimTypes.NameIdentifier) == LocalOwner ? LocalOwner : null;

        // App Service Authentication removes externally supplied principal headers before forwarding requests.
        var header = context.Request.Headers["X-MS-CLIENT-PRINCIPAL"].ToString();
        if (header.Length is 0 or > 24_000) return null;
        try
        {
            var principal = JsonSerializer.Deserialize<PlatformPrincipal>(Convert.FromBase64String(header),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower });
            if (principal?.AuthTyp != "aad" || principal.Claims is null) return null;
            string? Find(string longType, string shortType) =>
                principal.Claims.FirstOrDefault(claim => claim.Typ == longType || claim.Typ == shortType)?.Val;
            return Guid.TryParse(Find(TenantId, "tid"), out var tenant) && tenant == _tenant &&
                Guid.TryParse(Find(ObjectId, "oid"), out var oid) && _hosts.Contains(oid) ? oid.ToString("N") : null;
        }
        catch (FormatException) { return null; }
        catch (JsonException) { return null; }
    }

    // The administrator's name as Entra reports it, for signing chat messages. Local development has none.
    public string? AdministratorName(HttpContext context)
    {
        if (Development || GetAdministrator(context) is null) return null;
        try
        {
            var principal = JsonSerializer.Deserialize<PlatformPrincipal>(
                Convert.FromBase64String(context.Request.Headers["X-MS-CLIENT-PRINCIPAL"].ToString()),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower });
            var name = principal?.Claims?.FirstOrDefault(claim => claim.Typ == "name")?.Val;
            return string.IsNullOrWhiteSpace(name) ? null : SupportChatRules.CleanName(name);
        }
        catch (FormatException) { return null; }
        catch (JsonException) { return null; }
    }

    public bool IsAdministratorOwner(string owner) => Development
        ? owner == LocalOwner
        : Guid.TryParseExact(owner, "N", out var oid) && _hosts.Contains(oid);

    public string RequireOwner(HttpContext context) => GetOwner(context) ?? throw new GameError(401, "Meld je aan als quizmaster.");
    public string RequireAdministrator(HttpContext context) => GetAdministrator(context) ?? throw new GameError(403, "Alleen de beheerder kan quizmasters beheren.");

    public void ValidateLocalKey(string? key)
    {
        if (_localHash is null || key is null || key.Length is < 16 or > 256 || !Tokens.Equal(Tokens.Hash(key), _localHash))
            throw new GameError(401, "Die toegangscode klopt niet. Vraag een nieuwe aan.");
    }

    public async Task Login(HttpContext context, string? key)
    {
        ValidateLocalKey(key);
        var claims = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, LocalOwner)], Cookie);
        await context.SignInAsync(Cookie, new ClaimsPrincipal(claims));
    }

    private sealed record PlatformPrincipal(string AuthTyp, PlatformClaim[] Claims);
    private sealed record PlatformClaim(string Typ, string Val);
}
