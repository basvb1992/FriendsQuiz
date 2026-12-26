using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record SavedQuiz(Guid Id, Quiz Quiz, DateTimeOffset UpdatedUtc, string Version, bool SharedWithMe = false);
internal sealed record QuizCollaborator(string Name, DateTimeOffset SharedUtc);
internal sealed record QuizCount(string Owner, int Count, DateTimeOffset LastUpdatedUtc);

internal sealed class QuizStore(TableClient table, TableClient shares)
{
    public async Task<SavedQuiz[]> List(string owner, CancellationToken ct)
    {
        var quizzes = new List<SavedQuiz>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"), cancellationToken: ct))
            quizzes.Add(Read(entity));

        await foreach (var share in shares.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"), cancellationToken: ct))
        {
            var quizOwner = share.GetString("QuizOwner")
                ?? throw new InvalidDataException("Quiz share is missing its owner.");
            _ = Guid.ParseExact(share.RowKey, "N");
            var candidate = await table.GetEntityIfExistsAsync<TableEntity>(quizOwner, share.RowKey, cancellationToken: ct);
            if (candidate.HasValue && candidate.Value is { } entity)
                quizzes.Add(Read(entity, sharedWithMe: true));
            else
                await shares.DeleteEntityAsync(share, share.ETag, ct);
        }
        return quizzes.OrderByDescending(item => item.UpdatedUtc).ToArray();
    }

    public async Task<SavedQuiz> GetAccessible(string owner, Guid id, CancellationToken ct)
    {
        var (entity, shared) = await LoadAccessible(owner, id, ct);
        return Read(entity, shared);
    }

    public async Task<SavedQuiz> Create(string owner, Quiz quiz, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var entity = new TableEntity(owner, id.ToString("N"));
        Write(entity, QuizRules.Validate(quiz));
        await table.AddEntityAsync(entity, ct);
        return Read((await table.GetEntityAsync<TableEntity>(owner, entity.RowKey, cancellationToken: ct)).Value);
    }

    public async Task<SavedQuiz> Update(string owner, Guid id, Quiz quiz, string? expectedVersion, CancellationToken ct)
    {
        var (entity, shared) = await LoadAccessible(owner, id, ct);
        if (expectedVersion is null) throw new GameError(428, "Vernieuw de quiz voordat je wijzigingen opslaat.");
        if (entity.ETag.ToString() != expectedVersion) throw ConcurrentEdit();
        Write(entity, QuizRules.Validate(quiz));
        try { await table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status == 412) { throw ConcurrentEdit(); }
        var updated = (await table.GetEntityAsync<TableEntity>(entity.PartitionKey, entity.RowKey, cancellationToken: ct)).Value;
        return Read(updated, shared);
    }

    public async Task Delete(string owner, Guid id, CancellationToken ct)
    {
        var entity = await Load(owner, id, ct);
        try { await table.DeleteEntityAsync(entity, entity.ETag, ct); }
        catch (RequestFailedException error) when (error.Status == 412) { throw ConcurrentEdit(); }
        await DeleteSharesForQuiz(owner, id, ct);
    }

    public async Task<QuizCollaborator[]> Collaborators(string owner, Guid id, CancellationToken ct)
    {
        await Load(owner, id, ct);
        var result = new List<QuizCollaborator>();
        var rowKey = id.ToString("N");
        await foreach (var entity in shares.QueryAsync<TableEntity>(cancellationToken: ct))
        {
            if (entity.GetString("QuizOwner") != owner || entity.GetString("QuizId") != rowKey) continue;
            result.Add(new(entity.GetString("Name") ?? throw new InvalidDataException("Quiz share is missing its account name."),
                entity.GetDateTimeOffset("SharedUtc") ?? DateTimeOffset.MinValue));
        }
        return [.. result.OrderBy(item => item.Name)];
    }

    public async Task<QuizCollaborator> Share(string owner, Guid id, string collaboratorOwner, string collaboratorName,
        CancellationToken ct)
    {
        await Load(owner, id, ct);
        if (owner == collaboratorOwner) throw new GameError(400, "Je kunt je eigen quiz niet met jezelf delen.");
        var rowKey = id.ToString("N");
        var existing = await shares.GetEntityIfExistsAsync<TableEntity>(collaboratorOwner, rowKey, cancellationToken: ct);
        if (existing.HasValue && existing.Value is { } current)
        {
            if (current.GetString("QuizOwner") != owner) throw new GameError(409, "De quiz kan niet met dit account worden gedeeld.");
            return new(current.GetString("Name") ?? collaboratorName,
                current.GetDateTimeOffset("SharedUtc") ?? DateTimeOffset.MinValue);
        }
        var sharedUtc = DateTimeOffset.UtcNow;
        var entity = new TableEntity(collaboratorOwner, rowKey)
        {
            ["QuizOwner"] = owner,
            ["QuizId"] = rowKey,
            ["Name"] = collaboratorName,
            ["SharedUtc"] = sharedUtc
        };
        try { await shares.AddEntityAsync(entity, ct); }
        catch (RequestFailedException error) when (error.Status == 409)
        {
            throw new GameError(409, "De quizdeling is gewijzigd. Vernieuw de lijst en probeer het opnieuw.");
        }
        return new(collaboratorName, sharedUtc);
    }

    public async Task Unshare(string owner, Guid id, string? accountName, CancellationToken ct)
    {
        await Load(owner, id, ct);
        var name = accountName?.Trim().ToLowerInvariant();
        var found = false;
        var rowKey = id.ToString("N");
        await foreach (var entity in shares.QueryAsync<TableEntity>(cancellationToken: ct))
        {
            if (entity.GetString("QuizOwner") != owner || entity.GetString("QuizId") != rowKey ||
                !string.Equals(entity.GetString("Name"), name, StringComparison.Ordinal)) continue;
            try { await shares.DeleteEntityAsync(entity, entity.ETag, ct); }
            catch (RequestFailedException error) when (error.Status == 404) { throw new GameError(404, "Quizmedewerker niet gevonden."); }
            found = true;
            break;
        }
        if (!found) throw new GameError(404, "Quizmedewerker niet gevonden.");
    }

    public async Task<QuizCount[]> Census(CancellationToken ct)
    {
        var owners = new Dictionary<string, QuizCount>();
        await foreach (var entity in table.QueryAsync<TableEntity>(select: ["PartitionKey", "UpdatedUtc"], cancellationToken: ct))
        {
            var updated = entity.GetDateTimeOffset("UpdatedUtc") ?? DateTimeOffset.MinValue;
            owners[entity.PartitionKey] = owners.TryGetValue(entity.PartitionKey, out var known)
                ? known with { Count = known.Count + 1, LastUpdatedUtc = updated > known.LastUpdatedUtc ? updated : known.LastUpdatedUtc }
                : new(entity.PartitionKey, 1, updated);
        }
        return [.. owners.Values];
    }

    public async Task DeleteOwned(string owner, CancellationToken ct)
    {
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct))
        {
            if (Guid.TryParseExact(entity.RowKey, "N", out var id))
                await DeleteSharesForQuiz(owner, id, ct);
            await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, ETag.All, ct);
        }

        await foreach (var share in shares.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct))
            await shares.DeleteEntityAsync(share.PartitionKey, share.RowKey, ETag.All, ct);
    }

    private async Task<(TableEntity Entity, bool Shared)> LoadAccessible(string owner, Guid id, CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>(owner, id.ToString("N"), cancellationToken: ct);
        if (candidate.HasValue && candidate.Value is { } owned) return (owned, false);

        var share = await shares.GetEntityIfExistsAsync<TableEntity>(owner, id.ToString("N"), cancellationToken: ct);
        if (!share.HasValue || share.Value is not { } relation) throw NotFound();
        var quizOwner = relation.GetString("QuizOwner") ?? throw new InvalidDataException("Quiz share is missing its owner.");
        var sharedQuiz = await table.GetEntityIfExistsAsync<TableEntity>(quizOwner, id.ToString("N"), cancellationToken: ct);
        if (sharedQuiz.HasValue && sharedQuiz.Value is { } shared) return (shared, true);
        await shares.DeleteEntityAsync(relation, relation.ETag, ct);
        throw NotFound();
    }

    private async Task<TableEntity> Load(string owner, Guid id, CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>(owner, id.ToString("N"), cancellationToken: ct);
        return candidate.HasValue && candidate.Value is { } entity ? entity : throw NotFound();
    }

    private async Task DeleteSharesForQuiz(string owner, Guid id, CancellationToken ct)
    {
        var rowKey = id.ToString("N");
        await foreach (var share in shares.QueryAsync<TableEntity>(cancellationToken: ct))
            if (share.GetString("QuizOwner") == owner && share.GetString("QuizId") == rowKey)
                await shares.DeleteEntityAsync(share, share.ETag, ct);
    }

    private static void Write(TableEntity entity, Quiz quiz)
    {
        TablePayload.Write(entity, quiz);
        entity["UpdatedUtc"] = DateTimeOffset.UtcNow;
    }

    private static SavedQuiz Read(TableEntity entity, bool sharedWithMe = false) => new(Guid.ParseExact(entity.RowKey, "N"),
        TablePayload.Read<Quiz>(entity), entity.GetDateTimeOffset("UpdatedUtc") ?? DateTimeOffset.MinValue,
        entity.ETag.ToString(), sharedWithMe);

    private static GameError NotFound() => new(404, "Quiz niet gevonden.");
    private static GameError ConcurrentEdit() => new(409, "De quiz is gewijzigd. Open de quiz opnieuw.");
}
