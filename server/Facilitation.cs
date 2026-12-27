namespace FriendsQuiz;

internal sealed record HostQuestion(int Number, int RoundNumber, string Round, string Text, string Mode,
    int Seconds, string? MiniGame, string? MediaKind);
internal sealed record ConversationPrompt(string Id, string Dutch, string English, string Kind = "conversation");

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

    private static readonly ConversationPrompt[] SocialPrompts =
    [
        new("social-toast", "Toastmaster: verzin samen een toast van zeven woorden op jullie avond. Zeg hem hardop; een glas is niet nodig.",
            "Toastmaster: invent a seven-word toast to your night. Say it together; no glass needed.", "social"),
        new("social-never", "Nog nooit: bedenk een onschuldige reiservaring en voorspel of de meeste mensen die ooit hebben meegemaakt. Niemand hoeft iets over zichzelf te vertellen.",
            "Never yet: invent a harmless travel experience and predict whether most people have tried it. Nobody has to share a personal story.", "social"),
        new("social-dilemma", "Dilemmaduo: altijd een eigen opkomstnummer, of altijd een applaus bij binnenkomst? Bespreek waarom; geen goede of foute keuze.",
            "Dilemma duo: always have an entrance song, or always get applause when you arrive? Discuss why; neither choice is wrong.", "social"),
        new("social-rule", "Tafelregel: verzin een grappige begroeting voor de volgende pauze. Wie liever gewoon hallo zegt, doet ook mee. Geen straffen.",
            "Table rule: invent a funny greeting for the next break. A regular hello counts too. No penalties.", "social"),
        new("social-pitch", "Caféfantasie: bedenk in tweetallen een naam en slogan voor een café op de maan. Deel een verzonnen verhaal, geen persoonlijke geheimen.",
            "Café fantasy: in pairs, invent a name and slogan for a café on the moon. Share a fictional story, not personal secrets.", "social"),
        new("social-cheers", "Samen proosten: noem iets kleins dat vandaag goed ging, of verzin iets. Zeg samen proost. Met elk drankje of zonder; drinken is geen opdracht.",
            "Cheers together: name one small thing that went well today, or invent one. Say cheers together. Any drink or none; drinking is not a task.", "social"),
    ];

    public static ConversationPrompt[] Available(bool social) => social ? [.. Prompts, .. SocialPrompts] : Prompts;

    public static bool BetweenQuestions(Phase phase) =>
        phase is Phase.Lobby or Phase.RoundIntroduction or Phase.QuestionReady or Phase.Leaderboard;
}
