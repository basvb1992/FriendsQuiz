namespace FriendsQuiz;

internal sealed record HostQuestion(int Number, int RoundNumber, string Round, string Text, string Mode,
    int Seconds, string? MiniGame, string? MediaKind);
internal sealed record ConversationPrompt(string Id, string Dutch, string English);

internal static class Facilitation
{
    public static readonly ConversationPrompt[] Prompts =
    [
        new("soundtrack", "Als deze tafel een opkomstnummer had, welk lied zou dat zijn?",
            "If this table had an entrance song, what would it be?"),
        new("mascot", "Bedenk samen een mascotte voor jullie tafel. Hoe heet die?",
            "Invent a mascot for your table. What is its name?"),
        new("superpower", "Welke nutteloze superkracht zou jij toch graag hebben?",
            "Which useless superpower would you still love to have?"),
        new("snack", "Welke snack verdient een eigen standbeeld?",
            "Which snack deserves its own statue?"),
        new("holiday", "Jullie organiseren een nieuwe feestdag. Wat vieren jullie?",
            "You are inventing a new holiday. What are you celebrating?"),
        new("film", "Wat zou de titel zijn van een film over deze quizavond?",
            "What would a film about this quiz night be called?"),
        new("robot", "Een robot komt op jullie feest. Welke dans leer je hem?",
            "A robot arrives at your party. Which dance do you teach it?"),
        new("team", "Verzin een teamleus van precies drie woorden.",
            "Invent a team motto using exactly three words."),
    ];

    public static bool BetweenQuestions(Phase phase) =>
        phase is Phase.Lobby or Phase.RoundIntroduction or Phase.QuestionReady or Phase.Leaderboard;
}
