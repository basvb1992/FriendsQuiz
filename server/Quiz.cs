namespace FriendsQuiz;

internal sealed record Quiz(string Title, string Theme, bool Draft, bool Anonymous, bool HostVotes,
    bool DoubleFinale, QuizRound[] Rounds);

internal sealed record QuizRound(string Name, string Description, int Multiplier, QuizQuestion[] Questions);

internal sealed record QuizQuestion(string Text, int Seconds, bool DoublePoints, bool UnanimityBonus,
    string[] Answers, string[] ExcludedNames, string Mode = "majority", string? CorrectAnswer = null);

internal static class QuizRules
{
    public static Quiz Validate(Quiz quiz)
    {
        if (quiz.Rounds is not { Length: >= 1 and <= 12 } || quiz.Rounds.Any(round => round is null ||
            round.Questions is not { Length: >= 1 }) || quiz.Rounds.Sum(round => (long)round.Questions.Length) > 60)
            throw new GameError(400, "Een quiz heeft 1 tot 12 rondes en 1 tot 60 vragen nodig.");
        if (quiz.Theme is not ("party" or "neon" or "classic")) throw new GameError(400, "Kies een geldig thema.");
        return quiz with
        {
            Title = Text(quiz.Title, 70, "Geef de quiz een titel van maximaal 70 tekens."),
            Rounds = quiz.Rounds.Select(round => ValidateRound(round, quiz.Draft)).ToArray(),
        };
    }

    private static QuizRound ValidateRound(QuizRound round, bool draft)
    {
        if (round.Multiplier is < 1 or > 5) throw new GameError(400, "Kies een rondevermenigvuldiger tussen 1 en 5.");
        return round with
        {
            Name = Text(round.Name, 60, "Geef de ronde een naam van maximaal 60 tekens.", optional: draft),
            Description = Text(round.Description, 180, "Gebruik maximaal 180 tekens voor de rondebeschrijving.", optional: true),
            Questions = round.Questions.Select(question => ValidateQuestion(question, draft)).ToArray(),
        };
    }

    private static QuizQuestion ValidateQuestion(QuizQuestion question, bool draft)
    {
        if (question is null) throw new GameError(400, "Voeg een geldige vraag toe.");
        if (question.Seconds is < 5 or > 180) throw new GameError(400, "Kies een tijd tussen 5 en 180 seconden.");
        if (question.Answers is not { Length: <= 12 })
            throw new GameError(400, "Voeg 2 tot 12 antwoorden toe, of gebruik spelersnamen.");
        if (question.ExcludedNames is not { Length: <= 50 })
            throw new GameError(400, "Je kunt maximaal 50 spelersnamen uitsluiten.");
        if (question.Mode is not ("majority" or "trivia" or "open"))
            throw new GameError(400, "Kies een geldig vraagtype.");
        var answers = question.Answers.Where(answer => !string.IsNullOrWhiteSpace(answer))
            .Select(answer => Text(answer, 50, "Gebruik maximaal 50 tekens per antwoord.")).ToArray();
        if (!draft && answers.Length == 1) throw new GameError(400, "Voeg 2 tot 12 antwoorden toe, of gebruik spelersnamen.");
        if (answers.Distinct(StringComparer.OrdinalIgnoreCase).Count() != answers.Length)
            throw new GameError(400, "Antwoorden moeten uniek zijn.");
        var correct = string.IsNullOrWhiteSpace(question.CorrectAnswer) ? null
            : Text(question.CorrectAnswer, 50, "Gebruik maximaal 50 tekens voor het juiste antwoord.");
        if (question.Mode == "trivia" && !draft && (answers.Length < 2 ||
            correct is null || !answers.Contains(correct, StringComparer.OrdinalIgnoreCase)))
            throw new GameError(400, "Voeg minstens twee antwoorden toe en kies het juiste antwoord.");
        if (question.Mode == "open" && (answers.Length != 0 || question.ExcludedNames.Length != 0))
            throw new GameError(400, "Bij open antwoorden worden antwoorden door spelers voorgesteld.");
        return question with
        {
            Text = Text(question.Text, 160, "Voer een vraag van 1 tot 160 tekens in.", optional: draft),
            Answers = answers,
            CorrectAnswer = question.Mode == "trivia" ? correct : null,
            ExcludedNames = question.ExcludedNames.Where(name => !string.IsNullOrWhiteSpace(name))
                .Select(name => Text(name, 24, "Gebruik een naam van 1 tot 24 tekens."))
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray(),
        };
    }

    public static string Text(string? value, int limit, string message, bool optional = false)
    {
        if (value is null || value.Length > limit * 4) throw new GameError(400, message);
        var normalized = value.Normalize(System.Text.NormalizationForm.FormKC).Trim();
        if ((!optional && normalized.Length == 0) || normalized.Length > limit || normalized.Any(char.IsControl))
            throw new GameError(400, message);
        return normalized;
    }
}
