import type { Appearance, SavedAppearance } from './Appearance';
import type { InsightsSnapshot } from './insightsTypes';
import { offerStartGuide } from './startGuideState';

export type Phase = 'Lobby' | 'QuestionActive' | 'Paused' | 'VotingClosed' | 'ResultsRevealed' |
  'RoundIntroduction' | 'QuestionReady' | 'Leaderboard' | 'GameFinished' | 'Highlights' | 'CollectingAnswers' | 'ReviewingAnswers' | 'BonusFinale';
export type Control = 'start' | 'pause' | 'resume' | 'close' | 'reveal' | 'open' | 'next' |
  'leaderboard' | 'finish' | 'highlights' | 'nextHighlight' | 'podium' | 'joinHost' | 'exclude' | 'remove' | 'rename' |
  'review' | 'removeSuggestion' | 'addSuggestion' | 'editSuggestion' | 'bonusFinale' |
  'lockJoining' | 'unlockJoining' | 'showTvPanel' | 'hideTvPanel' | 'conversation' | 'clearConversation' | 'musicDefault' | 'musicOff' | 'musicCustom' | 'musicSpotify' |
  'showAnswerReview' | 'closeAnswerReview' | 'reviewNextPage' | 'reviewPreviousPage' | 'previousHighlight' | 'playFragment' | 'stopFragment';
export type FragmentTarget = 'screen' | 'host';
export type FragmentPlayback = { revision: number; target: FragmentTarget; requestedUtc: string | null };
export type Role = 'host' | 'player' | 'screen';

export type Player = { id: string; name: string; avatar: string; team?: string | null };
export type Standing = { playerId: string; name: string; score: number; rank: number; previousRank?: number | null };
export type TeamStanding = Omit<Standing, 'playerId' | 'previousRank'>;
export type EveningStats = { players: number; questions: number; votes: number; points: number; jokers: number };
export type PlayerNight = { rank: number; score: number; voted: number; withGroup: number };
export type LonePick = { answerId: string; answer: string; player: string | null; mine: boolean };
export type Highlight = { key: string; value: string; count: number; questionNumber?: number };
export type BonusFinaleConfig = { prompt: string; pointsCap: number };
export type BonusAward = { playerId: string; name: string; points: number | null };
export type BonusFinaleView = BonusFinaleConfig & { awards: BonusAward[] | null };
export type SocialLevel = 1 | 2 | 3;
export type ConversationPrompt = { id: string; dutch: string; english: string; spanish?: string | null; kind?: 'conversation' | 'social'; level?: number };
export type LobbyMusic = { mode: 'default' | 'custom' | 'spotify' | 'off'; url?: string | null };
export type HostQuestion = { number: number; roundNumber: number; round: string; text: string;
  mode: QuestionMode; seconds: number; miniGame: string | null; mediaKind: string | null };
export type QuestionMode = 'majority' | 'poll' | 'trivia' | 'open' | 'ranking' | 'minigame' | 'herd';
export type MiniGameDefinition = {
  id: string; name: string; englishName: string; spanishName?: string | null;
  description: string; englishDescription: string; spanishDescription?: string | null;
  seconds: number; difficulty: 'easy' | 'medium' | 'hard'; goal: number; minimumSeconds: number;
  levels: MiniGameDifficultyInfo[];
};
export type MiniGameDifficulty = 'easy' | 'medium' | 'hard';
export type MiniGameDifficultyInfo = { id: MiniGameDifficulty; goal: number; boardSize: number; moveLimit: number;
  minimumDelayMilliseconds: number; maximumDelayMilliseconds: number;
  description: { dutch: string; english: string; spanish: string } };
export type MiniGameResult = { participants: number; completed: number; points: number };
export type MiniGameAction = {
  questionNumber: number; step: number; action: 'start' | 'choose' | 'tap' | 'order' | 'estimate' | 'finish';
  choice?: number; order?: number[]; joker?: boolean; signalUtc?: string;
};
export type MiniGameView = {
  definition: MiniGameDefinition; stage: 'watch' | 'ready' | 'playing' | 'memorize' | 'cover' | 'done';
  step: number; progress: number; correct: number; tiles: number[] | null; sequence: number[] | null;
  cue: number | null; ink: number | null; signalUtc: string | null; matched: number[] | null;
  position: number; moves: number; difficulty: MiniGameDifficulty; goal: number; boardSize: number; moveLimit: number;
  clues?: { dutch: string; english: string; spanish?: string | null }[] | null;
  target?: number | null; estimate?: number | null;
  correctOrder?: { dutch: string; english: string; spanish?: string | null }[] | null;
  visualVariant?: number | null; oddTile?: number | null;
};
export type QuestionMedia = { kind: 'image' | 'audio' | 'video' | 'youtube' | 'memory'; url: string; description: string;
  fragmentStartSeconds?: number | null };
export type AnswerRecap = {
  number: number; question: string; total: number; winners: string[]; mode: string;
  distribution: NonNullable<Game['result']>['distribution'] | null;
  individualVotes: { player: string; answer: string }[] | null;
  correctOrder: string[] | null; correctCount: number | null;
  miniGame?: MiniGameResult | null;
  bonusAwards?: BonusAward[] | null;
};
export type Game = {
  code: string;
  quizLanguage: import('./language').Language;
  phase: Phase;
  question: string | null;
  players: Player[];
  voteCount: number;
  doublePoints: boolean;
  unanimityBonus: boolean;
  serverNow: string;
  deadlineUtc: string | null;
  pausedMilliseconds: number | null;
  myPlayerId: string | null;
  myVote: string | null;
  result: {
    distribution: { playerId: string; name: string; votes: number; winner: boolean }[];
    leaderboard: Standing[];
    unanimous: boolean;
    individualVotes: { player: string; answer: string }[] | null;
    correctOrder: string[] | null;
    correctCount: number | null;
    speedBonusCount: number;
    miniGame?: MiniGameResult | null;
    lonePick?: LonePick | null;
  } | null;
  title: string;
  theme: Theme;
  roundName: string | null;
  roundDescription: string | null;
  roundNumber: number;
  roundCount: number;
  questionNumber: number;
  questionCount: number;
  multiplier: number;
  eligibleCount: number;
  mayVote: boolean;
  answers: Player[];
  hostVotes: boolean;
  prepared: boolean;
  anonymous: boolean;
  myPoints: number;
  leaderboard: Standing[] | null;
  highlights: Highlight[] | null;
  excluded: string[] | null;
  canExclude: boolean;
  connectedPlayers: string[] | null;
  pendingPlayerIds?: string[] | null;
  highlightsStartedUtc: string | null;
  questionMode: QuestionMode;
  suggestions: Player[] | null;
  suggestionCount: number;
  hasSubmitted: boolean;
  hasRanked: boolean;
  myAnswer?: string | null;
  speedBonus: boolean;
  media: QuestionMedia | null;
  musicFragment?: boolean;
  fragmentPlayback?: FragmentPlayback | null;
  teams: string[];
  teamLeaderboard: TeamStanding[] | null;
  canUseJoker: boolean;
  myJokerPlayed: boolean;
  evening: EveningStats | null;
  myNight?: PlayerNight | null;
  nextRoundName?: string | null;
  answerHistory: AnswerRecap[] | null;
  miniGame?: MiniGameView | null;
  miniGameBriefing?: boolean;
  answerStyle: ConcreteAnswerStyle;
  revealStyle: ConcreteRevealStyle;
  questionSeconds: number;
  socialMode?: boolean;
  socialLevel?: number;
  anonymousResults?: boolean;
  mascot?: boolean;
  reactions?: boolean;
  comebackSpotlight?: boolean;
  bonusFinale?: BonusFinaleView | null;
  joiningLocked: boolean;
  tvPanel?: boolean;
  readyPlayers: string[];
  hostOutline: HostQuestion[] | null;
  conversationPrompts: ConversationPrompt[] | null;
  conversation: ConversationPrompt | null;
  lobbyMusic?: LobbyMusic | null;
  reviewAnswer?: AnswerRecap | null;
  reviewPage?: number;
  highlightIndex?: number;
};

export type ConcreteAnswerStyle = 'classic' | 'gameshow' | 'bubbles' | 'wanted' | 'arcade';
export type ConcreteRevealStyle = 'bars' | 'drumroll' | 'race' | 'podium' | 'flip' | 'slots';
export type AnswerStyle = ConcreteAnswerStyle | 'surprise';
export type RevealStyle = ConcreteRevealStyle | 'surprise';
export type Theme = 'party' | 'neon' | 'classic' | 'contrast' | 'lounge';
export type QuizQuestion = { text: string; seconds: number; doublePoints: boolean; unanimityBonus: boolean;
  answers: string[]; excludedNames: string[]; mode?: QuestionMode; correctAnswer?: string | null;
  speedBonus?: boolean; media?: QuestionMedia | null; miniGame?: string | null; miniGameDifficulty?: MiniGameDifficulty | null;
  answerStyle?: AnswerStyle | null; revealStyle?: RevealStyle | null; anonymousResults?: boolean };
export type QuizRound = { name: string; description: string; multiplier: number; questions: QuizQuestion[] };
export type Quiz = { title: string; theme: Theme; draft: boolean; anonymous: boolean; hostVotes: boolean;
  doubleFinale: boolean; rounds: QuizRound[]; teams?: string[]; jokers?: boolean;
  answerStyle?: AnswerStyle; revealStyle?: RevealStyle; socialMode?: boolean; socialLevel?: SocialLevel;
  mascot?: boolean; reactions?: boolean; comebackSpotlight?: boolean; bonusFinale?: BonusFinaleConfig | null;
  lobbyMusic?: LobbyMusic | null; language?: import('./language').Language | null };
// A change to the open quiz proposed by the assistant. sources and roundSources give, per question and per round of the result,
// the 1-based number it had in the quiz that was open (0 for a new one). The result carries no media: the client restores it.
export type QuizRevision = { quiz: Quiz; sources: number[]; roundSources: number[] };
// Whether a quizmaster allows administrators to help with a saved quiz, and the optional note they left for them.
export type AdminHelp = { enabled: boolean; note?: string | null; sinceUtc?: string | null; editedUtc?: string | null };
export type SavedQuiz = { id: string; quiz: Quiz; updatedUtc: string; version: string; sharedWithMe: boolean; adminHelp?: AdminHelp | null };
// What a quizmaster sees about administrators' visits: when, never who.
export type AdminHelpActivity = AdminHelp & { openedUtc?: string | null };
export type SupportStatus = 'open' | 'done';
// One quiz in the administrators' support queue: setup facts and work state, never players or results.
export type SupportItem = { id: string; owner: string; ownerName: string; title: string; language: string; draft: boolean;
  rounds: number; questions: number; complete: boolean; updatedUtc: string; sharedUtc: string | null; note: string | null;
  openedUtc: string | null; openedByMe: boolean; editedUtc: string | null; status: SupportStatus; chat?: ChatSummary | null };
export type SupportQuiz = { owner: string; ownerName: string; status: SupportStatus; saved: SavedQuiz };
export type ChatRole = 'owner' | 'admin';
export type ChatKind = 'message' | 'requested' | 'stopped' | 'resolved' | 'reopened';
// A conversation about one quiz between its quizmaster and the administrators. Events (kind other than message) carry no text.
export type ChatMessage = { id: string; kind: ChatKind; role: ChatRole; author: string; text: string | null; at: string; mine: boolean };
export type ChatView = { messages: ChatMessage[]; exists: boolean; status: 'open' | 'resolved'; helpOn: boolean; canPost: boolean };
export type ChatSummary = { quizId: string; lastUtc: string | null; lastKind: ChatKind | null; lastRole: ChatRole | null;
  lastAuthor: string | null; snippet: string | null; unread: boolean; resolved: boolean };
export type SupportEvent = { occurredUtc: string; action: 'opened' | 'saved' | 'done' | 'reopened' | 'granted' | 'revoked';
  title: string; account: string; via: 'editor' | 'assistant' | 'owner'; byMe: boolean };
// An approve or decline that the assistant prepared for the administrator; it only happens when they confirm it.
export type AdminProposal = { action: 'approve' | 'decline'; name: string; displayName: string };
export type QuizCollaborator = { name: string; sharedUtc: string };
export type FeedbackItem = { id: string; owner: string; category: 'idea' | 'bug' | 'other'; title: string; details: string;
  status: 'new' | 'backlog' | 'planned' | 'done' | 'declined'; createdUtc: string };
export type RoomAccess = { code: string; hostToken: string; screenToken: string };
export type Session = { code: string; title: string; phase: Phase; createdUtc: string; finishedUtc: string | null; playerCount: number };
export type SessionDetail = { title: string; finishedUtc: string | null; leaderboard: Standing[]; highlights: Highlight[];
  teamLeaderboard: TeamStanding[]; evening: EveningStats | null;
  questions: AnswerRecap[] };
export type HostAccount = { name: string; state: 'pending' | 'active' | 'revoked' | 'requested' | 'declined'; createdUtc: string;
  message?: string | null; contact?: string | null; decidedUtc?: string | null; displayName?: string | null;
  email?: string | null; emailConfirmedUtc?: string | null; mailStatus?: 'queued' | 'sending' | 'accepted' | 'retry' | 'failed' | null;
  requestId?: string | null; failedLogins?: number | null; lockedUntilUtc?: string | null };
export type HostProfile = { username: string; displayName: string };
export type HostInvite = { name: string; code: string; expiresUtc: string; displayName?: string | null };
export type HostAudit = { occurredUtc: string; name: string; action: 'created' | 'reissued' | 'reset' | 'revoked' | 'deleted'
  | 'requested' | 'email-confirmed' | 'approved' | 'declined' | 'password-set' | 'setup-expired' | 'request-expired'; actor: string;
  requestId?: string | null };
export type HostAuth = { authenticated: boolean; development: boolean; administrator: boolean; invitationEmail: boolean;
  assistant?: boolean; assistantSession?: string | null; accountEmail?: boolean; requestsOpen?: boolean; pendingRequests?: number | null; profile?: HostProfile | null };
export type AccountRequestAnswer = { confirmation: 'queued' | 'unavailable'; devToken: string | null };
export type AccountApproval = { mode: 'password-link' | 'existing-password'; mail: 'queued' | 'unavailable'; devToken: string | null };
export type AdminHost = { kind: 'administrator' | 'quizmaster' | 'unknown'; name: string | null; state: HostAccount['state'] | null;
  quizzes: number; sessions: number; players: number; lastActiveUtc: string | null; displayName?: string | null };
export type AdminOverview = { generatedUtc: string; requestsOpen: boolean; activeHosts: number;
  quizmasters: { active: number; invited: number; requested: number; declined: number; revoked: number };
  totals: { quizzes: number; sessions: number; liveSessions: number; finishedSessions: number; players: number; newFeedback: number };
  days: { date: string; sessions: number; players: number }[]; hosts: AdminHost[] };
export type AssistantQuota = { used: number; limit: number; tokens: number; tokenLimit: number; resetsUtc: string };
export type AssistantDay = { date: string; requests: number; modelCalls: number; tokens: number; accounts: number;
  limitHits: number; failures: number; drafts: number };
export type AssistantAccount = { kind: 'administrator' | 'quizmaster' | 'unknown'; name: string | null; displayName: string | null;
  state: HostAccount['state'] | null; todayRequests: number; todayTokens: number; todayLimitHits: number;
  status: 'normal' | 'high' | 'limited'; requests14: number; tokens14: number; limitHits14: number; daysLimited: number;
  lastUsedUtc: string | null };
export type AssistantBudgetDay = { date: string; costCents: number };
// Every amount is an ESTIMATE in euro cents, made from reported tokens and configured prices; Azure Cost Management has the real costs.
export type AssistantBudget = { month: string; spentCents: number; capCents: number; defaultCapCents: number; capOverridden: boolean;
  percent: number; state: 'ok' | 'warn50' | 'warn80' | 'stopped'; paused: boolean; calls: number; promptTokens: number;
  completionTokens: number; refusals: number; inputEuroPerMillion: number; outputEuroPerMillion: number; days: AssistantBudgetDay[] };
export type AssistantMonitor = { generatedUtc: string; enabled: boolean;
  limits: { dailyRequests: number; dailyTokens: number; globalRequests: number; globalTokens: number };
  budget: AssistantBudget;
  today: AssistantDay; days: AssistantDay[]; accounts: AssistantAccount[] };
export type ContactSource = 'participant' | 'website';
export type ContactAnswer = { saved: true; confirmation: 'email' | 'unavailable'; devToken?: string | null };
export type ContactOutcome = 'confirmed' | 'already' | 'expired' | 'unavailable';
export type ContactSummary = { generatedUtc: string; emailEnabled: boolean; hourlyMail: number;
  totals: { contacts: number; accountInterest: number; confirmed: number; pending: number; unsubscribed: number; queuedMails: number };
  sources: { participant: number; website: number }; languages: { nl: number; en: number; es: number };
  days: { date: string; contacts: number; confirmed: number }[] };
export type MailHealthState = 'ok' | 'attention' | 'problem';
export type MailHealthReason = 'not-configured' | 'failed' | 'stuck' | 'delayed' | 'budget' | 'retrying' | 'recent-failure';
export type MailFailureReason = 'not-configured' | 'address' | 'auth' | 'refused' | 'throttled' | 'provider' | 'timeout' | 'other';
export type MailHealth = { generatedUtc: string; state: MailHealthState; reasons: MailHealthReason[]; configured: boolean;
  counts: { pending: number; retrying: number; sending: number; sent: number; failed: number };
  oldestPendingSeconds: number | null; lastSentUtc: string | null; lastFailedUtc: string | null;
  lastFailureReason: MailFailureReason | null; usedThisHour: number; hourlyCap: number; transport: string };
export type SystemStatusLevel = 'ok' | 'warn' | 'bad' | 'unknown';
export type SystemSnapshot = { generatedUtc: string; overall: SystemStatusLevel;
  instance: { release: string | null; releaseShort: string | null; deployedUtc: string | null; environment: string; platform: 'app-service' | 'local';
    runtime: string | null; startedUtc: string; uptimeSeconds: number; instanceId: string | null };
  config: { key: string; status: SystemStatusLevel; code: string; detail: string | null }[];
  dependencies: { key: 'storage' | 'mail' | 'ai'; status: SystemStatusLevel; code: string; checkedUtc: string | null; latencyMs: number | null;
    okUtc: string | null; errorUtc: string | null; failure: string | null }[];
  counters: { requests: number; serverErrors: number; rateLimited: number; rateGroups: { group: string; count: number }[]; connections: number; rooms: number; players: number };
  mail: { state: MailHealthState; pending: number; retrying: number; sending: number; failed: number; oldestPendingSeconds: number | null;
    usedThisHour: number; hourlyCap: number; lastSentUtc: string | null } | null;
  errors: { atUtc: string; type: string; status: number; route: string }[];
  backup?: { running: boolean; lastSuccessUtc: string | null; lastAttemptUtc: string | null; failure: string | null; rows: number; retentionDays: number;
    tables: { table: string; rows: number }[] } | null };
export type NorthStarPoint = { period: string; evenings: number };
export type NorthStarSummary = { generatedUtc: string; minPlayers: number; minReveals: number; windowDays: number;
  funnel: { created: number; joined: number; revealed: number; finale: number; evenings: number; rehearsals: number };
  players: { value: number | null; evenings: number };
  daily: NorthStarPoint[]; weekly: NorthStarPoint[]; monthly: NorthStarPoint[];
  requests: { created: number; approved: number; declined: number; open: number; medianHours: number | null; maxHours: number | null };
  feedback: { total: number; rated: number; medianRating: number | null; wouldRepeat: number; trouble: number } };
export type PilotFeedbackRole = 'host' | 'player';
export type PilotFeedbackForm = { language: string; rating?: number; repeat?: 'yes' | 'maybe' | 'no'; improve?: string; trouble?: boolean;
  troubleText?: string; source?: 'friend' | 'search' | 'other' };
export type PilotFeedbackRoleSummary = { count: number; rated: number; average: number | null; median: number | null; ratings: number[];
  repeat: { yes: number; maybe: number; no: number }; trouble: { yes: number; no: number } };
export type PilotFeedbackSummary = { generatedUtc: string; retentionDays: number; total: number; host: PilotFeedbackRoleSummary; player: PilotFeedbackRoleSummary;
  languages: { nl: number; en: number; es: number }; sources: { friend: number; search: number; other: number; unanswered: number };
  weeks: { start: string; host: number; player: number }[];
  comments: { id: string; date: string; role: PilotFeedbackRole; language: string; kind: 'improve' | 'trouble'; text: string }[] };

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) { super(message); }
}

export const connectionLostMessage = () => tr('Verbinding wordt hersteld… je hoeft niets te doen.',
  'Reconnecting… no need to do anything.', 'Restableciendo la conexión… no tienes que hacer nada.');

async function request(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', token?: string, data?: object,
  signal?: AbortSignal, ifMatch?: string) {
  const headers = new Headers();
  if (token && path === '/rooms') headers.set('Authorization', `Bearer ${token}`);
  else if (token) headers.set('X-FriendsQuiz-Room', token);
  if (data) headers.set('Content-Type', 'application/json');
  if (ifMatch) headers.set('If-Match', ifMatch);
  if (method !== 'GET') headers.set('X-FriendsQuiz-Request', '1');
  const response = await fetch(`/api${path}`, {
    method, headers, body: data && JSON.stringify(data), signal,
    // App Service Authentication requires a same-origin referrer on authenticated writes.
    referrerPolicy: method === 'GET' ? 'no-referrer' : 'strict-origin',
  }).catch((reason: unknown) => {
    // Browsers word a dropped connection in English ("Failed to fetch", "Load failed"); an abort is not a connection problem.
    throw reason instanceof TypeError ? new Error(connectionLostMessage()) : reason;
  });
  if (!response.ok) {
    const problem: { title?: string; code?: string; until?: string } | null = response.headers.get('content-type')?.includes('application/problem+json')
      ? await response.json().catch(() => null) : null;
    // A 429 with a code is an assistant allowance the caller explains itself; any other 429 is the generic rate limit.
    if (response.status === 429 && !problem?.code)
      throw new ApiError(429, tr('Te veel verzoeken. Wacht even en probeer het opnieuw.', 'Too many requests. Wait a moment and try again.', 'Demasiadas solicitudes. Espera un momento y vuelve a intentarlo.'));
    // A restart or deploy answers with a bare 5xx from the proxy or the generic 500; GameErrors carry their own explanation.
    // Only the live room calls say "no need to do anything"; the editor and the admin console keep the status code.
    if (path.startsWith('/rooms/') && response.status >= 500 && (response.status === 500 || !problem?.title)) throw new ApiError(response.status, connectionLostMessage());
    if (problem?.title) throw new ApiError(response.status, gateMessage(problem.code, problem.until) ?? localizeBonusError(problem.title), problem.code);
    throw new ApiError(response.status, tr(`Het verzoek is mislukt (${response.status}).`, `The request failed (${response.status}).`, `La solicitud ha fallado (${response.status}).`));
  }
  return response;
}

export async function createRoom(key: string, data: {
  question: string; seconds: number; doublePoints: boolean; unanimityBonus: boolean;
}): Promise<RoomAccess> {
  return (await request('/rooms', 'POST', key, data)).json();
}

export async function joinRoom(code: string, name: string, avatar: string): Promise<{ token: string }> {
  return (await request(`/rooms/${encodeURIComponent(code)}/join`, 'POST', undefined, { name, avatar })).json();
}

export async function readRoom(code: string, token: string, signal?: AbortSignal): Promise<Game> {
  return (await request(`/rooms/${encodeURIComponent(code)}`, 'GET', token, undefined, signal)).json();
}

export async function controlRoom(code: string, token: string, action: Control, target?: string, name?: string, questionNumber?: number) {
  await request(`/rooms/${encodeURIComponent(code)}/control`, 'POST', token, { action, target, name, questionNumber });
}

export async function awardBonus(code: string, token: string, playerId: string, points: number) {
  await request(`/rooms/${encodeURIComponent(code)}/bonus-award`, 'POST', token, { playerId, points });
}

export async function voteInRoom(code: string, token: string, choice: string | string[], joker: boolean) {
  await request(`/rooms/${encodeURIComponent(code)}/vote`, 'POST', token,
    typeof choice === 'string' ? { answerId: choice, joker } : { order: choice, joker });
}

export async function typeAnswerInRoom(code: string, token: string, text: string, joker: boolean) {
  await request(`/rooms/${encodeURIComponent(code)}/vote`, 'POST', token, { text, joker });
}

export async function playMiniGame(code: string, token: string, action: MiniGameAction) {
  await request(`/rooms/${encodeURIComponent(code)}/minigame`, 'POST', token, action);
}

export async function chooseTeam(code: string, token: string, name: string) {
  await request(`/rooms/${encodeURIComponent(code)}/team`, 'POST', token, { name });
}

export async function setPlayerReady(code: string, token: string, ready: boolean) {
  await request(`/rooms/${encodeURIComponent(code)}/ready`, 'POST', token, { ready });
}

export async function suggestInRoom(code: string, token: string, text: string) {
  await request(`/rooms/${encodeURIComponent(code)}/suggestion`, 'POST', token, { text });
}

export async function createPairingCode(code: string, token: string): Promise<{ pairingCode: string; expiresUtc: string }> {
  return (await request(`/rooms/${encodeURIComponent(code)}/screen-code`, 'POST', token)).json();
}

export async function pairScreen(code: string, pairingCode: string): Promise<{ token: string }> {
  return (await request(`/rooms/${encodeURIComponent(code)}/pair-screen`, 'POST', undefined, { pairingCode })).json();
}

export async function requestScreen(code: string, signal: AbortSignal): Promise<{ token: string; approval: string }> {
  return (await request(`/rooms/${encodeURIComponent(code)}/screen-request`, 'POST', undefined, undefined, signal)).json();
}

export async function checkScreen(signal: AbortSignal) {
  await request('/screen/check', 'GET', undefined, undefined, signal);
}

export async function approveScreen(code: string, token: string, approval: string) {
  await request(`/rooms/${encodeURIComponent(code)}/approve-screen`, 'POST', token, { approval });
}

export async function submitPilotFeedback(code: string, token: string, data: PilotFeedbackForm) {
  await request(`/rooms/${encodeURIComponent(code)}/pilot-feedback`, 'POST', token, data);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : tr('Er ging iets mis. Probeer het opnieuw.', 'Something went wrong. Try again.', 'Algo ha salido mal. Vuelve a intentarlo.');
}

async function hostJson<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  data?: object, ifMatch?: string): Promise<T> {
  return (await request(`/host${path}`, method, undefined, data, undefined, ifMatch)).json();
}

export const assistantStorageKey = 'roundmates.assistant.v1';
export function clearAssistantHistory() {
  try { sessionStorage.removeItem(assistantStorageKey); } catch { /* storage may be unavailable */ }
}

export const hostApi = {
  appearance: async (signal?: AbortSignal): Promise<SavedAppearance> =>
    (await request('/appearance', 'GET', undefined, undefined, signal)).json(),
  saveAppearance: (settings: Appearance, version: string) =>
    hostJson<SavedAppearance>('/appearance', 'PUT', settings, version),
  siteSettings: () => hostJson<SiteSettingsView>('/admin/settings'),
  saveSiteSettings: (section: string, values: Record<string, unknown>, version: string) =>
    hostJson<SiteSettingsView>(`/admin/settings/${section}`, 'PUT', { values }, version),
  siteAudit: () => hostJson<SiteAuditEntry[]>('/admin/settings/audit'),
  notice: () => hostJson<NoticeView>('/admin/notice'),
  previewNotice: (draft: NoticeDraft) => hostJson<NonNullable<NoticeView['announcement']>>('/admin/notice/announcement/preview', 'POST', draft),
  publishNotice: (draft: NoticeDraft, version: string) => hostJson<NoticeView>('/admin/notice/announcement', 'PUT', draft, version),
  startMaintenance: (untilUtc: string | null, version: string) => hostJson<NoticeView>('/admin/notice/maintenance', 'PUT', { untilUtc }, version),
  stopNotice: () => hostJson<NoticeView>('/admin/notice/stop', 'POST'),
  auth: () => hostJson<HostAuth>('/auth'),
  login: async (key: string) => { await request('/host/login', 'POST', undefined, { key }); },
  logout: async () => { await request('/host/logout', 'POST'); clearAssistantHistory(); },
  accountLogin: async (name: string, password: string) => { await request('/host/account/login', 'POST', undefined, { name, password }); },
  redeem: async (code: string, password: string, displayName?: string) => { await request('/host/account/redeem', 'POST', undefined, { code, password, displayName }); },
  saveProfile: (displayName: string) => hostJson<HostProfile>('/account/profile', 'PUT', { displayName }),
  requestAccess: (data: { name: string; displayName?: string; message: string; email: string; language: string; leaveEmpty: string }) =>
    hostJson<AccountRequestAnswer>('/account/request', 'POST', data),
  confirmAccountEmail: (token: string) => hostJson<{ outcome: 'confirmed' | 'already' | 'expired' | 'unavailable' }>('/account/confirm', 'POST', { token }),
  resendAccountEmail: (name: string, email: string) => hostJson<AccountRequestAnswer>('/account/resend', 'POST', { name, email }),
  retryApprovalEmail: async (name: string) => { await request(`/host/accounts/${encodeURIComponent(name)}/retry-email`, 'POST'); },
  approveAccount: (name: string) => hostJson<AccountApproval>(`/accounts/${encodeURIComponent(name)}/approve`, 'POST'),
  declineAccount: async (name: string) => { await request(`/host/accounts/${encodeURIComponent(name)}/decline`, 'POST'); },
  setRequestsOpen: async (requestsOpen: boolean) => { await request('/host/access', 'PUT', undefined, { requestsOpen }); },
  adminOverview: () => hostJson<AdminOverview>('/admin/overview'),
  accounts: () => hostJson<HostAccount[]>('/accounts'),
  accountAudit: () => hostJson<HostAudit[]>('/accounts/audit'),
  requestAudit: (name: string) => hostJson<HostAudit[]>(`/accounts/${encodeURIComponent(name)}/audit`),
  createAccount: (name: string, displayName?: string) => hostJson<HostInvite>('/accounts', 'POST', { name, displayName }),
  sendInvite: async (code: string, recipient: string, language: import('./language').Language) => {
    await request('/host/accounts/email', 'POST', undefined, { code, recipient, language });
  },
  reissueInvite: (name: string) => hostJson<HostInvite>(`/accounts/${encodeURIComponent(name)}/invite`, 'POST'),
  resetAccount: (name: string) => hostJson<HostInvite>(`/accounts/${encodeURIComponent(name)}/reset`, 'POST'),
  revokeAccount: async (name: string) => { await request(`/host/accounts/${encodeURIComponent(name)}`, 'DELETE'); },
  deleteAccount: async (name: string) => { await request(`/host/accounts/${encodeURIComponent(name)}/data`, 'DELETE'); },
  quizzes: () => hostJson<SavedQuiz[]>('/quizzes'),
  miniGames: () => hostJson<MiniGameDefinition[]>('/minigames'),
  assistant: (data: { messages: { role: 'user' | 'assistant'; content: string }[]; language: string; assistantSession: string; context?: Quiz;
    contextId?: string; supportFor?: string; autoApply?: boolean }) =>
    hostJson<{ reply: string; draft?: Quiz | null; revision?: QuizRevision | null; proposal?: AdminProposal | null; usage: AssistantQuota }>('/assistant', 'POST', data),
  assistantUsage: () => hostJson<AssistantQuota>('/assistant/usage'),
  adminAssistant: () => hostJson<AssistantMonitor>('/admin/assistant'),
  setAssistantBudget: (change: { paused?: boolean; capCents?: number; resetCap?: boolean }) =>
    hostJson<AssistantBudget>('/admin/assistant/budget', 'PUT', change),
  adminContacts: () => hostJson<ContactSummary>('/admin/contacts'),
  adminMailHealth: () => hostJson<MailHealth>('/admin/mail-health'),
  adminSystem: () => hostJson<SystemSnapshot>('/admin/system'),
  adminSystemCheck: () => hostJson<SystemSnapshot>('/admin/system/check', 'POST'),
  adminNorthStar: () => hostJson<NorthStarSummary>('/admin/north-star'),
  adminInsights: (days: number) => hostJson<InsightsSnapshot>(`/admin/insights?days=${days}`),
  exportInsights: async (days: number) => (await request(`/host/admin/insights/export?days=${days}`, 'GET')).blob(),
  adminPilotFeedback: () => hostJson<PilotFeedbackSummary>('/admin/pilot-feedback'),
  deletePilotFeedback: async (id: string) => { await request('/host/admin/pilot-feedback/delete', 'POST', undefined, { id }); },
  exportContacts: async (audience: 'marketing' | 'accounts') => (await request(`/host/admin/contacts/export?audience=${audience}`, 'GET')).blob(),
  deleteContact: async (email: string) => { await request('/host/admin/contacts/delete', 'POST', undefined, { email }); },
  save: (quiz: Quiz, id?: string, version?: string) =>
    hostJson<SavedQuiz>(id ? `/quizzes/${id}` : '/quizzes', id ? 'PUT' : 'POST', quiz, version),
  duplicate: (id: string) => hostJson<SavedQuiz>(`/quizzes/${id}/duplicate`, 'POST'),
  importTemplate: (template: object) => hostJson<SavedQuiz>('/quizzes/import', 'POST', template),
  deleteQuiz: async (id: string) => { await request(`/host/quizzes/${id}`, 'DELETE'); },
  collaborators: (id: string) => hostJson<QuizCollaborator[]>(`/quizzes/${id}/collaborators`),
  share: (id: string, name: string) => hostJson<QuizCollaborator>(`/quizzes/${id}/collaborators`, 'POST', { name }),
  unshare: async (id: string, name: string) => {
    await request(`/host/quizzes/${id}/collaborators/${encodeURIComponent(name)}`, 'DELETE');
  },
  adminHelp: (id: string) => hostJson<AdminHelpActivity>(`/quizzes/${id}/admin-help`),
  setAdminHelp: (id: string, enabled: boolean, note?: string) =>
    hostJson<SavedQuiz>(`/quizzes/${id}/admin-help`, 'PUT', { enabled, note }),
  supportQuizzes: () => hostJson<SupportItem[]>('/admin/support'),
  supportAudit: () => hostJson<SupportEvent[]>('/admin/support/audit'),
  openSupport: (owner: string, id: string) => hostJson<SupportQuiz>(`/admin/support/${encodeURIComponent(owner)}/${id}`),
  saveSupport: (owner: string, id: string, quiz: Quiz, version: string) =>
    hostJson<SavedQuiz>(`/admin/support/${encodeURIComponent(owner)}/${id}`, 'PUT', quiz, version),
  setSupportStatus: (owner: string, id: string, status: SupportStatus) =>
    hostJson<SupportItem>(`/admin/support/${encodeURIComponent(owner)}/${id}/status`, 'PUT', { status }),
  chat: (id: string, after?: string) =>
    hostJson<ChatView>(`/quizzes/${id}/support-chat${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  chatPost: (id: string, text: string) => hostJson<ChatView>(`/quizzes/${id}/support-chat`, 'POST', { text }),
  chatRequest: (id: string, text: string) =>
    hostJson<{ chat: ChatView; saved: SavedQuiz }>(`/quizzes/${id}/support-chat/request`, 'POST', { text }),
  chatStatus: (id: string, status: 'open' | 'resolved') =>
    hostJson<ChatView>(`/quizzes/${id}/support-chat/status`, 'PUT', { status }),
  chatClear: async (id: string) => { await request(`/host/quizzes/${id}/support-chat`, 'DELETE'); },
  chats: () => hostJson<ChatSummary[]>('/support-chats'),
  supportChat: (owner: string, id: string, after?: string) =>
    hostJson<ChatView>(`/admin/support/${encodeURIComponent(owner)}/${id}/chat${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  supportChatPost: (owner: string, id: string, text: string) =>
    hostJson<ChatView>(`/admin/support/${encodeURIComponent(owner)}/${id}/chat`, 'POST', { text }),
  supportChatStatus: (owner: string, id: string, status: 'open' | 'resolved') =>
    hostJson<ChatView>(`/admin/support/${encodeURIComponent(owner)}/${id}/chat/status`, 'PUT', { status }),
  feedback: () => hostJson<FeedbackItem[]>('/feedback'),
  submitFeedback: (category: FeedbackItem['category'], title: string, details: string) =>
    hostJson<FeedbackItem>('/feedback', 'POST', { category, title, details }),
  updateFeedback: (item: FeedbackItem, status: FeedbackItem['status']) =>
    hostJson<FeedbackItem>(`/feedback/${encodeURIComponent(item.owner)}/${item.id}`, 'PUT', { status }),
  play: (id: string) => hostJson<RoomAccess>(`/quizzes/${id}/play`, 'POST'),
  sessions: () => hostJson<Session[]>('/sessions'),
  session: (code: string) => hostJson<SessionDetail>(`/sessions/${code}`),
  resume: (code: string) => hostJson<RoomAccess>(`/sessions/${code}/access`, 'POST'),
  issueScoreboardToken: (code: string) => hostJson<{ token: string; expiresUtc: string | null }>(`/sessions/${code}/scoreboard-token`, 'POST'),
  revokeScoreboardToken: async (code: string) => { await request(`/host/sessions/${code}/scoreboard-token`, 'DELETE'); },
  deleteSession: async (code: string) => { await request(`/host/sessions/${code}`, 'DELETE'); },
};

/** The public "leave your address" forms and the links in the confirmation mail. None of them needs a sign-in. */
export const contactApi = {
  save: async (data: { email: string; language: string; source: ContactSource; accountInterest: boolean; marketing: boolean; leaveEmpty?: string }): Promise<ContactAnswer> =>
    (await request('/contacts', 'POST', undefined, data)).json(),
  confirm: async (token: string): Promise<{ outcome: ContactOutcome }> =>
    (await request('/contacts/confirm', 'POST', undefined, { token })).json(),
  unsubscribe: async (token: string) => { await request('/contacts/unsubscribe', 'POST', undefined, { token }); },
  erase: async (token: string) => { await request('/contacts/delete', 'POST', undefined, { token }); },
};

export function enterHostRoom(room: RoomAccess) {
  localStorage.setItem(`friendsquiz:host:${room.code}`, room.hostToken);
  localStorage.setItem(`friendsquiz:display:${room.code}`, room.screenToken);
  offerStartGuide(room.code);
  location.assign(`/?host=${room.code}`);
}
import { english, localizeError, tr } from './language';
import { gateMessage } from './siteGate';
import type { SiteAuditEntry, SiteSettingsView } from './AdminSettings';
import type { NoticeDraft, NoticeView } from './AdminNotice';

function localizeBonusError(message: string) {
  const errors: Record<string, string> = {
    'Kies voor de bonusfinale een maximum van 1 tot 10 punten.': 'Choose a bonus finale limit from 1 to 10 points.',
    'Gebruik een bonusopdracht van 1 tot 160 tekens.': 'Use a bonus task of 1 to 160 characters.',
    'Bevestig voor iedere speler de bonuspunten, ook nul punten.': 'Confirm the bonus points for every player, including zero.',
    'Er zijn geen spelers voor de bonusfinale.': 'No players are eligible for the bonus finale.',
    'De bonusfinale is niet actief.': 'The bonus finale is not active.',
    'Kies een speler die meedoet aan de bonusfinale.': 'Choose a player eligible for the bonus finale.',
    'Kies een geldig aantal bonuspunten.': 'Choose a valid number of bonus points.',
    'De bonuspunten voor deze speler zijn al bevestigd.': 'This player’s bonus points have already been confirmed.',
  };
  return english && errors[message] ? errors[message] : localizeError(message);
}
