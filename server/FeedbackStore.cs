using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record FeedbackItem(Guid Id, string Owner, string Category, string Title, string Details,
    string Status, DateTimeOffset CreatedUtc);

internal sealed class FeedbackStore(TableClient table)
{
    private static readonly HashSet<string> Categories = ["idea", "bug", "other"];
    private static readonly HashSet<string> Statuses = ["new", "backlog", "planned", "done", "declined"];

    public async Task<FeedbackItem> Create(string owner, string? category, string? title, string? details, CancellationToken ct)
    {
        var kind = category?.Trim().ToLowerInvariant();
        if (kind is null || !Categories.Contains(kind))
            throw new GameError(400, "Kies een geldig type feedback.");
        var subject = title?.Trim();
        if (subject is not { Length: >= 4 and <= 100 })
            throw new GameError(400, "Geef feedback een titel van 4 tot 100 tekens.");
        var description = details?.Trim();
        if (description is not { Length: >= 10 and <= 1500 })
            throw new GameError(400, "Beschrijf je feedback in 10 tot 1500 tekens.");

        var item = new TableEntity(owner, Guid.NewGuid().ToString("N"))
        {
            ["Category"] = kind,
            ["Title"] = subject,
            ["Details"] = description,
            ["Status"] = "new",
            ["CreatedUtc"] = DateTimeOffset.UtcNow
        };
        await table.AddEntityAsync(item, ct);
        return Read(item);
    }

    public async Task<FeedbackItem[]> List(string owner, CancellationToken ct)
    {
        var items = new List<FeedbackItem>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"), cancellationToken: ct))
            items.Add(Read(entity));
        return [.. items.OrderByDescending(item => item.CreatedUtc)];
    }

    public async Task<FeedbackItem[]> ListAll(CancellationToken ct)
    {
        var items = new List<FeedbackItem>();
        await foreach (var entity in table.QueryAsync<TableEntity>(cancellationToken: ct))
            items.Add(Read(entity));
        return [.. items.OrderByDescending(item => item.CreatedUtc)];
    }

    public async Task<FeedbackItem> SetStatus(string owner, Guid id, string? status, CancellationToken ct)
    {
        var next = status?.Trim().ToLowerInvariant();
        if (next is null || !Statuses.Contains(next))
            throw new GameError(400, "Kies een geldige feedbackstatus.");
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>(owner, id.ToString("N"), cancellationToken: ct);
        if (!candidate.HasValue || candidate.Value is not { } entity) throw new GameError(404, "Feedback niet gevonden.");
        entity["Status"] = next;
        entity["UpdatedUtc"] = DateTimeOffset.UtcNow;
        try { await table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status == 412)
        {
            throw new GameError(409, "Deze feedback is gewijzigd. Vernieuw de lijst en probeer het opnieuw.");
        }
        return Read(entity);
    }

    public async Task DeleteOwned(string owner, CancellationToken ct)
    {
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct))
            await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, ETag.All, ct);
    }

    private static FeedbackItem Read(TableEntity entity) => new(
        Guid.ParseExact(entity.RowKey, "N"), entity.PartitionKey,
        entity.GetString("Category") ?? throw new InvalidDataException("Feedback is missing its category."),
        entity.GetString("Title") ?? throw new InvalidDataException("Feedback is missing its title."),
        entity.GetString("Details") ?? throw new InvalidDataException("Feedback is missing its details."),
        entity.GetString("Status") ?? "new",
        entity.GetDateTimeOffset("CreatedUtc") ?? DateTimeOffset.MinValue);
}
