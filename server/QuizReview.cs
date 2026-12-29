namespace FriendsQuiz;

// Deterministic checks of the quiz that is open in the editor. They cost no model tokens and are handed to Assistmate with the
// outline, so it can point out real problems and suggest improvements instead of guessing. Numbers are the outline numbers
// (rounds and questions counted from 1), the same ones edit_quiz refers to. Findings are short English lines for the model, which
// words them for the quizmaster; they are hints about the setup, never facts about players or results.
internal static class QuizReview
{
    private const int MaxNotes = 14;
    private const int RevealSeconds = 12;
    private const int Listed = 4;

    private sealed record Item(int Number, QuizQuestion Question)
    {
        public string Mode => AssistantDraft.EffectiveMode(Question);
        public string Text => Question.Text ?? "";
        public string[] Answers => Question.Answers ?? [];
    }

    // The review is a bonus on top of the outline: a quiz it cannot make sense of must never stop the chat.
    public static string[] Notes(Quiz quiz)
    {
        try { return Review(quiz); }
        catch (Exception error) when (error is NullReferenceException or ArgumentException or InvalidOperationException) { return []; }
    }

    private static string[] Review(Quiz quiz)
    {
        var rounds = AssistantDraft.Numbered(quiz);
        var items = new List<Item>();
        foreach (var round in rounds)
            foreach (var question in round.Questions) items.Add(new(items.Count + 1, question));

        var problems = new List<string>();
        var tips = new List<string>();
        if (string.IsNullOrWhiteSpace(quiz.Title)) problems.Add("The quiz has no title yet.");
        if (items.Count == 0)
        {
            problems.Add("The quiz has no questions yet.");
            return problems.Select(note => "Problem: " + note).ToArray();
        }

        Problems(items, problems);
        Duplicates(items, problems);
        Reading(items, problems);
        Answers(items, tips);
        Balance(rounds, tips);
        Variety(quiz, rounds, items, tips);

        var seconds = items.Sum(item => Math.Max(0, item.Question.Seconds)) + RevealSeconds * items.Count;
        if (items.Count > 45 || seconds > 7200) tips.Add("The evening is long (over two hours): consider fewer questions or shorter timers.");
        var info = $"Estimated play time: about {Math.Max(1, (int)Math.Round(seconds / 60.0))} minutes for {items.Count} questions in {rounds.Length} rounds.";
        return problems.Select(note => "Problem: " + note).Concat(tips.Select(note => "Tip: " + note))
            .Take(MaxNotes - 1).Append("Info: " + info).ToArray();
    }

    private static string Numbers(IEnumerable<int> numbers, string label = "question")
    {
        var list = numbers.ToArray();
        var more = list.Length > Listed ? $" and {list.Length - Listed} more" : "";
        return $"{label}{(list.Length > 1 ? "s" : "")} {string.Join(", ", list.Take(Listed))}{more}";
    }

    // Things that make a question unplayable or unfinished. A published quiz cannot have them, but a draft or an imported
    // spreadsheet can.
    private static void Problems(List<Item> items, List<string> notes)
    {
        var empty = items.Where(item => string.IsNullOrWhiteSpace(item.Text)).Select(item => item.Number).ToArray();
        if (empty.Length > 0) notes.Add($"{Numbers(empty)} has no text.");

        var noCorrect = items.Where(item => item.Mode == "trivia" &&
            !item.Answers.Contains(item.Question.CorrectAnswer ?? "", StringComparer.OrdinalIgnoreCase)).Select(item => item.Number).ToArray();
        if (noCorrect.Length > 0) notes.Add($"{Numbers(noCorrect)} (trivia) has no correct answer that is one of its answers.");

        var tooFew = items.Where(item => item.Mode == "trivia" && item.Answers.Length < 2 || item.Mode == "ranking" && item.Answers.Length < 3 ||
            item.Mode == "poll" && item.Answers.Length < 2).Select(item => item.Number).ToArray();
        if (tooFew.Length > 0) notes.Add($"{Numbers(tooFew)} has too few answers for its type.");
    }

    private static string Normal(string text) => new(text.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());

    private static HashSet<string> Words(string text) =>
        text.ToLowerInvariant().Split([' ', ',', '.', '?', '!', ':', ';', '"', '\'', '(', ')', '-'], StringSplitOptions.RemoveEmptyEntries)
            .Where(word => word.Length > 2).ToHashSet();

    private static int Count(string text) => text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;

    private static void Duplicates(List<Item> items, List<string> notes)
    {
        var played = items.Where(item => item.Mode != "minigame" && Normal(item.Text).Length > 0)
            .Select(item => (item.Number, Key: Normal(item.Text), Words: Words(item.Text))).ToArray();
        var pairs = new List<string>();
        for (var first = 0; first < played.Length; first++)
            for (var second = first + 1; second < played.Length; second++)
            {
                var (left, right) = (played[first], played[second]);
                var similar = left.Key == right.Key || left.Words.Count >= 4 && right.Words.Count >= 4 &&
                    left.Words.Intersect(right.Words).Count() >= 0.8 * left.Words.Union(right.Words).Count();
                if (similar) pairs.Add($"{left.Number} and {right.Number}");
            }
        if (pairs.Count > 0)
            notes.Add($"Questions {string.Join("; ", pairs.Take(Listed))}{(pairs.Count > Listed ? $" and {pairs.Count - Listed} more pairs" : "")} are the same or very similar.");
    }

    // A rough reading-and-answering time per question: about three words a second plus five seconds to decide.
    private static void Reading(List<Item> items, List<string> notes)
    {
        var tight = items.Where(item =>
        {
            if (item.Mode == "minigame") return false;
            var words = Count(item.Text);
            if (item.Mode is "trivia" or "poll" or "ranking") words += item.Answers.Sum(answer => Count(answer));
            return item.Question.Seconds < 5 + words / 3.0;
        }).Select(item => item.Number).ToArray();
        if (tight.Length > 0) notes.Add($"{Numbers(tight)} may give too little time to read the text and answer; raise the seconds.");
    }

    // Habits that make trivia predictable: always the same slot, always the longest answer.
    private static void Answers(List<Item> items, List<string> notes)
    {
        var trivia = items.Where(item => item.Mode == "trivia" && item.Answers.Length >= 3)
            .Select(item => (item, index: Array.FindIndex(item.Answers, answer => string.Equals(answer, item.Question.CorrectAnswer, StringComparison.OrdinalIgnoreCase))))
            .Where(entry => entry.index >= 0).ToArray();
        if (trivia.Length < 4) return;
        var top = trivia.GroupBy(entry => entry.index).OrderByDescending(group => group.Count()).First();
        if (top.Count() >= trivia.Length * 0.7)
            notes.Add($"The correct answer is option {top.Key + 1} in {top.Count()} of {trivia.Length} trivia questions ({Numbers(top.Select(entry => entry.item.Number))}); shuffle the order of the answers so it is not predictable.");
        var longest = trivia.Count(entry => entry.item.Answers.Where((_, index) => index != entry.index)
            .All(answer => answer.Length < entry.item.Answers[entry.index].Length));
        if (longest >= trivia.Length * 0.7)
            notes.Add($"The correct answer is the longest option in {longest} of {trivia.Length} trivia questions; players can guess it by length, so make the wrong answers equally detailed.");
    }

    private static void Balance(QuizRound[] rounds, List<string> notes)
    {
        if (rounds.Length < 2) return;
        var sizes = rounds.Select(round => round.Questions.Length).ToArray();
        var average = sizes.Average();
        var odd = Enumerable.Range(0, rounds.Length)
            .Where(index => sizes[index] - average >= 3 && sizes[index] > average * 1.8 || average - sizes[index] >= 3 && sizes[index] < average / 1.8)
            .Select(index => index + 1).ToArray();
        if (odd.Length > 0)
            notes.Add($"The rounds are uneven in size ({string.Join(", ", sizes)} questions); {Numbers(odd, "round")} stands out.");
        var repeated = rounds.GroupBy(round => Normal(round.Name ?? "")).Any(group => group.Key.Length > 0 && group.Count() > 1);
        if (repeated) notes.Add("Several rounds share the same name; give each round its own name.");
    }

    private static void Variety(Quiz quiz, QuizRound[] rounds, List<Item> items, List<string> notes)
    {
        var modes = items.Select(item => item.Mode).Distinct().ToArray();
        if (items.Count >= 6 && modes.Length == 1)
            notes.Add($"All {items.Count} questions are of one type ({modes[0]}); mixing question types keeps the evening lively.");
        if (items.Count >= 8 && !modes.Contains("minigame")) notes.Add("There is no mini-game; one adds a change of pace.");
        if (items.Count >= 6 && !modes.Contains("majority") && !modes.Contains("poll") && !modes.Contains("herd"))
            notes.Add("There are no group questions (majority, poll or same answer); they create the most conversation.");
        if (rounds.Length >= 3 && rounds.All(round => round.Multiplier <= 1) && !quiz.DoubleFinale)
            notes.Add("There is no bonus round (multiplier above 1) and no double finale, so no round can turn the scores around.");
        var first = items[0];
        if (items.Count >= 6 && (first.Question.MiniGameDifficulty == "hard" || first.Mode == "ranking" && first.Question.Seconds < 30))
            notes.Add("The quiz opens with a demanding question; an easy, funny first question helps the group warm up.");
    }
}
