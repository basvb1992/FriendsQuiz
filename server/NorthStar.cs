using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

// Server-side counters of the North Star (issue #14). A row is one day and holds only counts: rooms that reached each step and
// a small histogram of the players of finished evenings. It holds no room code, player, host, address or token.
internal sealed class NorthStarStore(TableClient table)
{
    private static readonly NorthStarStep[] Steps = [NorthStarStep.Created, NorthStarStep.Joined, NorthStarStep.Revealed,
        NorthStarStep.Finale, NorthStarStep.Evening, NorthStarStep.Rehearsal];
    private readonly SemaphoreSlim gate = new(1, 1);
    private bool ready;

    // Counts steps a room has just reached. Losing a count must never disturb the evening, so failures are swallowed.
    public async Task Record(NorthStarStep reached, int players, DateTimeOffset now, ILogger? logger = null)
    {
        if (reached == NorthStarStep.None) return;
        try
        {
            await Ready(default);
            var day = NorthStarRules.Day(now);
            for (var attempt = 0; attempt < 5; attempt++)
            {
                var found = await table.GetEntityIfExistsAsync<TableEntity>(day[..7], day);
                var entity = found.HasValue && found.Value is { } existing ? existing : new TableEntity(day[..7], day);
                foreach (var step in Steps.Where(step => reached.HasFlag(step))) Add(entity, step.ToString());
                if (reached.HasFlag(NorthStarStep.Evening)) Add(entity, $"P{NorthStarRules.Bucket(players)}");
                try
                {
                    if (entity.ETag == default) await table.AddEntityAsync(entity);
                    else await table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace);
                    return;
                }
                catch (RequestFailedException error) when (error.Status is 409 or 412) { await Task.Delay(20 * (attempt + 1)); }
            }
        }
        catch (Exception error) when (error is RequestFailedException or InvalidOperationException)
        {
            logger?.LogWarning("A North Star count could not be saved.");
        }
    }

    public async Task<NorthStarSummary> Summary(DateTimeOffset now, CancellationToken ct)
    {
        await Ready(ct);
        var days = new List<NorthStarDay>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey ge {NorthStarRules.FirstMonth(now)}"), cancellationToken: ct))
            days.Add(new(entity.RowKey, Get(entity, "Created"), Get(entity, "Joined"), Get(entity, "Revealed"), Get(entity, "Finale"),
                Get(entity, "Evening"), [.. Enumerable.Range(0, NorthStarRules.PlayerBuckets).Select(i => Get(entity, $"P{i}"))], Get(entity, "Rehearsal")));
        return NorthStarRules.Summarize(days, now);
    }

    public async Task<int> Prune(DateTimeOffset now, CancellationToken ct)
    {
        await Ready(ct);
        var cutoff = NorthStarRules.Day(now.AddDays(-NorthStarRules.RetentionDays));
        var removed = 0;
        await foreach (var entity in table.QueryAsync<TableEntity>(TableClient.CreateQueryFilter($"RowKey lt {cutoff}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct))
        {
            await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, cancellationToken: ct);
            removed++;
        }
        return removed;
    }

    private static int Get(TableEntity entity, string name) => entity.GetInt32(name) ?? 0;
    private static void Add(TableEntity entity, string name) => entity[name] = Get(entity, name) + 1;

    // The table is created on first use, so this feature adds nothing to the start-up of the server.
    private async Task Ready(CancellationToken ct)
    {
        if (ready) return;
        await gate.WaitAsync(ct);
        try
        {
            if (ready) return;
            await table.CreateIfNotExistsAsync(ct);
            ready = true;
        }
        finally { gate.Release(); }
    }
}

internal sealed class NorthStarRetention(NorthStarStore store, ILogger<NorthStarRetention> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        do
        {
            try { await store.Prune(DateTimeOffset.UtcNow, stoppingToken); }
            catch (RequestFailedException error) { logger.LogError(error, "Unable to apply retention to the North Star counters."); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
