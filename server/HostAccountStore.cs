using System.Security.Claims;
using Azure;
using Azure.Data.Tables;
using Microsoft.AspNetCore.Identity;

namespace FriendsQuiz;

internal sealed class HostAccountStore(TableClient table)
{
    private const string Partition = "hosts";
    private readonly PasswordHasher<string> _passwords = new();
    private readonly string _dummyHash = new PasswordHasher<string>().HashPassword("unknown", "not-a-real-account-password");

    public async Task<HostInvite> Create(string? username, CancellationToken ct)
    {
        var name = Normalize(username);
        var code = Tokens.Generate();
        var now = DateTimeOffset.UtcNow;
        var version = Guid.NewGuid().ToString("N");
        var account = new TableEntity(Partition, "u_" + name)
        {
            ["Name"] = name,
            ["Owner"] = "host:" + Guid.NewGuid().ToString("N"),
            ["State"] = "pending",
            ["CreatedUtc"] = now,
            ["InviteVersion"] = version
        };
        var invitation = new TableEntity(Partition, "i_" + Tokens.Hash(code))
        {
            ["Account"] = account.RowKey,
            ["ExpiresUtc"] = now.AddDays(7),
            ["Version"] = version
        };
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.Add, account),
                new(TableTransactionActionType.Add, invitation)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status == 409)
        {
            throw new GameError(409, "Deze quizmasternaam is al in gebruik.");
        }
        return new(name, code, now.AddDays(7));
    }

    public async Task Redeem(string? code, string? password, CancellationToken ct)
    {
        if (code is null || code.Length != 43 || password is null || password.Length is < 12 or > 256)
            throw new GameError(400, "Gebruik een geldige uitnodiging en een wachtwoord van 12 tot 256 tekens.");
        var invitation = await table.GetEntityIfExistsAsync<TableEntity>(Partition, "i_" + Tokens.Hash(code), cancellationToken: ct);
        if (!invitation.HasValue || invitation.Value is not { } entity ||
            entity.GetDateTimeOffset("ExpiresUtc") is not { } expires || expires <= DateTimeOffset.UtcNow ||
            entity.GetDateTimeOffset("UsedUtc") is not null)
            throw new GameError(400, "Deze uitnodiging is ongeldig, verlopen of al gebruikt.");
        var accountKey = entity.GetString("Account") ?? throw new InvalidOperationException("Invitation account is missing.");
        var result = await table.GetEntityIfExistsAsync<TableEntity>(Partition, accountKey, cancellationToken: ct);
        if (!result.HasValue || result.Value is not { } account || account.GetString("State") != "pending" ||
            entity.GetString("Version") is not { } version || account.GetString("InviteVersion") != version)
            throw new GameError(400, "Deze uitnodiging is niet meer beschikbaar.");
        account["PasswordHash"] = _passwords.HashPassword(accountKey, password);
        account["State"] = "active";
        account["SecurityStamp"] = Guid.NewGuid().ToString("N");
        account.Remove("InviteVersion");
        entity["UsedUtc"] = DateTimeOffset.UtcNow;
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                new(TableTransactionActionType.UpdateReplace, entity, entity.ETag)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
        {
            throw new GameError(409, "Deze uitnodiging is niet meer beschikbaar.");
        }
    }

    public async Task<ClaimsPrincipal> Authenticate(string? username, string? password, CancellationToken ct)
    {
        var name = TryNormalize(username);
        var account = name is null ? null : await Find(name, ct);
        var hash = account?.GetString("PasswordHash") ?? _dummyHash;
        var valid = _passwords.VerifyHashedPassword("u_" + (name ?? ""), hash,
            password is { Length: <= 256 } ? password : "");
        if (password is null || password.Length > 256 || account?.GetString("State") != "active" ||
            valid == PasswordVerificationResult.Failed)
            throw new GameError(401, "Onjuiste quizmasternaam of wachtwoord.");
        var owner = account.GetString("Owner") ?? throw new InvalidOperationException("Account owner is missing.");
        var stamp = account.GetString("SecurityStamp") ?? throw new InvalidOperationException("Account security stamp is missing.");
        return new ClaimsPrincipal(new ClaimsIdentity([
            new(ClaimTypes.NameIdentifier, owner),
            new(ClaimTypes.Name, name!),
            new("host-stamp", stamp)
        ], HostAccess.Cookie));
    }

    public async Task<string?> Resolve(ClaimsPrincipal principal, CancellationToken ct)
    {
        var name = principal.FindFirstValue(ClaimTypes.Name);
        var owner = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var stamp = principal.FindFirstValue("host-stamp");
        if (name is null || owner is null || stamp is null || TryNormalize(name) != name) return null;
        var account = await Find(name, ct);
        return account?.GetString("State") == "active" && account.GetString("Owner") == owner &&
            account.GetString("SecurityStamp") == stamp ? owner : null;
    }

    public async Task<HostAccount[]> List(CancellationToken ct)
    {
        var accounts = new List<HostAccount>();
        await foreach (var account in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"}"),
            cancellationToken: ct))
            accounts.Add(new(account.GetString("Name")!, account.GetString("State")!, account.GetDateTimeOffset("CreatedUtc")!.Value));
        return [.. accounts.OrderBy(account => account.Name)];
    }

    public Task<HostInvite> Reissue(string? username, CancellationToken ct) => Issue(username, false, ct);

    public Task<HostInvite> Reset(string? username, CancellationToken ct) => Issue(username, true, ct);

    private async Task<HostInvite> Issue(string? username, bool reset, CancellationToken ct)
    {
        var name = Normalize(username);
        var account = await Find(name, ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (reset && account.GetString("State") != "active")
            throw new GameError(409, "Alleen een actief account kan worden hersteld.");
        if (!reset && account.GetString("State") != "pending")
            throw new GameError(409, "Alleen een openstaande uitnodiging kan opnieuw worden aangemaakt.");
        var code = Tokens.Generate();
        var version = Guid.NewGuid().ToString("N");
        var expires = DateTimeOffset.UtcNow.AddDays(7);
        account["InviteVersion"] = version;
        if (reset)
        {
            account["State"] = "pending";
            account.Remove("PasswordHash");
            account.Remove("SecurityStamp");
        }
        var invitation = new TableEntity(Partition, "i_" + Tokens.Hash(code))
        {
            ["Account"] = account.RowKey,
            ["ExpiresUtc"] = expires,
            ["Version"] = version
        };
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                new(TableTransactionActionType.Add, invitation)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
        {
            throw new GameError(409, "De uitnodiging is gewijzigd. Probeer het opnieuw.");
        }
        return new(name, code, expires);
    }

    public async Task Revoke(string? username, CancellationToken ct)
    {
        var account = await Find(Normalize(username), ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (account.GetString("State") == "revoked") return;
        account["State"] = "revoked";
        account.Remove("PasswordHash");
        account.Remove("SecurityStamp");
        try { await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status == 412)
        {
            throw new GameError(409, "De quizmaster is gewijzigd. Probeer het opnieuw.");
        }
    }

    private async Task<TableEntity?> Find(string name, CancellationToken ct)
    {
        var result = await table.GetEntityIfExistsAsync<TableEntity>(Partition, "u_" + name, cancellationToken: ct);
        return result.HasValue ? result.Value : null;
    }

    private static string Normalize(string? name) => TryNormalize(name)
        ?? throw new GameError(400, "Gebruik 3 tot 32 letters, cijfers, streepjes of underscores voor de quizmasternaam.");

    private static string? TryNormalize(string? name)
    {
        var value = name?.Trim().ToLowerInvariant();
        return value is { Length: >= 3 and <= 32 } && value.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-' or '_')
            ? value : null;
    }
}

internal sealed record HostInvite(string Name, string Code, DateTimeOffset ExpiresUtc);
internal sealed record HostAccount(string Name, string State, DateTimeOffset CreatedUtc);
