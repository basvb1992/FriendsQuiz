using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

// The anonymous feedback after an evening (issue #28). A row holds the role, language and answers and sits in the partition of its day.
// It holds no room code, token, player, host, address, IP address or user agent, so it cannot be traced back to an evening or a person.
internal sealed class PilotFeedbackStore(TableClient table)
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private bool ready;

    public async Task Save(string role, PilotFeedbackAnswers answers, DateTimeOffset now, CancellationToken ct)
    {
        await Ready(ct);
        var entity = new TableEntity(PilotFeedbackRules.Day(now), Guid.NewGuid().ToString("N"))
        {
            ["Role"] = role,
            ["Language"] = answers.Language,
        };
        if (answers.Rating is { } rating) entity["Rating"] = rating;
        if (answers.Repeat is { } repeat) entity["Repeat"] = repeat;
        if (answers.Improve is { } improve) entity["Improve"] = improve;
        if (answers.Trouble is { } trouble) entity["Trouble"] = trouble;
        if (answers.TroubleText is { } troubleText) entity["TroubleText"] = troubleText;
        if (answers.Source is { } source) entity["Source"] = source;
        await table.AddEntityAsync(entity, ct);
    }

    public async Task<PilotFeedbackEntry[]> List(DateTimeOffset now, CancellationToken ct)
    {
        await Ready(ct);
        var entries = new List<PilotFeedbackEntry>();
        await foreach (var entity in table.QueryAsync<TableEntity>(
            TableClient.CreateQueryFilter($"PartitionKey ge {Cutoff(now)}"), cancellationToken: ct))
            entries.Add(new(entity.PartitionKey, entity.RowKey, entity.GetString("Role") ?? "", new(
                entity.GetString("Language") ?? "", entity.GetInt32("Rating"), entity.GetString("Repeat"), entity.GetString("Improve"),
                entity.GetBoolean("Trouble"), entity.GetString("TroubleText"), entity.GetString("Source"))));
        return [.. entries];
    }

    public async Task<bool> Delete(string day, string row, CancellationToken ct)
    {
        await Ready(ct);
        // The table SDK treats deleting a missing row as a success, so look first to be able to answer 404.
        var existing = await table.GetEntityIfExistsAsync<TableEntity>(day, row, select: ["RowKey"], cancellationToken: ct);
        if (!existing.HasValue) return false;
        try
        {
            await table.DeleteEntityAsync(day, row, cancellationToken: ct);
            return true;
        }
        catch (RequestFailedException error) when (error.Status == 404) { return false; }
    }

    public async Task<int> Prune(DateTimeOffset now, CancellationToken ct)
    {
        await Ready(ct);
        var removed = 0;
        var stale = table.QueryAsync<TableEntity>(TableClient.CreateQueryFilter($"PartitionKey lt {Cutoff(now)}"),
            select: ["PartitionKey", "RowKey"], cancellationToken: ct);
        await foreach (var entity in stale)
        {
            await table.DeleteEntityAsync(entity.PartitionKey, entity.RowKey, cancellationToken: ct);
            removed++;
        }
        return removed;
    }

    private static string Cutoff(DateTimeOffset now) => PilotFeedbackRules.Day(now.AddDays(-PilotFeedbackRules.RetentionDays));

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

internal sealed class PilotFeedbackRetention(PilotFeedbackStore store, ILogger<PilotFeedbackRetention> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        do
        {
            try
            {
                var removed = await store.Prune(DateTimeOffset.UtcNow, stoppingToken);
                if (removed > 0) logger.LogInformation("Pilot feedback retention: {Removed} rows older than {Days} days removed.", removed, PilotFeedbackRules.RetentionDays);
            }
            catch (RequestFailedException error) { logger.LogError(error, "Unable to apply retention to the pilot feedback."); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}

internal static class PilotFeedbackEndpoints
{
    public static void Register(IServiceCollection services, TableServiceClient tables)
    {
        services.AddSingleton(new PilotFeedbackStore(tables.GetTableClient("FriendsQuizPilotFeedback")));
        services.AddSingleton<PilotFeedbackThrottle>();
        services.AddHostedService<PilotFeedbackRetention>();
    }

    public static void Map(WebApplication app)
    {
        // Players and the host each send it from their own phone once the quiz is over, never from the TV.
        app.MapPost("/api/rooms/{code}/pilot-feedback", async (string code, PilotFeedbackInput input, HttpContext context, GameStore store,
            HostAccess access, PilotFeedbackStore feedback, PilotFeedbackThrottle throttle, CancellationToken ct) =>
        {
            HostEndpoints.RequireSameOriginRequest(context);
            SiteGate.RequirePilotFeedback();
            code = GameStore.NormalizeCode(code);
            var token = context.Request.Headers["X-FriendsQuiz-Room"].ToString();
            if (token.Length != 43) throw new GameError(401, "Een sessiesleutel is vereist.");
            var game = await store.Read(code, ct);
            var viewer = game.Authorize(token);
            if (viewer.Audience == Audience.Screen) throw new GameError(403, "Alleen spelers en de quizmaster kunnen feedback geven.");
            var role = viewer.Audience == Audience.Host ? PilotFeedbackRules.Host : PilotFeedbackRules.Player;
            if (role == PilotFeedbackRules.Host) HostEndpoints.RequireRoomOwner(context, access, game);
            var answers = PilotFeedbackRules.Clean(input, role);
            var now = DateTimeOffset.UtcNow;
            if (game.Quiz is null || game.View(code, viewer, now).Phase is not ("GameFinished" or "Highlights"))
                throw new GameError(409, "Feedback geven kan zodra de quiz is afgelopen.");
            if (!throttle.TryTake(code, role, now))
                throw new GameError(429, "Er is voor deze avond al veel feedback ingestuurd. Probeer het later nog eens.");
            await feedback.Save(role, answers, now, ct);
            return Results.NoContent();
        }).RequireRateLimiting("pilotfeedback");

        app.MapGet("/api/host/admin/pilot-feedback", async (HttpContext http, HostAccess access, PilotFeedbackStore feedback, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            var now = DateTimeOffset.UtcNow;
            return Results.Ok(PilotFeedbackRules.Summarize(await feedback.List(now, ct), now));
        }).RequireRateLimiting("hostmanage");

        // Free text is reviewed for personal details by the administrator, who can remove a single answer here.
        app.MapPost("/api/host/admin/pilot-feedback/delete", async (PilotFeedbackDelete request, HttpContext http, HostAccess access,
            PilotFeedbackStore feedback, CancellationToken ct) =>
        {
            HostEndpoints.RequireSameOriginRequest(http);
            access.RequireAdministrator(http);
            if (!PilotFeedbackRules.TryId(request.Id, out var day, out var row)) throw new GameError(404, "Deze feedback bestaat niet (meer).");
            return await feedback.Delete(day, row, ct) ? Results.NoContent() : throw new GameError(404, "Deze feedback bestaat niet (meer).");
        }).RequireRateLimiting("hostmanage");
    }

    private sealed record PilotFeedbackDelete(string? Id);
}
