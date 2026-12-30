using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

// The contact list in table storage. A single partition keeps the two rows of a new person in one transaction:
// c_{id} is the person and e_{hash} points from the hash of an address to that person.
// Keys, links and logs never contain an address; only the person row does, and only while a purpose needs it.
internal sealed class ContactStore(TableClient table)
{
    private const string Partition = "contacts";
    private const string PersonKey = "c_";
    private const string PersonEnd = "c`";
    private const string PointerKey = "e_";
    private const int Attempts = 8;

    private static readonly string PeopleFilter =
        TableClient.CreateQueryFilter($"PartitionKey eq {Partition} and RowKey ge {PersonKey} and RowKey lt {PersonEnd}");

    // Stores what a visitor asked for. The caller learns whether a mail was queued, never whether the address was known.
    public async Task<ContactSaved> Save(ContactSubmission submission, CancellationToken ct)
    {
        var hash = ContactRules.Hash(submission.Email);
        for (var attempt = 0; attempt < Attempts; attempt++)
        {
            var now = DateTimeOffset.UtcNow;
            var pointer = await table.GetEntityIfExistsAsync<TableEntity>(Partition, PointerKey + hash, cancellationToken: ct);
            var id = Guid.Empty;
            var person = pointer.HasValue && Guid.TryParseExact(pointer.Value!.GetString("ContactId"), "N", out id)
                ? await table.GetEntityIfExistsAsync<TableEntity>(Partition, Person(id), cancellationToken: ct)
                : null;
            try
            {
                if (person is { HasValue: true })
                {
                    var record = Read(person.Value!);
                    var queued = record.Apply(submission, now);
                    await table.UpdateEntityAsync(Write(id, record), person.Value!.ETag, TableUpdateMode.Replace, ct);
                    return new(ContactRules.MakeToken(id, record.Token), queued);
                }

                // New, or the pointer outlived its person: a fresh person takes over the pointer in the same transaction.
                var created = Guid.NewGuid();
                var fresh = ContactRecord.Create(hash, Tokens.Generate(), now);
                var started = fresh.Apply(submission, now);
                var link = new TableEntity(Partition, PointerKey + hash) { ["ContactId"] = created.ToString("N") };
                await table.SubmitTransactionAsync([
                    pointer.HasValue
                        ? new TableTransactionAction(TableTransactionActionType.UpdateReplace, link, pointer.Value!.ETag)
                        : new TableTransactionAction(TableTransactionActionType.Add, link),
                    new TableTransactionAction(TableTransactionActionType.Add, Write(created, fresh))
                ], ct);
                return new(ContactRules.MakeToken(created, fresh.Token), started);
            }
            catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
            {
                await Task.Delay(Random.Shared.Next(10, 80), ct);
            }
        }
        throw Busy();
    }

    // Link actions. Each needs the token from a mail, replies the same for a wrong or an unknown token, and can be repeated.
    public Task<ConfirmOutcome> Confirm(string? token, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        return Authorized(token, record =>
        {
            var outcome = record.Confirm(now);
            return (outcome == ConfirmOutcome.Confirmed, outcome);
        }, ct);
    }

    public async Task Unsubscribe(string? token, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        await Authorized(token, record => (record.Unsubscribe(now), 0), ct);
    }

    public async Task Erase(string? token, CancellationToken ct)
    {
        if (!ContactRules.TryParseToken(token, out var id, out var secret)) throw Invalid();
        var person = await table.GetEntityIfExistsAsync<TableEntity>(Partition, Person(id), cancellationToken: ct);
        if (!person.HasValue || !Tokens.Equal(secret, person.Value!.GetString("Token") ?? "")) throw Invalid();
        await Remove(id, person.Value.GetString("EmailHash") ?? "", ct);
    }

    // The administrator's right to erase: finds the person by address, and says whether there was one.
    public async Task<bool> EraseByEmail(string email, CancellationToken ct)
    {
        var hash = ContactRules.Hash(email);
        var pointer = await table.GetEntityIfExistsAsync<TableEntity>(Partition, PointerKey + hash, cancellationToken: ct);
        if (!pointer.HasValue) return false;
        if (!Guid.TryParseExact(pointer.Value!.GetString("ContactId"), "N", out var id))
        {
            await Delete(PointerKey + hash, pointer.Value.ETag, ct);
            return false;
        }
        return await Remove(id, hash, ct);
    }

    // Counts only: the query asks for the columns that carry no address and no token.
    public async Task<ContactSummary> Summary(bool emailEnabled, int hourlyMail, CancellationToken ct)
    {
        var records = new List<ContactRecord>();
        await foreach (var entity in table.QueryAsync<TableEntity>(PeopleFilter, select:
            ["Language", "CreatedUtc", "AccountInterest", "MarketingStatus", "MarketingSource", "MarketingConfirmedUtc", "MailPending"],
            cancellationToken: ct))
            records.Add(Read(entity));
        return ContactSummary.Build(records, DateTimeOffset.UtcNow, emailEnabled, hourlyMail);
    }

    // The mail queue for the health summary: state and due time only, so no address and no token leave the table.
    public async Task<MailQueueItem[]> MailQueue(DateTimeOffset now, CancellationToken ct)
    {
        var items = new List<MailQueueItem>();
        var filter = $"{PeopleFilter} and " + TableClient.CreateQueryFilter($"MailPending eq {true}");
        await foreach (var entity in table.QueryAsync<TableEntity>(filter, select: ["MailPending", "MailNextUtc", "MailAttempts"],
            cancellationToken: ct))
            if (MailQueueItem.FromContact(entity.GetBoolean("MailPending") == true, entity.GetDateTimeOffset("MailNextUtc"),
                entity.GetInt32("MailAttempts") ?? 0, now) is { } item)
                items.Add(item);
        return [.. items];
    }

    // One of the two exports: people who confirmed marketing, or everyone who wants to hear about accounts.
    public async Task<ContactRecord[]> Export(bool marketing, CancellationToken ct)
    {
        var filter = $"{PeopleFilter} and " + (marketing
            ? TableClient.CreateQueryFilter($"MarketingStatus eq {ContactStatus.Confirmed}")
            : "AccountInterest eq true");
        var records = new List<ContactRecord>();
        await foreach (var entity in table.QueryAsync<TableEntity>(filter, select:
            ["Email", "Language", "AccountInterest", "AccountUtc", "MarketingStatus", "MarketingSource", "MarketingConfirmedUtc", "ConsentVersion"],
            cancellationToken: ct))
            records.Add(Read(entity));
        return [.. records.OrderBy(record => record.MarketingConfirmedUtc ?? record.AccountUtc).ThenBy(record => record.Email, StringComparer.Ordinal)];
    }

    // Mail that is waiting for its turn. Only the ids are read here; the address and token are read when a mail is claimed.
    public async Task<Guid[]> Due(DateTimeOffset now, int take, CancellationToken ct)
    {
        var jobs = new List<Guid>();
        var filter = $"{PeopleFilter} and " + TableClient.CreateQueryFilter($"MailPending eq true and MailNextUtc le {now}");
        await foreach (var entity in table.QueryAsync<TableEntity>(filter, select: ["MailPending"], cancellationToken: ct))
        {
            if (!Guid.TryParseExact(entity.RowKey[PersonKey.Length..], "N", out var id)) continue;
            jobs.Add(id);
            if (jobs.Count >= take) break;
        }
        return [.. jobs];
    }

    // Claims a waiting mail so that two workers never send it twice, and says which mail it is; null when it is no longer due.
    // The kind is decided here, from the state the claim was made in.
    public async Task<ContactMail?> Lease(Guid id, DateTimeOffset now, CancellationToken ct) =>
        (await Mutate<ContactMail?>(id, null, record => record.TryLease(now)
            ? (true, new ContactMail(id, record.Email, record.Language, record.Token, record.ConfirmationDue))
            : (false, null), ct)).Result;

    public async Task Sent(Guid id, DateTimeOffset now, bool confirmation, CancellationToken ct) =>
        await Mutate(id, null, record => (record.Sent(now, confirmation), 0), ct);

    public async Task Failed(Guid id, DateTimeOffset now, CancellationToken ct) =>
        await Mutate(id, null, record => (record.Failed(now), 0), ct);

    // Retention: lets unanswered requests lapse and removes rows that no longer serve a purpose. Reports counts only.
    public async Task<ContactPurge> PurgeStale(DateTimeOffset now, CancellationToken ct)
    {
        int removed = 0, lapsed = 0, orphans = 0;
        await foreach (var entity in table.QueryAsync<TableEntity>(TableClient.CreateQueryFilter($"PartitionKey eq {Partition}"), cancellationToken: ct))
        {
            if (entity.RowKey.StartsWith(PersonKey, StringComparison.Ordinal))
            {
                if (!Guid.TryParseExact(entity.RowKey[PersonKey.Length..], "N", out var id)) continue;
                var record = Read(entity);
                switch (record.Review(now))
                {
                    case ReviewOutcome.Delete:
                        if (!await Delete(entity.RowKey, entity.ETag, ct)) break;
                        removed++;
                        await RemovePointer(id, record.EmailHash, ct);
                        break;
                    case ReviewOutcome.Updated:
                        try
                        {
                            await table.UpdateEntityAsync(Write(id, record), entity.ETag, TableUpdateMode.Replace, ct);
                            lapsed++;
                        }
                        catch (RequestFailedException error) when (error.Status is 404 or 412)
                        {
                        }
                        break;
                }
            }
            else if (entity.RowKey.StartsWith(PointerKey, StringComparison.Ordinal))
            {
                var alive = Guid.TryParseExact(entity.GetString("ContactId"), "N", out var id)
                    && (await table.GetEntityIfExistsAsync<TableEntity>(Partition, Person(id), cancellationToken: ct)).HasValue;
                if (!alive && await Delete(entity.RowKey, entity.ETag, ct)) orphans++;
            }
        }
        return new(removed, lapsed, orphans);
    }

    private async Task<T> Authorized<T>(string? token, Func<ContactRecord, (bool Changed, T Result)> change, CancellationToken ct)
    {
        if (!ContactRules.TryParseToken(token, out var id, out var secret)) throw Invalid();
        var (found, result) = await Mutate(id, secret, change, ct);
        return found ? result : throw Invalid();
    }

    // Reads, changes and writes one person with an optimistic retry. A secret, when given, must match the stored one.
    private async Task<(bool Found, T Result)> Mutate<T>(Guid id, string? secret, Func<ContactRecord, (bool Changed, T Result)> change,
        CancellationToken ct)
    {
        for (var attempt = 0; attempt < Attempts; attempt++)
        {
            var person = await table.GetEntityIfExistsAsync<TableEntity>(Partition, Person(id), cancellationToken: ct);
            if (!person.HasValue) return (false, default!);
            var record = Read(person.Value!);
            if (secret is not null && !Tokens.Equal(secret, record.Token)) return (false, default!);
            var (changed, result) = change(record);
            if (!changed) return (true, result);
            try
            {
                await table.UpdateEntityAsync(Write(id, record), person.Value!.ETag, TableUpdateMode.Replace, ct);
                return (true, result);
            }
            catch (RequestFailedException error) when (error.Status is 404 or 409 or 412)
            {
                await Task.Delay(Random.Shared.Next(10, 80), ct);
            }
        }
        throw Busy();
    }

    private async Task<bool> Remove(Guid id, string emailHash, CancellationToken ct)
    {
        var removed = await Delete(Person(id), ETag.All, ct);
        await RemovePointer(id, emailHash, ct);
        return removed;
    }

    // Only the pointer that still names this person goes; one that a new signup has taken over stays.
    private async Task RemovePointer(Guid id, string emailHash, CancellationToken ct)
    {
        if (emailHash.Length == 0) return;
        var pointer = await table.GetEntityIfExistsAsync<TableEntity>(Partition, PointerKey + emailHash, cancellationToken: ct);
        if (pointer.HasValue && pointer.Value!.GetString("ContactId") == id.ToString("N"))
            await Delete(PointerKey + emailHash, pointer.Value.ETag, ct);
    }

    private async Task<bool> Delete(string row, ETag etag, CancellationToken ct)
    {
        try
        {
            await table.DeleteEntityAsync(Partition, row, etag, ct);
            return true;
        }
        catch (RequestFailedException error) when (error.Status is 404 or 412)
        {
            return false;
        }
    }

    private static string Person(Guid id) => PersonKey + id.ToString("N");

    private static GameError Invalid() => new(404, "Deze link is ongeldig of verlopen.");

    private static GameError Busy() => new(503, "Het is even druk. Probeer het over een minuut opnieuw.", "busy");

    private static ContactRecord Read(TableEntity entity) => new()
    {
        Email = entity.GetString("Email") ?? "",
        EmailHash = entity.GetString("EmailHash") ?? "",
        Language = entity.GetString("Language") ?? "nl",
        CreatedUtc = entity.GetDateTimeOffset("CreatedUtc") ?? default,
        UpdatedUtc = entity.GetDateTimeOffset("UpdatedUtc") ?? default,
        AccountInterest = entity.GetBoolean("AccountInterest") ?? false,
        AccountUtc = entity.GetDateTimeOffset("AccountUtc"),
        MarketingStatus = entity.GetString("MarketingStatus") ?? ContactStatus.None,
        MarketingRequestedUtc = entity.GetDateTimeOffset("MarketingRequestedUtc"),
        MarketingConfirmedUtc = entity.GetDateTimeOffset("MarketingConfirmedUtc"),
        MarketingEndedUtc = entity.GetDateTimeOffset("MarketingEndedUtc"),
        MarketingSource = entity.GetString("MarketingSource") ?? "",
        ConsentVersion = entity.GetString("ConsentVersion") ?? "",
        Token = entity.GetString("Token") ?? "",
        MailPending = entity.GetBoolean("MailPending") ?? false,
        MailNextUtc = entity.GetDateTimeOffset("MailNextUtc"),
        MailAttempts = entity.GetInt32("MailAttempts") ?? 0,
        ConfirmationSentUtc = entity.GetDateTimeOffset("ConfirmationSentUtc"),
        ConfirmationsQueued = entity.GetInt32("ConfirmationsQueued") ?? 0,
        ReceiptQueuedUtc = entity.GetDateTimeOffset("ReceiptQueuedUtc"),
    };

    private static TableEntity Write(Guid id, ContactRecord record) => new(Partition, Person(id))
    {
        ["Email"] = record.Email,
        ["EmailHash"] = record.EmailHash,
        ["Language"] = record.Language,
        ["CreatedUtc"] = record.CreatedUtc,
        ["UpdatedUtc"] = record.UpdatedUtc,
        ["AccountInterest"] = record.AccountInterest,
        ["AccountUtc"] = record.AccountUtc,
        ["MarketingStatus"] = record.MarketingStatus,
        ["MarketingRequestedUtc"] = record.MarketingRequestedUtc,
        ["MarketingConfirmedUtc"] = record.MarketingConfirmedUtc,
        ["MarketingEndedUtc"] = record.MarketingEndedUtc,
        ["MarketingSource"] = record.MarketingSource,
        ["ConsentVersion"] = record.ConsentVersion,
        ["Token"] = record.Token,
        ["MailPending"] = record.MailPending,
        ["MailNextUtc"] = record.MailNextUtc,
        ["MailAttempts"] = record.MailAttempts,
        ["ConfirmationSentUtc"] = record.ConfirmationSentUtc,
        ["ConfirmationsQueued"] = record.ConfirmationsQueued,
        ["ReceiptQueuedUtc"] = record.ReceiptQueuedUtc,
    };
}

internal sealed record ContactSaved(string Token, bool Queued);

internal sealed record ContactMail(Guid Id, string Email, string Language, string Secret, bool Confirmation);

internal sealed record ContactPurge(int Removed, int Lapsed, int Orphans);
