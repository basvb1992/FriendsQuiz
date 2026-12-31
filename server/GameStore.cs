using System.Security.Cryptography;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed class GameStore
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private const string RowKey = "game";
    // A shared write is not tied to one request, so it has its own limit: a hanging call must not hold up the room.
    private static readonly TimeSpan StorageLimit = TimeSpan.FromSeconds(30);
    private readonly TableClient table;
    private readonly NorthStarStore? northStar;
    private readonly Func<string, bool>? isAdministrator;
    private readonly RoomWriter<TableEntity, Game> writer;

    public GameStore(TableClient table, NorthStarStore? northStar = null, Func<string, bool>? isAdministrator = null)
    {
        this.table = table;
        this.northStar = northStar;
        this.isAdministrator = isAdministrator;
        writer = new(async code =>
        {
            using var limit = new CancellationTokenSource(StorageLimit);
            return await Load(code, limit.Token);
        }, TablePayload.Read<Game>, Save);
    }

    // Raised with the code of a room that has been deleted.
    public event Action<string>? Removed;

    public static string NormalizeCode(string? code)
    {
        var normalized = code?.ToUpperInvariant();
        if (normalized?.Length != 6 || !normalized.All(Alphabet.Contains))
            throw new GameError(404, "Kamer niet gevonden.");
        return normalized;
    }

    public async Task<string> Create(Game game, CancellationToken ct)
    {
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var code = NewCode(6);
            try
            {
                var entity = new TableEntity(code, RowKey);
                var reached = Serialize(entity, game);
                await table.AddEntityAsync(entity, ct);
                await CountNorthStar(entity, reached);
                return code;
            }
            catch (RequestFailedException error) when (error.Status == 409)
            {
                // Retry a code collision without replacing the existing room.
            }
        }
        throw new GameError(503, "Er kon geen kamercode worden gemaakt. Probeer het opnieuw.");
    }

    public static string NewCode(int length) => string.Create(length, Alphabet, (span, alphabet) =>
    {
        for (var i = 0; i < span.Length; i++)
            span[i] = alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
    });

    public async Task<Game> Read(string code, CancellationToken ct) => TablePayload.Read<Game>(await Load(code, ct));

    // Returns once the change is stored. Changes to a room that arrive together are committed in one write; a change that is
    // refused throws to its own caller only.
    public Task Change(string code, Action<Game> change, CancellationToken ct) => writer.Change(code, change, ct);

    public async Task<SessionSummary[]> List(string owner, CancellationToken ct)
    {
        var sessions = new List<SessionSummary>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"RowKey eq {RowKey} and OwnerKey eq {owner}"),
            select: ["PartitionKey", "Title", "Phase", "CreatedUtc", "FinishedUtc", "PlayerCount"], cancellationToken: ct))
        {
            sessions.Add(new(entity.PartitionKey, entity.GetString("Title") ?? entity.PartitionKey,
                entity.GetString("Phase") ?? "Lobby", entity.GetDateTimeOffset("CreatedUtc") ?? DateTimeOffset.MinValue,
                entity.GetDateTimeOffset("FinishedUtc"), entity.GetInt32("PlayerCount") ?? 0));
        }
        return sessions.OrderByDescending(item => item.CreatedUtc).ToArray();
    }

    // Whether a quiz night was ever begun for this saved quiz, meaning a room that moved past the lobby. Rooms opened before
    // the quiz id was recorded are recognised by the quiz title and the account that opened them.
    public async Task<bool> Started(Guid quizId, string title, string owner, CancellationToken ct)
    {
        var id = quizId.ToString("N");
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"RowKey eq {RowKey} and (QuizId eq {id} or (Title eq {title} and OwnerKey eq {owner}))"),
            select: ["QuizId", "Phase"], cancellationToken: ct))
        {
            if ((entity.GetString("Phase") ?? nameof(Phase.Lobby)) == nameof(Phase.Lobby)) continue;
            // A room that carries another quiz id only shares the title by coincidence.
            var stored = entity.GetString("QuizId");
            if (stored is null || stored == id) return true;
        }
        return false;
    }

    public Task<InsightScan> Insights(DateTimeOffset now, int cap, CancellationToken ct) =>
        InsightsRoomColumns.Scan(table, isAdministrator, now, cap, ct);

    public async Task<RoomActivity[]> Activity(CancellationToken ct)
    {
        var rooms = new List<RoomActivity>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"RowKey eq {RowKey}"),
            select: ["OwnerKey", "CreatedUtc", "FinishedUtc", "PlayerCount", "ExpiresUtc", "LastActiveUtc"], cancellationToken: ct))
        {
            var finished = entity.GetDateTimeOffset("FinishedUtc");
            var created = entity.GetDateTimeOffset("CreatedUtc") ?? DateTimeOffset.MinValue;
            // Every write records the moment of the last activity; rooms saved before that was stored date it from the seven-day expiry.
            var lastActive = finished ?? entity.GetDateTimeOffset("LastActiveUtc") ?? entity.GetDateTimeOffset("ExpiresUtc")?.AddDays(-7) ?? created;
            rooms.Add(new(entity.GetString("OwnerKey") ?? "", created, finished, entity.GetInt32("PlayerCount") ?? 0,
                lastActive < created ? created : lastActive));
        }
        return [.. rooms];
    }

    public async Task Delete(string code, string owner, CancellationToken ct)
    {
        var entity = await Load(code, ct);
        if (entity.GetString("OwnerKey") != owner) throw new GameError(404, "Kamer niet gevonden.");
        try { await table.DeleteEntityAsync(entity, entity.ETag, ct); }
        catch (RequestFailedException error) when (error.Status == 412)
        {
            throw new GameError(409, "De kamer is gewijzigd. Probeer het opnieuw.");
        }
        Forget(code);
    }

    public async Task DeleteOwned(string owner, Func<string, Task> onDeleted, CancellationToken ct)
    {
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"RowKey eq {RowKey} and OwnerKey eq {owner}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct))
        {
            await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, ETag.All, ct);
            Forget(entity.PartitionKey);
            await onDeleted(entity.PartitionKey);
        }
    }

    public async Task PurgeExpired(DateTimeOffset now, CancellationToken ct)
    {
        var filter = TableClient.CreateQueryFilter($"RowKey eq {RowKey} and ExpiresUtc le {now}");
        await foreach (var entity in table.QueryAsync<TableEntity>(filter, select: ["PartitionKey", "RowKey"], cancellationToken: ct))
        {
            try
            {
                await table.DeleteEntityAsync(entity, entity.ETag, ct);
                Forget(entity.PartitionKey);
            }
            catch (RequestFailedException error) when (error.Status is 404 or 412)
            {
                // The room was removed, or a more recent change extended its retention.
            }
        }
    }

    private void Forget(string code)
    {
        writer.Forget(code);
        Removed?.Invoke(code);
    }

    // Returns the written row with its new ETag, ready for the next change.
    private async Task<TableEntity?> Save(string code, TableEntity entity, Game game)
    {
        var reached = Serialize(entity, game);
        using var limit = new CancellationTokenSource(StorageLimit);
        var response = await table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace, limit.Token);
        await CountNorthStar(entity, reached);
        if (!response.Headers.TryGetValue("ETag", out var etag)) return null;
        entity.ETag = new ETag(etag);
        return entity;
    }

    private async Task<TableEntity> Load(string code, CancellationToken ct)
    {
        var entity = await table.GetEntityIfExistsAsync<TableEntity>(code, RowKey, cancellationToken: ct);
        return entity.HasValue && entity.Value is { } value
            ? value
            : throw new GameError(404, "Kamer niet gevonden.");
    }

    private Task CountNorthStar(TableEntity entity, NorthStarStep reached) =>
        northStar is null ? Task.CompletedTask : northStar.Record(reached, entity.GetInt32("PeakPlayers") ?? 0, DateTimeOffset.UtcNow);

    // Stores what the North Star needs on the room row and returns the steps this write reached for the first time.
    private NorthStarStep Serialize(TableEntity entity, Game game)
    {
        TablePayload.Write(entity, game);
        entity["OwnerKey"] = game.Owner;
        entity["Title"] = game.Title;
        entity["Phase"] = game.Stage.ToString();
        entity["CreatedUtc"] = game.CreatedUtc;
        if (game.FinishedUtc is { } finished) entity["FinishedUtc"] = finished;
        entity["PlayerCount"] = game.Players.Count(player => !player.Removed);
        if (game.QuizId is { } quizId) entity["QuizId"] = quizId.ToString("N");
        entity["LastActiveUtc"] = DateTimeOffset.UtcNow;
        entity["ExpiresUtc"] = game.FinishedUtc?.AddDays(Site.Current.RetentionFinishedDays) ?? DateTimeOffset.UtcNow.AddDays(Site.Current.RetentionLiveDays);
        InsightsRoomColumns.Write(entity, game);

        var peak = Math.Max(entity.GetInt32("PeakPlayers") ?? 0, game.Players.Count(player => !player.Removed));
        entity["PeakPlayers"] = peak;
        var counted = (NorthStarStep)(entity.GetInt32("NorthStar") ?? 0);
        var revealed = game.History.Count(question => question.IsMiniGame || question.Total > 0);
        var now = NorthStarRules.Reached(game.Quiz is null, peak, revealed, game.FinishedUtc is not null,
            isAdministrator?.Invoke(game.Owner) == true);
        entity["NorthStar"] = (int)(counted | now);
        return now & ~counted;
    }
}

internal sealed record SessionSummary(string Code, string Title, string Phase, DateTimeOffset CreatedUtc,
    DateTimeOffset? FinishedUtc, int PlayerCount);
internal sealed record RoomActivity(string Owner, DateTimeOffset CreatedUtc, DateTimeOffset? FinishedUtc, int PlayerCount,
    DateTimeOffset LastActiveUtc);

internal sealed class GameRetention(GameStore store, AssistantUsageStore assistantUsage, ContactStore contacts, HostAccountStore accounts, ILogger<GameRetention> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        do
        {
            try { await store.PurgeExpired(DateTimeOffset.UtcNow, stoppingToken); }
            catch (RequestFailedException error) { logger.LogError(error, "Unable to purge expired Roundmates rooms."); }
            try { await assistantUsage.Prune(stoppingToken); }
            catch (RequestFailedException error) { logger.LogError(error, "Unable to prune old assistant usage counts."); }
            try
            {
                var purge = await contacts.PurgeStale(DateTimeOffset.UtcNow, stoppingToken);
                if (purge.Removed + purge.Lapsed + purge.Orphans > 0)
                    logger.LogInformation("Contact list retention: {Removed} removed, {Lapsed} lapsed, {Orphans} orphaned.",
                        purge.Removed, purge.Lapsed, purge.Orphans);
            }
            catch (RequestFailedException error) { logger.LogError(error, "Unable to apply retention to the contact list."); }
            try { await accounts.PruneVerifications(DateTimeOffset.UtcNow, stoppingToken); }
            catch (RequestFailedException error) { logger.LogError(error, "Unable to prune expired account verification links."); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
