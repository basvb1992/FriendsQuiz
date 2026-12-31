using Microsoft.AspNetCore.SignalR;

namespace FriendsQuiz;

internal static class ReactionEndpoints
{
    private static readonly string[] Allowed = ["clap", "cheer", "wow", "heart"];
    private static readonly string[] Phases = ["RoundIntroduction", "ResultsRevealed", "Leaderboard", "GameFinished", "Highlights"];

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/rooms/{code}/reaction", async (string code, ReactionRequest request, HttpContext context,
            GameStore store, HostAccess access, IHubContext<GameHub> hub, CancellationToken ct) =>
        {
            HostEndpoints.RequireSameOriginRequest(context);
            code = GameStore.NormalizeCode(code);
            var token = context.Request.Headers["X-FriendsQuiz-Room"].ToString();
            if (token.Length != 43) throw new GameError(401, "Een sessiesleutel is vereist.");
            if (request.Kind is null || !Allowed.Contains(request.Kind))
                throw new GameError(400, "Kies een geldige reactie.");
            var game = await store.Read(code, ct);
            var viewer = game.Authorize(token);
            if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
            if (viewer.PlayerId is null) throw new GameError(403, "Alleen spelers kunnen een reactie sturen.");
            if (game.Quiz?.Reactions != true || !Site.Current.ReactionsOn || !Phases.Contains(game.View(code, viewer, DateTimeOffset.UtcNow).Phase))
                throw new GameError(409, "Reacties zijn op dit moment niet beschikbaar.");
            await hub.Clients.Group(code).SendAsync("Reaction", request.Kind, ct);
            return Results.NoContent();
        }).RequireRateLimiting("reactions");
    }

    private sealed record ReactionRequest(string? Kind);
}
