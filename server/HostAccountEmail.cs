using Azure;
using Azure.Data.Tables;
using Microsoft.AspNetCore.Identity;

namespace FriendsQuiz;

internal sealed record HostAccountMail(string Name, string Owner, string Generation, int Attempt, string Kind, string Email,
    string Language, string? Token);

internal sealed partial class HostAccountStore
{
    private static readonly TimeSpan VerificationLifetime = TimeSpan.FromDays(7);
    private static readonly TimeSpan MailLease = TimeSpan.FromMinutes(10);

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
                new(TableTransactionActionType.UpdateReplace, verification, verification.ETag)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De aanvraag is gewijzigd. Probeer de bevestiging opnieuw.");
        }
        return "confirmed";
    }

    public async Task<string> ResendConfirmation(string? username, string? password, CancellationToken ct)
    {
        var name = TryNormalize(username);
        var account = name is null ? null : await Find(name, ct);
        var valid = _passwords.VerifyHashedPassword("u_" + (name ?? ""),
            account?.GetString("PasswordHash") ?? _dummyHash, password is { Length: <= 256 } ? password : "");
        if (password is null || password.Length > 256 || valid == PasswordVerificationResult.Failed || account is null)
            throw new GameError(401, "Onjuiste quizmasternaam of wachtwoord.");
        if (account.GetString("State") != "requested" || account.GetString("Email") is null ||
            account.GetDateTimeOffset("EmailConfirmedUtc") is not null)
            throw new GameError(409, "Er is geen e-mailadres dat nog bevestigd moet worden.");
        if (account.GetInt32("ConfirmationCount") >= 3)
            throw new GameError(429, "Er zijn al drie bevestigingen aangevraagd. Neem contact op met de beheerder.");
        var now = DateTimeOffset.UtcNow;
        if (account.GetDateTimeOffset("LastConfirmationUtc") is { } last && now - last < TimeSpan.FromHours(1))
            throw new GameError(429, "Wacht een uur voordat je opnieuw een bevestigingsmail aanvraagt.");
        account["ConfirmationCount"] = (account.GetInt32("ConfirmationCount") ?? 1) + 1;
        var (token, verification) = PrepareConfirmation(account, now);
        try
        {
            await table.SubmitTransactionAsync([
                new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                new(TableTransactionActionType.Add, verification)
            ], ct);
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            throw new GameError(409, "De aanvraag is gewijzigd. Probeer het opnieuw.");
        }
        return token;
    }

    public async Task<MailQueueItem[]> MailQueue(DateTimeOffset now, CancellationToken ct)
    {
        var items = new List<MailQueueItem>();
        var filter = TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"}");
        await foreach (var account in table.QueryAsync<TableEntity>(filter,
            select: ["MailStatus", "MailKind", "State", "MailDueUtc", "MailLeaseUtc"], cancellationToken: ct))
            if (MailQueueItem.FromAccount(account.GetString("MailStatus"), account.GetString("MailKind"), account.GetString("State"),
                account.GetDateTimeOffset("MailDueUtc"), account.GetDateTimeOffset("MailLeaseUtc"), now) is { } item)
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
            kind == "approved" && account.GetString("State") == "active" && account.GetDateTimeOffset("EmailConfirmedUtc") is not null;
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

    public async Task RetryApprovalMail(string? username, CancellationToken ct)
    {
        var account = await Find(Normalize(username), ct) ?? throw new GameError(404, "Quizmaster niet gevonden.");
        if (account.GetString("State") != "active" || account.GetString("MailKind") != "approved" ||
            account.GetString("MailStatus") != "failed")
            throw new GameError(409, "Alleen een mislukte goedkeuringsmail kan opnieuw worden aangevraagd.");
        QueueMail(account, "approved", DateTimeOffset.UtcNow);
        try { await table.UpdateEntityAsync(account, account.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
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
        var staleRequests = TableClient.CreateQueryFilter(
            $"PartitionKey eq {Partition} and RowKey ge {"u_"} and RowKey lt {"u`"} and State eq {"requested"} and CreatedUtc lt {now.AddDays(-14)}");
        await foreach (var account in table.QueryAsync<TableEntity>(staleRequests, cancellationToken: ct))
        {
            if (account.GetString("Email") is null || account.GetDateTimeOffset("EmailConfirmedUtc") is not null) continue;
            account["State"] = "declined";
            account.Remove("Email");
            account.Remove("VerificationHash");
            account.Remove("PasswordHash");
            ClearMail(account);
            try
            {
                await table.SubmitTransactionAsync([
                    new(TableTransactionActionType.UpdateReplace, account, account.ETag),
                    Audit(account.GetString("Name")!, "request-expired", "system", now)
                ], ct);
            }
            catch (RequestFailedException error) when (error.Status is 404 or 412) { /* A concurrent confirmation or decision takes precedence. */ }
        }
    }
}
