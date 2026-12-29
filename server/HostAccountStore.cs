using System.Security.Claims;
using System.Globalization;
using Azure;
using Azure.Data.Tables;
using Microsoft.AspNetCore.Identity;

namespace FriendsQuiz;

internal sealed partial class HostAccountStore(TableClient table)
{
    private const string Partition = "hosts";
    private readonly PasswordHasher<string> _passwords = new();
    private readonly string _dummyHash = new PasswordHasher<string>().HashPassword("unknown", "not-a-real-account-password");

    public async Task<HostInvite> Create(string? username, string? displayName, string actor, CancellationToken ct)
    {
        var name = Normalize(username);
        var display = DisplayName(displayName, name);
        var code = Tokens.Generate();
        var now = DateTimeOffset.UtcNow;
        var version = Guid.NewGuid().ToString("N");
        var account = new TableEntity(Partition, "u_" + name)
        {
            ["Name"] = name,
            ["DisplayName"] = display,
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
                new(TableTransactionActionType.Add, invitation),
                Audit(name, "created", actor, now)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status == 409)
        {
            throw new GameError(409, "Deze quizmasternaam is al in gebruik.");
        }
        return new(name, code, now.AddDays(7), DisplayName: display);
    }

    public const int MaxOpenRequests = 50;

    public async Task<string> Request(string? username, string? displayName, string? password, string? message, string? email,
        string? language, CancellationToken ct)
    {
        var name = Normalize(username);
        var display = DisplayName(displayName, name);
        if (password is null || password.Length is < 12 or > 256)
            throw new GameError(400, "Kies een wachtwoord van 12 tot 256 tekens.");
        var reason = Note(message, 10, 300, "Vertel in 10 tot 300 tekens waarom je quizmaster wilt worden.");
        var address = ContactRules.Email(email) ?? throw new GameError(400, "Vul één geldig e-mailadres in.");
        if (language is not (null or "nl" or "en" or "es")) throw new GameError(400, "Kies een geldige taal.");
        if (await CountRequests(ct) >= MaxOpenRequests)
            throw new GameError(429, "Er staan al veel aanvragen open. Probeer het later opnieuw.");
        var now = DateTimeOffset.UtcNow;
        var account = new TableEntity(Partition, "u_" + name)
        {
            ["Name"] = name,
            ["DisplayName"] = display,
            ["Owner"] = "host:" + Guid.NewGuid().ToString("N"),
            ["State"] = "requested",
            ["CreatedUtc"] = now,
            ["PasswordHash"] = _passwords.HashPassword("u_" + name, password),
            ["Message"] = reason,
            ["Email"] = address,
            ["Language"] = language ?? "nl",
            ["ConfirmationCount"] = 1
        };
        var (token, verification) = PrepareConfirmation(account, now);
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.Add, account),
                new(TableTransactionActionType.Add, verification),
                Audit(name, "requested", "applicant", now)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status == 409)
        {
            throw new GameError(409, "Deze quizmasternaam is al in gebruik.");
        }
        return token;
    }

    public Task Approve(string? username, string actor, CancellationToken ct) => Decide(username, actor, true, ct);

    public Task Decline(string? username, string actor, CancellationToken ct) => Decide(username, actor, false, ct);

    private async Task Decide(string? username, string actor, bool approve, CancellationToken ct)
    {
        var name = Normalize(username);
        var account = await Find(name, ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (account.GetString("State") != "requested")
            throw new GameError(409, "Alleen een openstaande aanvraag kan worden beoordeeld.");
        if (approve && account.GetString("Email") is not null && account.GetDateTimeOffset("EmailConfirmedUtc") is null)
            throw new GameError(409, "Het e-mailadres moet eerst bevestigd worden.");
        var now = DateTimeOffset.UtcNow;
        account["State"] = approve ? "active" : "declined";
        account["DecidedUtc"] = now;
        account.Remove("Contact");
        if (approve)
        {
            account["SecurityStamp"] = Guid.NewGuid().ToString("N");
            if (account.GetString("Email") is not null) QueueMail(account, "approved", now);
        }
        else
        {
            account.Remove("Email");
            ClearMail(account);
        }
        account.Remove("VerificationHash");
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                Audit(name, approve ? "approved" : "declined", actor, now)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De aanvraag is gewijzigd. Vernieuw de lijst en probeer het opnieuw.");
        }
    }

    public async Task<int> CountRequests(CancellationToken ct)
    {
        var count = 0;
        await foreach (var _ in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"} and State eq {"requested"}"),
            select: ["RowKey"], cancellationToken: ct))
            count++;
        return count;
    }

    private static string Note(string? value, int minimum, int maximum, string error)
    {
        var text = value is null ? "" : string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (text.Length < minimum || text.Length > maximum || text.Any(char.IsControl))
            throw new GameError(400, error);
        return text;
    }

    public async Task Redeem(string? code, string? password, string? displayName, CancellationToken ct)
    {
        if (code is null || code.Length != 43 || password is null || password.Length is < 12 or > 256)
            throw new GameError(400, "Gebruik een geldige uitnodiging en een wachtwoord van 12 tot 256 tekens.");
        var (entity, account, _, _) = await PendingInvite(code, ct);
        if (displayName is not null) account["DisplayName"] = DisplayName(displayName, account.GetString("Name")!);
        var accountKey = account.RowKey;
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

    public async Task<HostInvite> GetPendingInvite(string? code, CancellationToken ct)
    {
        if (code is not { Length: 43 })
            throw new GameError(400, "Deze uitnodiging is ongeldig, verlopen of al gebruikt.");
        var (_, account, expires, reset) = await PendingInvite(code, ct);
        return new(account.GetString("Name")!, code, expires, reset, account.GetString("DisplayName") ?? account.GetString("Name"));
    }

    private async Task<(TableEntity Invitation, TableEntity Account, DateTimeOffset Expires, bool Reset)> PendingInvite(string code, CancellationToken ct)
    {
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
        return (entity, account, expires, entity.GetBoolean("Reset") ?? false);
    }

    public async Task<ClaimsPrincipal> Authenticate(string? username, string? password, CancellationToken ct)
    {
        var name = TryNormalize(username);
        var account = name is null ? null : await Find(name, ct);
        var hash = account?.GetString("PasswordHash") ?? _dummyHash;
        var valid = _passwords.VerifyHashedPassword("u_" + (name ?? ""), hash,
            password is { Length: <= 256 } ? password : "");
        if (password is null || password.Length > 256 || valid == PasswordVerificationResult.Failed)
            throw new GameError(401, "Onjuiste quizmasternaam of wachtwoord.");
        // A correct password reveals the application status only to the applicant themselves.
        switch (account?.GetString("State"))
        {
            case "requested":
                if (account.GetString("Email") is not null && account.GetDateTimeOffset("EmailConfirmedUtc") is null)
                    throw new GameError(403, "Bevestig eerst je e-mailadres via de link in je e-mail.");
                throw new GameError(403, "Je aanvraag wacht nog op goedkeuring van de beheerder.");
            case "declined":
                throw new GameError(403, "Je aanvraag is niet goedgekeurd.");
            case not "active":
                throw new GameError(401, "Onjuiste quizmasternaam of wachtwoord.");
        }
        var owner = account!.GetString("Owner") ?? throw new InvalidOperationException("Account owner is missing.");
        var stamp = account.GetString("SecurityStamp") ?? throw new InvalidOperationException("Account security stamp is missing.");
        return new ClaimsPrincipal(new ClaimsIdentity([
            new(ClaimTypes.NameIdentifier, owner),
            new(ClaimTypes.Name, name!),
            new("host-stamp", stamp)
        ], HostAccess.Cookie));
    }

    public async Task<(string Name, string Owner)> ActiveOwner(string? username, CancellationToken ct)
    {
        var (name, owner, _) = await ActiveAccount(username, ct);
        return (name, owner);
    }

    public async Task<(string Name, string Owner, string DisplayName)> ActiveAccount(string? username, CancellationToken ct)
    {
        var name = Normalize(username);
        var account = await Find(name, ct);
        if (account?.GetString("State") != "active")
            throw new GameError(404, "Actieve quizmaster niet gevonden.");
        return (name, account.GetString("Owner") ?? throw new InvalidOperationException("Account owner is missing."),
            account.GetString("DisplayName") ?? name);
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

    public async Task<HostAccount[]> List(CancellationToken ct) =>
        [.. (await Directory(ct)).Select(row => new HostAccount(row.Name, row.State, row.CreatedUtc,
            row.Message, row.Contact, row.DecidedUtc, row.DisplayName, row.Email, row.EmailConfirmedUtc, row.MailStatus))];

    public async Task<HostAccountRow[]> Directory(CancellationToken ct)
    {
        var accounts = new List<HostAccountRow>();
        await foreach (var account in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"}"),
            cancellationToken: ct))
            accounts.Add(new(account.GetString("Name")!, account.GetString("Owner")!, account.GetString("State")!,
                account.GetDateTimeOffset("CreatedUtc")!.Value, account.GetString("Message"), account.GetString("Contact"),
                account.GetDateTimeOffset("DecidedUtc"), account.GetString("DisplayName") ?? account.GetString("Name")!,
                account.GetString("Email"), account.GetDateTimeOffset("EmailConfirmedUtc"), account.GetString("MailStatus")));
        return [.. accounts.OrderBy(account => account.Name)];
    }

    public async Task<HostProfile> Profile(string? username, string owner, CancellationToken ct)
    {
        var account = await ProfileAccount(username, owner, ct);
        return new(account.GetString("Name")!, account.GetString("DisplayName") ?? account.GetString("Name")!);
    }

    public async Task<HostProfile> UpdateProfile(string? username, string owner, string? displayName, CancellationToken ct)
    {
        var account = await ProfileAccount(username, owner, ct);
        if (displayName is null) throw new GameError(400, "Gebruik een weergavenaam van 1 tot 60 tekens. Spaties zijn toegestaan.");
        var display = DisplayName(displayName, account.GetString("Name")!);
        account["DisplayName"] = display;
        try
        {
            await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "Je profiel is gewijzigd. Vernieuw de pagina en probeer het opnieuw.");
        }
        return new(account.GetString("Name")!, display);
    }

    private async Task<TableEntity> ProfileAccount(string? username, string owner, CancellationToken ct)
    {
        if (username is null) throw new GameError(403, "Alleen quizmasteraccounts hebben een profiel.");
        var account = await Find(Normalize(username), ct);
        if (account?.GetString("State") != "active" || account.GetString("Owner") != owner)
            throw new GameError(401, "Meld je aan als quizmaster.");
        return account;
    }

    public async Task<HostAudit[]> RecentAudit(CancellationToken ct)
    {
        var entries = new List<HostAudit>();
        await foreach (var entry in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {"a_"} and RowKey lt {"a`"}"),
            maxPerPage: 50, cancellationToken: ct))
        {
            entries.Add(new(entry.GetDateTimeOffset("OccurredUtc")!.Value, entry.GetString("Name")!,
                entry.GetString("Action")!, entry.GetString("Actor")!));
            if (entries.Count == 50) break;
        }
        return [.. entries];
    }

    public Task<HostInvite> Reissue(string? username, string actor, CancellationToken ct) => Issue(username, actor, false, ct);

    public Task<HostInvite> Reset(string? username, string actor, CancellationToken ct) => Issue(username, actor, true, ct);

    private async Task<HostInvite> Issue(string? username, string actor, bool reset, CancellationToken ct)
    {
        var name = Normalize(username);
        var account = await Find(name, ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (reset && account.GetString("State") != "active")
            throw new GameError(409, "Alleen een actief account kan worden hersteld.");
        if (!reset && account.GetString("State") != "pending")
            throw new GameError(409, "Alleen een openstaande uitnodiging kan opnieuw worden aangemaakt.");
        var code = Tokens.Generate();
        var version = Guid.NewGuid().ToString("N");
        var now = DateTimeOffset.UtcNow;
        var expires = now.AddDays(7);
        account["InviteVersion"] = version;
        if (reset)
        {
            account["State"] = "pending";
            account.Remove("PasswordHash");
            account.Remove("SecurityStamp");
            ClearMail(account);
        }
        var invitation = new TableEntity(Partition, "i_" + Tokens.Hash(code))
        {
            ["Account"] = account.RowKey,
            ["ExpiresUtc"] = expires,
            ["Version"] = version,
            ["Reset"] = reset
        };
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                new(TableTransactionActionType.Add, invitation),
                Audit(name, reset ? "reset" : "reissued", actor, now)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
        {
            throw new GameError(409, "De uitnodiging is gewijzigd. Probeer het opnieuw.");
        }
        return new(name, code, expires, reset, account.GetString("DisplayName") ?? name);
    }

    public async Task Revoke(string? username, string actor, QuizStore quizzes, SupportStore support, CancellationToken ct)
    {
        var name = Normalize(username);
        var account = await Find(name, ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (account.GetString("State") == "revoked")
        {
            // Revoking again finishes the clean-up that an interrupted attempt may have left behind.
            if (account.GetString("Owner") is { } revokedOwner)
            {
                await quizzes.ClearAdminHelp(revokedOwner, ct);
                await support.ClearOwned(revokedOwner, ct);
            }
            return;
        }
        if (account.GetString("State") is "requested" or "declined")
            throw new GameError(409, "Keur een aanvraag goed of wijs hem af in plaats van de toegang in te trekken.");
        var owner = account.GetString("Owner") ?? throw new InvalidOperationException("Account owner is missing.");
        account["State"] = "revoked";
        account.Remove("PasswordHash");
        account.Remove("SecurityStamp");
        account.Remove("InviteVersion");
        ClearMail(account);
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                Audit(name, "revoked", actor, DateTimeOffset.UtcNow)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De quizmaster is gewijzigd. Probeer het opnieuw.");
        }
        // Help from administrators was a choice of this account holder; a later invitation starts without it.
        await quizzes.ClearAdminHelp(owner, ct);
        await support.ClearOwned(owner, ct);
    }

    public async Task Delete(string? username, string actor, QuizStore quizzes, GameStore games, FeedbackStore feedback,
        SupportStore support, SupportChatStore chats, Func<string, Task> onRoomDeleted, CancellationToken ct)
    {
        var name = Normalize(username);
        var account = await Find(name, ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (account.GetString("State") == "requested")
            throw new GameError(409, "Keur de aanvraag goed of wijs hem af voordat je hem verwijdert.");
        if (account.GetString("State") is not ("revoked" or "declined"))
            throw new GameError(409, "Trek de toegang in voordat je dit account verwijdert.");
        var owner = account.GetString("Owner") ?? throw new InvalidOperationException("Account owner is missing.");

        await games.DeleteOwned(owner, onRoomDeleted, ct);
        await quizzes.DeleteOwned(owner, ct);
        await support.DeleteOwned(owner, ct);
        await chats.DeleteOwned(owner, ct);
        await feedback.DeleteOwned(owner, ct);
        var invitationFilter = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"i_"} and RowKey lt {"i`"} and Account eq {account.RowKey}");
        await foreach (var invitation in table.QueryAsync<TableEntity>(invitationFilter, select: ["RowKey", "PartitionKey"], cancellationToken: ct))
            await table.DeleteEntityAsync(invitation, invitation.ETag, ct);
        var verificationFilter = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"v_"} and RowKey lt {"v`"} and Account eq {account.RowKey}");
        await foreach (var verification in table.QueryAsync<TableEntity>(verificationFilter, cancellationToken: ct))
            await table.DeleteEntityAsync(verification, verification.ETag, ct);

        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.Delete, account, account.ETag),
                Audit(name, "deleted", actor, DateTimeOffset.UtcNow)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De quizmaster is gewijzigd. Probeer het opnieuw.");
        }
    }

    private static TableTransactionAction Audit(string name, string action, string actor, DateTimeOffset now)
    {
        var reverseTicks = (DateTime.MaxValue.Ticks - now.UtcTicks).ToString("D19", CultureInfo.InvariantCulture);
        return new(TableTransactionActionType.Add, new TableEntity(Partition, $"a_{reverseTicks}_{Guid.NewGuid():N}")
        {
            ["Name"] = name, ["Action"] = action, ["Actor"] = actor, ["OccurredUtc"] = now
        });
    }

    private async Task<TableEntity?> Find(string name, CancellationToken ct)
    {
        var result = await table.GetEntityIfExistsAsync<TableEntity>(Partition, "u_" + name, cancellationToken: ct);
        return result.HasValue ? result.Value : null;
    }

    private static string Normalize(string? name) => (name?.Any(char.IsWhiteSpace) == true ? null : TryNormalize(name))
        ?? throw new GameError(400, "Gebruik 3 tot 32 letters (A-Z), cijfers, streepjes of underscores voor de gebruikersnaam. Spaties zijn niet toegestaan.");

    private static string DisplayName(string? value, string username)
    {
        if (value is null) return username;
        var display = value.Trim();
        if (display.Length is < 1 or > 60 || display.Any(char.IsControl))
            throw new GameError(400, "Gebruik een weergavenaam van 1 tot 60 tekens. Spaties zijn toegestaan.");
        return display;
    }

    private static string? TryNormalize(string? name)
    {
        var value = name?.Trim().ToLowerInvariant();
        return value is { Length: >= 3 and <= 32 } && value.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-' or '_')
            ? value : null;
    }
}

internal sealed record HostInvite(string Name, string Code, DateTimeOffset ExpiresUtc, bool Reset = false, string? DisplayName = null);
internal sealed record HostProfile(string Username, string DisplayName);
internal sealed record HostAccount(string Name, string State, DateTimeOffset CreatedUtc,
    string? Message = null, string? Contact = null, DateTimeOffset? DecidedUtc = null, string? DisplayName = null,
    string? Email = null, DateTimeOffset? EmailConfirmedUtc = null, string? MailStatus = null);
internal sealed record HostAccountRow(string Name, string Owner, string State, DateTimeOffset CreatedUtc,
    string? Message, string? Contact, DateTimeOffset? DecidedUtc, string DisplayName,
    string? Email = null, DateTimeOffset? EmailConfirmedUtc = null, string? MailStatus = null);
internal sealed record HostAudit(DateTimeOffset OccurredUtc, string Name, string Action, string Actor);
