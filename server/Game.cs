using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;

namespace FriendsQuiz;

internal enum Phase { Lobby, QuestionActive, Paused, VotingClosed, ResultsRevealed, RoundIntroduction, QuestionReady, Leaderboard, GameFinished, Highlights, CollectingAnswers, ReviewingAnswers, BonusFinale }
internal enum Audience { Host, Screen, Player }

internal sealed record Member(Guid Id, string Name, string TokenHash, string Avatar = "star", int EligibleFrom = 0, bool Removed = false, bool IsHost = false, string? Team = null);
internal sealed record Viewer(Audience Audience, Guid? PlayerId = null);
internal sealed record Tally(Guid PlayerId, string Name, int Votes, bool Winner);
internal sealed record Standing(Guid PlayerId, string Name, int Score, int Rank, int? PreviousRank = null);
internal sealed record NamedVote(string Player, string Answer);
internal sealed record AnswerRecap(int Number, string Question, int Total, string[] Winners, string Mode,
    Tally[]? Distribution, NamedVote[]? IndividualVotes, string[]? CorrectOrder, int? CorrectCount)
{
    public MiniGameResult? MiniGame { get; init; }
    public BonusAward[]? BonusAwards { get; init; }
}
internal sealed record BonusAward(Guid PlayerId, string Name, int? Points);
internal sealed record BonusFinaleView(string Prompt, int PointsCap, BonusAward[]? Awards);
// VoterId is persisted with the game but never sent to a client; View() turns it into the viewer's own Mine flag.
internal sealed record LonePick(Guid AnswerId, string Answer, string? Player, Guid? VoterId = null, bool Mine = false);
internal sealed record RoundResult(Tally[] Distribution, Standing[] Leaderboard, bool Unanimous, NamedVote[]? IndividualVotes = null,
    string[]? CorrectOrder = null, int? CorrectCount = null, int SpeedBonusCount = 0)
{
    public MiniGameResult? MiniGame { get; init; }
    public LonePick? LonePick { get; init; }
}
internal sealed record PlayerOption(Guid Id, string Name, string Avatar = "star", string? Team = null);
internal sealed record PlayedQuestion(int Number, string Question, int Total, int Highest, int Margin, string[] Winners,
    Dictionary<Guid, int> Points, Dictionary<Guid, int> Nominations, Dictionary<Guid, Guid>? Votes, bool Ranked = false)
{
    public AnswerRecap? Answers { get; init; }
    public bool IsMiniGame { get; init; }
}
internal sealed record Highlight(string Key, string Value, int Count)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? QuestionNumber { get; init; }
}
internal sealed record TeamStanding(string Name, int Score, int Rank);
internal sealed record EveningStats(int Players, int Questions, int Votes, int Points, int Jokers);
internal sealed record PlayerNight(int Rank, int Score, int Voted, int WithGroup);
internal sealed record FragmentPlayback(int Revision, string Target, DateTimeOffset? RequestedUtc);
internal sealed record GameView(
    string Code, string Phase, string? Question, PlayerOption[] Players, int VoteCount,
    bool DoublePoints, bool UnanimityBonus, DateTimeOffset ServerNow, DateTimeOffset? DeadlineUtc,
    long? PausedMilliseconds, Guid? MyPlayerId, Guid? MyVote, RoundResult? Result,
    string Title, string Theme, string? RoundName, string? RoundDescription, int RoundNumber, int RoundCount,
    int QuestionNumber, int QuestionCount, int Multiplier, PlayerOption[] Answers, int EligibleCount, bool MayVote,
    bool Prepared, bool HostVotes, bool Anonymous, int MyPoints, Standing[]? Leaderboard, Highlight[]? Highlights,
    Guid[]? Excluded, bool CanExclude, DateTimeOffset? HighlightsStartedUtc)
{
    public Guid[]? ConnectedPlayers { get; init; }
    // Only for the quizmaster: who still has to answer, never what anyone answered.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public Guid[]? PendingPlayerIds { get; init; }
    public string QuestionMode { get; init; } = "majority";
    public PlayerOption[]? Suggestions { get; init; }
    public int SuggestionCount { get; init; }
    public bool HasSubmitted { get; init; }
    public bool HasRanked { get; init; }
    // Only ever the viewer's own typed answer of a same-answer question.
    public string? MyAnswer { get; init; }
    public bool SpeedBonus { get; init; }
    public QuestionMedia? Media { get; init; }
    public bool MusicFragment { get; init; }
    public FragmentPlayback? FragmentPlayback { get; init; }
    public string[] Teams { get; init; } = [];
    public TeamStanding[]? TeamLeaderboard { get; init; }
    public bool CanUseJoker { get; init; }
    public bool MyJokerPlayed { get; init; }
    public EveningStats? Evening { get; init; }
    public PlayerNight? MyNight { get; init; }
    public string? NextRoundName { get; init; }
    public AnswerRecap[]? AnswerHistory { get; init; }
    public MiniGameView? MiniGame { get; init; }
    public bool MiniGameBriefing { get; init; }
    public string AnswerStyle { get; init; } = "classic";
    public string RevealStyle { get; init; } = "bars";
    public int QuestionSeconds { get; init; }
    public bool SocialMode { get; init; }
    public int SocialLevel { get; init; }
    public bool AnonymousResults { get; init; }
    public bool Mascot { get; init; }
    public bool Reactions { get; init; }
    public bool ComebackSpotlight { get; init; }
    public BonusFinaleView? BonusFinale { get; init; }
    public bool JoiningLocked { get; init; }
    public bool TvPanel { get; init; }
    public Guid[] ReadyPlayers { get; init; } = [];
    public HostQuestion[]? HostOutline { get; init; }
    public ConversationPrompt[]? ConversationPrompts { get; init; }
    public ConversationPrompt? Conversation { get; init; }
    public LobbyMusic? LobbyMusic { get; init; }
    public AnswerRecap? ReviewAnswer { get; init; }
    public int ReviewPage { get; init; }
    public int HighlightIndex { get; init; }
    public string QuizLanguage { get; init; } = "nl";
}

internal sealed class Game(string question, int seconds, bool doublePoints, bool unanimityBonus,
    string hostHash, string screenHash)
{
    public string Question { get; } = question;
    public int Seconds { get; } = seconds;
    public bool DoublePoints { get; } = doublePoints;
    public bool UnanimityBonus { get; } = unanimityBonus;
    public string HostHash { get; set; } = hostHash;
    public string ScreenHash { get; set; } = screenHash;
    public List<string> PairedScreenHashes { get; set; } = [];
    public string? ScoreboardHash { get; set; }
    public DateTimeOffset? ScoreboardExpiresUtc { get; set; }
    public string? PairingHash { get; set; }
    public DateTimeOffset? PairingExpiresUtc { get; set; }
    public Phase Stage { get; set; }
    public DateTimeOffset? DeadlineUtc { get; set; }
    public long? PausedMilliseconds { get; set; }
    public FragmentPlayback? FragmentPlayback { get; set; }
    public List<Member> Players { get; set; } = [];
    public Dictionary<Guid, Guid> Votes { get; set; } = [];
    public Dictionary<Guid, Guid[]> Rankings { get; set; } = [];
    public Dictionary<Guid, string> TypedAnswers { get; set; } = [];
    public HashSet<Guid> FastVotes { get; set; } = [];
    public Dictionary<Guid, int> JokersUsed { get; set; } = [];
    public RoundResult? Result { get; set; }
    public string Owner { get; set; } = "";
    public DateTimeOffset CreatedUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? FinishedUtc { get; set; }
    public DateTimeOffset? HighlightsStartedUtc { get; set; }
    public Quiz? Quiz { get; set; }
    public Guid? QuizId { get; set; }
    public int RoundIndex { get; set; }
    public int QuestionIndex { get; set; }
    public PlayerOption[] Options { get; set; } = [];
    public List<Guid> Eligible { get; set; } = [];
    public HashSet<Guid> Excluded { get; set; } = [];
    public Dictionary<Guid, int> Scores { get; set; } = [];
    public List<PlayedQuestion> History { get; set; } = [];
    public Dictionary<Guid, int> Streaks { get; set; } = [];
    public Dictionary<Guid, int> BestStreaks { get; set; } = [];
    public Dictionary<Guid, int> WorstRanks { get; set; } = [];
    public Dictionary<Guid, int> PreviousRanks { get; set; } = [];
    public Dictionary<Guid, int> GroupVotes { get; set; } = [];
    public Dictionary<Guid, int> WithGroupVotes { get; set; } = [];
    public Dictionary<Guid, int> LoneCalls { get; set; } = [];
    public List<PlayerOption> Suggestions { get; set; } = [];
    public HashSet<Guid> SubmittedAnswers { get; set; } = [];
    public Dictionary<Guid, MiniGameAttempt> MiniAttempts { get; set; } = [];
    public Dictionary<Guid, MiniGameView> MiniFeedback { get; set; } = [];
    public DateTimeOffset? MiniStartedUtc { get; set; }
    public DateTimeOffset? MiniPausedUtc { get; set; }
    public List<Guid> BonusEligible { get; set; } = [];
    public Dictionary<Guid, int> BonusAwards { get; set; } = [];
    public bool BonusStarted { get; set; }
    public bool JoiningLocked { get; set; }
    public bool TvPanel { get; set; }
    public HashSet<Guid> ReadyPlayers { get; set; } = [];
    public string? ConversationId { get; set; }
    public LobbyMusic? LobbyMusic { get; set; }
    public int? ReviewQuestion { get; set; }
    public int ReviewPage { get; set; }
    public int HighlightIndex { get; set; }

    [JsonIgnore] public string Title => Quiz?.Title ?? Question;
    [JsonIgnore] public int TotalQuestions => Quiz?.Rounds.Sum(round => round.Questions.Length) ?? 1;
    [JsonIgnore] public int Number => (Quiz?.Rounds.Take(RoundIndex).Sum(round => round.Questions.Length) ?? 0) + QuestionIndex;
    private QuizRound? CurrentRound => Quiz?.Rounds[RoundIndex];
    private QuizQuestion CurrentQuestion => CurrentRound?.Questions[QuestionIndex] ?? new(Question, Seconds, DoublePoints, UnanimityBonus, [], []);
    private bool EffectiveDouble => CurrentQuestion.DoublePoints || (Quiz?.DoubleFinale == true && Number + 1 == TotalQuestions);
    private IEnumerable<Member> ActivePlayers => Players.Where(player => !player.Removed);
    private ConversationPrompt[] ConversationOptions() => Facilitation.Available(Quiz?.SocialMode == true, Quiz?.SocialLevel ?? 1);

    public Viewer Authorize(string token)
    {
        var hash = Tokens.Hash(token);
        if (Tokens.Equal(hash, HostHash)) return new(Audience.Host, ActivePlayers.FirstOrDefault(player => player.IsHost)?.Id);
        if (Tokens.Equal(hash, ScreenHash) || PairedScreenHashes.Any(screen => Tokens.Equal(hash, screen))) return new(Audience.Screen);
        var member = Players.Find(player => !player.IsHost && Tokens.Equal(hash, player.TokenHash));
        if (member?.Removed == true) throw new GameError(403, "Je bent uit de kamer verwijderd.");
        return member is null
            ? throw new GameError(401, "Ongeldige sessiesleutel.")
            : new(Audience.Player, member.Id);
    }

    public void BeginPairing(string code, DateTimeOffset expiresUtc)
    {
        PairingHash = Tokens.Hash(code);
        PairingExpiresUtc = expiresUtc;
    }

    public void PairScreen(string? code, string token, DateTimeOffset now)
    {
        if (code?.Length != 8 || PairingHash is null || PairingExpiresUtc is not { } expires || expires <= now ||
            !Tokens.Equal(PairingHash, Tokens.Hash(code.ToUpperInvariant())))
            throw new GameError(400, "De tv-code is onjuist, verlopen of al gebruikt.");
        PairingHash = null;
        PairingExpiresUtc = null;
        ApproveScreen(Tokens.Hash(token));
    }

    public void ApproveScreen(string hash)
    {
        if (PairedScreenHashes.Contains(hash)) return;
        if (PairedScreenHashes.Count >= 8) PairedScreenHashes.RemoveAt(0);
        PairedScreenHashes.Add(hash);
    }

    // Answers are clocked on arrival (before the room queue) and stay valid this long after the deadline.
    public static readonly TimeSpan AnswerGrace = TimeSpan.FromSeconds(1);

    private Phase CurrentPhase(DateTimeOffset now) =>
        CurrentQuestion.Mode == "minigame" && Stage is (Phase.QuestionActive or Phase.Paused) &&
            MiniStartedUtc is { } started && now >= started.AddMinutes(5) ? Phase.VotingClosed :
        Stage == Phase.QuestionActive && DeadlineUtc <= now ? Phase.VotingClosed :
        Stage == Phase.CollectingAnswers && DeadlineUtc <= now ? Phase.ReviewingAnswers : Stage;

    public GameView View(string code, Viewer viewer, DateTimeOffset now)
    {
        var phase = CurrentPhase(now);
        var questionVisible = viewer.Audience == Audience.Host || phase is Phase.QuestionActive or Phase.Paused or Phase.VotingClosed or Phase.ResultsRevealed or Phase.CollectingAnswers or Phase.ReviewingAnswers;
        var eligible = Quiz is null ? ActivePlayers.Count() : Eligible.Count;
        var mayVote = viewer.PlayerId is { } playerId && CanVote(playerId);
        var final = phase is Phase.GameFinished or Phase.Highlights;
        return new(code, phase.ToString(), questionVisible && (Quiz is null || phase != Phase.Lobby || viewer.Audience == Audience.Host) ? CurrentQuestion.Text : null,
            ActivePlayers.Select(Option).ToArray(), phase == Phase.ResultsRevealed
                ? History.LastOrDefault()?.Total ?? Votes.Count : CurrentQuestion.Mode == "minigame"
                    ? MiniAttempts.Values.Count(attempt => attempt.Done) : Votes.Count + Rankings.Count + TypedAnswers.Count,
            EffectiveDouble, CurrentQuestion.UnanimityBonus, now, phase is Phase.QuestionActive or Phase.CollectingAnswers ? DeadlineUtc :
                phase == Phase.Paused && CurrentQuestion.Mode == "minigame" ? MiniStartedUtc?.AddMinutes(5) : null,
            PausedMilliseconds, viewer.PlayerId, viewer.PlayerId is { } id && Votes.TryGetValue(id, out var vote) ? vote : null,
            phase == Phase.ResultsRevealed ? ForViewer(Result, viewer.PlayerId) : null, Title, Quiz?.Theme ?? "party", CurrentRound?.Name, CurrentRound?.Description,
            RoundIndex + 1, Quiz?.Rounds.Length ?? 1, Number + 1, TotalQuestions, CurrentRound?.Multiplier ?? 1,
            phase is Phase.QuestionActive or Phase.Paused or Phase.VotingClosed or Phase.ResultsRevealed
                ? (Quiz is null && Options.Length == 0 ? ActivePlayers.Select(Option).ToArray() : Options) : [],
            eligible, mayVote, Quiz is not null, Quiz?.HostVotes ?? false, Quiz?.Anonymous ?? true,
            phase == Phase.ResultsRevealed && viewer.PlayerId is { } currentPlayer
                ? History.LastOrDefault()?.Points.GetValueOrDefault(currentPlayer) ?? 0 : 0,
            phase == Phase.Leaderboard || final ? Leaderboard() : null,
            final ? Recap() : null,
            viewer.Audience == Audience.Host ? Excluded.ToArray() : null,
            Quiz is not null && CurrentQuestion.Mode == "majority" && CurrentQuestion.Answers.Length == 0 && (phase is Phase.RoundIntroduction or Phase.QuestionReady),
            phase == Phase.Highlights ? HighlightsStartedUtc : null)
        {
            QuestionMode = CurrentQuestion.Mode,
            QuizLanguage = Quiz?.Language ?? "nl",
            AnswerStyle = QuizRules.EffectiveStyle(CurrentQuestion.AnswerStyle, Quiz?.AnswerStyle, QuizRules.AnswerStyles, Number),
            RevealStyle = QuizRules.EffectiveStyle(CurrentQuestion.RevealStyle, Quiz?.RevealStyle, QuizRules.RevealStyles, Number),
            Suggestions = viewer.Audience == Audience.Host && phase == Phase.ReviewingAnswers ? [.. Suggestions] : null,
            SuggestionCount = SubmittedAnswers.Count,
            HasSubmitted = viewer.PlayerId is { } submittingPlayer && SubmittedAnswers.Contains(submittingPlayer),
            HasRanked = viewer.PlayerId is { } rankingPlayer && Rankings.ContainsKey(rankingPlayer),
            MyAnswer = viewer.PlayerId is { } typingPlayer && TypedAnswers.TryGetValue(typingPlayer, out var typed) ? typed : null,
            SpeedBonus = CurrentQuestion.SpeedBonus,
            QuestionSeconds = CurrentQuestion.Seconds,
            SocialMode = Quiz?.SocialMode ?? false,
            SocialLevel = Quiz is { SocialMode: true } ? Quiz.SocialLevel : 0,
            LobbyMusic = viewer.Audience is Audience.Host or Audience.Screen
                ? LobbyMusic ?? Quiz?.LobbyMusic ?? new("default") : null,
            AnonymousResults = Quiz?.Anonymous != false || CurrentQuestion.AnonymousResults,
            Mascot = Quiz?.Mascot ?? false,
            Reactions = (Quiz?.Reactions ?? false) && Site.Current.ReactionsOn,
            ComebackSpotlight = Quiz?.ComebackSpotlight ?? false,
            JoiningLocked = JoiningLocked,
            PendingPlayerIds = viewer.Audience == Audience.Host ? PendingPlayers(phase) : null,
            TvPanel = TvPanel && viewer.Audience is Audience.Host or Audience.Screen,
            ReadyPlayers = phase == Phase.Lobby ? ActivePlayers.Where(player => ReadyPlayers.Contains(player.Id)).Select(player => player.Id).ToArray() : [],
            HostOutline = viewer.Audience == Audience.Host && Quiz is { } outlineQuiz
                ? outlineQuiz.Rounds.SelectMany((round, roundIndex) => round.Questions.Select(item => (round, roundIndex, item)))
                    .Select((entry, index) => new HostQuestion(index + 1, entry.roundIndex + 1, entry.round.Name,
                        entry.item.Text, entry.item.Mode, entry.item.Seconds, entry.item.MiniGame, entry.item.Media?.Kind)).ToArray() : null,
            ConversationPrompts = viewer.Audience == Audience.Host ? ConversationOptions() : null,
            Conversation = Facilitation.BetweenQuestions(phase)
                ? ConversationOptions().FirstOrDefault(prompt => prompt.Id == ConversationId) : null,
            BonusFinale = Quiz?.BonusFinale is { } finale &&
                (viewer.Audience == Audience.Host || phase == Phase.BonusFinale || (final && BonusStarted))
                ? new(finale.Prompt, finale.PointsCap,
                    BonusStarted && (viewer.Audience == Audience.Host || final) ? BonusAwardList() : null) : null,
            MusicFragment = CurrentQuestion.Media?.FragmentStartSeconds is not null &&
                phase is (Phase.QuestionActive or Phase.Paused or Phase.VotingClosed or Phase.ResultsRevealed or
                    Phase.CollectingAnswers or Phase.ReviewingAnswers),
            FragmentPlayback = viewer.Audience is Audience.Host or Audience.Screen ? FragmentPlayback : null,
            Media = questionVisible && phase is (Phase.QuestionActive or Phase.Paused or Phase.VotingClosed or
                Phase.ResultsRevealed or Phase.CollectingAnswers or Phase.ReviewingAnswers) &&
                (CurrentQuestion.Media?.FragmentStartSeconds is null || viewer.Audience is Audience.Host or Audience.Screen)
                ? CurrentQuestion.Media : null,
            Teams = Quiz?.Teams ?? [],
            TeamLeaderboard = phase is Phase.ResultsRevealed or Phase.Leaderboard || final ? TeamLeaderboard() : null,
            CanUseJoker = Quiz?.Jokers == true && mayVote && viewer.PlayerId is { } jokerId && !JokersUsed.ContainsKey(jokerId),
            MyJokerPlayed = viewer.PlayerId is { } ownId && JokersUsed.GetValueOrDefault(ownId, -1) == Number,
            Evening = final ? EveningOverview() : null,
            MyNight = final && viewer.PlayerId is { } nightPlayer ? Night(nightPlayer) : null,
            NextRoundName = Quiz is not null && phase == Phase.Leaderboard && CurrentRound is { } thisRound &&
                QuestionIndex == thisRound.Questions.Length - 1 && RoundIndex + 1 < Quiz.Rounds.Length ? Quiz.Rounds[RoundIndex + 1].Name : null,
            AnswerHistory = viewer.Audience == Audience.Host || final ? AnswerHistory() : null,
            ReviewAnswer = viewer.Audience is Audience.Host or Audience.Screen && ReviewQuestion is { } review
                ? AnswerHistory().FirstOrDefault(answer => answer.Number == review && answer.Mode != "bonusFinale") is { } selected
                    ? selected with { IndividualVotes = null } : null : null,
            ReviewPage = ReviewPage,
            HighlightIndex = HighlightIndex,
            MiniGameBriefing = CurrentQuestion.Mode == "minigame" && phase == Phase.Paused && MiniStartedUtc is null,
            MiniGame = phase == Phase.ResultsRevealed && viewer.PlayerId is { } feedbackPlayer &&
                MiniFeedback.TryGetValue(feedbackPlayer, out var feedback) ? MiniGames.WithTranslations(feedback) :
                CurrentQuestion.Mode == "minigame" && questionVisible ? MiniGames.View(CurrentQuestion.MiniGame!,
                viewer.PlayerId is { } miniPlayer ? MiniAttempts.GetValueOrDefault(miniPlayer) : null,
                MiniPausedUtc ?? now, viewer.PlayerId is { } participant && mayVote &&
                    ActivePlayers.Any(player => player.Id == participant), phase == Phase.ResultsRevealed,
                    CurrentQuestion.MiniGameDifficulty) : null,
        };
    }

    public void Join(Member member)
    {
        if (JoiningLocked && !member.IsHost)
            throw new GameError(409, "De quizmaster heeft nieuwe deelnemers tijdelijk geblokkeerd. Vraag om de kamer te openen.");
        if (Stage is Phase.GameFinished or Phase.Highlights or Phase.BonusFinale)
            throw new GameError(409, "Deze quiz is afgelopen.");
        if (Quiz is null && Stage != Phase.Lobby)
            throw new GameError(409, "Net te laat voor deze vraag. Vanaf de volgende doe je mee!");
        if (Players.Count >= Site.Current.MaxPlayers) throw new GameError(409, "Deze kamer is vol.");
        RequireUniqueName(member.Name, joining: true);
        var eligibleFrom = Stage is Phase.Lobby or Phase.RoundIntroduction or Phase.QuestionReady ? Number : Number + 1;
        var team = Quiz?.Teams?.MinBy(name => ActivePlayers.Count(player => player.Team == name));
        Players.Add(member with { EligibleFrom = eligibleFrom, Team = team });
    }

    public void ChooseTeam(Viewer viewer, string? team)
    {
        if (viewer.PlayerId is not { } id) throw new GameError(403, "Alleen spelers kunnen een team kiezen.");
        if (Stage != Phase.Lobby) throw new GameError(409, "Teams staan vast zodra de quiz begint.");
        if (team is null || Quiz?.Teams?.Contains(team, StringComparer.Ordinal) != true)
            throw new GameError(400, "Kies een bestaand team.");
        var index = Players.FindIndex(player => player.Id == id && !player.Removed);
        if (index < 0) throw new GameError(403, "Alleen spelers kunnen een team kiezen.");
        Players[index] = Players[index] with { Team = team };
    }

    public void SetReady(Viewer viewer, bool ready)
    {
        if (viewer.PlayerId is not { } id || !ActivePlayers.Any(player => player.Id == id))
            throw new GameError(403, "Alleen spelers kunnen aangeven dat ze klaar zijn.");
        if (Stage != Phase.Lobby) throw new GameError(409, "Je kunt alleen in de lobby aangeven dat je klaar bent.");
        if (ready) ReadyPlayers.Add(id);
        else ReadyPlayers.Remove(id);
    }

    private void RenamePlayer(Guid? target, string? name)
    {
        var index = Players.FindIndex(player => player.Id == target && !player.Removed);
        if (index < 0) throw new GameError(400, "Kies een geldige speler.");
        var player = Players[index];
        var corrected = QuizRules.PlayerName(name);
        RequireUniqueName(corrected, player.Id);
        Players[index] = player with { Name = corrected };
        var option = Array.FindIndex(Options, answer => answer.Id == player.Id);
        if (option >= 0) Options[option] = Options[option] with { Name = corrected };
    }

    private void RequireUniqueName(string name, Guid? except = null, bool joining = false)
    {
        if (ActivePlayers.Any(player => player.Id != except && string.Equals(player.Name, name, StringComparison.OrdinalIgnoreCase)))
            throw new GameError(409, joining
                ? "Die naam is al bezet. Ben jij dit al? Open de link in dezelfde browser als eerst, of kies een bijnaam (bijvoorbeeld Anna2)."
                : "Die naam is al bezet. Kies een bijnaam.");
    }

    public void Vote(Viewer viewer, Guid? answerId, Guid[]? order, DateTimeOffset now, bool joker, string? text = null)
    {
        if (CurrentQuestion.Mode == "minigame") throw new GameError(409, "Speel deze minigame met de spelknoppen.");
        if (viewer.PlayerId is not { } playerId) throw new GameError(403, "Alleen spelers kunnen stemmen.");
        if (CurrentPhase(now - AnswerGrace) != Phase.QuestionActive) throw new GameError(409, "Stemmen is niet meer mogelijk.");
        if (!CanVote(playerId)) throw new GameError(409, "Je kunt vanaf de volgende vraag stemmen.");
        // A player may change their answer while voting is open; a joker played on this question stays played.
        if (joker && (Quiz?.Jokers != true || (JokersUsed.TryGetValue(playerId, out var used) && used != Number)))
            throw new GameError(409, "Je joker is niet beschikbaar.");
        if (CurrentQuestion.Mode == "herd")
        {
            if (answerId is not null || order is not null) throw new GameError(400, "Gebruik een antwoord van 1 tot 50 tekens.");
            TypedAnswers[playerId] = QuizRules.Text(text, 50, "Gebruik een antwoord van 1 tot 50 tekens.");
            if (joker) JokersUsed[playerId] = Number;
            return;
        }
        if (text is not null) throw new GameError(400, "Kies een geldig antwoord.");
        if (CurrentQuestion.Mode == "ranking")
        {
            if (answerId is not null || order is null || order.Length != Options.Length ||
                order.Distinct().Count() != order.Length || order.Any(id => !Options.Any(option => option.Id == id)))
                throw new GameError(400, "Zet elk antwoord precies één keer in de volgorde.");
            Rankings[playerId] = order;
            if (joker) JokersUsed[playerId] = Number;
            return;
        }
        if (order is not null || answerId is not { } answer ||
            !(Options.Length == 0 && Quiz is null ? ActivePlayers.Any(player => player.Id == answer)
                : Options.Any(option => option.Id == answer)))
            throw new GameError(400, "Kies een geldig antwoord.");
        Votes[playerId] = answer;
        if (joker) JokersUsed[playerId] = Number;
        // The speed bonus follows the final answer.
        if (CurrentQuestion.SpeedBonus && DeadlineUtc - now >= TimeSpan.FromSeconds(CurrentQuestion.Seconds / 2.0))
            FastVotes.Add(playerId);
        else FastVotes.Remove(playerId);
    }

    public bool PlayMiniGame(Viewer viewer, MiniGameRequest request, DateTimeOffset now)
    {
        if (viewer.PlayerId is not { } id) throw new GameError(403, "Alleen spelers kunnen deze minigame spelen.");
        if (CurrentQuestion.Mode != "minigame" || request.QuestionNumber != Number + 1 ||
            CurrentPhase(now - AnswerGrace) != Phase.QuestionActive)
            throw new GameError(409, "Deze minigame is niet actief.");
        if (!CanVote(id) || !ActivePlayers.Any(player => player.Id == id))
            throw new GameError(409, "Je kunt vanaf de volgende vraag meedoen.");
        if (request.Action == "start")
        {
            if (request.Step != 0 || request.Choice is not null || request.Order is not null)
                throw new GameError(400, "Gebruik een geldige startactie.");
            if (MiniAttempts.ContainsKey(id)) throw new GameError(409, "Deze minigame is al gestart. Vernieuw de kamer.");
            if (request.Joker && (Quiz?.Jokers != true || JokersUsed.ContainsKey(id)))
                throw new GameError(409, "Je joker is niet beschikbaar.");
            MiniAttempts.Add(id, MiniGames.Start(CurrentQuestion.MiniGame!, now, CurrentQuestion.MiniGameDifficulty));
            if (request.Joker) JokersUsed.Add(id, Number);
            return false;
        }
        if (!MiniAttempts.TryGetValue(id, out var attempt)) throw new GameError(409, "Start eerst de minigame.");
        MiniGames.Play(CurrentQuestion.MiniGame!, attempt, request, now);
        return attempt.Done;
    }

    public void Suggest(Viewer viewer, string? text, DateTimeOffset now)
    {
        if (viewer.PlayerId is not { } playerId) throw new GameError(403, "Alleen spelers kunnen antwoorden insturen.");
        if (CurrentPhase(now - AnswerGrace) != Phase.CollectingAnswers) throw new GameError(409, "Antwoorden insturen is gesloten.");
        if (!CanVote(playerId)) throw new GameError(409, "Je kunt vanaf de volgende vraag meedoen.");
        if (SubmittedAnswers.Contains(playerId)) throw new GameError(409, "Je hebt al een antwoord ingestuurd.");
        var answer = QuizRules.Text(text, 50, "Gebruik een antwoord van 1 tot 50 tekens.");
        SubmittedAnswers.Add(playerId);
        if (!Suggestions.Any(option => string.Equals(option.Name, answer, StringComparison.OrdinalIgnoreCase)))
            Suggestions.Add(new(Guid.NewGuid(), answer, ""));
    }

    public void Control(Viewer viewer, string? action, DateTimeOffset now, Guid? target = null, string? name = null, int? questionNumber = null)
    {
        if (viewer.Audience != Audience.Host) throw new GameError(403, "Alleen de quizmaster kan dit doen.");
        var phase = CurrentPhase(now);
        switch (action)
        {
            case "playFragment" when CurrentQuestion.Media?.FragmentStartSeconds is not null &&
                phase is Phase.Paused or Phase.QuestionActive or Phase.CollectingAnswers or Phase.ResultsRevealed:
                if (questionNumber != Number + 1) throw new GameError(409, "De vraag is veranderd. Open de huidige vraag opnieuw.");
                if (name is not ("screen" or "host")) throw new GameError(400, "Kies de tv of dit apparaat voor het muziekfragment.");
                FragmentPlayback = new((FragmentPlayback?.Revision ?? 0) + 1, name, now);
                break;
            case "stopFragment" when CurrentQuestion.Media?.FragmentStartSeconds is not null:
                if (questionNumber != Number + 1) throw new GameError(409, "De vraag is veranderd. Open de huidige vraag opnieuw.");
                StopFragment();
                break;
            case "showAnswerReview" when phase is Phase.ResultsRevealed or Phase.Leaderboard or Phase.GameFinished or Phase.Highlights:
                if (!int.TryParse(name, out var reviewNumber) || !History.Any(question => question.Number + 1 == reviewNumber))
                    throw new GameError(400, "Kies een onthulde vraag.");
                ReviewQuestion = reviewNumber;
                ReviewPage = 0;
                ConversationId = null;
                break;
            case "reviewNextPage" when ReviewQuestion is { } pagingQuestion && phase is Phase.ResultsRevealed or Phase.Leaderboard or Phase.GameFinished or Phase.Highlights:
                var answerCount = History.First(question => question.Number + 1 == pagingQuestion).Answers?.Distribution?.Length ?? 0;
                if ((ReviewPage + 1) * 4 >= answerCount) throw new GameError(409, "Deze actie is nu niet mogelijk.");
                ReviewPage++;
                break;
            case "reviewPreviousPage" when ReviewQuestion is not null && ReviewPage > 0 && phase is Phase.ResultsRevealed or Phase.Leaderboard or Phase.GameFinished or Phase.Highlights:
                ReviewPage--;
                break;
            case "closeAnswerReview" when ReviewQuestion is not null && phase is Phase.ResultsRevealed or Phase.Leaderboard or Phase.GameFinished or Phase.Highlights:
                ReviewQuestion = null;
                ReviewPage = 0;
                break;
            case "musicDefault":
                LobbyMusic = new("default");
                break;
            case "musicOff":
                LobbyMusic = new("off");
                break;
            case "musicCustom":
                LobbyMusic = QuizRules.ValidateLobbyMusic(new("custom", name));
                break;
            case "musicSpotify":
                LobbyMusic = QuizRules.ValidateLobbyMusic(new("spotify", name));
                break;
            case "lockJoining" when phase is not (Phase.GameFinished or Phase.Highlights or Phase.BonusFinale):
                JoiningLocked = true;
                break;
            case "unlockJoining" when phase is not (Phase.GameFinished or Phase.Highlights or Phase.BonusFinale):
                JoiningLocked = false;
                break;
            case "showTvPanel":
                TvPanel = true;
                break;
            case "hideTvPanel":
                TvPanel = false;
                break;
            case "conversation" when Facilitation.BetweenQuestions(phase):
                if (!ConversationOptions().Any(prompt => prompt.Id == name))
                    throw new GameError(400, "Kies een bestaande gespreksstarter.");
                ConversationId = name;
                break;
            case "clearConversation" when Facilitation.BetweenQuestions(phase):
                ConversationId = null;
                break;
            case "start" when phase == Phase.Lobby:
                RequirePlayers();
                if (Quiz is null) OpenQuestion(now);
                else Stage = Phase.RoundIntroduction;
                break;
            case "open" when phase is Phase.RoundIntroduction or Phase.QuestionReady:
                OpenQuestion(now);
                break;
            case "review" when phase == Phase.CollectingAnswers:
                DeadlineUtc = null;
                Stage = Phase.ReviewingAnswers;
                break;
            case "removeSuggestion" when phase == Phase.ReviewingAnswers:
                if (target is not { } suggestion || Suggestions.RemoveAll(option => option.Id == suggestion) != 1)
                    throw new GameError(400, "Kies een geldig antwoord.");
                DeadlineUtc = null;
                Stage = Phase.ReviewingAnswers;
                break;
            case "addSuggestion" when phase == Phase.ReviewingAnswers:
                var suggestionText = QuizRules.Text(name, 50, "Gebruik een antwoord van 1 tot 50 tekens.");
                if (Suggestions.Count >= 50 || Suggestions.Any(option => string.Equals(option.Name, suggestionText, StringComparison.OrdinalIgnoreCase)))
                    throw new GameError(400, "Gebruik een uniek antwoord; maximaal 50 antwoorden zijn toegestaan.");
                Suggestions.Add(new(Guid.NewGuid(), suggestionText, ""));
                DeadlineUtc = null;
                Stage = Phase.ReviewingAnswers;
                break;
            case "editSuggestion" when phase == Phase.ReviewingAnswers:
                var suggestionIndex = Suggestions.FindIndex(option => option.Id == target);
                if (suggestionIndex < 0) throw new GameError(400, "Kies een geldig antwoord.");
                var editedText = QuizRules.Text(name, 50, "Gebruik een antwoord van 1 tot 50 tekens.");
                if (Suggestions.Any(option => option.Id != target && string.Equals(option.Name, editedText, StringComparison.OrdinalIgnoreCase)))
                    throw new GameError(400, "Gebruik een uniek antwoord; maximaal 50 antwoorden zijn toegestaan.");
                Suggestions[suggestionIndex] = Suggestions[suggestionIndex] with { Name = editedText };
                DeadlineUtc = null;
                Stage = Phase.ReviewingAnswers;
                break;
            case "open" when phase == Phase.ReviewingAnswers:
                if (Suggestions.Count < 2) throw new GameError(409, "Er zijn minstens twee antwoorden nodig.");
                Options = [.. Suggestions];
                Suggestions.Clear();
                SubmittedAnswers.Clear();
                DeadlineUtc = now.AddSeconds(CurrentQuestion.Seconds);
                Stage = Phase.QuestionActive;
                break;
            case "joinHost" when phase == Phase.Lobby && Quiz?.HostVotes == true && !ActivePlayers.Any(player => player.IsHost):
                Join(new(Guid.NewGuid(), QuizRules.PlayerName(name), "", "crown", IsHost: true));
                break;
            case "rename" when phase is not (Phase.ResultsRevealed or Phase.GameFinished or Phase.Highlights or Phase.BonusFinale):
                RenamePlayer(target, name);
                break;
            case "exclude" when (phase is Phase.RoundIntroduction or Phase.QuestionReady) &&
                CurrentQuestion.Mode == "majority" && CurrentQuestion.Answers.Length == 0:
                if (target is not { } answer || !ActivePlayers.Any(player => player.Id == answer))
                    throw new GameError(400, "Kies een geldige speler.");
                if (!Excluded.Add(answer)) Excluded.Remove(answer);
                break;
            case "remove" when phase is Phase.Lobby or Phase.RoundIntroduction or Phase.QuestionReady or Phase.Leaderboard || (phase == Phase.QuestionActive && Quiz is not null):
                var index = Players.FindIndex(player => player.Id == target && !player.Removed);
                if (index < 0) throw new GameError(400, "Kies een geldige speler.");
                if (phase == Phase.Lobby) Players.RemoveAt(index);
                else Players[index] = Players[index] with { Removed = true };
                break;
            case "pause" when phase == Phase.QuestionActive:
                if (CurrentQuestion.Mode == "minigame") MiniPausedUtc = now;
                PausedMilliseconds = (long)Math.Ceiling((DeadlineUtc!.Value - now).TotalMilliseconds);
                DeadlineUtc = null;
                Stage = Phase.Paused;
                break;
            case "resume" when phase == Phase.Paused:
                DeadlineUtc = now.AddMilliseconds(PausedMilliseconds!.Value);
                if (CurrentQuestion.Mode == "minigame" && MiniStartedUtc is null)
                    MiniStartedUtc = now;
                if (MiniPausedUtc is { } paused)
                {
                    foreach (var attempt in MiniAttempts.Values)
                    {
                        attempt.StartedUtc += now - paused;
                        if (attempt.CoverUtc is { } cover) attempt.CoverUtc = cover + (now - paused);
                    }
                    if (MiniStartedUtc is { } miniStart && DeadlineUtc > miniStart.AddMinutes(5))
                        DeadlineUtc = miniStart.AddMinutes(5);
                    MiniPausedUtc = null;
                }
                PausedMilliseconds = null;
                Stage = CurrentQuestion.Mode == "open" && Options.Length == 0
                    ? Phase.CollectingAnswers : Phase.QuestionActive;
                break;
            case "close" when phase is (Phase.QuestionActive or Phase.Paused or Phase.VotingClosed) &&
                !(phase == Phase.Paused && CurrentQuestion.Mode == "open" && Options.Length == 0):
                DeadlineUtc = null;
                PausedMilliseconds = null;
                Stage = Phase.VotingClosed;
                break;
            case "reveal" when phase == Phase.VotingClosed:
                Result = Score();
                if (CurrentQuestion.Mode == "minigame" && CurrentQuestion.MiniGame is "price" or "blitz")
                    MiniFeedback = MiniAttempts.ToDictionary(entry => entry.Key,
                        entry => MiniGames.View(CurrentQuestion.MiniGame, entry.Value, now, true, true));
                MiniAttempts.Clear();
                MiniPausedUtc = null;
                if (Quiz?.Anonymous != false)
                {
                    Votes.Clear();
                    TypedAnswers.Clear();
                }
                Rankings.Clear();
                FastVotes.Clear();
                DeadlineUtc = null;
                Stage = Phase.ResultsRevealed;
                if (Quiz is null) FinishedUtc = now;
                break;
            case "leaderboard" when phase == Phase.ResultsRevealed && Quiz is not null:
                Stage = Phase.Leaderboard;
                break;
            case "next" when (phase is Phase.ResultsRevealed or Phase.Leaderboard) && Quiz is not null && Number + 1 < TotalQuestions:
                var startsRound = QuestionIndex + 1 == CurrentRound!.Questions.Length;
                if (startsRound) { RoundIndex++; QuestionIndex = 0; }
                else QuestionIndex++;
                Stage = startsRound ? Phase.RoundIntroduction : Phase.QuestionReady;
                ClearQuestion();
                break;
            case "bonusFinale" when Quiz?.BonusFinale is not null && !BonusStarted &&
                Number + 1 == TotalQuestions && phase is (Phase.ResultsRevealed or Phase.Leaderboard):
                BonusEligible = ActivePlayers.Where(player => Eligible.Contains(player.Id)).Select(player => player.Id).ToList();
                if (BonusEligible.Count == 0) throw new GameError(409, "Er zijn geen spelers voor de bonusfinale.");
                BonusStarted = true;
                Stage = Phase.BonusFinale;
                break;
            case "finish" when Quiz is not null && phase is not (Phase.GameFinished or Phase.Highlights):
                if (phase == Phase.BonusFinale && BonusEligible.Any(id => !BonusAwards.ContainsKey(id)))
                    throw new GameError(409, "Bevestig voor iedere speler de bonuspunten, ook nul punten.");
                MiniAttempts.Clear();
                MiniFeedback.Clear();
                MiniPausedUtc = null;
                FinishedUtc = now;
                DeadlineUtc = null;
                PausedMilliseconds = null;
                Votes.Clear();
                TypedAnswers.Clear();
                Rankings.Clear();
                FastVotes.Clear();
                Suggestions.Clear();
                SubmittedAnswers.Clear();
                Stage = Phase.GameFinished;
                break;
            case "highlights" when phase == Phase.GameFinished:
                Stage = Phase.Highlights;
                HighlightsStartedUtc = now;
                HighlightIndex = 0;
                break;
            case "nextHighlight" when phase == Phase.Highlights:
                HighlightIndex = Math.Min(HighlightIndex + 1, Math.Max(0, Recap().Length - 1));
                break;
            case "previousHighlight" when phase == Phase.Highlights && HighlightIndex > 0:
                HighlightIndex--;
                break;
            case "podium" when phase == Phase.Highlights:
                Stage = Phase.GameFinished;
                break;
            default:
                throw new GameError(409, "Deze actie is nu niet mogelijk.");
        }
        if (action is "pause" or "close" or "review" or "reveal" or "leaderboard" or "next" or "finish" or "bonusFinale")
            StopFragment();
        // Who cast a lone vote only matters for their own "this was you" flag during this reveal, so it is dropped after it.
        if (Stage != Phase.ResultsRevealed && Result?.LonePick is { VoterId: not null } lone)
            Result = Result with { LonePick = lone with { VoterId = null } };
        if (Stage != phase || action == "conversation") { ReviewQuestion = null; ReviewPage = 0; }
        if (!Facilitation.BetweenQuestions(Stage)) ConversationId = null;
    }

    public void AwardBonus(Viewer viewer, Guid? playerId, int? points)
    {
        if (viewer.Audience != Audience.Host) throw new GameError(403, "Alleen de quizmaster kan dit doen.");
        if (Stage != Phase.BonusFinale || !BonusStarted || Quiz?.BonusFinale is not { } finale)
            throw new GameError(409, "De bonusfinale is niet actief.");
        if (playerId is not { } id || !BonusEligible.Contains(id))
            throw new GameError(400, "Kies een speler die meedoet aan de bonusfinale.");
        if (points is null || points < 0 || points > finale.PointsCap)
            throw new GameError(400, "Kies een geldig aantal bonuspunten.");
        if (!BonusAwards.TryAdd(id, points.Value))
            throw new GameError(409, "De bonuspunten voor deze speler zijn al bevestigd.");
        Scores[id] = Scores.GetValueOrDefault(id) + points.Value;
    }

    private BonusAward[] BonusAwardList() => BonusEligible.Select(id =>
        new BonusAward(id, Players.First(player => player.Id == id).Name,
            BonusAwards.TryGetValue(id, out var points) ? points : null)).ToArray();

    private RoundResult Score()
    {
        // The standings before this question, so the leaderboard can show who moved. Nothing to compare against after the first question.
        PreviousRanks = History.Count > 0 ? Leaderboard().ToDictionary(entry => entry.PlayerId, entry => entry.Rank) : [];
        if (CurrentQuestion.Mode == "minigame") return ScoreMiniGame();
        var ranked = CurrentQuestion.Mode == "ranking";
        var herd = CurrentQuestion.Mode == "herd";
        var answers = CurrentQuestion.Answers;
        // A same-answer question is scored like a vote over the groups of equal typed answers.
        var groups = herd ? HerdAnswers.Group(TypedAnswers, Quiz?.Language) : null;
        var votes = groups?.Votes ?? Votes;
        var counts = votes.Values.CountBy(id => id).ToDictionary();
        var highest = counts.Count == 0 ? 0 : counts.Values.Max();
        var options = groups?.Options ?? (Options.Length == 0 && Quiz is null ? ActivePlayers.Select(Option).ToArray() : Options);
        var names = options.ToDictionary(option => option.Id, option => option.Name);
        Tally[] distribution = ranked ? [] : options.Select(player =>
        {
            var count = counts.GetValueOrDefault(player.Id);
            var winner = CurrentQuestion.Mode == "trivia"
                ? string.Equals(player.Name, CurrentQuestion.CorrectAnswer, StringComparison.OrdinalIgnoreCase)
                : count > 0 && count == highest && (!herd || highest > 1);
            return new Tally(player.Id, player.Name, count, winner);
        }).OrderByDescending(entry => entry.Votes).ToArray();
        var winners = distribution.Where(entry => entry.Winner).Select(entry => entry.PlayerId).ToHashSet();
        var lonePick = FindLonePick(distribution, highest);
        var unanimous = !ranked && CurrentQuestion.UnanimityBonus && highest > 0 &&
            highest == (Quiz is null ? Players.Count : Eligible.Count) && winners.Any(id => counts.GetValueOrDefault(id) == highest);
        var multiplier = (EffectiveDouble ? 2 : 1) * (CurrentRound?.Multiplier ?? 1);
        var awarded = new Dictionary<Guid, int>();
        var speedBonusCount = 0;
        foreach (var player in Players)
        {
            var correct = ranked
                ? Rankings.TryGetValue(player.Id, out var order) && order.Select(id => names[id]).SequenceEqual(answers)
                : votes.TryGetValue(player.Id, out var answer) && winners.Contains(answer);
            var streak = correct ? Streaks.GetValueOrDefault(player.Id) + 1 : 0;
            Streaks[player.Id] = streak;
            BestStreaks[player.Id] = Math.Max(streak, BestStreaks.GetValueOrDefault(player.Id));
            if (CurrentQuestion.Mode is "majority" or "poll" or "herd" && votes.ContainsKey(player.Id))
            {
                GroupVotes[player.Id] = GroupVotes.GetValueOrDefault(player.Id) + 1;
                if (correct) WithGroupVotes[player.Id] = WithGroupVotes.GetValueOrDefault(player.Id) + 1;
            }
            if (!correct) continue;
            var fast = FastVotes.Contains(player.Id);
            if (fast) speedBonusCount++;
            var points = (1 + (unanimous ? 1 : 0) + (fast ? 1 : 0)) * multiplier;
            if (JokersUsed.GetValueOrDefault(player.Id, -1) == Number) points *= 2;
            awarded[player.Id] = points;
            Scores[player.Id] = Scores.GetValueOrDefault(player.Id) + points;
        }
        var leaderboard = Leaderboard();
        foreach (var entry in leaderboard) WorstRanks[entry.PlayerId] = Math.Max(WorstRanks.GetValueOrDefault(entry.PlayerId), entry.Rank);
        var namedVotes = Quiz?.Anonymous == false && !CurrentQuestion.AnonymousResults ? (ranked
            ? Rankings.Select(vote => new NamedVote(Players.First(player => player.Id == vote.Key).Name,
                string.Join(" → ", vote.Value.Select(id => names[id])))).ToArray()
            : votes.Select(vote => new NamedVote(Players.First(player => player.Id == vote.Key).Name, names[vote.Value])).ToArray()) : null;
        History.Add(new(Number, CurrentQuestion.Text, votes.Count + Rankings.Count, highest,
            highest - distribution.Skip(1).Select(entry => entry.Votes).FirstOrDefault(),
            ranked ? answers : distribution.Where(entry => entry.Winner).Select(entry => entry.Name).ToArray(),
            awarded, CurrentQuestion.Mode == "majority" && CurrentQuestion.Answers.Length == 0 && !CurrentQuestion.AnonymousResults ? counts : [],
            namedVotes is not null && !ranked ? new(votes) : null, ranked)
        {
            Answers = new(Number + 1, CurrentQuestion.Text, votes.Count + Rankings.Count,
                ranked ? answers : distribution.Where(entry => entry.Winner).Select(entry => entry.Name).ToArray(),
                CurrentQuestion.Mode, distribution, namedVotes, ranked ? answers : null, ranked ? awarded.Count : null),
        });
        return new(distribution, leaderboard, unanimous, namedVotes, ranked ? answers : null,
            ranked ? awarded.Count : null, speedBonusCount) { LonePick = lonePick };
    }

    private static RoundResult? ForViewer(RoundResult? result, Guid? viewer) =>
        result?.LonePick is { } lone
            ? result with { LonePick = lone with { VoterId = null, Mine = viewer is { } id && lone.VoterId == id } }
            : result;

    // One voter against a clear majority. Players are named at most twice per evening, and never in an anonymous room.
    private LonePick? FindLonePick(Tally[] distribution, int highest)
    {
        if (CurrentQuestion.AnonymousResults) return null;
        if (CurrentQuestion.Mode is not ("majority" or "poll") || Votes.Count < 3 || highest < 2) return null;
        var singles = distribution.Where(entry => !entry.Winner && entry.Votes == 1).ToArray();
        if (singles.Length != 1) return null;
        var voter = Votes.First(vote => vote.Value == singles[0].PlayerId).Key;
        var named = Quiz?.Anonymous == false && LoneCalls.GetValueOrDefault(voter) < 2;
        if (named) LoneCalls[voter] = LoneCalls.GetValueOrDefault(voter) + 1;
        return new(singles[0].PlayerId, singles[0].Name, named ? Players.First(player => player.Id == voter).Name : null, voter);
    }

    private RoundResult ScoreMiniGame()
    {
        var awarded = new Dictionary<Guid, int>();
        var multiplier = (EffectiveDouble ? 2 : 1) * (CurrentRound?.Multiplier ?? 1);
        foreach (var player in Players)
        {
            var points = MiniAttempts.GetValueOrDefault(player.Id)?.Points ?? 0;
            var streak = points > 0 ? Streaks.GetValueOrDefault(player.Id) + 1 : 0;
            Streaks[player.Id] = streak;
            BestStreaks[player.Id] = Math.Max(streak, BestStreaks.GetValueOrDefault(player.Id));
            if (points == 0) continue;
            points *= multiplier;
            if (JokersUsed.GetValueOrDefault(player.Id, -1) == Number) points *= 2;
            awarded[player.Id] = points;
            Scores[player.Id] = Scores.GetValueOrDefault(player.Id) + points;
        }
        var leaderboard = Leaderboard();
        foreach (var entry in leaderboard) WorstRanks[entry.PlayerId] = Math.Max(WorstRanks.GetValueOrDefault(entry.PlayerId), entry.Rank);
        var summary = new MiniGameResult(MiniAttempts.Count, MiniAttempts.Values.Count(attempt => attempt.Done), awarded.Values.Sum());
        History.Add(new(Number, CurrentQuestion.Text, summary.Participants, 0, 0, [], awarded, [], null)
        {
            IsMiniGame = true,
            Answers = new(Number + 1, CurrentQuestion.Text, summary.Participants, [], "minigame", [], null, null, null)
                { MiniGame = summary },
        });
        return new([], leaderboard, false) { MiniGame = summary };
    }

    public Standing[] Leaderboard()
    {
        if (Quiz is null && History.Count == 0 && Result is not null) return Result.Leaderboard;
        var ordered = Players.Where(player => !player.Removed || Scores.ContainsKey(player.Id))
            .Select(player => (Player: player, Score: Scores.GetValueOrDefault(player.Id))).OrderByDescending(entry => entry.Score).ToArray();
        var rank = 0;
        var leaderboard = ordered.Select((entry, index) =>
        {
            if (index == 0 || entry.Score != ordered[index - 1].Score) rank = index + 1;
            return new Standing(entry.Player.Id, entry.Player.Name, entry.Score, rank,
                PreviousRanks.TryGetValue(entry.Player.Id, out var previous) ? previous : null);
        }).ToArray();
        return leaderboard;
    }

    public AnswerRecap[] AnswerHistory() => History.Select(question => question.Answers ??
        new AnswerRecap(question.Number + 1, question.Question, question.Total, question.Winners,
            question.Ranked ? "ranking" : "", null, null, question.Ranked ? question.Winners : null, null))
        .Concat(BonusStarted && Quiz?.BonusFinale is { } finale
            ? [new AnswerRecap(TotalQuestions + 1, finale.Prompt, BonusAwards.Count, [], "bonusFinale", null, null, null, null)
                { BonusAwards = BonusAwardList() }]
            : Array.Empty<AnswerRecap>()).ToArray();

    public Highlight[] Recap()
    {
        var result = new List<Highlight>();
        var voted = History.Where(question => question.Total > 0 && !question.Ranked && !question.IsMiniGame).ToArray();
        if (voted.Length > 0)
        {
            var most = voted.MaxBy(question => (double)question.Highest / question.Total)!;
            var least = voted.MinBy(question => (double)question.Highest / question.Total)!;
            var close = voted.MinBy(question => question.Margin)!;
            var wide = voted.MaxBy(question => question.Margin)!;
            result.Add(new("unanimous", most.Question, (int)Math.Round(100.0 * most.Highest / most.Total)) { QuestionNumber = most.Number + 1 });
            result.Add(new("controversial", least.Question, (int)Math.Round(100.0 * least.Highest / least.Total)) { QuestionNumber = least.Number + 1 });
            result.Add(new("closest", close.Question, close.Margin) { QuestionNumber = close.Number + 1 });
            result.Add(new("widest", wide.Question, wide.Margin) { QuestionNumber = wide.Number + 1 });
        }
        var nominations = History.SelectMany(question => question.Nominations).GroupBy(entry => entry.Key)
            .ToDictionary(group => group.Key, group => group.Sum(entry => entry.Value));
        AddPlayer("nominated", player => nominations.GetValueOrDefault(player.Id));
        AddPlayer("streak", player => BestStreaks.GetValueOrDefault(player.Id));
        var finalRanks = Leaderboard().ToDictionary(entry => entry.PlayerId, entry => entry.Rank);
        var comebacks = Players.Select(player => (player.Name,
            Count: WorstRanks.GetValueOrDefault(player.Id) - finalRanks.GetValueOrDefault(player.Id, int.MaxValue))).ToArray();
        var biggestComeback = comebacks.Length == 0 ? 0 : comebacks.Max(entry => entry.Count);
        if (biggestComeback > 0)
            result.Add(new("comeback", string.Join(", ", comebacks.Where(entry => entry.Count == biggestComeback).Select(entry => entry.Name)), biggestComeback));
        if (History.Where(question => question.Points.Count > 0).MaxBy(question => question.Points.Values.Max()) is { } bigScore)
            result.Add(new("bigScore", bigScore.Question, bigScore.Points.Values.Max()) { QuestionNumber = bigScore.Number + 1 });
        if (History.Where(question => question.Points.Count > 0).MaxBy(question => question.Points.Values.Sum()) is { } groupScore)
            result.Add(new("groupScore", groupScore.Question, groupScore.Points.Values.Sum()) { QuestionNumber = groupScore.Number + 1 });
        if (History.Where(question => question.IsMiniGame && question.Answers?.MiniGame?.Completed > 0)
            .MaxBy(question => question.Answers!.MiniGame!.Completed) is { } completed)
            result.Add(new("miniCompleted", completed.Question, completed.Answers!.MiniGame!.Completed) { QuestionNumber = completed.Number + 1 });
        return [.. result];

        void AddPlayer(string label, Func<Member, int> metric)
        {
            if (Players.MaxBy(metric) is { } winner && metric(winner) is var count && count > 0)
                result.Add(new(label, winner.Name, count));
        }
    }

    public TeamStanding[] TeamLeaderboard()
    {
        var ordered = (Quiz?.Teams ?? []).Select(team => (Name: team,
            Score: Players.Where(player => player.Team == team).Sum(player => Scores.GetValueOrDefault(player.Id))))
            .OrderByDescending(team => team.Score).ToArray();
        var rank = 0;
        return ordered.Select((team, index) =>
        {
            if (index == 0 || team.Score != ordered[index - 1].Score) rank = index + 1;
            return new TeamStanding(team.Name, team.Score, rank);
        }).ToArray();
    }

    public EveningStats EveningOverview() => new(Players.Count, History.Count, History.Where(question => !question.IsMiniGame).Sum(question => question.Total),
        Scores.Values.Sum(), JokersUsed.Values.Count(number => History.Any(question => question.Number == number)));

    private PlayerNight? Night(Guid playerId) =>
        Leaderboard().FirstOrDefault(entry => entry.PlayerId == playerId) is { } standing
            ? new(standing.Rank, standing.Score, GroupVotes.GetValueOrDefault(playerId), WithGroupVotes.GetValueOrDefault(playerId)) : null;

    private void OpenQuestion(DateTimeOffset now)
    {
        RequirePlayers();
        var question = CurrentQuestion;
        var available = ActivePlayers.ToArray();
        Eligible = available.Where(player => player.EligibleFrom <= Number).Select(player => player.Id).ToList();
        if (question.Mode == "minigame")
        {
            Options = [];
            MiniAttempts.Clear();
            MiniFeedback.Clear();
            MiniStartedUtc = null;
            MiniPausedUtc = null;
            PausedMilliseconds = question.Seconds * 1000L;
            Stage = Phase.Paused;
            DeadlineUtc = null;
            return;
        }
        if (question.Mode is "open" or "herd")
        {
            Options = [];
        }
        else
        {
            Options = question.Answers.Length > 0
                ? question.Answers.Select(answer => new PlayerOption(Guid.NewGuid(), answer, "")).ToArray()
                : available.Where(player => !Excluded.Contains(player.Id) && !question.ExcludedNames.Contains(player.Name, StringComparer.OrdinalIgnoreCase))
                    .Select(Option).ToArray();
            if (Options.Length < 2) throw new GameError(409, "Er zijn minstens twee antwoorden nodig.");
            if (question.Mode == "ranking")
            {
                Random.Shared.Shuffle(Options);
                if (Options.Select(option => option.Name).SequenceEqual(question.Answers))
                    (Options[0], Options[^1]) = (Options[^1], Options[0]);
            }
        }
        if (question.Media?.FragmentStartSeconds is not null)
        {
            Stage = Phase.Paused;
            PausedMilliseconds = question.Seconds * 1000L;
            DeadlineUtc = null;
        }
        else
        {
            Stage = question.Mode == "open" ? Phase.CollectingAnswers : Phase.QuestionActive;
            DeadlineUtc = now.AddSeconds(question.Seconds);
        }
    }

    private void StopFragment()
    {
        if (FragmentPlayback is { } playback)
            FragmentPlayback = playback with { Revision = playback.Revision + 1, RequestedUtc = null };
    }

    private void ClearQuestion()
    {
        FragmentPlayback = null;
        Options = [];
        Eligible.Clear();
        Excluded.Clear();
        Votes.Clear();
        TypedAnswers.Clear();
        Rankings.Clear();
        FastVotes.Clear();
        Suggestions.Clear();
        SubmittedAnswers.Clear();
        Result = null;
        MiniAttempts.Clear();
        MiniFeedback.Clear();
        MiniStartedUtc = null;
        MiniPausedUtc = null;
    }

    private bool CanVote(Guid id) => Quiz is null ? ActivePlayers.Any(player => player.Id == id) : Eligible.Contains(id);

    private Guid[]? PendingPlayers(Phase phase)
    {
        var minigame = CurrentQuestion.Mode == "minigame";
        var collecting = CurrentQuestion.Mode == "open" && Options.Length == 0;
        // Nobody can answer before a mini-game or music question has been resumed for the first time.
        var open = phase is Phase.QuestionActive or Phase.CollectingAnswers || phase == Phase.Paused &&
            (minigame ? MiniStartedUtc is not null
                : CurrentQuestion.Media?.FragmentStartSeconds is null || PausedMilliseconds < CurrentQuestion.Seconds * 1000L);
        if (!open) return null;
        bool Answered(Guid id) => collecting ? SubmittedAnswers.Contains(id)
            : minigame ? MiniAttempts.TryGetValue(id, out var attempt) && attempt.Done
            : Votes.ContainsKey(id) || Rankings.ContainsKey(id) || TypedAnswers.ContainsKey(id);
        return ActivePlayers.Where(player => CanVote(player.Id) && !Answered(player.Id)).Select(player => player.Id).ToArray();
    }

    private void RequirePlayers()
    {
        if (ActivePlayers.Count() < 2) throw new GameError(409, "Er zijn minstens twee spelers nodig.");
    }

    private static PlayerOption Option(Member player) => new(player.Id, player.Name, player.Avatar, player.Team);
}

internal sealed class GameError(int status, string message, string? code = null) : Exception(message)
{
    public int Status { get; } = status;
    // A short machine-readable reason (for example "daily") that lets the client explain a refusal in the player's language.
    public string? Code { get; } = code;
    // When the refused thing is expected to work again (maintenance), so the client can say so in the visitor's own time zone.
    public DateTimeOffset? Until { get; init; }
}

internal static class Tokens
{
    public static string Generate() => Microsoft.AspNetCore.WebUtilities.WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public static bool Equal(string left, string right) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(left), Encoding.ASCII.GetBytes(right));
}
