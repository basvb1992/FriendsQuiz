using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record SavedQuiz(Guid Id, Quiz Quiz, DateTimeOffset UpdatedUtc);

internal sealed class QuizStore(TableClient table)
{
    public async Task<SavedQuiz[]> List(string owner, CancellationToken ct)
    {
        var quizzes = new List<SavedQuiz>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey eq {owner}"), cancellationToken: ct))
            quizzes.Add(Read(entity));
        return quizzes.OrderByDescending(item => item.UpdatedUtc).ToArray();
    }

    public async Task<SavedQuiz> Get(string owner, Guid id, CancellationToken ct) => Read(await Load(owner, id, ct));

    public async Task<SavedQuiz> Create(string owner, Quiz quiz, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var entity = new TableEntity(owner, id.ToString("N"));
        Write(entity, QuizRules.Validate(quiz));
        await table.AddEntityAsync(entity, ct);
        return Read(entity);
    }

    public async Task<SavedQuiz> Update(string owner, Guid id, Quiz quiz, CancellationToken ct)
    {
        var entity = await Load(owner, id, ct);
        Write(entity, QuizRules.Validate(quiz));
        try { await table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace, ct); }
        catch (RequestFailedException error) when (error.Status == 412) { throw ConcurrentEdit(); }
        return Read(entity);
    }

    public async Task Delete(string owner, Guid id, CancellationToken ct)
    {
        var entity = await Load(owner, id, ct);
        try { await table.DeleteEntityAsync(entity, entity.ETag, ct); }
        catch (RequestFailedException error) when (error.Status == 412) { throw ConcurrentEdit(); }
    }

    private async Task<TableEntity> Load(string owner, Guid id, CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>(owner, id.ToString("N"), cancellationToken: ct);
        return candidate.HasValue && candidate.Value is { } entity ? entity : throw new GameError(404, "Quiz niet gevonden.");
    }

    private static void Write(TableEntity entity, Quiz quiz)
    {
        TablePayload.Write(entity, quiz);
        entity["UpdatedUtc"] = DateTimeOffset.UtcNow;
    }

    private static SavedQuiz Read(TableEntity entity) => new(Guid.ParseExact(entity.RowKey, "N"),
        TablePayload.Read<Quiz>(entity), entity.GetDateTimeOffset("UpdatedUtc") ?? DateTimeOffset.MinValue);

    private static GameError ConcurrentEdit() => new(409, "De quiz is gewijzigd. Open de quiz opnieuw.");
}
