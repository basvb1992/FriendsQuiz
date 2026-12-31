using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record HostAccountMail(string Name, string Owner, string Generation, int Attempt, string Kind, string Email,
    string Language, string? Token);

internal sealed partial class HostAccountStore
{
    private static TimeSpan VerificationLifetime => Site.Current.ConfirmationLifetime;
    private static TimeSpan SetupLifetime => Site.Current.SetupLifetime;
    private static readonly TimeSpan MailLease = TimeSpan.FromMinutes(10);

    // The link that lets an approved applicant choose a password: a single-use invitation row (stored under the hash of the code, as for
    // every invitation) and the raw code on the mail job, which leaves the account row as soon as the mail is accepted or given up.
    private static (string Code, TableEntity Invitation) PrepareSetup(TableEntity account, DateTimeOffset now)
    {
        var code = Tokens.Generate();
        var version = Guid.NewGuid().ToString("N");
        account["InviteVersion"] = version;
        account["SetupExpiresUtc"] = now + SetupLifetime;
        account["SetupRequestedUtc"] = account.GetDateTimeOffset("SetupRequestedUtc") ?? now;
        QueueMail(account, "setup", now);
        account["MailToken"] = code;
        return (code, new TableEntity(Partition, "i_" + Tokens.Hash(code))
        {
            ["Account"] = account.RowKey,
            ["ExpiresUtc"] = now + SetupLifetime,
            ["Version"] = version,
            ["Reset"] = false
        });
    }

    private static (string Token, TableEntity Verification) PrepareConfirmation(TableEntity account, DateTimeOffset now)
    {
        var token = Tokens.Generate();
        var hash = Tokens.Hash(token);
        account["VerificationHash"] = hash;
        account["LastConfirmationUtc"] = now;
        QueueMail(account, "confirm", now);
        account["MailToken"] = token;
        return (token, new TableEntity(Partition, "v_" + hash)
        {
            ["Account"] = account.RowKey,
            ["Owner"] = account.GetString("Owner"),
            ["ExpiresUtc"] = now + VerificationLifetime
        });
    }

    private static void QueueMail(TableEntity account, string kind, DateTimeOffset now)
    {
        account["MailKind"] = kind;
        account["MailGeneration"] = Guid.NewGuid().ToString("N");
        account["MailStatus"] = "queued";
        account["MailAttempts"] = 0;
        account["MailDueUtc"] = now;
        account.Remove("MailToken");
        account.Remove("MailLeaseUtc");
    }

    private static void ClearMail(TableEntity account)
    {
        foreach (var field in new[] { "MailKind", "MailGeneration", "MailStatus", "MailAttempts", "MailDueUtc", "MailToken", "MailLeaseUtc" })
            account.Remove(field);
    }

    public async Task<string> ConfirmEmail(string? token, CancellationToken ct)
    {
        if (token is not { Length: 43 } || token.Any(ch => !char.IsAsciiLetterOrDigit(ch) && ch is not ('-' or '_')))
            return "unavailable";
        var hash = Tokens.Hash(token);
        var found = await table.GetEntityIfExistsAsync<TableEntity>(Partition, "v_" + hash, cancellationToken: ct);
        if (!found.HasValue || found.Value is not { } verification) return "unavailable";
        var accountKey = verification.GetString("Account") ?? throw new InvalidOperationException("Verification account is missing.");
        var result = await table.GetEntityIfExistsAsync<TableEntity>(Partition, accountKey, cancellationToken: ct);
        if (!result.HasValue || result.Value is not { } account || account.GetString("Owner") != verification.GetString("Owner")) return "unavailable";
        if (verification.GetDateTimeOffset("UsedUtc") is not null) return "already";
        if (account.GetString("State") != "requested" || account.GetString("VerificationHash") != hash) return "unavailable";
        if (verification.GetDateTimeOffset("ExpiresUtc") is not { } expires || expires <= DateTimeOffset.UtcNow) return "expired";
        var now = DateTimeOffset.UtcNow;
        account["EmailConfirmedUtc"] = now;
        account.Remove("VerificationHash");
        ClearMail(account);
        verification["UsedUtc"] = now;
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                new(TableTransactionActionType.UpdateReplace, verification, verification.ETag),
                Audit(account, "email-confirmed", "applicant", now)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De aanvraag is gewijzigd. Probeer de bevestiging opnieuw.");
        }
        return "confirmed";
    }

    // The applicant proves nothing here: asking again only repeats the link to the address that is already stored, so the caller learns
    // nothing and a stranger can only cause one more mail to the real applicant (at most three, an hour apart). Anything else is a quiet no-op.
    public async Task<string?> ResendConfirmation(string? username, string? email, CancellationToken ct)
    {
        var name = TryNormalize(username);
        var address = ContactRules.Email(email);
        var account = name is null || address is null ? null : await Find(name, ct);
        if (account is null || account.GetString("State") != "requested" || account.GetString("Email") != address ||
            account.GetDateTimeOffset("EmailConfirmedUtc") is not null || account.GetInt32("ConfirmationCount") >= 3) return null;
        var now = DateTimeOffset.UtcNow;
        if (account.GetDateTimeOffset("LastConfirmationUtc") is { } last && now - last < TimeSpan.FromHours(1)) return null;
        account["ConfirmationCount"] = (account.GetInt32("ConfirmationCount") ?? 1) + 1;
        var (token, verification) = PrepareConfirmation(account, now);
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                new(TableTransactionActionType.Add, verification)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
        {
            return null;
        }
        return token;
    }

    public async Task<MailQueueItem[]> MailQueue(DateTimeOffset now, CancellationToken ct)
    {
        var items = new List<MailQueueItem>();
        var filter = TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"}");
        await foreach (var account in table.QueryAsync<TableEntity>(filter,
            select: ["MailStatus", "MailKind", "State", "MailDueUtc", "MailLeaseUtc", "MailAttempts"], cancellationToken: ct))
            if (MailQueueItem.FromAccount(account.GetString("MailStatus"), account.GetString("MailKind"), account.GetString("State"),
                account.GetDateTimeOffset("MailDueUtc"), account.GetDateTimeOffset("MailLeaseUtc"), now, account.GetInt32("MailAttempts") ?? 0) is { } item)
                items.Add(item);
        return [.. items];
    }

    public async Task<string[]> DueAccountMail(DateTimeOffset now, CancellationToken ct)
    {
        var names = new List<string>();
        var filter = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"} and MailDueUtc le {now}");
        await foreach (var account in table.QueryAsync<TableEntity>(filter, cancellationToken: ct))
        {
            if (account.GetString("MailStatus") is "queued" or "retry" ||
                account.GetString("MailStatus") == "sending" && account.GetDateTimeOffset("MailLeaseUtc") <= now)
                names.Add(account.GetString("Name")!);
            if (names.Count == 10) break;
        }
        return [.. names];
    }

    public async Task<HostAccountMail?> LeaseAccountMail(string name, DateTimeOffset now, CancellationToken ct)
    {
        var account = await Find(name, ct);
        if (account is null || account.GetDateTimeOffset("MailDueUtc") is not { } due || due > now ||
            account.GetString("MailStatus") is not ("queued" or "retry" or "sending") ||
            account.GetString("MailStatus") == "sending" && account.GetDateTimeOffset("MailLeaseUtc") > now) return null;
        var kind = account.GetString("MailKind");
        var eligible = kind == "confirm" && account.GetString("State") == "requested" &&
            account.GetDateTimeOffset("EmailConfirmedUtc") is null &&
            account.GetDateTimeOffset("LastConfirmationUtc") + VerificationLifetime > now ||
            kind == "approved" && account.GetString("State") == "active" && account.GetDateTimeOffset("EmailConfirmedUtc") is not null ||
            kind == "setup" && account.GetString("State") == "pending" && account.GetDateTimeOffset("EmailConfirmedUtc") is not null &&
            account.GetDateTimeOffset("SetupExpiresUtc") > now && account.GetString("MailToken") is not null;
        if (!eligible || account.GetInt32("MailAttempts") >= 5)
        {
            account["MailStatus"] = "failed";
            account.Remove("MailDueUtc");
            account.Remove("MailToken");
            account.Remove("MailLeaseUtc");
            try { await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct); }
            catch (RequestFailedException error) when (error.Status is 404 or 412) { return null; }
            return null;
        }
        account["MailStatus"] = "sending";
        account["MailLeaseUtc"] = now + MailLease;
        account["MailAttempts"] = (account.GetInt32("MailAttempts") ?? 0) + 1;
        try { await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status is 404 or 412) { return null; }
        return new(name, account.GetString("Owner")!, account.GetString("MailGeneration")!, account.GetInt32("MailAttempts")!.Value, kind!,
            account.GetString("Email")!, account.GetString("Language") ?? "nl", account.GetString("MailToken"));
    }

    public async Task CompleteAccountMail(HostAccountMail job, bool accepted, DateTimeOffset now, CancellationToken ct)
    {
        var account = await Find(job.Name, ct);
        if (account is null || account.GetString("Owner") != job.Owner ||
            account.GetString("MailGeneration") != job.Generation || account.GetString("MailStatus") != "sending" ||
            account.GetInt32("MailAttempts") != job.Attempt) return;
        var attempts = account.GetInt32("MailAttempts") ?? 1;
        account["MailStatus"] = accepted ? "accepted" : attempts >= 5 ? "failed" : "retry";
        account.Remove("MailLeaseUtc");
        if (accepted || attempts >= 5)
        {
            account.Remove("MailDueUtc");
            account.Remove("MailToken");
        }
        else account["MailDueUtc"] = now.AddMinutes(20 * attempts);
        try { await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De e-mailstatus is gewijzigd. De mailwachtrij controleert dit opnieuw.");
        }
    }

    // The approval mail (or, for a request that chooses its password afterwards, the mail with the link to do so) can be queued again
    // once it failed for good. A new link replaces the old one, so a link that was never delivered can no longer be used.
    public async Task RetryApprovalMail(string? username, string actor, CancellationToken ct)
    {
        var account = await Find(Normalize(username), ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        var kind = account.GetString("MailKind");
        var setup = account.GetString("State") == "pending" && kind == "setup" && account.GetDateTimeOffset("SetupRequestedUtc") is not null;
        if (!(setup || account.GetString("State") == "active" && kind == "approved") || account.GetString("MailStatus") != "failed")
            throw new GameError(409, "Alleen een mislukte goedkeuringsmail kan opnieuw worden aangevraagd.");
        var now = DateTimeOffset.UtcNow;
        try
        {
            if (setup)
            {
                var (_, invitation) = PrepareSetup(account, now);
                await table.SubmitTransactionAsync([
                    new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                    new(TableTransactionActionType.Add, invitation),
                    Audit(account, "reissued", actor, now)
                ], ct);
            }
            else
            {
                QueueMail(account, "approved", now);
                await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct);
            }
        }
        catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
        {
            throw new GameError(409, "De e-mailstatus is gewijzigd. Vernieuw de lijst.");
        }
    }

    public async Task PruneVerifications(DateTimeOffset now, CancellationToken ct)
    {
        var filter = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"v_"} and RowKey lt {"v`"} and ExpiresUtc lt {now.AddDays(-7)}");
        await foreach (var verification in table.QueryAsync<TableEntity>(filter, cancellationToken: ct))
            await table.DeleteEntityAsync(verification, ETag.All, ct);
        // An approved request whose password link ran out stays pending until the administrator issues a new link; the expiry is recorded once.
        var lapsedLinks = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"} and State eq {"pending"} and SetupExpiresUtc lt {now}");
        await foreach (var account in table.QueryAsync<TableEntity>(lapsedLinks, cancellationToken: ct))
        {
            var expired = account.GetDateTimeOffset("SetupExpiresUtc") ?? now;
            account.Remove("SetupExpiresUtc");
            ClearMail(account);
            try
            {
                await table.SubmitTransactionAsync([
                    new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                    Audit(account, "setup-expired", "system", expired)
                ], ct);
            }
            catch (RequestFailedException error) when (error.Status is 404 or 412) { /* A concurrent password choice or new link takes precedence. */ }
        }
        // Unconfirmed requests are removed after 14 days, as the privacy text says, with their links and their name in the trail.
        // The same goes for requests that an older version only marked as declined, or that were declined before confirmation.
        var staleRequests = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"} and (State eq {"requested"} or State eq {"declined"}) and CreatedUtc lt {now.AddDays(-14)}");
        await foreach (var account in table.QueryAsync<TableEntity>(staleRequests, cancellationToken: ct))
        {
            var requested = account.GetString("State") == "requested";
            // A request from before email confirmation has nothing to confirm and keeps waiting for the administrator.
            var unverified = account.GetDateTimeOffset("EmailConfirmedUtc") is null && (requested
                ? account.GetString("Email") is not null
                : account.GetInt32("ConfirmationCount") is not null || account.GetDateTimeOffset("DecidedUtc") is null);
            try
            {
                if (unverified)
                {
                    var links = new List<TableTransactionAction>();
                    var own = TableClient.CreateQueryFilter(
                        $"PartitionKey eq {Partition} and RowKey ge {"v_"} and RowKey lt {"v`"} and Account eq {account.RowKey}");
                    await foreach (var link in table.QueryAsync<TableEntity>(own, cancellationToken: ct))
                        links.Add(new(TableTransactionActionType.Delete, link, link.ETag));
                    await RemoveAccount(account, links, "request-expired", "system", now, ct);
                }
                // A declined request from before passwords were chosen after approval still holds a hash.
                else if (!requested && account.Remove("PasswordHash"))
                    await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct);
            }
            catch (RequestFailedException error) when (error.Status is 404 or 412) { /* A concurrent confirmation or decision takes precedence. */ }
        }
    }
}
