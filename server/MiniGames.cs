using System.Security.Cryptography;

namespace FriendsQuiz;

internal sealed record MiniGameDefinition(string Id, string Name, string EnglishName, string SpanishName, string Description,
    string EnglishDescription, string SpanishDescription, int Seconds, string Difficulty, int Goal, int MinimumSeconds = 5)
{
    public MiniGameDifficultyInfo[] Levels => MiniGameDifficultyLevels.For(Id);
}
internal sealed record MiniGameDifficultyInfo(string Id, int Goal, int BoardSize, int MoveLimit,
    int MinimumDelayMilliseconds, int MaximumDelayMilliseconds, MiniGameClue Description);
internal sealed record MiniGameRequest(int QuestionNumber, int Step, string Action, int? Choice = null,
    int[]? Order = null, bool Joker = false, DateTimeOffset? SignalUtc = null);
internal sealed record MiniGameResult(int Participants, int Completed, int Points);
internal sealed record MiniGameClue(string Dutch, string English, string Spanish);
internal sealed record MiniGameView(MiniGameDefinition Definition, string Stage, int Step = 0, int Progress = 0,
    int Correct = 0, int[]? Tiles = null, int[]? Sequence = null, int? Cue = null, int? Ink = null,
    DateTimeOffset? SignalUtc = null, int[]? Matched = null, int Position = 0, int Moves = 0,
    string Difficulty = "medium", int Goal = 0, int BoardSize = 0, int MoveLimit = 0)
{
    public MiniGameClue[]? Clues { get; init; }
    public int? Target { get; init; }
    public int? Estimate { get; init; }
    public MiniGameClue[]? CorrectOrder { get; init; }
    public int? VisualVariant { get; init; }
    public int? OddTile { get; init; }
}

internal sealed class MiniGameAttempt
{
    public int Step { get; set; } = 1;
    public string Difficulty { get; set; } = "medium";
    public int Goal { get; set; }
    public int BoardSize { get; set; }
    public int MoveLimit { get; set; }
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

internal static class MiniGameDifficultyLevels
{
    private static MiniGameDifficultyInfo Level(string id, int goal, string dutch, string english, string spanish,
        int boardSize = 0, int moveLimit = 0, int minimumDelay = 0, int maximumDelay = 0) =>
        new(id, goal, boardSize, moveLimit, minimumDelay, maximumDelay, new(dutch, english, spanish));

    public static MiniGameDifficultyInfo[] For(string game) => game switch
    {
        "banana" =>
        [
            Level("easy", 1, "Langere aanlooptijd en ruime reactiemarge.", "Longer wait and a generous reaction window.", "Más espera y un margen de reacción generoso.", minimumDelay: 2500, maximumDelay: 5000),
            Level("medium", 1, "Gebalanceerde reactietijd en puntentelling.", "Balanced reaction time and scoring.", "Tiempo de reacción y puntuación equilibrados.", minimumDelay: 2000, maximumDelay: 4000),
            Level("hard", 1, "Kortere aanlooptijd en strakkere reactiemarge.", "Shorter wait and a tighter reaction window.", "Menos espera y un margen de reacción más estrecho.", minimumDelay: 1000, maximumDelay: 2500),
        ],
        "clock" =>
        [
            Level("easy", 1, "Ruime marge rond de zeven seconden.", "A generous margin around seven seconds.", "Un margen generoso alrededor de siete segundos."),
            Level("medium", 1, "Gebalanceerde marge rond de zeven seconden.", "A balanced margin around seven seconds.", "Un margen equilibrado alrededor de siete segundos."),
            Level("hard", 1, "Kleine marge rond de zeven seconden.", "A narrow margin around seven seconds.", "Un margen estrecho alrededor de siete segundos."),
        ],
        "parade" =>
        [
            Level("easy", 4, "Onthoud vier voorwerpen; je krijgt langer kijktijd.", "Remember four items with more study time.", "Recuerda cuatro objetos con más tiempo para observar.", minimumDelay: 10000),
            Level("medium", 6, "Onthoud zes voorwerpen in de standaard kijktijd.", "Remember six items in the standard study time.", "Recuerda seis objetos con el tiempo de observación estándar.", minimumDelay: 8000),
            Level("hard", 8, "Onthoud acht voorwerpen met minder kijktijd.", "Remember eight items with less study time.", "Recuerda ocho objetos con menos tiempo para observar.", minimumDelay: 6000),
        ],
        "color" =>
        [
            Level("easy", 4, "Vier korte kleurvragen.", "Four short colour challenges.", "Cuatro retos breves de colores."),
            Level("medium", 8, "Acht korte kleurvragen.", "Eight short colour challenges.", "Ocho retos breves de colores."),
            Level("hard", 12, "Twaalf kleurvragen achter elkaar.", "Twelve colour challenges in a row.", "Doce retos de colores seguidos."),
        ],
        "odd" =>
        [
            Level("easy", 6, "Zes patronen op een overzichtelijk 3×3-bord.", "Six patterns on a clear 3×3 board.", "Seis patrones en un tablero claro de 3×3.", boardSize: 3),
            Level("medium", 10, "Tien patronen op een 4×4-bord.", "Ten patterns on a 4×4 board.", "Diez patrones en un tablero de 4×4.", boardSize: 4),
            Level("hard", 12, "Twaalf patronen op een dicht 5×5-bord.", "Twelve patterns on a dense 5×5 board.", "Doce patrones en un tablero denso de 5×5.", boardSize: 5),
        ],
        "mole" =>
        [
            Level("easy", 10, "Tien kansen op 3×3; de eend blijft langer staan.", "Ten chances on 3×3; the duck stays longer.", "Diez oportunidades en 3×3; el pato permanece más tiempo.", boardSize: 3, minimumDelay: 3000, maximumDelay: 5000),
            Level("medium", 10, "Tien kansen op 4×4; de eend verspringt elke 1–5 seconden.", "Ten chances on 4×4; the duck moves every 1–5 seconds.", "Diez oportunidades en 4×4; el pato cambia cada 1–5 segundos.", boardSize: 4, minimumDelay: 1000, maximumDelay: 5000),
            Level("hard", 10, "Tien kansen op 5×5; de eend verspringt elke 1–3 seconden.", "Ten chances on 5×5; the duck moves every 1–3 seconds.", "Diez oportunidades en 5×5; el pato cambia cada 1–3 segundos.", boardSize: 5, minimumDelay: 1000, maximumDelay: 3000),
        ],
        "socks" =>
        [
            Level("easy", 3, "Vind drie paren met twaalf kaartjes omdraaien.", "Find three pairs with twelve card flips.", "Encuentra tres parejas girando doce cartas.", moveLimit: 12),
            Level("medium", 6, "Vind zes paren; je mag 24 kaartjes omdraaien.", "Find six pairs; you may flip 24 cards.", "Encuentra seis parejas; puedes girar 24 cartas.", moveLimit: 24),
            Level("hard", 8, "Vind acht paren; je mag 32 kaartjes omdraaien.", "Find eight pairs; you may flip 32 cards.", "Encuentra ocho parejas; puedes girar 32 cartas.", moveLimit: 32),
        ],
        "maze" =>
        [
            Level("easy", 1, "Een 5×5-doolhof met maximaal honderd stappen.", "A 5×5 maze with up to one hundred moves.", "Un laberinto de 5×5 con hasta cien movimientos.", boardSize: 5, moveLimit: 100),
            Level("medium", 1, "Een 5×5-doolhof met maximaal tachtig stappen.", "A 5×5 maze with up to eighty moves.", "Un laberinto de 5×5 con hasta ochenta movimientos.", boardSize: 5, moveLimit: 80),
            Level("hard", 1, "Een 5×5-doolhof met maximaal 45 stappen.", "A 5×5 maze with up to 45 moves.", "Un laberinto de 5×5 con hasta 45 movimientos.", boardSize: 5, moveLimit: 45),
        ],
        "luggage" =>
        [
            Level("easy", 5, "Rangschik vijf koffers.", "Arrange five suitcases.", "Ordena cinco maletas."),
            Level("medium", 8, "Rangschik acht koffers.", "Arrange eight suitcases.", "Ordena ocho maletas."),
            Level("hard", 10, "Rangschik tien koffers.", "Arrange ten suitcases.", "Ordena diez maletas."),
        ],
        "sandwich" =>
        [
            Level("easy", 5, "Volg vijf ingrediënten in het recept.", "Follow five ingredients in the recipe.", "Sigue cinco ingredientes de la receta."),
            Level("medium", 8, "Volg acht ingrediënten in de juiste volgorde.", "Follow eight ingredients in the right order.", "Sigue ocho ingredientes en el orden correcto."),
            Level("hard", 10, "Volg tien ingrediënten achter elkaar.", "Follow ten ingredients in a row.", "Sigue diez ingredientes seguidos."),
        ],
        "price" =>
        [
            Level("easy", 1, "Je antwoord mag maximaal 60% afwijken van de juiste prijs om punten te verdienen.", "Your answer can differ from the correct price by up to 60% and still earn points.", "Tu respuesta puede diferir hasta un 60 % del precio correcto y seguir sumando puntos."),
            Level("medium", 1, "Je antwoord mag maximaal 50% afwijken van de juiste prijs om punten te verdienen.", "Your answer can differ from the correct price by up to 50% and still earn points.", "Tu respuesta puede diferir hasta un 50 % del precio correcto y seguir sumando puntos."),
            Level("hard", 1, "Je antwoord mag maximaal 30% afwijken van de juiste prijs om punten te verdienen.", "Your answer can differ from the correct price by up to 30% and still earn points.", "Tu respuesta puede diferir hasta un 30 % del precio correcto y seguir sumando puntos."),
        ],
        "blitz" =>
        [
            Level("easy", 2, "Zet twee gebeurtenissen op volgorde.", "Order two events.", "Ordena dos acontecimientos."),
            Level("medium", 3, "Zet drie gebeurtenissen op volgorde.", "Order three events.", "Ordena tres acontecimientos."),
            Level("hard", 5, "Zet vijf gebeurtenissen op volgorde.", "Order five events.", "Ordena cinco acontecimientos."),
        ],
        _ => throw new GameError(400, "Kies een minigame uit de bibliotheek."),
    };

    public static MiniGameDifficultyInfo For(string game, string? difficulty) =>
        For(game).FirstOrDefault(level => level.Id == (difficulty ?? "medium"))
        ?? throw new GameError(400, "Kies een geldige moeilijkheidsgraad.");
}

internal static class MiniGames
{
    public static readonly MiniGameDefinition[] Library =
    [
        new("banana", "Banaanreflex", "Banana reflex", "Reflejos de plátano",
            "Wacht tot de banaan verschijnt en tik dan. Te vroeg? Bananenschil! Je hebt één poging; snelle reacties verdienen 1 tot 3 punten.",
            "Wait for the banana, then tap. Too early? Banana peel! One attempt; quick reactions earn 1 to 3 points.",
            "Espera a que aparezca el plátano y tócalo. ¿Demasiado pronto? ¡Resbalón! Tienes un intento; una reacción rápida vale de 1 a 3 puntos.", 30, "easy", 1),
        new("clock", "Zeven seconden zen", "Seven seconds of zen", "Siete segundos de calma",
            "Start, tel zeven seconden in je hoofd en stop. Geen klok om op te spieken. Hoe dichterbij, hoe meer punten.",
            "Start, count seven seconds in your head, then stop. No clock to peek at. The closer you get, the more points you earn.",
            "Empieza, cuenta siete segundos mentalmente y para. No hay reloj que mirar. Cuanto más te acerques, más puntos obtienes.", 30, "easy", 1, 15),
        new("parade", "De gekke optocht", "The silly parade", "El desfile disparatado",
            "Bekijk de voorwerpen. Daarna verdwijnen ze: tik ze in dezelfde volgorde. Foutjes breken de optocht niet af.",
            "Study the objects. They disappear: tap them in the same order. Mistakes do not end the parade.",
            "Observa los objetos. Después desaparecen: tócalos en el mismo orden. Los errores no detienen el desfile.", 60, "medium", 6, 15),
        new("color", "Kleurkolder", "Color chaos", "Caos de colores",
            "Het woord liegt! Kies de kleur van de inkt, niet wat het woord zegt. Dit spel vraagt kleurherkenning.",
            "The word is lying! Choose the ink color, not what it says. This game requires color recognition.",
            "¡La palabra miente! Elige el color de la tinta, no lo que dice la palabra. Este juego requiere distinguir colores.", 60, "medium", 8),
        new("odd", "De vreemde eend", "The odd duck", "El intruso",
            "Zoek het subtiele verschil in de patronen. Elk vakjesveld heeft een eigen visuele variant; details kunnen piepklein zijn.",
            "Find the subtle difference in the patterns. Every grid has its own visual variant; details can be tiny.",
            "Encuentra la diferencia sutil en los patrones. Cada cuadrícula tiene una variante visual; los detalles pueden ser diminutos.", 75, "hard", 10),
        new("mole", "Eend meppen", "Duck-a-tap", "Atrapa al pato",
            "De eend verspringt vanzelf en na elke tik. Tik de eend, niet een leeg gat. Je hebt tien kansen; het raster en de snelheid hangen af van het niveau.",
            "The duck moves on its own and after each tap. Tap the duck, not an empty hole. You have ten chances; the grid and speed depend on the level.",
            "El pato cambia de lugar solo y después de cada toque. Toca al pato, no un hueco vacío. Tienes diez oportunidades; la cuadrícula y la velocidad dependen del nivel.", 45, "medium", 10),
        new("socks", "Sokkenchaos", "Lost socks", "Calcetines perdidos",
            "Draai twee kaartjes om en zoek de paren. Onthoud waar de sokken liggen; verkeerde paren blijven even zichtbaar.",
            "Flip two cards and find the pairs. Remember where the socks hide; wrong pairs stay visible briefly.",
            "Da la vuelta a dos cartas y encuentra las parejas. Recuerda dónde están los calcetines; las parejas incorrectas permanecen visibles un momento.", 90, "medium", 6),
        new("maze", "Verdwaalde feestganger", "Lost party guest", "Invitado perdido",
            "Loop door het doolhof naar het feest rechtsonder. Gebruik de pijlen; muren zijn muren. Bereik het feest voor 1 tot 3 punten, met meer punten voor minder omwegen.",
            "Walk through the maze to the party at the bottom right. Use the arrows; walls are walls. Reach the party for 1 to 3 points, with more points for fewer detours.",
            "Recorre el laberinto hasta la fiesta, abajo a la derecha. Usa las flechas y evita las paredes. Llegar da de 1 a 3 puntos; cuantos menos rodeos, más puntos.", 90, "hard", 1),
        new("luggage", "Kofferkomedie", "Luggage shuffle", "Maletas revueltas",
            "Tik de koffers van licht naar zwaar aan, of verplaats ze met de pijlen. Lever je volgorde in; als de tijd om is, telt wat je hebt. Ook een deels juiste volgorde verdient punten.",
            "Tap the suitcases from lightest to heaviest, or move them with the arrows. Submit your order; when time runs out, what you have counts. A partly correct order also earns points.",
            "Toca las maletas de la más ligera a la más pesada, o muévelas con las flechas. Envía tu orden; si se acaba el tiempo, cuenta lo que tengas. Un orden parcialmente correcto también da puntos.", 60, "medium", 8),
        new("sandwich", "Broodje bizar", "Absurd sandwich", "Bocadillo absurdo",
            "Bouw het denkbeeldige broodje volgens het rare recept. Tik de ingrediënten in de juiste volgorde. Een sok op brood? Alleen in dit spel!",
            "Build an imaginary sandwich following the strange recipe. Tap the ingredients in order. A sock in a sandwich? Only in this game!",
            "Prepara un bocadillo imaginario siguiendo la extraña receta. Toca los ingredientes en orden. ¿Un calcetín en el bocadillo? ¡Solo en este juego!", 60, "easy", 8),
        new("price", "Prijsgevoel", "Price sense", "Adivina el precio",
            "Bereken de totaalprijs: tel de extra kosten bij de basisprijs op en trek de korting eraf. Bijvoorbeeld: €20 + €5 − €3 = €22. Vul één bedrag in hele euro's in en stuur het één keer in. Hoe dichter bij de juiste prijs, hoe meer punten. Het artikel en de prijzen zijn verzonnen.",
            "Work out the total: add the extra charge to the base price and subtract the discount. For example: €20 + €5 − €3 = €22. Enter one whole-euro amount and submit it once. The closer to the correct price, the more points you earn. The item and prices are fictional.",
            "Calcula el total: suma el suplemento al precio base y resta el descuento. Por ejemplo: 20 € + 5 € − 3 € = 22 €. Introduce una cantidad en euros enteros y envíala una sola vez. Cuanto más te acerques al precio correcto, más puntos obtendrás. El artículo y los precios son ficticios.", 45, "easy", 1),
        new("blitz", "Bliksemtijdlijn", "Lightning timeline", "Cronología relámpago",
            "Tik de gebeurtenissen van oud naar nieuw aan, of verplaats ze met de pijlen. Lever één keer in. Geen slepen of geluid nodig.",
            "Tap the events from oldest to newest, or move them with the arrows. Submit once. No dragging or audio needed.",
            "Toca los acontecimientos del más antiguo al más reciente, o muévelos con las flechas. Envía el orden una sola vez. No hace falta arrastrar ni usar sonido.", 60, "medium", 3),
    ];

    private static readonly MiniGameClue[] PriceItems =
    [
        new("Een discokroon voor je badeend", "A disco crown for your rubber duck", "Una corona de discoteca para tu pato de goma"),
        new("Een mini-rode loper voor je kat", "A tiny red carpet for your cat", "Una alfombra roja diminuta para tu gato"),
        new("Een gouden sokkenhouder voor de feesttafel", "A golden sock holder for the party table", "Un portacalcetines dorado para la mesa de fiesta"),
        new("Een opblaasbaar podium voor een cactus", "An inflatable stage for a cactus", "Un escenario hinchable para un cactus"),
    ];
    private static readonly (MiniGameClue Clue, int Year)[] Events =
    [
        (new("Eerste bemande maanlanding", "First crewed Moon landing", "Primera llegada tripulada a la Luna"), 1969),
        (new("Eerste moderne Olympische Spelen", "First modern Olympic Games", "Primeros Juegos Olímpicos modernos"), 1896),
        (new("Eerste iPhone verschijnt", "First iPhone released", "Lanzamiento del primer iPhone"), 2007),
        (new("Berlijnse Muur valt", "Berlin Wall falls", "Caída del Muro de Berlín"), 1989),
        (new("Eerste publieke spoorlijn met stoomtreinen", "First public railway using steam trains", "Primer ferrocarril público con trenes de vapor"), 1825),
        (new("Eerste aangedreven vlucht van de Wrights", "Wrights' first powered flight", "Primer vuelo a motor de los hermanos Wright"), 1903),
        (new("Eerste mens in de ruimte", "First human in space", "Primera persona en el espacio"), 1961),
        (new("Eerste Harry Potter-boek verschijnt", "First Harry Potter book published", "Publicación del primer libro de Harry Potter"), 1997),
    ];

    public static MiniGameDefinition Definition(string? id) => Library.FirstOrDefault(game => game.Id == id)
        ?? throw new GameError(400, "Kies een minigame uit de bibliotheek.");

    public static MiniGameView WithTranslations(MiniGameView view)
    {
        MiniGameClue Translate(MiniGameClue clue) =>
            PriceItems.Concat(Events.Select(entry => entry.Clue)).FirstOrDefault(item => item.Dutch == clue.Dutch) ?? clue;
        return view with
        {
            Definition = Definition(view.Definition.Id),
            Clues = view.Clues?.Select(Translate).ToArray(),
            CorrectOrder = view.CorrectOrder?.Select(Translate).ToArray(),
        };
    }

    public static MiniGameAttempt Start(string id, DateTimeOffset now, string? difficulty = null)
    {
        var definition = Definition(id);
        var level = MiniGameDifficultyLevels.For(id, difficulty);
        var attempt = new MiniGameAttempt
        {
            StartedUtc = now, Difficulty = level.Id, Goal = level.Goal, BoardSize = level.BoardSize,
            MoveLimit = level.MoveLimit,
        };
        switch (id)
        {
            case "banana": attempt.DelayMilliseconds = RandomNumberGenerator.GetInt32(level.MinimumDelayMilliseconds, level.MaximumDelayMilliseconds + 1); break;
            case "clock": attempt.DelayMilliseconds = 7_000; break;
            case "parade":
                attempt.Solutions = Enumerable.Range(0, 10).ToArray();
                Random.Shared.Shuffle(attempt.Solutions);
                attempt.Solutions = attempt.Solutions[..attempt.Goal];
                attempt.DelayMilliseconds = level.MinimumDelayMilliseconds;
                break;
            case "color":
                attempt.Solutions = RandomValues(attempt.Goal, 4);
                attempt.Decorations = attempt.Solutions.Select(ink => (ink + RandomNumberGenerator.GetInt32(1, 4)) % 4).ToArray();
                break;
            case "odd":
                attempt.Solutions = RandomValues(attempt.Goal, attempt.BoardSize * attempt.BoardSize);
                attempt.Decorations = RandomValues(attempt.Goal, 10);
                attempt.Board = Enumerable.Range(0, 10).Concat(RandomValues(Math.Max(0, attempt.Goal - 10), 10)).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                break;
            case "mole":
                attempt.Board = [RandomNumberGenerator.GetInt32(attempt.BoardSize * attempt.BoardSize)];
                attempt.DelayMilliseconds = RandomNumberGenerator.GetInt32(int.MaxValue);
                break;
            case "socks":
                attempt.Board = Enumerable.Range(0, attempt.Goal).SelectMany(value => new[] { value, value }).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                attempt.MoveLimit = level.MoveLimit;
                break;
            case "maze":
                attempt.Board = Maze();
                attempt.Solutions = [ShortestRoute(attempt.Board)];
                attempt.MoveLimit = level.MoveLimit;
                break;
            case "luggage":
                attempt.Board = Enumerable.Range(1, 99).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                attempt.Board = attempt.Board[..attempt.Goal];
                attempt.Solutions = Enumerable.Range(0, attempt.Goal).OrderBy(index => attempt.Board[index]).ToArray();
                break;
            case "sandwich": attempt.Solutions = RandomValues(attempt.Goal, 10); break;
            case "price":
                attempt.Decorations = [RandomNumberGenerator.GetInt32(PriceItems.Length)];
                attempt.Board = [RandomNumberGenerator.GetInt32(10, 101), RandomNumberGenerator.GetInt32(5, 31), RandomNumberGenerator.GetInt32(1, 10)];
                attempt.Solutions = [attempt.Board[0] + attempt.Board[1] - attempt.Board[2]];
                break;
            case "blitz":
                attempt.Board = Enumerable.Range(0, Events.Length).ToArray();
                Random.Shared.Shuffle(attempt.Board);
                attempt.Board = attempt.Board[..attempt.Goal];
                attempt.Solutions = Enumerable.Range(0, attempt.Goal).OrderBy(index => Events[attempt.Board[index]].Year).ToArray();
                break;
        }
        return attempt;
    }

    public static MiniGameView View(string id, MiniGameAttempt? attempt, DateTimeOffset now, bool participant, bool revealed = false,
        string? difficulty = null)
    {
        var definition = Definition(id);
        var selected = MiniGameDifficultyLevels.For(id, attempt?.Difficulty ?? difficulty);
        if (!participant) return new(definition, "watch", Difficulty: selected.Id, Goal: selected.Goal,
            BoardSize: selected.BoardSize, MoveLimit: selected.MoveLimit);
        if (attempt is null) return new(definition, "ready", Difficulty: selected.Id, Goal: selected.Goal,
            BoardSize: selected.BoardSize, MoveLimit: selected.MoveLimit);
        var stage = attempt.Done ? "done" : "playing";
        var boardSize = attempt.BoardSize > 0 ? attempt.BoardSize : selected.BoardSize;
        var memoryTime = attempt.DelayMilliseconds > 0 ? attempt.DelayMilliseconds : 5_000;
        int[]? tiles = null, sequence = null;
        int? cue = null, ink = null;
        DateTimeOffset? signal = null;
        if (!attempt.Done)
        {
            switch (id)
            {
                case "banana": signal = attempt.StartedUtc.AddMilliseconds(attempt.DelayMilliseconds); break;
                case "parade":
                    signal = attempt.StartedUtc.AddMilliseconds(memoryTime);
                    if (now < signal) { stage = "memorize"; sequence = attempt.Solutions; }
                    tiles = Enumerable.Range(0, 10).ToArray();
                    break;
                case "color":
                    cue = attempt.Decorations[attempt.Progress]; ink = attempt.Solutions[attempt.Progress];
                    tiles = [0, 1, 2, 3];
                    break;
                case "odd":
                    var normal = attempt.Decorations[attempt.Progress];
                    tiles = Enumerable.Repeat(normal, boardSize * boardSize).ToArray();
                    break;
                case "mole":
                    var (duck, nextMove) = MoleState(attempt, now);
                    tiles = Enumerable.Repeat(-1, boardSize * boardSize).ToArray();
                    tiles[duck] = 3;
                    signal = nextMove;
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
            signal, id == "socks" ? attempt.Matched.ToArray() : null, attempt.Position, attempt.Moves,
            attempt.Difficulty, AttemptGoal(id, attempt), boardSize, attempt.MoveLimit > 0 ? attempt.MoveLimit : selected.MoveLimit)
        {
            Clues = id == "price" ? [PriceItems[attempt.Decorations[0]]]
                : id == "blitz" ? attempt.Board.Select(index => Events[index].Clue).ToArray() : null,
            Target = revealed && id == "price" ? attempt.Solutions[0] : null,
            Estimate = revealed && id == "price" ? attempt.Estimate : null,
            CorrectOrder = revealed && id == "blitz" ? attempt.Solutions.Select(index => Events[attempt.Board[index]].Clue).ToArray() : null,
            VisualVariant = id == "odd" && !attempt.Done ? attempt.Board[attempt.Progress] : null,
            OddTile = id == "odd" && !attempt.Done ? attempt.Solutions[attempt.Progress] : null,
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
            var (three, two, one) = attempt.Difficulty switch
            {
                "easy" => (15, 35, 60),
                "hard" => (5, 15, 30),
                _ => (10, 25, 50),
            };
            attempt.Points = error * 100 <= target * three ? 3 : error * 100 <= target * two ? 2 :
                error * 100 <= target * one ? 1 : 0;
            attempt.Estimate = estimate;
            attempt.Correct = attempt.Points == 3 ? 1 : 0;
            attempt.Progress = 1; attempt.Done = true;
        }
        else if (id is "luggage" or "blitz")
        {
            var length = AttemptGoal(id, attempt);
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
            var (three, two, one) = id == "clock" ? attempt.Difficulty switch
            {
                "easy" => (1_500, 2_500, 4_000),
                "hard" => (350, 700, 1_200),
                _ => (700, 1_400, 2_500),
            } : attempt.Difficulty switch
            {
                "easy" => (2_000, 3_000, 4_500),
                "hard" => (750, 1_500, 2_500),
                _ => (1_500, 2_500, 4_000),
            };
            attempt.Points = error < 0 ? 0 : error <= three ? 3 :
                error <= two ? 2 : error <= one ? 1 : 0;
            attempt.Correct = attempt.Points > 0 ? 1 : 0; attempt.Progress = 1; attempt.Done = true;
        }
        else
        {
            if (request.Action != "choose" || request.Order is not null || request.Choice is not { } choice)
                throw new GameError(400, "Kies een geldige spelactie.");
            switch (id)
            {
                case "parade":
                    if (now < attempt.StartedUtc.AddMilliseconds(attempt.DelayMilliseconds > 0 ? attempt.DelayMilliseconds : 5_000))
                        throw new GameError(409, "Bekijk eerst de optocht.");
                    Choose(attempt, choice, 10, attempt.Solutions[attempt.Progress]); break;
                case "sandwich": Choose(attempt, choice, 10, attempt.Solutions[attempt.Progress]); break;
                case "color": Choose(attempt, choice, 4, attempt.Solutions[attempt.Progress]); break;
                case "odd":
                    var oddBoardSize = attempt.BoardSize > 0 ? attempt.BoardSize :
                        MiniGameDifficultyLevels.For(id, attempt.Difficulty).BoardSize;
                    Choose(attempt, choice, oddBoardSize * oddBoardSize, attempt.Solutions[attempt.Progress]); break;
                case "mole":
                    var (duck, nextMove) = MoleState(attempt, now);
                    if (request.SignalUtc is not { } shownMove || shownMove != nextMove)
                        throw new GameError(409, "De eend is versprongen. Probeer opnieuw.");
                    var moleBoardSize = attempt.BoardSize > 0 ? attempt.BoardSize :
                        MiniGameDifficultyLevels.For(id, attempt.Difficulty).BoardSize;
                    var moleTileCount = moleBoardSize * moleBoardSize;
                    Choose(attempt, choice, moleTileCount, duck);
                    attempt.Board = [(duck + RandomNumberGenerator.GetInt32(1, moleTileCount)) % moleTileCount];
                    attempt.DelayMilliseconds = RandomNumberGenerator.GetInt32(int.MaxValue);
                    attempt.StartedUtc = now;
                    break;
                case "socks": Flip(attempt, choice, now); break;
                case "maze": Move(attempt, choice); break;
                default: throw new GameError(400, "Gebruik een geldige spelactie.");
            }
            attempt.Done |= attempt.Progress >= AttemptGoal(id, attempt);
        }
        if (id is not ("banana" or "clock" or "maze" or "price"))
        {
            var goal = AttemptGoal(id, attempt);
            attempt.Points = attempt.Correct == goal ? 3 :
                attempt.Correct * 10 >= goal * 7 ? 2 : attempt.Correct * 10 >= goal * 3 ? 1 : 0;
        }
        attempt.Step++;
    }

    private static void Choose(MiniGameAttempt attempt, int choice, int length, int solution)
    {
        if (choice < 0 || choice >= length) throw new GameError(400, "Kies een bestaand vakje.");
        if (choice == solution) attempt.Correct++;
        attempt.Progress++;
    }

    private static int AttemptGoal(string id, MiniGameAttempt attempt) =>
        attempt.Goal > 0 ? attempt.Goal : MiniGameDifficultyLevels.For(id, attempt.Difficulty).Goal;

    private static (int Position, DateTimeOffset NextMove) MoleState(MiniGameAttempt attempt, DateTimeOffset now)
    {
        // Existing persisted attempts used a per-tap solution instead of a timed board.
        var gridSize = attempt.BoardSize is >= 3 and <= 5
            ? attempt.BoardSize : MiniGameDifficultyLevels.For("mole", attempt.Difficulty).BoardSize;
        var boardSize = gridSize * gridSize;
        var position = attempt.Board.Length > 0 ? attempt.Board[0] : attempt.Solutions[attempt.Progress];
        var random = new Random(attempt.DelayMilliseconds);
        var level = MiniGameDifficultyLevels.For("mole", attempt.Difficulty);
        var next = attempt.StartedUtc.AddMilliseconds(random.Next(level.MinimumDelayMilliseconds, level.MaximumDelayMilliseconds + 1));
        while (now >= next)
        {
            position = (position + random.Next(1, boardSize)) % boardSize;
            next = next.AddMilliseconds(random.Next(level.MinimumDelayMilliseconds, level.MaximumDelayMilliseconds + 1));
        }
        return (position, next);
    }

    private static void Flip(MiniGameAttempt attempt, int choice, DateTimeOffset now)
    {
        if (choice < 0 || choice >= attempt.Board.Length || attempt.Matched.Contains(choice))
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
        attempt.Done = attempt.Moves >= (attempt.MoveLimit > 0 ? attempt.MoveLimit : 24);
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
        attempt.Done |= attempt.Moves >= (attempt.MoveLimit > 0 ? attempt.MoveLimit : 80);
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
