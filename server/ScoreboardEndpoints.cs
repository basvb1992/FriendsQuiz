namespace FriendsQuiz;

internal static class ScoreboardEndpoints
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/rooms/{code}/scoreboard", async (string code, HttpContext context, GameStore store,
            HostAccess access, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            code = GameStore.NormalizeCode(code);
            var token = context.Request.Headers["X-FriendsQuiz-Room"].ToString();
            if (token.Length != 43) throw new GameError(401, "Een sessiesleutel is vereist.");
            var game = await store.Read(code, ct);
            // The read-only scoreboard token is checked first. Screen and host keys still work, so links shared before it existed keep working.
            switch (ScoreboardTokens.Check(game, token, DateTimeOffset.UtcNow))
            {
                case ScoreboardAccess.Expired: throw new GameError(410, "Deze scorebordlink is verlopen.");
                case ScoreboardAccess.Valid: break;
                default:
                    var viewer = game.Authorize(token);
                    if (viewer.Audience == Audience.Host && (game.Quiz is not null || !access.Development) &&
                        access.RequireOwner(context) != game.Owner)
                        throw new GameError(404, "Kamer niet gevonden.");
                    break;
            }

            var last = game.History.LastOrDefault();
            var legacy = last is null && game.Stage == Phase.ResultsRevealed && game.Result is not null;
            var revealed = last is not null || legacy;
            // History contains only committed reveals. Scores may also contain hidden bonus awards.
            var totals = game.History.SelectMany(question => question.Points)
                .GroupBy(entry => entry.Key).ToDictionary(group => group.Key, group => group.Sum(entry => entry.Value));
            var final = game.Stage is Phase.GameFinished or Phase.Highlights;
            var individuals = !revealed ? [] : final || legacy
                ? game.Leaderboard()
                : Rank(game.Players.Where(player => !player.Removed || totals.ContainsKey(player.Id))
                    .Select(player => (player.Id, player.Name, Score: totals.GetValueOrDefault(player.Id))));
            var scores = individuals.ToDictionary(entry => entry.PlayerId, entry => entry.Score);
            var teams = !revealed ? [] : RankTeams((game.Quiz?.Teams ?? [])
                .Select(team => (Name: team, Score: game.Players.Where(player => player.Team == team)
                    .Sum(player => scores.GetValueOrDefault(player.Id)))));
            var review = game.ReviewQuestion is { } reviewNumber
                ? game.AnswerHistory().FirstOrDefault(answer => answer.Number == reviewNumber && answer.Mode != "bonusFinale") : null;
            return Results.Ok(new ScoreboardView(game.Quiz?.Theme ?? "party",
                individuals.Select(entry => new ScoreboardStanding(entry.Name, entry.Score, entry.Rank)).ToArray(),
                teams,
                last is not null ? new ScoreboardResult(last.Number + 1, last.Question, last.Winners,
                    last.Answers?.Mode, last.Answers?.Distribution?.Select(entry => new ScoreboardAnswer(entry.Name, entry.Votes, entry.Winner)).ToArray(),
                    last.Answers?.CorrectOrder, last.Answers?.CorrectCount, last.Answers?.MiniGame) :
                legacy ? new ScoreboardResult(1, game.Question,
                    game.Result!.Distribution.Where(entry => entry.Winner).Select(entry => entry.Name).ToArray(), null,
                    game.Result.Distribution.Select(entry => new ScoreboardAnswer(entry.Name, entry.Votes, entry.Winner)).ToArray(),
                    game.Result.CorrectOrder, game.Result.CorrectCount, game.Result.MiniGame) : null,
                review is null ? null : ToResult(review), game.ReviewPage, game.Quiz?.Language ?? "nl"));
        });
    }

    private static ScoreboardResult ToResult(AnswerRecap answer) => new(answer.Number, answer.Question, answer.Winners,
        answer.Mode, answer.Distribution?.Select(entry => new ScoreboardAnswer(entry.Name, entry.Votes, entry.Winner)).ToArray(),
        answer.CorrectOrder, answer.CorrectCount, answer.MiniGame);

    private static Standing[] Rank(IEnumerable<(Guid Id, string Name, int Score)> entries)
    {
        var ordered = entries.OrderByDescending(entry => entry.Score).ToArray();
        var rank = 0;
        return ordered.Select((entry, index) =>
        {
            if (index == 0 || entry.Score != ordered[index - 1].Score) rank = index + 1;
            return new Standing(entry.Id, entry.Name, entry.Score, rank);
        }).ToArray();
    }

    private static ScoreboardStanding[] RankTeams(IEnumerable<(string Name, int Score)> entries)
    {
        var ordered = entries.OrderByDescending(entry => entry.Score).ToArray();
        var rank = 0;
        return ordered.Select((entry, index) =>
        {
            if (index == 0 || entry.Score != ordered[index - 1].Score) rank = index + 1;
            return new ScoreboardStanding(entry.Name, entry.Score, rank);
        }).ToArray();
    }
}

internal sealed record ScoreboardStanding(string Name, int Score, int Rank);
internal sealed record ScoreboardAnswer(string Name, int Votes, bool Winner);
internal sealed record ScoreboardResult(int Number, string Question, string[] Winners, string? Mode,
    ScoreboardAnswer[]? Distribution, string[]? CorrectOrder, int? CorrectCount, MiniGameResult? MiniGame);
internal sealed record ScoreboardView(string Theme, ScoreboardStanding[] Individuals, ScoreboardStanding[] Teams, ScoreboardResult? LastResult,
    ScoreboardResult? ReviewResult, int ReviewPage, string QuizLanguage);
