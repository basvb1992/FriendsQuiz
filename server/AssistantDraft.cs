using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace FriendsQuiz;

// A revision of the quiz that is open in the editor. Sources[i] is the number (1-based, in outline order) that the i-th question
// of the result had in the open quiz, or 0 when the question is new; RoundSources does the same for the rounds. The result carries
// no media: the client puts it back from Sources.
internal sealed record QuizRevision(Quiz Quiz, int[] Sources, int[] RoundSources);

// Turns the assistant's propose_quiz and edit_quiz arguments into quizzes that pass the same rules as a published one.
// A rejected proposal throws a GameError whose message is handed back to the model so it can correct itself.
internal static class AssistantDraft
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
    };

    // The outline is only read by the model, so non-ASCII text stays readable instead of being escaped.
    private static readonly JsonSerializerOptions Relaxed = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static Quiz Propose(string? arguments, string language)
    {
        Proposal? proposal;
        try { proposal = JsonSerializer.Deserialize<Proposal>(arguments ?? "", Web); }
        catch (JsonException) { throw new GameError(400, "De quiz was geen geldige JSON."); }
        if (proposal is null) throw new GameError(400, "De quiz was leeg.");

        var rounds = (proposal.Rounds ?? []).Select(round => new QuizRound(round.Name ?? "", round.Description ?? "",
            round.Multiplier ?? 1, (round.Questions ?? []).Select(Question).ToArray())).ToArray();
        var quiz = new Quiz(proposal.Title ?? "", proposal.Theme ?? "party", Draft: false, proposal.Anonymous ?? false,
            proposal.HostVotes ?? false, proposal.DoubleFinale ?? false, rounds,
            proposal.Teams is { Length: > 0 } ? proposal.Teams : null, proposal.Jokers ?? false,
            proposal.AnswerStyle, proposal.RevealStyle, proposal.SocialMode ?? false,
            Language: proposal.Language is "nl" or "en" or "es" ? proposal.Language : language,
            SocialLevel: proposal.SocialLevel ?? 1);
        // Strict validation first, so a draft is as publishable as the rules allow; the result stays a draft for the quizmaster to review.
        return QuizRules.Validate(quiz) with { Draft = true };
    }

    private static int DefaultSeconds(string mode) => mode switch { "trivia" => 25, "ranking" => 45, "open" => 60, "herd" => 30, _ => 20 };

    // The rounds and questions the outline numbers. The outline and the references of edit_quiz must count the same way.
    internal static QuizRound[] Numbered(Quiz quiz) => (quiz.Rounds ?? []).Where(round => round is not null)
        .Select(round => round with { Questions = (round.Questions ?? []).Where(question => question is not null).ToArray() }).ToArray();

    private const int MaxOperations = 80;

    // What one operation of edit_quiz works on while the operations are applied one after another. Numbers in the operations
    // always refer to the outline of the open quiz, so a question keeps its number however much is moved or removed before it.
    private sealed class WorkQuestion
    {
        public int Source { get; init; }
        public ProposalQuestion? Fresh { get; init; }
        public ProposalQuestion? Changes { get; set; }
        public bool Removed { get; set; }
    }

    private sealed class WorkRound
    {
        public int Source { get; init; }
        public string? Name { get; set; }
        public string? Description { get; set; }
        public int? Multiplier { get; set; }
        public List<WorkQuestion> Questions { get; } = [];
        public bool Removed { get; set; }
    }

    // Applies a list of small operations (update, add, remove, move) to the quiz that is open in the editor. It is turned into
    // a complete revision of that quiz and goes through Revise, so it is held to exactly the same rules and keeps the media of
    // every question that stays.
    public static QuizRevision Edit(string? arguments, Quiz open)
    {
        EditArguments? edit;
        try { edit = JsonSerializer.Deserialize<EditArguments>(arguments ?? "", Web); }
        catch (JsonException) { throw new GameError(400, "De wijziging was geen geldige JSON."); }
        if (edit is null) throw new GameError(400, "De wijziging was leeg.");
        var operations = (edit.Operations ?? []).Where(operation => operation is not null).ToArray();
        if (operations.Length > MaxOperations)
            throw new GameError(400, $"Gebruik hoogstens {MaxOperations} bewerkingen in één aanroep.");
        if (operations.Length == 0 && edit.Settings is null) throw new GameError(400, "Er zijn geen wijzigingen opgegeven.");

        var rounds = new List<WorkRound>();
        var questions = new List<WorkQuestion>();
        var existing = new List<WorkRound>();
        foreach (var round in Numbered(open))
        {
            var work = new WorkRound { Source = existing.Count + 1 };
            foreach (var _ in round.Questions)
            {
                var question = new WorkQuestion { Source = questions.Count + 1 };
                questions.Add(question);
                work.Questions.Add(question);
            }
            existing.Add(work);
            rounds.Add(work);
        }

        WorkQuestion Question(int? number)
        {
            if (number is not { } value) throw new GameError(400, "Geef bij deze bewerking het nummer van de vraag op (question).");
            if (value < 1 || value > questions.Count) throw new GameError(400, $"Vraag {value} bestaat niet in de geopende quiz.");
            return questions[value - 1].Removed ? throw new GameError(400, $"Vraag {value} is al verwijderd of niet meer beschikbaar.") : questions[value - 1];
        }

        WorkRound Round(int? number)
        {
            if (number is not { } value) throw new GameError(400, "Geef bij deze bewerking het nummer van de ronde op (round).");
            if (value < 1 || value > existing.Count) throw new GameError(400, $"Ronde {value} bestaat niet in de geopende quiz.");
            return existing[value - 1].Removed ? throw new GameError(400, $"Ronde {value} is al verwijderd.") : existing[value - 1];
        }

        WorkRound Holder(WorkQuestion question) => rounds.First(round => round.Questions.Contains(question));

        static void Place<T>(List<T> list, T item, int? position) =>
            list.Insert(position is { } place ? Math.Clamp(place - 1, 0, list.Count) : list.Count, item);

        static ProposalQuestion Fields(EditOperation operation, string name) =>
            operation.Fields ?? throw new GameError(400, $"Geef bij {name} de velden op (fields).");

        foreach (var operation in operations)
        {
            switch (operation.Op)
            {
                case "update_question":
                {
                    var question = Question(operation.Question);
                    question.Changes = Overlay(question.Changes, Fields(operation, "update_question"));
                    break;
                }
                case "add_question":
                {
                    var target = operation.Round is null ? rounds.LastOrDefault() : Round(operation.Round);
                    if (target is null) throw new GameError(400, "De quiz heeft geen rondes. Voeg eerst een ronde toe met add_round.");
                    Place(target.Questions, new WorkQuestion { Fresh = Fields(operation, "add_question") with { Keep = null } }, operation.Position);
                    break;
                }
                case "remove_question":
                {
                    var question = Question(operation.Question);
                    Holder(question).Questions.Remove(question);
                    question.Removed = true;
                    break;
                }
                case "move_question":
                {
                    var question = Question(operation.Question);
                    var from = Holder(question);
                    var to = operation.Round is null ? from : Round(operation.Round);
                    from.Questions.Remove(question);
                    Place(to.Questions, question, operation.Position);
                    break;
                }
                case "update_round":
                {
                    var round = Round(operation.Round);
                    if (operation.Name is null && operation.Description is null && operation.Multiplier is null)
                        throw new GameError(400, "Geef bij update_round de naam, beschrijving of vermenigvuldiger op die verandert.");
                    round.Name = operation.Name ?? round.Name;
                    round.Description = operation.Description ?? round.Description;
                    round.Multiplier = operation.Multiplier ?? round.Multiplier;
                    break;
                }
                case "add_round":
                {
                    var round = new WorkRound { Name = operation.Name, Description = operation.Description, Multiplier = operation.Multiplier };
                    foreach (var question in (operation.Questions ?? []).Where(question => question is not null))
                        round.Questions.Add(new WorkQuestion { Fresh = question with { Keep = null } });
                    Place(rounds, round, operation.Position);
                    break;
                }
                case "remove_round":
                {
                    var round = Round(operation.Round);
                    foreach (var question in round.Questions) question.Removed = true;
                    round.Removed = true;
                    rounds.Remove(round);
                    break;
                }
                case "move_round":
                {
                    var round = Round(operation.Round);
                    rounds.Remove(round);
                    Place(rounds, round, operation.Position);
                    break;
                }
                default:
                    throw new GameError(400, $"Onbekende bewerking \"{operation.Op}\". Gebruik update_question, add_question, remove_question, move_question, update_round, add_round, remove_round of move_round.");
            }
        }

        // Every round is passed with its complete list of questions, so what the operations left alone is carried over untouched.
        var built = rounds.Select(round => new ProposalRound(round.Name, round.Description, round.Multiplier,
            round.Questions.Select(question => question.Fresh ?? (question.Changes ?? NoChanges) with { Keep = question.Source }).ToArray(),
            round.Source == 0 ? null : round.Source)).ToArray();
        return Revise((edit.Settings ?? new Revision(null, null, null, null, null, null, null, null, null, null, null, null)) with { Rounds = built }, open);
    }

    // Changes given to the same question more than once add up; the later ones win.
    private static ProposalQuestion Overlay(ProposalQuestion? basis, ProposalQuestion top) => basis is null ? top with { Keep = null } :
        new(top.Text ?? basis.Text, top.Seconds ?? basis.Seconds, top.Mode ?? basis.Mode, top.Answers ?? basis.Answers,
            top.CorrectAnswer ?? basis.CorrectAnswer, top.DoublePoints ?? basis.DoublePoints, top.UnanimityBonus ?? basis.UnanimityBonus,
            top.SpeedBonus ?? basis.SpeedBonus, top.MiniGame ?? basis.MiniGame, top.MiniGameDifficulty ?? basis.MiniGameDifficulty);

    // The complete form of a revision: settings plus every round with its kept questions, as JSON. edit_quiz builds the same
    // thing from small operations; the engine checks exercise this form directly.
    internal static QuizRevision Revise(string? arguments, Quiz open)
    {
        Revision? revision;
        try { revision = JsonSerializer.Deserialize<Revision>(arguments ?? "", Web); }
        catch (JsonException) { throw new GameError(400, "De wijziging was geen geldige JSON."); }
        return Revise(revision ?? throw new GameError(400, "De wijziging was leeg."), open);
    }

    // Applies the changes to the quiz that is open in the editor. Whatever is left out stays as it was, so a small request cannot
    // silently rewrite the rest of the quiz. Media is left out of the result: a stub could not pass the strict rules, and the
    // client restores the real media from the sources of the kept questions.
    private static QuizRevision Revise(Revision revision, Quiz open)
    {
        var existing = Numbered(open);
        var flat = existing.SelectMany(round => round.Questions).ToArray();
        var usedRounds = new HashSet<int>();
        var usedQuestions = new HashSet<int>();
        var sources = new List<int>();
        var roundSources = new List<int>();

        QuizQuestion Take(int number)
        {
            if (number < 1 || number > flat.Length) throw new GameError(400, $"Vraag {number} bestaat niet in de geopende quiz.");
            if (!usedQuestions.Add(number))
                throw new GameError(400, $"Vraag {number} is al gebruikt. Gebruik elke bestaande vraag hoogstens één keer.");
            sources.Add(number);
            return flat[number - 1];
        }

        QuizQuestion Revised(ProposalQuestion item)
        {
            if (item.Keep is not { } number)
            {
                sources.Add(0);
                return Question(item);
            }
            var basis = Take(number);
            // A question the model only points at is carried over exactly as it is.
            return item with { Keep = null } == NoChanges ? WithoutMedia(basis) : Merge(basis, item);
        }

        QuizRound Round(ProposalRound item)
        {
            QuizRound? kept = null;
            var before = 0;
            if (item.KeepRound is { } number)
            {
                if (number < 1 || number > existing.Length) throw new GameError(400, $"Ronde {number} bestaat niet in de geopende quiz.");
                if (!usedRounds.Add(number))
                    throw new GameError(400, $"Ronde {number} is al gebruikt. Gebruik elke bestaande ronde hoogstens één keer.");
                kept = existing[number - 1];
                before = existing.Take(number - 1).Sum(round => round.Questions.Length);
            }
            var questions = item.Questions is not null ? item.Questions.Where(question => question is not null).Select(Revised).ToArray()
                : kept is null ? []
                : Enumerable.Range(before + 1, kept.Questions.Length).Select(number => WithoutMedia(Take(number))).ToArray();
            roundSources.Add(item.KeepRound ?? 0);
            return new(item.Name ?? kept?.Name ?? "", item.Description ?? kept?.Description ?? "",
                item.Multiplier ?? kept?.Multiplier ?? 1, questions);
        }

        // Leaving the rounds out keeps every round and question as it is.
        var rounds = revision.Rounds is null
            ? existing.Select((_, index) => Round(new ProposalRound(null, null, null, null, index + 1))).ToArray()
            : revision.Rounds.Where(round => round is not null).Select(Round).ToArray();
        var teams = revision.Teams is null ? open.Teams : revision.Teams.Length > 0 ? revision.Teams : null;
        var quiz = open with
        {
            Title = revision.Title ?? open.Title,
            Theme = revision.Theme ?? open.Theme,
            Anonymous = revision.Anonymous ?? open.Anonymous,
            DoubleFinale = revision.DoubleFinale ?? open.DoubleFinale,
            Rounds = rounds,
            Teams = teams,
            Jokers = revision.Jokers ?? open.Jokers,
            AnswerStyle = revision.AnswerStyle ?? open.AnswerStyle,
            RevealStyle = revision.RevealStyle ?? open.RevealStyle,
            SocialMode = revision.SocialMode ?? open.SocialMode,
            SocialLevel = revision.SocialLevel ?? open.SocialLevel,
            Language = revision.Language is "nl" or "en" or "es" ? revision.Language : open.Language,
        };
        // A published quiz is checked as strictly as before and a draft as leniently as the editor allows; the Draft flag stays.
        return new(QuizRules.Validate(quiz, open), sources.ToArray(), roundSources.ToArray());
    }

    private static readonly ProposalQuestion NoChanges = new(null, null, null, null, null, null, null, null, null, null);

    // A majority question that offers its own answers is played as a poll, and the editor shows it as one.
    internal static string EffectiveMode(QuizQuestion question) =>
        (question.Mode is null or "majority") && question.Answers is { Length: > 0 } ? "poll" : question.Mode ?? "majority";

    private static QuizQuestion WithoutMedia(QuizQuestion question) =>
        question with { Media = null, Answers = question.Answers ?? [], ExcludedNames = question.ExcludedNames ?? [] };

    // An existing question with the changes of the model on top. Fields that only make sense for one question type are reset
    // when the type changes, so a changed question never keeps a stale correct answer or bonus.
    private static QuizQuestion Merge(QuizQuestion basis, ProposalQuestion item)
    {
        var before = EffectiveMode(basis);
        var mode = item.Mode ?? before;
        var changed = mode != before;
        if (mode == "minigame")
        {
            var definition = MiniGames.Definition(item.MiniGame ?? (changed ? null : basis.MiniGame));
            var same = !changed && definition.Id == basis.MiniGame;
            return new(item.Text ?? (same ? basis.Text : definition.Name),
                Math.Clamp(item.Seconds ?? (same ? basis.Seconds : definition.Seconds), definition.MinimumSeconds, 180),
                item.DoublePoints ?? basis.DoublePoints, false, [], [], mode, MiniGame: definition.Id,
                MiniGameDifficulty: item.MiniGameDifficulty ?? (same ? basis.MiniGameDifficulty : null) ?? definition.Difficulty);
        }
        var answers = mode is "majority" or "open" or "herd" ? [] : item.Answers ?? (changed ? [] : basis.Answers ?? []);
        // A correct answer is kept while it is still one of the answers; new answers without it make the model name a new one.
        string? inherited = null;
        if (!changed && basis.CorrectAnswer is { } old && (item.Answers is null || answers.Contains(old, StringComparer.OrdinalIgnoreCase)))
            inherited = old;
        return new(item.Text ?? basis.Text, item.Seconds ?? (changed ? DefaultSeconds(mode) : basis.Seconds),
            item.DoublePoints ?? basis.DoublePoints, mode is not "ranking" && (item.UnanimityBonus ?? basis.UnanimityBonus),
            answers, changed || mode == "poll" ? [] : basis.ExcludedNames ?? [], mode, mode == "trivia" ? item.CorrectAnswer ?? inherited : null,
            mode == "trivia" && (item.SpeedBonus ?? (!changed && basis.SpeedBonus)), null, null,
            basis.AnswerStyle, basis.RevealStyle, basis.AnonymousResults);
    }

    // The numbered text form of a quiz that the model reads. Rounds and questions are counted the way edit_quiz refers to them.
    // Free text is always a JSON string and everything else is reduced to plain words, so a quiz can never break out of its own
    // line and pass itself off as an instruction. Complete is false when the limit cut the outline short.
    public static (string Text, bool Complete) Outline(Quiz quiz, int limit)
    {
        var text = new StringBuilder();
        var complete = true;
        void Add(string line)
        {
            if (!complete) return;
            if (text.Length + line.Length + 1 > limit) { complete = false; return; }
            text.Append(line).Append('\n');
        }
        static string Word(string? value) => value is null ? "-" :
            new string(value.Where(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_').Take(24).ToArray());
        static string Yes(bool value) => value ? "yes" : "no";
        static string Quote(string? value) => JsonSerializer.Serialize(value ?? "", Relaxed);
        static string Items(IEnumerable<string?> values) => string.Join(", ", values.Select(Quote));

        Add($"Quiz {Quote(quiz.Title)} ({(quiz.Draft ? "draft" : "published")}, language {Word(quiz.Language ?? "nl")}, theme {Word(quiz.Theme)})");
        Add($"Settings: anonymous {Yes(quiz.Anonymous)}, hostVotes {Yes(quiz.HostVotes)}, doubleFinale {Yes(quiz.DoubleFinale)}, " +
            $"jokers {Yes(quiz.Jokers)}, socialMode {Yes(quiz.SocialMode)}, socialLevel {quiz.SocialLevel}, answerStyle {Word(quiz.AnswerStyle ?? "classic")}, " +
            $"revealStyle {Word(quiz.RevealStyle ?? "bars")}, mascot {Yes(quiz.Mascot)}, reactions {Yes(quiz.Reactions)}, " +
            $"comebackSpotlight {Yes(quiz.ComebackSpotlight)}, lobbyMusic {Word(quiz.LobbyMusic?.Mode ?? "default")}");
        Add("Teams: " + (quiz.Teams is { Length: > 0 } ? Items(quiz.Teams) : "none"));
        if (quiz.BonusFinale is { } finale) Add($"Bonus finale: {Quote(finale.Prompt)} (at most {finale.PointsCap} points)");

        var number = 0;
        var roundNumber = 0;
        foreach (var round in Numbered(quiz))
        {
            Add($"Round {++roundNumber}: {Quote(round.Name)}, multiplier {round.Multiplier}" +
                (string.IsNullOrWhiteSpace(round.Description) ? "" : $", description {Quote(round.Description)}"));
            foreach (var question in round.Questions)
            {
                var flags = new List<string> { Word(EffectiveMode(question)), $"{question.Seconds}s" };
                if (question.DoublePoints) flags.Add("double points");
                if (question.UnanimityBonus) flags.Add("unanimity bonus");
                if (question.SpeedBonus) flags.Add("speed bonus");
                if (question.AnonymousResults) flags.Add("anonymous results");
                var line = new StringBuilder($"{++number}. [{string.Join(", ", flags)}] {Quote(question.Text)}");
                if (question.MiniGame is not null) line.Append($" | game: {Word(question.MiniGame)}, difficulty {Word(question.MiniGameDifficulty)}");
                if (question.Answers is { Length: > 0 })
                    line.Append(question.Mode == "ranking" ? " | answers in the correct order: " : " | answers: ").Append(Items(question.Answers));
                if (question.CorrectAnswer is not null) line.Append(" | correct answer: ").Append(Quote(question.CorrectAnswer));
                if (question.ExcludedNames is { Length: > 0 }) line.Append(" | excluded names: ").Append(Items(question.ExcludedNames));
                if (question.AnswerStyle is not null) line.Append(" | answer style: ").Append(Word(question.AnswerStyle));
                if (question.RevealStyle is not null) line.Append(" | reveal style: ").Append(Word(question.RevealStyle));
                if (question.Media is { } media)
                    line.Append($" | media (cannot be changed): {Word(media.Kind)} {Quote(media.Description)}")
                        .Append(media.FragmentStartSeconds is { } start ? $", fragment from {start}s" : "");
                Add(line.ToString());
            }
        }
        if (!complete) text.Append("[outline truncated]\n");
        return (text.ToString().TrimEnd(), complete);
    }

    private static QuizQuestion Question(ProposalQuestion question)
    {
        var mode = question.Mode ?? "majority";
        if (mode == "minigame")
        {
            var definition = MiniGames.Definition(question.MiniGame);
            return new(question.Text ?? definition.Name, Math.Clamp(question.Seconds ?? definition.Seconds, definition.MinimumSeconds, 180),
                question.DoublePoints ?? false, false, [], [], mode, MiniGame: definition.Id,
                MiniGameDifficulty: question.MiniGameDifficulty ?? definition.Difficulty);
        }
        var answers = mode is "majority" or "open" or "herd" ? [] : question.Answers ?? [];
        var seconds = question.Seconds ?? DefaultSeconds(mode);
        return new(question.Text ?? "", seconds, question.DoublePoints ?? false,
            mode is not "ranking" && (question.UnanimityBonus ?? false), answers, [], mode,
            mode == "trivia" ? question.CorrectAnswer : null, mode == "trivia" && (question.SpeedBonus ?? false));
    }

    private sealed record Proposal(string? Title, string? Language, string? Theme, bool? Anonymous, bool? HostVotes,
        bool? DoubleFinale, bool? Jokers, string[]? Teams, string? AnswerStyle, string? RevealStyle, bool? SocialMode, int? SocialLevel,
        ProposalRound[]? Rounds);

    private sealed record ProposalRound(string? Name, string? Description, int? Multiplier, ProposalQuestion[]? Questions,
        int? KeepRound = null);

    // Keep and KeepRound only occur in revisions: the number of the existing question or round that the item continues.
    private sealed record ProposalQuestion(string? Text, int? Seconds, string? Mode, string[]? Answers, string? CorrectAnswer,
        bool? DoublePoints, bool? UnanimityBonus, bool? SpeedBonus, string? MiniGame, string? MiniGameDifficulty, int? Keep = null);

    private sealed record Revision(string? Title, string? Language, string? Theme, bool? Anonymous, bool? DoubleFinale, bool? Jokers,
        string[]? Teams, string? AnswerStyle, string? RevealStyle, bool? SocialMode, int? SocialLevel, ProposalRound[]? Rounds);

    // The arguments of edit_quiz: settings to change and a list of operations. Round and Question are outline numbers; Position is
    // the 1-based place in the list of rounds, or in the questions of the round, at that moment.
    private sealed record EditArguments(Revision? Settings, EditOperation[]? Operations);

    private sealed record EditOperation(string? Op, int? Question, int? Round, int? Position, ProposalQuestion? Fields, string? Name,
        string? Description, int? Multiplier, ProposalQuestion[]? Questions);
}
