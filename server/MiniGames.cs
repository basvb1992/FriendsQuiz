using System.Security.Cryptography;

namespace FriendsQuiz;

internal sealed record MiniGameDefinition(string Id, string Name, string EnglishName, string Description,
    string EnglishDescription, int Seconds, string Difficulty, int Goal, int MinimumSeconds = 5);
internal sealed record MiniGameRequest(int QuestionNumber, int Step, string Action, int? Choice = null,
    int[]? Order = null, bool Joker = false);
internal sealed record MiniGameResult(int Participants, int Completed, int Points);
internal sealed record MiniGameClue(string Dutch, string English);
internal sealed record MiniGameView(MiniGameDefinition Definition, string Stage, int Step = 0, int Progress = 0,
    int Correct = 0, int[]? Tiles = null, int[]? Sequence = null, int? Cue = null, int? Ink = null,
    DateTimeOffset? SignalUtc = null, int[]? Matched = null, int Position = 0, int Moves = 0)
{
    public MiniGameClue[]? Clues { get; init; }
    public int? Target { get; init; }
    public int? Estimate { get; init; }
    public MiniGameClue[]? CorrectOrder { get; init; }
}

internal sealed class MiniGameAttempt
{
    public int Step { get; set; } = 1;
    public int Progress { get; set; }
    public int Correct { get; set; }
    public int Points { get; set; }
    public bool Done { get; set; }
    public DateTimeOffset StartedUtc { get; set; }
    public int DelayMilliseconds { get; set; }
    public int[] Solutions { get; set; } = [];
    public int[] Decorations { get; set; } = [];
    public int[] Board { get; set; } = [];
    public List<int> Matched { get; set; } = [];
    public List<int> Flipped { get; set; } = [];
    public DateTimeOffset? CoverUtc { get; set; }
    public int Position { get; set; }
    public int Moves { get; set; }
    public int? Estimate { get; set; }
}

internal static class MiniGames
{
    public static readonly MiniGameDefinition[] Library =
    [
        new("banana", "Banaanreflex", "Banana reflex",
            "Wacht tot de banaan verschijnt en tik dan. Te vroeg? Bananenschil! Je hebt één poging; snelle reacties verdienen 1 tot 3 punten.",
            "Wait for the banana, then tap. Too early? Banana peel! One attempt; quick reactions earn 1 to 3 points.", 30, "easy", 1),
        new("clock", "Zeven seconden zen", "Seven seconds of zen",
            "Start, tel zeven seconden in je hoofd en stop. Geen klok om op te spieken. Binnen 0,7 / 1,4 / 2,5 seconden van het doel: 3 / 2 / 1 punt.",
            "Start, count seven seconds in your head, then stop. No clock to peek at. Within 0.7 / 1.4 / 2.5 seconds of the target: 3 / 2 / 1 point.", 30, "easy", 1, 15),
        new("parade", "De gekke optocht", "The silly parade",
            "Bekijk zes voorwerpen vijf seconden. Daarna verdwijnen ze: tik ze in dezelfde volgorde. Foutjes breken de optocht niet af.",
            "Study six objects for five seconds. They disappear: tap them in the same order. Mistakes do not end the parade.", 60, "medium", 6, 15),
        new("color", "Kleurkolder", "Color chaos",
            "Het woord liegt! Kies de kleur van de inkt, niet wat het woord zegt. Acht korte opdrachten. Dit spel vraagt kleurherkenning.",
            "The word is lying! Choose the ink color, not what the word says. Eight short challenges. This game requires color recognition.", 60, "medium", 8),
        new("odd", "De vreemde eend", "The odd duck",
            "Eén voorwerp hoort niet bij de rest. Zoek de vreemde eend in acht steeds andere vakjesvelden.",
            "One object does not belong. Find the odd one out in eight changing grids.", 60, "easy", 8),
        new("mole", "Eend meppen", "Duck-a-tap",
            "De eend verhuist na elke tik. Tik de eend, niet een leeg gat. Tien kansen; geen punten voor zomaar op alle vakjes tikken.",
            "The duck moves after every tap. Tap the duck, not an empty hole. Ten chances; random tapping does not earn points.", 45, "easy", 10),
        new("socks", "Sokkenchaos", "Lost socks",
            "Draai twee kaartjes om en zoek zes paren. Onthoud waar de sokken liggen. Je krijgt maximaal 24 flips; verkeerde paren blijven even zichtbaar.",
            "Flip two cards and find six pairs. Remember where the socks hide. You have at most 24 flips; wrong pairs stay visible briefly.", 90, "medium", 6),
        new("maze", "Verdwaalde feestganger", "Lost party guest",
            "Loop door het doolhof naar het feest rechtsonder. Gebruik de pijlen; muren zijn muren. Bereik het feest voor 1 tot 3 punten, met meer punten voor minder omwegen.",
            "Walk through the maze to the party at the bottom right. Use the arrows; walls are walls. Reach the party for 1 to 3 points, with more points for fewer detours.", 90, "hard", 1),
        new("luggage", "Kofferkomedie", "Luggage shuffle",
            "Zet acht koffers van licht naar zwaar. Verplaats ze met de pijlen en lever je volgorde één keer in. Ook een deels juiste volgorde verdient punten.",
            "Arrange eight suitcases from lightest to heaviest. Move them with the arrows and submit once. A partly correct order also earns points.", 60, "medium", 8),
        new("sandwich", "Broodje bizar", "Absurd sandwich",
            "Bouw het denkbeeldige broodje volgens het rare recept. Tik acht ingrediënten in de juiste volgorde. Een sok op brood? Alleen in dit spel!",
            "Build an imaginary sandwich following the strange recipe. Tap eight ingredients in order. A sock in a sandwich? Only in this game!", 60, "easy", 8),
        new("price", "Prijsgevoel", "Price sense",
            "Schat de prijs van een verzonnen feestartikel met drie prijsaanwijzingen. Eén bedrag in hele euro's, geen echte aankoop. Binnen 10 / 25 / 50 procent van de fictieve prijs: 3 / 2 / 1 punt.",
            "Estimate a fictional party item's price using three price clues. One whole-euro estimate, no real purchase. Within 10 / 25 / 50 percent of the fictional price: 3 / 2 / 1 point.", 45, "easy", 1),
        new("blitz", "Bliksemrangschikking", "Lightning timeline",
            "Zet drie gebeurtenissen van vroeger naar later met de pijlen. Lever één keer in. Drie juiste plekken: 3 punten; één juiste plek: 1 punt; anders 0. Geen slepen of geluid nodig.",
            "Order three events from earliest to latest using the arrows. Submit once. Three correct positions: 3 points; one correct position: 1 point; otherwise 0. No dragging or audio needed.", 60, "medium", 3),
    ];

    private static readonly MiniGameClue[] PriceItems =
    [
        new("Een discokroon voor je badeend", "A disco crown for your rubber duck"),
        new("Een mini-rode loper voor je kat", "A tiny red carpet for your cat"),
        new("Een gouden sokkenhouder voor de feesttafel", "A golden sock holder for the party table"),
        new("Een opblaasbaar podium voor een cactus", "An inflatable stage for a cactus"),
    ];
    private static readonly (MiniGameClue Clue, int Year)[] Events =
    [
        (new("Eerste bemande maanlanding", "First crewed Moon landing"), 1969),
        (new("Eerste moderne Olympische Spelen", "First modern Olympic Games"), 1896),
        (new("Eerste iPhone verschijnt", "First iPhone released"), 2007),
        (new("Berlijnse Muur valt", "Berlin Wall falls"), 1989),
        (new("Eerste publieke spoorlijn met stoomtreinen", "First public railway using steam trains"), 1825),
        (new("Eerste aangedreven vlucht van de Wrights", "Wrights' first powered flight"), 1903),
        (new("Eerste mens in de ruimte", "First human in space"), 1961),
        (new("Eerste Harry Potter-boek verschijnt", "First Harry Potter book published"), 1997),
    ];

    public static MiniGameDefinition Definition(string? id) => Library.FirstOrDefault(game => game.Id == id)
        ?? throw new GameError(400, "Kies een minigame uit de bibliotheek.");

    public static MiniGameAttempt Start(string id, DateTimeOffset now)
    {
        var definition = Definition(id);
        var attempt = new MiniGameAttempt { StartedUtc = now };
        switch (id)
        {
            case "banana": attempt.DelayMilliseconds = RandomNumberGenerator.GetInt32(2_000, 4_001); break;
            case "clock": attempt.DelayMilliseconds = 7_000; break;
            case "parade":
                attempt.Solutions = Enumerable.Range(0, 10).ToArray();
                Random.Shared.Shuffle(attempt.Solutions);
                attempt.Solutions = attempt.Solutions[..definition.Goal];
                break;
            case "color":
                attempt.Solutions = RandomValues(definition.Goal, 4);
                attempt.Decorations = attempt.Solutions.Select(ink => (ink + RandomNumberGenerator.GetInt32(1, 4)) % 4).ToArray();
                break;
            case "odd":
                attempt.Solutions = RandomValues(definition.Goal, 9);
                attempt.Decorations = RandomValues(definition.Goal, 10);
                break;
            case "mole": attempt.Solutions = RandomValues(definition.Goal, 9); break;
            case "socks":
                attempt.Board = Enumerable.Range(0, definition.Goal).SelectMany(value => new[] { value, value }).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                break;
            case "maze":
                attempt.Board = Maze();
                attempt.Solutions = [ShortestRoute(attempt.Board)];
                break;
            case "luggage":
                attempt.Board = Enumerable.Range(1, 99).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                attempt.Board = attempt.Board[..definition.Goal];
                attempt.Solutions = Enumerable.Range(0, definition.Goal).OrderBy(index => attempt.Board[index]).ToArray();
                break;
            case "sandwich": attempt.Solutions = RandomValues(definition.Goal, 10); break;
            case "price":
                attempt.Decorations = [RandomNumberGenerator.GetInt32(PriceItems.Length)];
                attempt.Board = [RandomNumberGenerator.GetInt32(10, 101), RandomNumberGenerator.GetInt32(5, 31), RandomNumberGenerator.GetInt32(1, 10)];
                attempt.Solutions = [attempt.Board[0] + attempt.Board[1] - attempt.Board[2]];
                break;
            case "blitz":
                attempt.Board = Enumerable.Range(0, Events.Length).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                attempt.Board = attempt.Board[..3];
                attempt.Solutions = Enumerable.Range(0, 3).OrderBy(index => Events[attempt.Board[index]].Year).ToArray();
                break;
        }
        return attempt;
    }

    public static MiniGameView View(string id, MiniGameAttempt? attempt, DateTimeOffset now, bool participant, bool revealed = false)
    {
        var definition = Definition(id);
        if (!participant) return new(definition, "watch");
        if (attempt is null) return new(definition, "ready");
        var stage = attempt.Done ? "done" : "playing";
        int[]? tiles = null, sequence = null;
        int? cue = null, ink = null;
        DateTimeOffset? signal = null;
        if (!attempt.Done)
        {
            switch (id)
            {
                case "banana": case "clock": signal = attempt.StartedUtc.AddMilliseconds(attempt.DelayMilliseconds); break;
                case "parade":
                    signal = attempt.StartedUtc.AddSeconds(5);
                    if (now < signal) { stage = "memorize"; sequence = attempt.Solutions; }
                    tiles = Enumerable.Range(0, 10).ToArray();
                    break;
                case "color":
                    cue = attempt.Decorations[attempt.Progress]; ink = attempt.Solutions[attempt.Progress];
                    tiles = [0, 1, 2, 3];
                    break;
                case "odd":
                    var normal = attempt.Decorations[attempt.Progress];
                    tiles = Enumerable.Repeat(normal, 9).ToArray();
                    tiles[attempt.Solutions[attempt.Progress]] = (normal + 1) % 10;
                    break;
                case "mole":
                    tiles = Enumerable.Repeat(-1, 9).ToArray();
                    tiles[attempt.Solutions[attempt.Progress]] = 3;
                    break;
                case "socks":
                    var showing = attempt.CoverUtc is null || now < attempt.CoverUtc;
                    tiles = attempt.Board.Select((value, index) => attempt.Matched.Contains(index) ||
                        (showing && attempt.Flipped.Contains(index)) ? value : -1).ToArray();
                    if (attempt.CoverUtc is { } cover && now < cover) { stage = "cover"; signal = cover; }
                    break;
                case "maze": case "luggage": case "price": tiles = attempt.Board; break;
                case "sandwich":
                    tiles = Enumerable.Range(0, 10).ToArray(); sequence = attempt.Solutions;
                    break;
            }
        }
        return new(definition, stage, attempt.Step, attempt.Progress, attempt.Correct, tiles, sequence, cue, ink,
            signal, id == "socks" ? attempt.Matched.ToArray() : null, attempt.Position, attempt.Moves)
        {
            Clues = id == "price" ? [PriceItems[attempt.Decorations[0]]]
                : id == "blitz" ? attempt.Board.Select(index => Events[index].Clue).ToArray() : null,
            Target = revealed && id == "price" ? attempt.Solutions[0] : null,
            Estimate = revealed && id == "price" ? attempt.Estimate : null,
            CorrectOrder = revealed && id == "blitz" ? attempt.Solutions.Select(index => Events[attempt.Board[index]].Clue).ToArray() : null,
        };
    }

    public static void Play(string id, MiniGameAttempt attempt, MiniGameRequest request, DateTimeOffset now)
    {
        var definition = Definition(id);
        if (attempt.Done || request.Step != attempt.Step) throw new GameError(409, "Deze spelactie is al verwerkt. Vernieuw de kamer.");
        if (request.Joker) throw new GameError(400, "Zet je joker in voordat je de minigame start.");
        if (request.Action == "finish")
        {
            if (request.Choice is not null || request.Order is not null) throw new GameError(400, "Gebruik een geldige spelactie.");
            attempt.Done = true;
        }
        else if (id == "price")
        {
            if (request.Action != "estimate" || request.Order is not null || request.Choice is not (>= 1 and <= 500))
                throw new GameError(400, "Gebruik één bedrag van 1 tot 500 hele euro's.");
            var estimate = request.Choice.Value;
            var error = Math.Abs(estimate - attempt.Solutions[0]);
            var target = attempt.Solutions[0];
            attempt.Points = error * 100 <= target * 10 ? 3 : error * 100 <= target * 25 ? 2 : error * 100 <= target * 50 ? 1 : 0;
            attempt.Estimate = estimate;
            attempt.Correct = attempt.Points == 3 ? 1 : 0;
            attempt.Progress = 1; attempt.Done = true;
        }
        else if (id is "luggage" or "blitz")
        {
            var length = definition.Goal;
            if (request.Action != "order" || request.Choice is not null || request.Order is not { } order ||
                order.Length != length || order.Distinct().Count() != length || order.Any(index => index < 0 || index >= length))
                throw new GameError(400, "Zet elk onderdeel precies één keer in de volgorde.");
            attempt.Correct = order.Where((value, index) => value == attempt.Solutions[index]).Count();
            attempt.Progress = length; attempt.Done = true;
        }
        else if (id is "banana" or "clock")
        {
            if (request.Action != "tap" || request.Choice is not null || request.Order is not null)
                throw new GameError(400, "Gebruik de stopknop.");
            var elapsed = (now - attempt.StartedUtc).TotalMilliseconds;
            var error = id == "clock" ? Math.Abs(elapsed - 7_000) : elapsed - attempt.DelayMilliseconds;
            attempt.Points = error < 0 ? 0 : error <= (id == "clock" ? 700 : 1_500) ? 3 :
                error <= (id == "clock" ? 1_400 : 2_500) ? 2 : error <= (id == "clock" ? 2_500 : 4_000) ? 1 : 0;
            attempt.Correct = attempt.Points > 0 ? 1 : 0; attempt.Progress = 1; attempt.Done = true;
        }
        else
        {
            if (request.Action != "choose" || request.Order is not null || request.Choice is not { } choice)
                throw new GameError(400, "Kies een geldige spelactie.");
            switch (id)
            {
                case "parade":
                    if (now < attempt.StartedUtc.AddSeconds(5)) throw new GameError(409, "Bekijk eerst de optocht.");
                    Choose(attempt, choice, 10, attempt.Solutions[attempt.Progress]); break;
                case "sandwich": Choose(attempt, choice, 10, attempt.Solutions[attempt.Progress]); break;
                case "color": Choose(attempt, choice, 4, attempt.Solutions[attempt.Progress]); break;
                case "odd": case "mole": Choose(attempt, choice, 9, attempt.Solutions[attempt.Progress]); break;
                case "socks": Flip(attempt, choice, now); break;
                case "maze": Move(attempt, choice); break;
                default: throw new GameError(400, "Gebruik een geldige spelactie.");
            }
            attempt.Done |= attempt.Progress >= definition.Goal;
        }
        if (id is not ("banana" or "clock" or "maze" or "price"))
            attempt.Points = attempt.Correct == definition.Goal ? 3 :
                attempt.Correct * 10 >= definition.Goal * 7 ? 2 : attempt.Correct * 10 >= definition.Goal * 3 ? 1 : 0;
        attempt.Step++;
    }

    private static void Choose(MiniGameAttempt attempt, int choice, int length, int solution)
    {
        if (choice < 0 || choice >= length) throw new GameError(400, "Kies een bestaand vakje.");
        if (choice == solution) attempt.Correct++;
        attempt.Progress++;
    }

    private static void Flip(MiniGameAttempt attempt, int choice, DateTimeOffset now)
    {
        if (choice is < 0 or >= 12 || attempt.Matched.Contains(choice))
            throw new GameError(400, "Kies een dicht kaartje.");
        if (attempt.CoverUtc is { } cover)
        {
            if (now < cover) throw new GameError(409, "Onthoud het paar; de kaartjes gaan zo dicht.");
            attempt.Flipped.Clear(); attempt.CoverUtc = null;
        }
        if (attempt.Flipped.Contains(choice)) throw new GameError(400, "Kies een ander kaartje.");
        attempt.Flipped.Add(choice);
        attempt.Moves++;
        if (attempt.Flipped.Count == 2)
        {
            if (attempt.Board[attempt.Flipped[0]] == attempt.Board[attempt.Flipped[1]])
            {
                attempt.Matched.AddRange(attempt.Flipped);
                attempt.Correct++; attempt.Progress++; attempt.Flipped.Clear();
            }
            else attempt.CoverUtc = now.AddMilliseconds(1_200);
        }
        attempt.Done = attempt.Moves >= 24;
    }

    private static readonly (int Offset, int Wall, int Opposite)[] Directions =
        [(-5, 1, 4), (1, 2, 8), (5, 4, 1), (-1, 8, 2)];

    private static void Move(MiniGameAttempt attempt, int direction)
    {
        if (direction is < 0 or > 3 || (attempt.Board[attempt.Position] & Directions[direction].Wall) != 0)
            throw new GameError(400, "Daar staat een muur.");
        attempt.Position += Directions[direction].Offset; attempt.Moves++;
        if (attempt.Position == 24)
        {
            attempt.Progress = 1; attempt.Correct = 1; attempt.Done = true;
            attempt.Points = attempt.Moves <= attempt.Solutions[0] + 4 ? 3 : attempt.Moves <= attempt.Solutions[0] + 12 ? 2 : 1;
        }
        attempt.Done |= attempt.Moves >= 80;
    }

    private static int[] Maze()
    {
        var walls = Enumerable.Repeat(15, 25).ToArray();
        var visited = new HashSet<int> { 0 };
        var stack = new Stack<int>(); stack.Push(0);
        while (stack.TryPeek(out var cell))
        {
            var choices = Enumerable.Range(0, 4).Where(direction => Neighbor(cell, direction) is { } next && !visited.Contains(next)).ToArray();
            if (choices.Length == 0) { stack.Pop(); continue; }
            var direction = choices[RandomNumberGenerator.GetInt32(choices.Length)];
            var nextCell = cell + Directions[direction].Offset;
            walls[cell] &= ~Directions[direction].Wall; walls[nextCell] &= ~Directions[direction].Opposite;
            visited.Add(nextCell); stack.Push(nextCell);
        }
        return walls;
    }

    private static int? Neighbor(int cell, int direction) => direction switch
    {
        0 when cell >= 5 => cell - 5,
        1 when cell % 5 < 4 => cell + 1,
        2 when cell < 20 => cell + 5,
        3 when cell % 5 > 0 => cell - 1,
        _ => null,
    };

    private static int ShortestRoute(int[] walls)
    {
        var queue = new Queue<(int Cell, int Distance)>(); queue.Enqueue((0, 0));
        var visited = new HashSet<int> { 0 };
        while (queue.TryDequeue(out var current))
        {
            if (current.Cell == 24) return current.Distance;
            for (var direction = 0; direction < 4; direction++)
                if ((walls[current.Cell] & Directions[direction].Wall) == 0 && Neighbor(current.Cell, direction) is { } next && visited.Add(next))
                    queue.Enqueue((next, current.Distance + 1));
        }
        throw new InvalidDataException("Generated maze has no exit.");
    }

    private static int[] RandomValues(int count, int maximum) =>
        Enumerable.Range(0, count).Select(_ => RandomNumberGenerator.GetInt32(maximum)).ToArray();
}
