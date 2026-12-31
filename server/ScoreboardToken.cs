namespace FriendsQuiz;

internal enum ScoreboardAccess { None, Valid, Expired }

// A read-only, per-room token for the shareable scoreboard link. It is a random secret like the host and screen tokens: only its
// hash is stored, it is compared in constant time and it is never accepted by Game.Authorize, so it cannot reach any host,
// player or screen action, the room view or the SignalR hub. It only opens GET /api/rooms/{code}/scoreboard.
internal static class ScoreboardTokens
{
    public const int DefaultHours = 12;
    public const int MaxHours = 72;
    // After the finale the link keeps working briefly, so the group can still look at the final standings.
    public static readonly TimeSpan FinishedGrace = TimeSpan.FromHours(2);

    // The administrator can change the default and the maximum; DefaultHours and MaxHours are what they are without a change.
    public static TimeSpan Lifetime(int? hours)
    {
        var settings = Site.Current;
        return TimeSpan.FromHours(Math.Min(hours is > 0 ? hours.Value : settings.ScoreboardDefaultHours, settings.ScoreboardMaxHours));
    }

    public static string Issue(Game game, DateTimeOffset now, TimeSpan lifetime)
    {
        var token = Tokens.Generate();
        game.ScoreboardHash = Tokens.Hash(token);
        game.ScoreboardExpiresUtc = now + lifetime;
        return token;
    }

    public static void Revoke(Game game)
    {
        game.ScoreboardHash = null;
        game.ScoreboardExpiresUtc = null;
    }

    public static DateTimeOffset? EffectiveExpiry(Game game) =>
        game.ScoreboardExpiresUtc is { } expires && game.FinishedUtc is { } finished
            ? expires < finished + FinishedGrace ? expires : finished + FinishedGrace
            : game.ScoreboardExpiresUtc;

    public static ScoreboardAccess Check(Game game, string token, DateTimeOffset now)
    {
        if (game.ScoreboardHash is not { } hash || EffectiveExpiry(game) is not { } expires) return ScoreboardAccess.None;
        if (!Tokens.Equal(Tokens.Hash(token), hash)) return ScoreboardAccess.None;
        return expires <= now ? ScoreboardAccess.Expired : ScoreboardAccess.Valid;
    }
}
