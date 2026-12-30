using FriendsQuiz;

// The read-only scoreboard token: random per issue, stored only as a hash, valid for one room until it expires, is revoked
// or the finale grace has passed, and never accepted as host, screen or player credentials.
internal static class ScoreboardTokenChecks
{
    private static readonly DateTimeOffset Start = DateTimeOffset.Parse("2026-01-01T12:00:00Z");

    public static void Run()
    {
        var game = new Game("test", 120, false, false, Tokens.Hash("host"), Tokens.Hash("screen"));
        var other = new Game("test", 120, false, false, Tokens.Hash("host2"), Tokens.Hash("screen2"));
        var lifetime = ScoreboardTokens.Lifetime(null);

        Check(ScoreboardTokens.Check(game, "x", Start) == ScoreboardAccess.None, "A room without a scoreboard token must refuse everything.");
        var token = ScoreboardTokens.Issue(game, Start, lifetime);
        Check(token.Length == 43 && game.ScoreboardHash == Tokens.Hash(token) && game.ScoreboardHash != token, "Only the hash of the token may be stored.");
        Check(ScoreboardTokens.Check(game, token, Start.AddHours(1)) == ScoreboardAccess.Valid, "A fresh token must be valid.");
        Check(ScoreboardTokens.Check(game, Tokens.Generate(), Start) == ScoreboardAccess.None, "A wrong token must be refused.");
        Check(ScoreboardTokens.Check(other, token, Start) == ScoreboardAccess.None, "A token must not open another room.");

        Check(ScoreboardTokens.Check(game, token, Start + lifetime) == ScoreboardAccess.Expired, "The token must expire at its lifetime.");
        Check(ScoreboardTokens.Check(game, "x", Start + lifetime) == ScoreboardAccess.None, "An expired room must not confirm wrong tokens.");
        Check(ScoreboardTokens.Lifetime(0) == TimeSpan.FromHours(ScoreboardTokens.DefaultHours) &&
            ScoreboardTokens.Lifetime(1000) == TimeSpan.FromHours(ScoreboardTokens.MaxHours) &&
            ScoreboardTokens.Lifetime(2) == TimeSpan.FromHours(2), "The configured lifetime must be clamped.");

        game.FinishedUtc = Start.AddHours(1);
        Check(ScoreboardTokens.Check(game, token, Start.AddHours(2)) == ScoreboardAccess.Valid, "The token must still work shortly after the finale.");
        Check(ScoreboardTokens.Check(game, token, Start.AddHours(1) + ScoreboardTokens.FinishedGrace) == ScoreboardAccess.Expired,
            "The token must end with the room, after the finale grace.");

        var again = ScoreboardTokens.Issue(game, Start, lifetime);
        Check(again != token && ScoreboardTokens.Check(game, token, Start) == ScoreboardAccess.None, "Regenerating must invalidate the old token.");
        ScoreboardTokens.Revoke(game);
        Check(ScoreboardTokens.Check(game, again, Start) == ScoreboardAccess.None, "A revoked token must be refused.");

        var scoped = ScoreboardTokens.Issue(game, Start, lifetime);
        game.FinishedUtc = null;
        try { game.Authorize(scoped); throw new InvalidOperationException("The scoreboard token must not authorize any room action."); }
        catch (GameError error) when (error.Status == 401) { }
        Check(game.Authorize("host").Audience == Audience.Host && game.Authorize("screen").Audience == Audience.Screen,
            "Host and screen keys must keep working.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
