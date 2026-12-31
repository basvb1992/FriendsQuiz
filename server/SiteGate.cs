namespace FriendsQuiz;

// The one place that refuses new work while the administrator has paused something: the emergency switches of the site settings (and
// maintenance mode). Every endpoint asks the gate; nothing else decides. Running evenings are never touched: only the start of
// something new is refused, with a stable code the client turns into a friendly message in the visitor's language.
internal static class SiteGate
{
    public const string PausedRooms = "paused-rooms";
    public const string PausedJoining = "paused-joining";
    public const string PausedMiniGames = "paused-minigames";
    public const string PausedContact = "paused-contact";
    public const string FeatureOff = "feature-off";
    public const string Maintenance = "maintenance";

    public static IReadOnlyList<string> Codes { get; } = [PausedRooms, PausedJoining, PausedMiniGames, PausedContact, FeatureOff, Maintenance];

    public static void RequireNewRooms()
    {
        RequireNoMaintenance();
        if (Site.Current.PauseRooms)
            throw Refuse(PausedRooms, "Nieuwe kamers worden tijdelijk niet aangemaakt. Lopende avonden gaan gewoon door; probeer het later opnieuw.");
    }

    // New access requests stop during maintenance; an administrator signing in, and everything of a running evening, is never gated.
    public static void RequireAccessRequests() => RequireNoMaintenance();

    private static void RequireNoMaintenance()
    {
        if (Notices.Current.ActiveMaintenance(DateTimeOffset.UtcNow) is { } maintenance)
            throw new GameError(503, "Roundmates is in onderhoud. Nieuwe kamers en nieuwe aanvragen zijn tijdelijk niet mogelijk; lopende avonden gaan gewoon door.", Maintenance)
            { Until = maintenance.UntilUtc };
    }

    public static void RequireJoining()
    {
        if (Site.Current.PauseJoining)
            throw Refuse(PausedJoining, "Meedoen aan een nieuwe kamer is tijdelijk gepauzeerd. Wie al meedoet, speelt gewoon door; probeer het zo opnieuw.");
    }

    public static void RequireMiniGames()
    {
        if (Site.Current.PauseMiniGames)
            throw Refuse(PausedMiniGames, "Minigames staan tijdelijk uit. De quiz gaat verder zonder; probeer het later opnieuw.");
    }

    public static void RequireContact()
    {
        var settings = Site.Current;
        if (settings.PauseContact || !settings.ContactFormOn)
            throw Refuse(PausedContact, "Het contactformulier is tijdelijk niet beschikbaar. Probeer het later opnieuw.");
    }

    public static void RequirePilotFeedback()
    {
        if (!Site.Current.PilotFeedbackOn)
            throw Refuse(FeatureOff, "Feedback geven staat op dit moment uit.");
    }

    private static GameError Refuse(string code, string message) => new(503, message, code);
}
