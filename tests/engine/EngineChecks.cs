using System.Text.Json;
using FriendsQuiz;

var now = DateTimeOffset.Parse("2026-01-01T12:00:00Z");
var host = new Viewer(Audience.Host);

(Game Game, Viewer Player) Room(string id, bool joker = false)
{
    var game = new Game("test", 120, false, false, "host", "screen")
    {
        Quiz = QuizRules.Validate(new("Engine rehearsal", "party", false, true, false, false,
            [new("Round", "", 2, [new("Mini", 120, true, false, [], [], "minigame", MiniGame: id)])], Jokers: joker)),
    };
    var player = Guid.NewGuid();
    game.Join(new(player, "Anna", Tokens.Hash("anna")));
    game.Join(new(Guid.NewGuid(), "Bram", Tokens.Hash("bram")));
    game.Control(host, "start", now);
    game.Control(host, "open", now);
    game.PlayMiniGame(new(Audience.Player, player), new(1, 0, "start", Joker: joker), now);
    return (game, new(Audience.Player, player));
}

void Check(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}

void Reject(int status, Action action)
{
    try { action(); }
    catch (GameError error) when (error.Status == status) { return; }
    throw new InvalidOperationException($"Expected rejection {status}.");
}

Check(MiniGames.Library.All(game => !string.IsNullOrWhiteSpace(game.SpanishName) &&
    !string.IsNullOrWhiteSpace(game.SpanishDescription)), "Every mini-game must provide Spanish catalogue text.");
var prompts = Facilitation.Available(true);
Check(prompts.Length == 14 && prompts.All(prompt => !string.IsNullOrWhiteSpace(prompt.Spanish)) &&
    prompts.Count(prompt => prompt.Kind == "social") == 6, "All conversation prompts must provide Spanish text and retain their kind.");
var serializedPrompt = JsonSerializer.Serialize(Facilitation.Prompts[0], new JsonSerializerOptions(JsonSerializerDefaults.Web));
Check(JsonSerializer.Deserialize<JsonElement>(serializedPrompt).GetProperty("spanish").GetString() ==
    "Si esta mesa tuviera una canción de entrada, ¿cuál sería?", "Spanish prompts must be present in the API JSON.");

for (var index = 0; index < 4; index++)
{
    var clueAttempt = MiniGames.Start("price", now);
    clueAttempt.Decorations = [index];
    Check(!string.IsNullOrWhiteSpace(MiniGames.View("price", clueAttempt, now, true).Clues![0].Spanish),
        "Each price clue must provide Spanish text.");
}
var timeline = MiniGames.Start("blitz", now);
timeline.Board = Enumerable.Range(0, 8).ToArray();
timeline.Solutions = Enumerable.Range(0, 8).Reverse().ToArray();
var timelineBefore = MiniGames.View("blitz", timeline, now, true);
var timelineAfter = MiniGames.View("blitz", timeline, now, true, true);
Check(timelineBefore.CorrectOrder is null && timelineBefore.Clues!.All(clue => !string.IsNullOrWhiteSpace(clue.Spanish)),
    "Timeline clues must provide Spanish text without revealing the solution.");
Check(timelineAfter.CorrectOrder!.All(clue => !string.IsNullOrWhiteSpace(clue.Spanish)),
    "Revealed timeline clues must retain their Spanish text.");

var lobby = new Game("Practice", 30, false, false, "host", "screen");
var readyPlayer = Guid.NewGuid();
lobby.Join(new(readyPlayer, "Ready", Tokens.Hash("ready")));
lobby.Join(new(Guid.NewGuid(), "Other", Tokens.Hash("other")));
lobby.SetReady(new(Audience.Player, readyPlayer), true);
lobby.Control(host, "lockJoining", now);
lobby.Control(host, "conversation", now, name: "mascot");
var lobbyCopy = JsonSerializer.Deserialize<Game>(JsonSerializer.Serialize(lobby))!;
Check(lobbyCopy.JoiningLocked && lobbyCopy.ReadyPlayers.SetEquals([readyPlayer]) &&
    lobbyCopy.ConversationId == "mascot", "Lobby readiness, lock and conversation must survive serialization.");
Check(lobbyCopy.Scores.Count == 0 && lobbyCopy.History.Count == 0, "Lobby tools must not award points.");
var legacyLobby = System.Text.Json.Nodes.JsonNode.Parse(JsonSerializer.Serialize(lobby))!.AsObject();
foreach (var field in new[] { "ReadyPlayers", "JoiningLocked", "ConversationId" }) legacyLobby.Remove(field);
var legacyCopy = JsonSerializer.Deserialize<Game>(legacyLobby.ToJsonString())!;
Check(!legacyCopy.JoiningLocked && legacyCopy.ReadyPlayers.Count == 0 &&
    legacyCopy.ConversationId is null, "Old snapshots must load with the new lobby tools off.");

foreach (var (estimate, points) in new[] { (100, 3), (110, 3), (111, 2), (125, 2), (126, 1), (150, 1), (151, 0) })
{
    var price = MiniGames.Start("price", now);
    price.Solutions = [100];
    Reject(400, () => MiniGames.Play("price", price, new(1, 1, "estimate", 0), now));
    Reject(400, () => MiniGames.Play("price", price, new(1, 1, "estimate", 501), now));
    Reject(400, () => MiniGames.Play("price", price, new(1, 1, "estimate", estimate, Order: [0]), now));
    MiniGames.Play("price", price, new(1, 1, "estimate", estimate), now);
    Check(price.Done && price.Points == points, $"Estimate {estimate} must score {points}.");
    Reject(409, () => MiniGames.Play("price", price, new(1, 2, "estimate", 100), now));
    var hiddenPrice = MiniGames.View("price", price, now, true);
    Check(hiddenPrice.Target is null && hiddenPrice.Estimate is null, "Price feedback must wait for reveal.");
    Check(MiniGames.View("price", price, now, true, true).Target == 100, "Revealed price must match the scored target.");
}

var priceRoom = Room("price", true);
priceRoom.Game.Control(host, "pause", now.AddSeconds(1));
var priceCopy = JsonSerializer.Deserialize<Game>(JsonSerializer.Serialize(priceRoom.Game))!;
Reject(409, () => priceCopy.PlayMiniGame(priceRoom.Player, new(1, 1, "estimate", 100), now.AddSeconds(2)));
priceCopy.Control(host, "resume", now.AddSeconds(11));
var priceAttempt = priceCopy.MiniAttempts[priceRoom.Player.PlayerId!.Value];
priceCopy.PlayMiniGame(priceRoom.Player, new(1, 1, "estimate", priceAttempt.Solutions[0]), now.AddSeconds(12));
priceCopy.Control(host, "close", now.AddSeconds(13));
priceCopy.Control(host, "reveal", now.AddSeconds(13));
Check(priceCopy.Scores[priceRoom.Player.PlayerId.Value] == 24, "Price uses existing round, double and joker multipliers.");
Check(priceCopy.View("ABCDEF", new(Audience.Screen), now.AddSeconds(13)).MiniGame!.Target is null,
    "TV must not receive a player's price solution.");
Check(priceCopy.MiniAttempts.Count == 0, "Raw attempts are discarded at reveal.");
var feedbackCopy = JsonSerializer.Deserialize<Game>(JsonSerializer.Serialize(priceCopy))!;
Check(feedbackCopy.View("ABCDEF", priceRoom.Player, now.AddSeconds(13)).MiniGame!.Target == priceAttempt.Solutions[0],
    "Private revealed feedback survives a snapshot reload.");
var legacyFeedback = System.Text.Json.Nodes.JsonNode.Parse(JsonSerializer.Serialize(priceCopy))!.AsObject();
var legacyMini = legacyFeedback["MiniFeedback"]![priceRoom.Player.PlayerId.Value.ToString()]!.AsObject();
legacyMini["Definition"]!.AsObject().Remove("SpanishName");
legacyMini["Definition"]!.AsObject().Remove("SpanishDescription");
foreach (var clue in legacyMini["Clues"]!.AsArray()) clue!.AsObject().Remove("Spanish");
var legacyFeedbackCopy = JsonSerializer.Deserialize<Game>(legacyFeedback.ToJsonString())!;
var legacyMiniView = legacyFeedbackCopy.View("ABCDEF", priceRoom.Player, now.AddSeconds(13)).MiniGame!;
Check(legacyMiniView.Target == priceAttempt.Solutions[0] &&
    !string.IsNullOrWhiteSpace(legacyMiniView.Definition.EnglishName) &&
    !string.IsNullOrWhiteSpace(legacyMiniView.Definition.SpanishName) &&
    !string.IsNullOrWhiteSpace(legacyMiniView.Clues![0].Spanish),
    "Feedback snapshots without Spanish fields must recover translations while retaining the scored target.");
feedbackCopy.Control(host, "finish", now.AddSeconds(14));
Check(feedbackCopy.MiniFeedback.Count == 0, "Finishing clears private feedback.");

foreach (var order in new[] { new[] { 0, 1, 2 }, new[] { 0, 2, 1 }, new[] { 1, 2, 0 } })
{
    var blitz = MiniGames.Start("blitz", now);
    blitz.Solutions = [0, 1, 2];
    Reject(400, () => MiniGames.Play("blitz", blitz, new(1, 1, "order", Order: [0, 0, 1]), now));
    Reject(400, () => MiniGames.Play("blitz", blitz, new(1, 1, "order", Order: [0, 1, 3]), now));
    Reject(400, () => MiniGames.Play("blitz", blitz, new(1, 1, "order", Order: [0, 1]), now));
    MiniGames.Play("blitz", blitz, new(1, 1, "order", Order: order), now);
    var expected = order.SequenceEqual([0, 1, 2]) ? 3 : order[0] == 0 ? 1 : 0;
    Check(blitz.Done && blitz.Points == expected, "Timeline partial and perfect scores must match the rule.");
    Check(MiniGames.View("blitz", blitz, now, true).CorrectOrder is null, "Timeline solution stays hidden until reveal.");
    Check(MiniGames.View("blitz", blitz, now, true, true).CorrectOrder is { Length: 3 }, "Reveal includes the private correct timeline.");
    Reject(409, () => MiniGames.Play("blitz", blitz, new(1, 2, "order", Order: [0, 1, 2]), now));
}

var clock = Room("clock", true);
clock.Game.Control(host, "pause", now.AddSeconds(3));
var restored = JsonSerializer.Deserialize<Game>(JsonSerializer.Serialize(clock.Game))!;
Reject(409, () => restored.PlayMiniGame(clock.Player, new(1, 1, "tap"), now.AddSeconds(5)));
restored.Control(host, "resume", now.AddSeconds(13));
restored.PlayMiniGame(clock.Player, new(1, 1, "tap"), now.AddSeconds(17));
Reject(409, () => restored.PlayMiniGame(clock.Player, new(1, 1, "tap"), now.AddSeconds(17)));
restored.Control(host, "close", now.AddSeconds(18));
restored.Control(host, "reveal", now.AddSeconds(18));
Check(restored.Scores[clock.Player.PlayerId!.Value] == 24, "Stopwatch pause should preserve seven active seconds and award 3×2×2×2.");
Reject(409, () => restored.Control(host, "reveal", now.AddSeconds(19)));
Check(restored.Scores[clock.Player.PlayerId.Value] == 24, "Reveal must not award twice.");
Check(restored.History.Single().Answers!.MiniGame!.Points == 24, "Mini-game recap must retain actual awards.");
Check(restored.EveningOverview().Votes == 0, "Mini-game attempts must not fabricate votes.");

var capped = Room("clock");
capped.Game.Control(host, "pause", now.AddSeconds(1));
var pausedCopy = JsonSerializer.Deserialize<Game>(JsonSerializer.Serialize(capped.Game))!;
Check(pausedCopy.View("ABCDEF", capped.Player, now.AddSeconds(299)).Phase == "Paused", "Pause before hard deadline.");
Check(pausedCopy.View("ABCDEF", capped.Player, now.AddSeconds(300)).Phase == "VotingClosed", "Pause must close at exactly five minutes.");
Reject(409, () => pausedCopy.Control(host, "resume", now.AddSeconds(300)));
Reject(409, () => pausedCopy.PlayMiniGame(capped.Player, new(1, 1, "tap"), now.AddSeconds(300)));
pausedCopy.Control(host, "reveal", now.AddSeconds(300));
Check(pausedCopy.Scores.Count == 0, "Unfinished stopwatch must not score.");

var resumed = Room("banana");
resumed.Game.Control(host, "pause", now.AddSeconds(1));
resumed.Game.Control(host, "resume", now.AddSeconds(290));
Check(resumed.Game.DeadlineUtc == now.AddSeconds(300), "Resume must clamp the active deadline to the wall-clock cap.");
Check(resumed.Game.View("ABCDEF", resumed.Player, now.AddSeconds(300)).Phase == "VotingClosed", "Resumed round must also close at the hard cap.");

var memory = Room("parade");
var identity = memory.Player.PlayerId!.Value;
var attempt = memory.Game.MiniAttempts[identity];
Check(MiniGames.View("parade", attempt, now.AddSeconds(4), true).Sequence is { Length: 6 }, "Memory sequence must be visible during study.");
Check(MiniGames.View("parade", attempt, now.AddSeconds(5), true).Sequence is null, "Memory sequence must disappear at five seconds.");
Reject(409, () => memory.Game.PlayMiniGame(memory.Player, new(1, 1, "choose", attempt.Solutions[0]), now.AddSeconds(4)));
for (var i = 0; i < 2; i++)
    memory.Game.PlayMiniGame(memory.Player, new(1, i + 1, "choose", attempt.Solutions[i]), now.AddSeconds(6 + i));
memory.Game.Control(host, "close", now.AddSeconds(8));
memory.Game.Control(host, "reveal", now.AddSeconds(8));
Check(memory.Game.Scores[identity] == 4, "Two of six correct should award one base point with question and round multipliers.");

var boundaries = Room("sandwich");
var late = Guid.NewGuid();
boundaries.Game.Join(new(late, "Late", Tokens.Hash("late")));
Reject(409, () => boundaries.Game.PlayMiniGame(new(Audience.Player, late), new(1, 0, "start"), now.AddSeconds(1)));
Reject(403, () => boundaries.Game.PlayMiniGame(new(Audience.Screen), new(1, 0, "start"), now));
Reject(409, () => boundaries.Game.PlayMiniGame(boundaries.Player, new(2, 1, "choose", 0), now));
Reject(409, () => boundaries.Game.Vote(boundaries.Player, Guid.NewGuid(), null, now, false));
var spectator = boundaries.Game.View("ABCDEF", new(Audience.Screen), now).MiniGame!;
Check(spectator.Stage == "watch" && spectator.Sequence is null && spectator.Tiles is null && spectator.Correct == 0, "Spectators must not see private attempts.");
boundaries.Game.Control(host, "finish", now.AddSeconds(1));
Check(boundaries.Game.Scores.Count == 0 && boundaries.Game.History.Count == 0, "Finishing the quiz must discard an unrevealed attempt.");

foreach (var id in new[] { "color", "odd", "mole", "sandwich" })
{
    var definition = MiniGames.Definition(id);
    var perfect = MiniGames.Start(id, now);
    for (var i = 0; i < definition.Goal; i++)
        MiniGames.Play(id, perfect, new(1, perfect.Step, "choose", perfect.Solutions[i]), now.AddSeconds(i));
    Check(perfect.Done && perfect.Points == 3, $"Perfect {id} should score three base points.");
    var wrong = MiniGames.Start(id, now);
    for (var i = 0; i < definition.Goal; i++)
        MiniGames.Play(id, wrong, new(1, wrong.Step, "choose", (wrong.Solutions[i] + 1) % (id == "color" ? 4 : id == "sandwich" ? 10 : 9)), now.AddSeconds(i));
    Check(wrong.Done && wrong.Points == 0, $"Wrong {id} should score zero.");
}

var socks = MiniGames.Start("socks", now);
var first = 0;
var different = Array.FindIndex(socks.Board, value => value != socks.Board[first]);
MiniGames.Play("socks", socks, new(1, socks.Step, "choose", first), now);
MiniGames.Play("socks", socks, new(1, socks.Step, "choose", different), now);
Check(MiniGames.View("socks", socks, now.AddMilliseconds(1199), true).Stage == "cover", "Mismatch must stay visible briefly.");
Reject(409, () => MiniGames.Play("socks", socks, new(1, socks.Step, "choose", 1), now.AddMilliseconds(1199)));
Check(MiniGames.View("socks", socks, now.AddMilliseconds(1200), true).Tiles!.All(value => value == -1), "Unmatched cards must hide after cooldown.");

QuizQuestion Styled(string? answer, string? reveal) => new("Q", 30, false, false, ["A", "B"], [], AnswerStyle: answer, RevealStyle: reveal);
Quiz Styles(string? answer, string? reveal, QuizQuestion question) =>
    new("Styles", "party", false, true, false, false, [new("Round", "", 1, [question])], AnswerStyle: answer, RevealStyle: reveal);
var legacy = QuizRules.Validate(Styles(null, null, Styled(null, null)));
Check(legacy.AnswerStyle == "classic" && legacy.RevealStyle == "bars" && legacy.Rounds[0].Questions[0].AnswerStyle is null,
    "Quizzes without styles must keep the classic look and inherit it per question.");
var styled = QuizRules.Validate(Styles("gameshow", "surprise", Styled("wanted", "podium"))).Rounds[0].Questions[0];
Check(styled.AnswerStyle == "wanted" && styled.RevealStyle == "podium", "Question styles must be kept.");
Reject(400, () => QuizRules.Validate(Styles("fireworks", null, Styled(null, null))));
Reject(400, () => QuizRules.Validate(Styles(null, "<script>", Styled(null, null))));
Reject(400, () => QuizRules.Validate(Styles(null, null, Styled("neon", null))));
Check(QuizRules.EffectiveStyle(null, null, QuizRules.AnswerStyles, 3) == "classic", "Missing style must resolve to the default.");
Check(QuizRules.EffectiveStyle("wanted", "bubbles", QuizRules.AnswerStyles, 3) == "wanted", "A question style must override the quiz style.");
for (var number = 0; number < 12; number++)
{
    var surprise = QuizRules.EffectiveStyle(null, "surprise", QuizRules.RevealStyles, number);
    Check(surprise != "bars" && surprise != "surprise" && QuizRules.RevealStyles.Contains(surprise), "Surprise must pick a concrete non-default style.");
    Check(surprise == QuizRules.EffectiveStyle(null, "surprise", QuizRules.RevealStyles, number), "Surprise must be stable for a question.");
}
var mini = QuizRules.Validate(Styles(null, null, new("Mini", 60, false, false, [], [], "minigame", MiniGame: "clock", AnswerStyle: "arcade")))
    .Rounds[0].Questions[0];
Check(mini.AnswerStyle is null, "Mini-games must not carry answer styles.");

Console.WriteLine("Engine checks passed: pause/restart, five-minute cap, exact scoring, replay, privacy, partial awards, pair cooldown and presentation styles.");
