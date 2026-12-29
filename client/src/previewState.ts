import type { AnswerRecap, ConcreteAnswerStyle, ConcreteRevealStyle, Game, Highlight, MiniGameDefinition, MiniGameView, Player, QuestionMode,
  Quiz, QuizQuestion, Standing, TeamStanding } from './api';
import { tr } from './language';
import { editorMode } from './questionModes';

// Everything here is synthetic: the quiz draft is turned into the same Game shape the server sends, so the real stage and
// phone components can render it. Nothing is sent anywhere and the fake players are deterministic.

type Result = NonNullable<Game['result']>;
export type PreviewView = 'tv' | 'phone';
export type PreviewKind = 'lobby' | 'round' | 'briefing' | 'collecting' | 'answering' | 'reveal' | 'scoreboard' | 'bonus' | 'finale' | 'recap';
export type PreviewStep = { kind: PreviewKind; round: number; question: number; number: number; sub?: number };

export type PlannedQuestion = {
  round: number; index: number; number: number; question: QuizQuestion; mode: QuestionMode; text: string;
  options: Player[]; typed: string[] | null; votes: (string | null)[]; shuffled: Player[];
  distribution: Result['distribution']; correctOrder: string[] | null; correctCount: number | null;
  unanimous: boolean; speedBonusCount: number; points: number[]; winners: string[]; topShare: number; margin: number;
  answerStyle: ConcreteAnswerStyle; revealStyle: ConcreteRevealStyle; definition: MiniGameDefinition | null;
  fragment: boolean; seconds: number; multiplier: number; lastOfRound: boolean;
};
export type PreviewPlan = {
  quiz: Quiz; steps: PreviewStep[]; questions: PlannedQuestion[]; players: Player[]; before: number[][]; after: number[][];
  highlights: Highlight[]; recaps: AnswerRecap[];
};

export const fakePlayerCount = 8;
const names = ['Noor', 'Sam', 'Mila', 'Daan', 'Lotte', 'Jesse', 'Fenna', 'Tess'];
export const concreteAnswerStyles: ConcreteAnswerStyle[] = ['classic', 'gameshow', 'bubbles', 'wanted', 'arcade'];
export const concreteRevealStyles: ConcreteRevealStyle[] = ['bars', 'drumroll', 'race', 'podium', 'flip', 'slots'];

const mix = (a: number, b: number) => {
  let h = (Math.imul(a + 1, 374761393) + Math.imul(b + 7, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};

// The same rule as QuizRules.EffectiveStyle on the server: a question overrides the quiz and "surprise" rotates by question number.
export function effectiveStyle<T extends string>(question: string | null | undefined, quiz: string | null | undefined, styles: T[], number: number): T {
  const requested = question ?? quiz;
  return !requested ? styles[0] : requested === 'surprise' ? styles[1 + number % (styles.length - 1)] : requested as T;
}

export function fakePlayers(teams: string[] = []): Player[] {
  return names.map((name, index) => ({ id: `p${index + 1}`, name, avatar: `mate-${String(index + 1).padStart(2, '0')}`,
    team: teams.length > 1 ? teams[index % teams.length] : null }));
}

const typedSamples = () => [tr('Pizza', 'Pizza', 'Pizza'), tr('Pannenkoek', 'Pancake', 'Tortita'), tr('Sushi', 'Sushi', 'Sushi'), tr('Friet', 'Fries', 'Patatas fritas')];

export function standings(players: Player[], scores: number[], previous?: number[]): Standing[] {
  const rank = (values: number[], index: number) => 1 + values.filter(value => value > values[index]).length;
  return players.map((player, index) => ({ playerId: player.id, name: player.name, score: scores[index], rank: rank(scores, index),
    previousRank: previous ? rank(previous, index) : null }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

function teamStandings(players: Player[], scores: number[], teams: string[]): TeamStanding[] | null {
  if (teams.length < 2) return null;
  const totals = teams.map(team => players.reduce((sum, player, index) => sum + (player.team === team ? scores[index] : 0), 0));
  return teams.map((name, index) => ({ name, score: totals[index], rank: 1 + totals.filter(value => value > totals[index]).length }))
    .sort((a, b) => a.rank - b.rank);
}

function optionName(value: string, index: number) {
  return value.trim() || `${tr('Antwoord', 'Answer', 'Respuesta')} ${index + 1}`;
}

function plannedQuestion(quiz: Quiz, players: Player[], miniGames: MiniGameDefinition[],
  round: number, index: number, number: number): PlannedQuestion {
  const roundData = quiz.rounds[round];
  const question = roundData.questions[index];
  const mode: QuestionMode = editorMode(question);
  const text = question.text.trim() || tr('(Nog geen vraagtekst)', '(No question text yet)', '(Aún sin texto de pregunta)');
  const base = {
    round, index, number, question, mode, text, answerStyle: effectiveStyle<ConcreteAnswerStyle>(question.answerStyle, quiz.answerStyle, concreteAnswerStyles, number),
    revealStyle: effectiveStyle<ConcreteRevealStyle>(question.revealStyle, quiz.revealStyle, concreteRevealStyles, number),
    fragment: question.media?.fragmentStartSeconds != null, seconds: Math.max(5, question.seconds || 20),
    multiplier: Math.max(1, roundData.multiplier || 1), lastOfRound: index === roundData.questions.length - 1,
  };
  const empty = { options: [] as Player[], typed: null as string[] | null, votes: [] as (string | null)[], shuffled: [] as Player[], distribution: [] as Result['distribution'],
    correctOrder: null as string[] | null, correctCount: null as number | null, unanimous: false, speedBonusCount: 0, winners: [] as string[], topShare: 0, margin: 0,
    points: players.map(() => 0), definition: null as MiniGameDefinition | null };
  const scale = (question.doublePoints ? 2 : 1) * base.multiplier;

  if (mode === 'minigame') {
    const found = miniGames.find(game => game.id === question.miniGame);
    const definition: MiniGameDefinition = found ?? { id: question.miniGame ?? 'mini', name: text, englishName: text, spanishName: text,
      description: '', englishDescription: '', spanishDescription: '', seconds: base.seconds, difficulty: 'medium', goal: 1, minimumSeconds: 10, levels: [] };
    return { ...base, ...empty, definition, points: players.map((_, player) => player < 6 ? 2 * scale : 0) };
  }

  const answers = question.answers.map(optionName).slice(0, 12);
  if (mode === 'herd') {
    const samples = typedSamples();
    const typed = players.map((_, player) => samples[[0, 1, 0, 2, 0, 3, 1, 0][(player + number) % 8]]);
    const counts = new Map<string, number>();
    typed.forEach(value => counts.set(value, (counts.get(value) ?? 0) + 1));
    const top = Math.max(...counts.values());
    const distribution = [...counts].map(([name, votes]) => ({ playerId: name.toLowerCase(), name, votes, winner: votes === top && votes > 1 }))
      .sort((a, b) => b.votes - a.votes);
    const winners = distribution.filter(entry => entry.winner).map(entry => entry.name);
    return { ...base, ...empty, typed, votes: typed, distribution, winners, topShare: Math.round(top / players.length * 100), margin: top,
      points: typed.map(value => winners.includes(value) ? scale : 0) };
  }

  if (mode === 'ranking') {
    const order = answers.length >= 2 ? answers
      : [...answers, ...Array.from({ length: 3 - answers.length }, (_, offset) => `${tr('Antwoord', 'Answer', 'Respuesta')} ${answers.length + offset + 1}`)];
    const options = order.map((name, position) => ({ id: `a${position}`, name, avatar: '' }));
    const shuffled = options.length > 1 ? [...options.slice(1), options[0]] : options;
    return { ...base, ...empty, options, shuffled, correctOrder: order, correctCount: 3, points: players.map((_, player) => player < 3 ? scale : 0) };
  }

  let options: Player[];
  if (mode === 'majority') {
    const excluded = new Set(question.excludedNames.map(name => name.trim().toLowerCase()));
    const chosen = players.filter(player => !excluded.has(player.name.toLowerCase()));
    options = answers.length >= 2 ? answers.map((name, position) => ({ id: `a${position}`, name, avatar: '' })) : (chosen.length >= 2 ? chosen : players);
  } else if (mode === 'open') {
    options = typedSamples().map((name, position) => ({ id: `s${position}`, name, avatar: '' }));
  } else {
    const filled = answers.length >= 2 ? answers : [...answers, ...Array.from({ length: 2 - answers.length }, (_, offset) => `${tr('Antwoord', 'Answer', 'Respuesta')} ${answers.length + offset + 1}`)];
    options = filled.map((name, position) => ({ id: `a${position}`, name, avatar: '' }));
  }
  const correct = mode === 'trivia'
    ? Math.max(0, options.findIndex(option => option.name === (question.correctAnswer ?? '').trim()))
    : mix(number, 3) % options.length;
  const favourite = correct;
  const others = options.map((_, position) => position).filter(position => position !== favourite);
  const topVotes = mode === 'trivia' ? Math.ceil(players.length * .75) : Math.ceil(players.length * .55);
  const order = players.map((_, player) => mix(number, player + 11)).map((value, player) => ({ value, player })).sort((a, b) => a.value - b.value).map(entry => entry.player);
  const picks: number[] = new Array(players.length);
  order.forEach((player, place) => {
    picks[player] = place < topVotes || others.length === 0 ? favourite : others[(place - topVotes) % others.length];
  });
  const votes = picks.map(pick => options[pick].id);
  const tally = options.map(option => votes.filter(vote => vote === option.id).length);
  const top = Math.max(...tally);
  const sorted = [...tally].sort((a, b) => b - a);
  const distribution = options.map((option, position) => ({ playerId: option.id, name: option.name, votes: tally[position],
    winner: mode === 'trivia' ? position === correct : tally[position] === top })).sort((a, b) => b.votes - a.votes);
  const winnerIds = new Set(distribution.filter(entry => entry.winner).map(entry => entry.playerId));
  const unanimous = tally.filter(count => count > 0).length === 1;
  const fast = mode === 'trivia' && question.speedBonus ? order.filter(player => picks[player] === correct).slice(0, 2) : [];
  const points = votes.map((vote, player) => {
    if (!winnerIds.has(vote ?? '')) return 0;
    return (1 + (unanimous && question.unanimityBonus ? 1 : 0) + (fast.includes(player) ? 1 : 0)) * scale;
  });
  return { ...base, ...empty, options, votes, distribution, unanimous, speedBonusCount: fast.length, points,
    winners: distribution.filter(entry => entry.winner).map(entry => entry.name), topShare: Math.round(top / players.length * 100),
    margin: top - (sorted[1] ?? 0) };
}

function highlightsOf(questions: PlannedQuestion[], players: Player[]): Highlight[] {
  const scored = questions.filter(item => item.distribution.length > 1 && item.mode !== 'ranking' && item.mode !== 'herd');
  const result: Highlight[] = [];
  const note = (key: string, value: string, count: number, item?: PlannedQuestion) =>
    result.push({ key, value, count, ...(item ? { questionNumber: item.number + 1 } : {}) });
  if (scored.length > 0) {
    const most = scored.reduce((best, item) => item.topShare > best.topShare ? item : best);
    const least = scored.reduce((best, item) => item.topShare < best.topShare ? item : best);
    const tight = scored.reduce((best, item) => item.margin < best.margin ? item : best);
    const wide = scored.reduce((best, item) => item.margin > best.margin ? item : best);
    note('unanimous', most.text, most.topShare, most);
    note('controversial', least.text, least.topShare, least);
    note('closest', tight.text, tight.margin, tight);
    note('widest', wide.text, wide.margin, wide);
  }
  const wins = players.map((_, player) => questions.reduce((sum, item) => sum + (item.points[player] > 0 ? 1 : 0), 0));
  const best = wins.indexOf(Math.max(...wins));
  if (wins[best] > 1) note('streak', players[best].name, wins[best]);
  return result;
}

function recapOf(item: PlannedQuestion, players: Player[], quiz: Quiz): AnswerRecap {
  const named = !quiz.anonymous && !item.question.anonymousResults && item.votes.length > 0;
  return { number: item.number + 1, question: item.text, total: item.votes.length, winners: item.winners, mode: item.mode,
    distribution: item.distribution.length > 0 ? item.distribution : null,
    individualVotes: named ? players.map((player, index) => ({ player: player.name,
      answer: item.options.find(option => option.id === item.votes[index])?.name ?? item.votes[index] ?? '' })) : null,
    correctOrder: item.correctOrder, correctCount: item.correctCount,
    miniGame: item.mode === 'minigame' ? { participants: players.length, completed: 6, points: item.points.reduce((sum, value) => sum + value, 0) } : null };
}

export function previewPlan(quiz: Quiz, miniGames: MiniGameDefinition[]): PreviewPlan {
  const players = fakePlayers(quiz.teams);
  const questions: PlannedQuestion[] = [];
  quiz.rounds.forEach((round, ri) => round.questions.forEach((_, qi) =>
    questions.push(plannedQuestion(quiz, players, miniGames, ri, qi, questions.length))));
  const before: number[][] = [];
  const after: number[][] = [];
  let running = players.map(() => 0);
  questions.forEach(item => {
    before.push(running);
    running = running.map((score, player) => score + item.points[player]);
    after.push(running);
  });
  const highlights = highlightsOf(questions, players);
  const recaps = questions.map(item => recapOf(item, players, quiz));
  const steps: PreviewStep[] = [{ kind: 'lobby', round: 0, question: 0, number: -1 }];
  questions.forEach(item => {
    const at = { round: item.round, question: item.index, number: item.number };
    if (item.index === 0) steps.push({ kind: 'round', ...at });
    if (item.mode === 'minigame' || item.fragment) steps.push({ kind: 'briefing', ...at });
    if (item.mode === 'open') steps.push({ kind: 'collecting', ...at });
    steps.push({ kind: 'answering', ...at }, { kind: 'reveal', ...at }, { kind: 'scoreboard', ...at });
  });
  const last = { round: quiz.rounds.length - 1, question: 0, number: questions.length - 1 };
  if (quiz.bonusFinale) steps.push({ kind: 'bonus', ...last });
  steps.push({ kind: 'finale', ...last });
  for (let sub = 0; sub < Math.max(1, highlights.length); sub++) steps.push({ kind: 'recap', ...last, sub });
  return { quiz, steps, questions, players, before, after, highlights, recaps };
}

export function stepLabel(plan: PreviewPlan, step: PreviewStep) {
  const item = plan.questions[step.number];
  const where = item ? `${tr('Ronde', 'Round', 'Ronda')} ${step.round + 1} · ${tr('Vraag', 'Question', 'Pregunta')} ${step.question + 1} · ` : '';
  switch (step.kind) {
    case 'lobby': return tr('Lobby', 'Lobby', 'Sala de espera');
    case 'round': return `${tr('Ronde', 'Round', 'Ronda')} ${step.round + 1} · ${tr('Introductie', 'Introduction', 'Introducción')}`;
    case 'briefing': return where + (item?.mode === 'minigame' ? tr('Uitleg minigame', 'Mini-game briefing', 'Explicación del minijuego') : tr('Muziekfragment', 'Music fragment', 'Fragmento musical'));
    case 'collecting': return where + tr('Antwoorden verzamelen', 'Collecting answers', 'Recogiendo respuestas');
    case 'answering': return where + (item?.mode === 'minigame' ? tr('Spelen', 'Playing', 'Jugando') : tr('Beantwoorden', 'Answering', 'Respondiendo'));
    case 'reveal': return where + tr('Uitslag', 'Reveal', 'Resultados');
    case 'scoreboard': return where + tr('Scorebord', 'Scoreboard', 'Clasificación');
    case 'bonus': return tr('Bonusfinale', 'Bonus finale', 'Final de bonificación');
    case 'finale': return tr('Finale', 'Finale', 'Final');
    case 'recap': return `${tr('Hoogtepunten', 'Highlights', 'Momentos destacados')} ${(step.sub ?? 0) + 1}`;
  }
}

export function remainingSeconds(plan: PreviewPlan, step: PreviewStep, progress: number): number | null {
  const item = plan.questions[step.number];
  if (!item || (step.kind !== 'answering' && step.kind !== 'collecting')) return null;
  return Math.ceil(item.seconds * (1 - .9 * Math.min(1, Math.max(0, progress))));
}

const miniView = (definition: MiniGameDefinition, view: PreviewView, item: PlannedQuestion): MiniGameView => {
  const level = definition.levels?.find(info => info.id === (item.question.miniGameDifficulty ?? 'medium'));
  return { definition, stage: view === 'tv' ? 'watch' : 'ready', step: 0, progress: 0, correct: 0, tiles: null, sequence: null, cue: null, ink: null,
    signalUtc: null, matched: null, position: 0, moves: 0, difficulty: item.question.miniGameDifficulty ?? 'medium',
    goal: level?.goal ?? definition.goal, boardSize: level?.boardSize ?? 4, moveLimit: level?.moveLimit ?? 0 };
};

export type PreviewChoice = { vote?: string | string[] | null; typed?: string | null; played?: boolean };

// Messages between the builder and its preview iframes (same origin only).
export const frameTag = 'roundmates-preview';
export type FrameState = { tag: typeof frameTag; type: 'state'; game: Game; remaining: number | null; key: string };
export type FrameEventBody = { type: 'ready' } | { type: 'vote'; choice: string | string[] } | { type: 'type'; text: string } | { type: 'play' };
export type FrameEvent = { tag: typeof frameTag } & FrameEventBody;

export function previewGame(plan: PreviewPlan, step: PreviewStep, progress: number, view: PreviewView, choice: PreviewChoice = {}): Game {
  const { quiz, players } = plan;
  const item = plan.questions[step.number];
  const phone = view === 'phone';
  const total = plan.questions.length;
  const teams = quiz.teams ?? [];
  const voted = Math.min(players.length, Math.round(Math.min(1, Math.max(0, progress) / .75) * players.length));
  const revealed = step.kind === 'reveal' || step.kind === 'scoreboard' || step.kind === 'finale' || step.kind === 'recap' || step.kind === 'bonus';
  const scoresAfter = step.number >= 0 ? plan.after[step.number] : players.map(() => 0);
  const scoresNow = revealed ? scoresAfter : step.number >= 0 ? plan.before[step.number] : scoresAfter;
  const roundData = quiz.rounds[Math.max(0, step.round)];
  const phase: Game['phase'] = ({ lobby: 'Lobby', round: 'RoundIntroduction', briefing: 'Paused', collecting: 'CollectingAnswers',
    answering: 'QuestionActive', reveal: 'ResultsRevealed', scoreboard: 'Leaderboard', bonus: 'BonusFinale', finale: 'GameFinished', recap: 'Highlights' } as const)[step.kind];
  const me = 0;
  const myVote = phone && item ? (revealed ? item.votes[me] ?? null : typeof choice.vote === 'string' ? choice.vote : null) : null;
  const onQuestion = item && step.kind !== 'lobby' && step.kind !== 'finale' && step.kind !== 'recap' && step.kind !== 'bonus';
  const shownOptions = item ? (item.mode === 'ranking' ? (phone ? item.shuffled : item.options) : item.options) : [];
  const named = item ? !quiz.anonymous && !item.question.anonymousResults : false;
  const leaderboard = standings(players, scoresNow, step.number > 0 ? plan.before[step.number] : undefined);
  const miniResult = item?.mode === 'minigame' ? { participants: players.length, completed: 6, points: item.points.reduce((sum, value) => sum + value, 0) } : null;
  const result: Result | null = item && step.kind === 'reveal' ? {
    distribution: item.distribution, leaderboard: standings(players, scoresAfter, step.number > 0 ? plan.before[step.number] : undefined),
    unanimous: item.unanimous, correctOrder: item.correctOrder, correctCount: item.correctCount, speedBonusCount: item.speedBonusCount,
    individualVotes: named && item.votes.length > 0 ? players.map((player, index) => ({ player: player.name,
      answer: item.options.find(option => option.id === item.votes[index])?.name ?? item.votes[index] ?? '' })) : null,
    miniGame: miniResult } : null;
  const playedMini = item?.mode === 'minigame' && item.definition ? miniView(item.definition, view, item) : null;
  if (playedMini && phone && choice.played && step.kind === 'answering') playedMini.stage = 'done';
  const finished = step.kind === 'finale' || step.kind === 'recap';
  const myIndex = standings(players, scoresAfter).find(row => row.playerId === players[me].id);
  const answeredCount = plan.questions.filter(question => question.points[me] > 0).length;

  return {
    code: 'DEMO', quizLanguage: quiz.language ?? 'nl', phase,
    question: onQuestion ? item.text : null,
    players, voteCount: step.kind === 'answering' ? voted : revealed && onQuestion ? players.length : 0,
    doublePoints: Boolean(item?.question.doublePoints), unanimityBonus: Boolean(item?.question.unanimityBonus),
    serverNow: new Date().toISOString(), deadlineUtc: null,
    pausedMilliseconds: step.kind === 'briefing' && item ? item.seconds * 1000 : null,
    myPlayerId: phone ? players[me].id : null, myVote, result,
    title: quiz.title.trim() || tr('Mijn quiz', 'My quiz', 'Mi concurso'), theme: quiz.theme,
    roundName: roundData?.name || null, roundDescription: roundData?.description || null,
    roundNumber: step.round + 1, roundCount: quiz.rounds.length, questionNumber: Math.max(0, step.number) + 1, questionCount: total,
    multiplier: item?.multiplier ?? 1, eligibleCount: players.length, mayVote: true,
    answers: onQuestion && step.kind !== 'collecting' ? shownOptions : [], hostVotes: quiz.hostVotes, prepared: true, anonymous: quiz.anonymous,
    myPoints: phone && item && step.kind === 'reveal' ? item.points[me] : 0,
    leaderboard: step.kind === 'scoreboard' || step.kind === 'finale' || step.kind === 'recap' ? leaderboard : null,
    highlights: finished ? plan.highlights : null, excluded: null, canExclude: false, connectedPlayers: null, highlightsStartedUtc: null,
    questionMode: item?.mode ?? 'majority', suggestions: step.kind === 'collecting' ? [] : null,
    suggestionCount: step.kind === 'collecting' ? voted : 0, hasSubmitted: phone && step.kind === 'collecting' && Boolean(choice.typed),
    hasRanked: phone && Array.isArray(choice.vote), myAnswer: phone ? choice.typed ?? null : null,
    speedBonus: Boolean(item?.question.speedBonus && item.mode === 'trivia'),
    media: onQuestion ? item.question.media ?? null : null, musicFragment: item?.fragment && step.kind === 'briefing' ? true : undefined,
    teams, teamLeaderboard: step.kind === 'reveal' || step.kind === 'scoreboard' || finished ? teamStandings(players, scoresNow, teams) : null,
    canUseJoker: phone && Boolean(quiz.jokers) && step.kind === 'answering', myJokerPlayed: false,
    evening: finished ? { players: players.length, questions: total, votes: total * players.length,
      points: scoresAfter.reduce((sum, value) => sum + value, 0), jokers: 0 } : null,
    myNight: finished && phone && myIndex ? { rank: myIndex.rank, score: myIndex.score, voted: total, withGroup: answeredCount } : null,
    nextRoundName: step.kind === 'scoreboard' && item?.lastOfRound ? quiz.rounds[step.round + 1]?.name ?? null : null,
    answerHistory: finished ? plan.recaps : null,
    miniGame: playedMini && (step.kind === 'briefing' || step.kind === 'answering' || step.kind === 'reveal') ? playedMini : null,
    miniGameBriefing: item?.mode === 'minigame' && step.kind === 'briefing' ? true : undefined,
    answerStyle: item?.answerStyle ?? effectiveStyle<ConcreteAnswerStyle>(null, quiz.answerStyle, concreteAnswerStyles, 0),
    revealStyle: item?.revealStyle ?? effectiveStyle<ConcreteRevealStyle>(null, quiz.revealStyle, concreteRevealStyles, 0),
    questionSeconds: item?.seconds ?? 20, socialMode: quiz.socialMode, socialLevel: quiz.socialLevel,
    anonymousResults: item ? quiz.anonymous || Boolean(item.question.anonymousResults) : quiz.anonymous,
    mascot: false, reactions: false, comebackSpotlight: quiz.comebackSpotlight,
    bonusFinale: quiz.bonusFinale && step.kind === 'bonus' ? { ...quiz.bonusFinale, awards: null } : null,
    joiningLocked: false, readyPlayers: step.kind === 'lobby' ? players.slice(0, 5).map(player => player.id) : [],
    hostOutline: null, conversationPrompts: null, conversation: null, lobbyMusic: { mode: 'off' },
    highlightIndex: step.sub ?? 0,
  };
}
