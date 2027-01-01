import { Children, type DragEvent, type FormEvent, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { ApiError, clearAssistantHistory, enterHostRoom, errorMessage, hostApi, type AdminHelp, type Quiz, type QuizQuestion, type QuizRevision, type QuizRound, type SavedQuiz,
  type Session, type SessionDetail, type Theme, type QuestionMode,
  type FeedbackItem, type QuizCollaborator, type MiniGameDefinition, type SocialLevel } from './api';
import { language, locale, tr, type Language } from './language';
import { useSite } from './siteSettings';
import { quizTemplatesFor, quizTemplateTopics } from './quizTemplates';
import { regularTemplatesPerTopic, socialTemplateCount, templatesPerLanguage } from './templateCounts';
import { BorrelRules } from './BorrelRules';
import { socialLevels, socialMoodHint, socialMoodName } from './socialMoods';
import { BonusFinaleEditor } from './BonusFinale';
import { LobbyMusicFields, spotifyPlaylistUrl } from './LobbyMusic';
import { AnswerHistory } from './AnswerHistory';
import { MemoryPhoto } from './MemoryPhoto';
import { QuestionPresentation, QuizPresentation } from './PresentationEditor';
import { SecretFinale } from './SecretFinale';
import { RequestSteps, type RequestStage } from './RequestSteps';
import { Assistant, type AssistantRequest, type DraftOptions } from './Assistant';
import { SpreadsheetImport } from './SpreadsheetImport';
import { AdminHelpSwitch } from './AdminHelpSwitch';
import { type HelpChat, QuizHelp, useHelpChats } from './SupportChat';
import { EmptyArt } from './BrandArt';
import { HostQuickstart } from './HostQuickstart';
import { applyRevision, fingerprint, type RevisionTarget } from './assistantRevision';
import { editorMode, modeChips } from './questionModes';
import { EveningOverview, TeamScores } from './EveningOverview';
import { sampleQuiz } from './sample';
import { youtubeVideo } from './musicFragments';
import { hostDisplayNameHint, hostNameHint, hostNamePattern } from './hostNames';
import { type BackupStatus, clearBackups, type EditorBackup, listBackups, newBackupKey, refillPhotos, removeBackup, writeBackup } from './editorBackup';
import './library.css';
import './editor.css';
import { confirmDialog } from './confirm';

const QuizPreview = lazy(() => import('./QuizPreview'));
const QuickstartChoice = lazy(() => import('./QuickstartChoice'));
const formatWhen = (iso: string) => new Date(iso).toLocaleString(locale,
  { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const roundsLabel = (count: number) => tr(`${count} ${count === 1 ? 'ronde' : 'rondes'}`, `${count} ${count === 1 ? 'round' : 'rounds'}`, `${count} ${count === 1 ? 'ronda' : 'rondas'}`);
export const questionsLabel = (count: number) => tr(`${count} ${count === 1 ? 'vraag' : 'vragen'}`, `${count} ${count === 1 ? 'question' : 'questions'}`, `${count} ${count === 1 ? 'pregunta' : 'preguntas'}`);
const miniGameName = (game: MiniGameDefinition) => tr(game.name, game.englishName, game.spanishName ?? game.englishName);
const miniGameDescription = (game: MiniGameDefinition) => tr(game.description, game.englishDescription, game.spanishDescription ?? game.englishDescription);
const difficultyName = (level: string) => ({
  easy: tr('Basis', 'Easy', 'Fácil'), medium: tr('Standaard', 'Standard', 'Estándar'),
  hard: tr('Uitdagend', 'Challenging', 'Difícil'),
}[level] ?? level);
const miniDifficultyDescription = (game: MiniGameDefinition | undefined, level: string) => {
  const option = game?.levels.find(item => item.id === level);
  return option ? tr(option.description.dutch, option.description.english, option.description.spanish) : '';
};
const mediaLabels = {
  image: tr('Afbeelding', 'Image', 'Imagen'),
  memory: tr('Herinneringsfoto', 'Memory photo', 'Foto de un recuerdo'),
  audio: tr('Audio', 'Audio', 'Audio'),
  video: tr('Video', 'Video', 'Vídeo'),
  youtube: 'YouTube',
};
const countQuestions = (quiz: Quiz) => quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
const blankQuestion = (): QuizQuestion => ({ text: '', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] });
const blankRound = (): QuizRound => ({ name: '', description: '', multiplier: 1, questions: [blankQuestion()] });
const blankQuiz = (): Quiz => ({ title: '', theme: 'party', language, draft: true, anonymous: false, hostVotes: false, doubleFinale: false, rounds: [blankRound()] });
const questionModes = {
  majority: tr('Wie van jullie? (spelersnamen)', 'Who among you? (player names)', '¿Quién de vosotros? (nombres de participantes)'),
  poll: tr('Meerderheidspeiling (eigen antwoorden)', 'Majority poll (custom answers)', 'Encuesta por mayoría (respuestas propias)'),
  trivia: tr('Kennisvraag: juist antwoord', 'Trivia: correct answer', 'Pregunta de conocimientos: respuesta correcta'),
  open: tr('Open antwoorden en stemmen', 'Open answers and voting', 'Respuestas abiertas y votación'),
  ranking: tr('Zet op volgorde', 'Put in order', 'Ordenar'),
  herd: tr('Zelfde antwoord (spelers typen zelf)', 'Same answer (players type their own)', 'Misma respuesta (los participantes escriben la suya)'),
  minigame: tr('Minigame', 'Mini-game', 'Minijuego'),
} satisfies Record<QuestionMode, string>;
// A saved quiz carries its stored state along (version, last change, consent for administrators) so the switch can act on it.
export type Editing = { id?: string; version?: string; updatedUtc?: string; sharedWithMe?: boolean; adminHelp?: AdminHelp | null; quiz: Quiz };
type Move = { round: number; question?: number };
type Issue = { field: string; text: string };

// The quickstart plays the published quiz that was edited last, not the alphabetically first one.
const latestPublished = (quizzes: SavedQuiz[]) => quizzes.filter(item => !item.quiz.draft)
  .reduce<SavedQuiz | undefined>((best, item) => !best || item.updatedUtc > best.updatedUtc ? item : best, undefined);

// Unfinished drafts first, then the most recently edited quiz.
const libraryOrder = (quizzes: SavedQuiz[]) => [...quizzes].sort((a, b) =>
  Number(b.quiz.draft) - Number(a.quiz.draft) || (a.updatedUtc < b.updatedUtc ? 1 : a.updatedUtc > b.updatedUtc ? -1 : 0));

// Returning hosts see their own quizzes before the starters; keys from toArray keep both blocks mounted when the order flips.
function LibraryOrder({ returning, children }: { returning: boolean; children: ReactNode }) {
  const [starters, library] = Children.toArray(children);
  return <>{returning ? [library, starters] : [starters, library]}</>;
}

const filled = (items: string[]) => items.map(item => item.trim()).filter(Boolean);
const validUrl = (value: string) => {
  try { return Boolean(new URL(value)); } catch { return false; }
};

// Mirrors the server's publish rules so the host hears what is missing before pressing Publiceren.
function publishIssues(quiz: Quiz, miniGames: MiniGameDefinition[]): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, nl: string, en: string, es: string) => issues.push({ field, text: tr(nl, en, es) });
  if (!quiz.title.trim()) add('title', 'Geef de quiz een titel.', 'Give the quiz a title.', 'Pon un título al concurso.');
  if (quiz.lobbyMusic?.mode === 'spotify' && !spotifyPlaylistUrl(quiz.lobbyMusic.url ?? ''))
    add('lobby-music-url', 'Gebruik een geldige Spotify-playlistlink.', 'Use a valid Spotify playlist link.', 'Usa un enlace válido a una playlist de Spotify.');
  if (quiz.lobbyMusic?.mode === 'custom') {
    const link = quiz.lobbyMusic.url?.trim() ?? '';
    if (!validUrl(link) || !link.startsWith('https://'))
      add('lobby-music-url', 'Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.',
        'Use a direct public HTTPS audio link for lobby music.', 'Usa un enlace HTTPS público y directo a un archivo de audio para la música de espera.');
    else {
      const url = new URL(link);
      if (!url.hostname.includes('.') || url.username || url.password)
        add('lobby-music-url', 'Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.',
          'Use a direct public HTTPS audio link for lobby music.', 'Usa un enlace HTTPS público y directo a un archivo de audio para la música de espera.');
    }
  }
  const teams = (quiz.teams ?? []).map(team => team.trim().toLowerCase());
  if (teams.length === 1) add('teams', 'Gebruik minstens twee teams, of laat de teams leeg.', 'Use at least two teams, or leave the teams empty.', 'Usa al menos dos equipos o deja los equipos vacíos.');
  else if (teams.length > 6) add('teams', 'Gebruik maximaal zes teams.', 'Use at most six teams.', 'Usa como máximo seis equipos.');
  else if (new Set(teams).size !== teams.length) add('teams', 'Geef elk team een eigen naam.', 'Give every team its own name.', 'Pon un nombre distinto a cada equipo.');
  if (quiz.bonusFinale) {
    const prompt = quiz.bonusFinale.prompt.trim();
    if (prompt.length < 1 || prompt.length > 160) add('bonus-finale', 'Schrijf een bonusopdracht van 1 tot 160 tekens.', 'Write a bonus task of 1 to 160 characters.', 'Escribe una tarea de bonificación de entre 1 y 160 caracteres.');
    else if (!Number.isInteger(quiz.bonusFinale.pointsCap) || quiz.bonusFinale.pointsCap < 1 || quiz.bonusFinale.pointsCap > 10)
      add('bonus-finale', 'Kies voor de bonusfinale een maximum van 1 tot 10 punten.', 'Choose a bonus finale limit from 1 to 10 points.', 'Elige un máximo de entre 1 y 10 puntos para la final de bonificación.');
  }
  quiz.rounds.forEach((round, ri) => {
    if (!round.name.trim()) add(`round-${ri}-name`, `Geef ronde ${ri + 1} een naam.`, `Name round ${ri + 1}.`, `Pon un nombre a la ronda ${ri + 1}.`);
    if (!Number.isInteger(round.multiplier) || round.multiplier < 1 || round.multiplier > 5)
      add(`round-${ri}-multiplier`, `Kies bij ronde ${ri + 1} een vermenigvuldiger van 1 tot 5.`, `Choose a multiplier from 1 to 5 for round ${ri + 1}.`, `Elige un multiplicador de entre 1 y 5 para la ronda ${ri + 1}.`);
    round.questions.forEach((question, qi) => {
      const id = `q-${ri}-${qi}`;
      const nl = quiz.rounds.length > 1 ? `ronde ${ri + 1}, vraag ${qi + 1}` : `vraag ${qi + 1}`;
      const en = quiz.rounds.length > 1 ? `round ${ri + 1}, question ${qi + 1}` : `question ${qi + 1}`;
      const es = quiz.rounds.length > 1 ? `la ronda ${ri + 1}, pregunta ${qi + 1}` : `la pregunta ${qi + 1}`;
      const mode = editorMode(question);
      const minimum = miniGames.find(game => game.id === question.miniGame)?.minimumSeconds ?? 5;
      if (!question.text.trim()) add(`${id}-text`, `Schrijf de tekst van ${nl}.`, `Write the text of ${en}.`, `Escribe el texto de ${es}.`);
      if (!(question.seconds >= minimum && question.seconds <= 180))
        add(`${id}-seconds`, `Kies bij ${nl} een tijd van ${minimum} tot 180 seconden.`, `Choose a time of ${minimum} to 180 seconds for ${en}.`, `Elige un tiempo de entre ${minimum} y 180 segundos para ${es}.`);
      const answers = filled(question.answers);
      const lower = answers.map(answer => answer.toLowerCase());
      if ((mode === 'poll' || mode === 'trivia') && answers.length < 2)
        add(`${id}-answers`, `Geef ${nl} minstens twee antwoorden.`, `Give ${en} at least two answers.`, `Añade al menos dos respuestas a ${es}.`);
      else if (mode === 'ranking' && (answers.length < 3 || answers.length > 6))
        add(`${id}-answers`, `Zet bij ${nl} 3 tot 6 antwoorden op volgorde.`, `Put 3 to 6 answers in order for ${en}.`, `Ordena entre 3 y 6 respuestas para ${es}.`);
      else if (answers.length > 12) add(`${id}-answers`, `Gebruik bij ${nl} maximaal 12 antwoorden.`, `Use at most 12 answers for ${en}.`, `Usa como máximo 12 respuestas para ${es}.`);
      else if (new Set(lower).size !== lower.length) add(`${id}-answers`, `Gebruik bij ${nl} elk antwoord maar één keer.`, `Use every answer only once for ${en}.`, `Usa cada respuesta una sola vez en ${es}.`);
      else if (answers.some(answer => answer.length > 50)) add(`${id}-answers`, `Houd de antwoorden bij ${nl} onder de 50 tekens.`, `Keep the answers for ${en} under 50 characters.`, `Mantén las respuestas de ${es} por debajo de 50 caracteres.`);
      else if (mode === 'trivia' && !lower.includes((question.correctAnswer ?? '').trim().toLowerCase()))
        add(`${id}-correct`, `Kies het juiste antwoord bij ${nl}.`, `Choose the correct answer for ${en}.`, `Elige la respuesta correcta para ${es}.`);
      const media = mode === 'minigame' ? null : question.media;
      if (media?.kind === 'memory' && !media.url) add(`${id}-media-url`, `Kies een foto bij ${nl}.`, `Choose a photo for ${en}.`, `Elige una foto para ${es}.`);
      else if (media && media.kind !== 'memory') {
        if (!media.url.trim()) add(`${id}-media-url`, `Plak een link bij de media van ${nl}.`, `Paste a link for the media of ${en}.`, `Pega un enlace al contenido multimedia de ${es}.`);
        else if (!validUrl(media.url.trim())) add(`${id}-media-url`, `Begin de link bij ${nl} met https://.`, `Start the link for ${en} with https://.`, `Empieza el enlace de ${es} con https://.`);
      }
      if (media && !media.description.trim())
        add(`${id}-media-description`, `Omschrijf de media bij ${nl}, zodat iedereen weet wat er te zien of horen is.`, `Describe the media for ${en} so everyone knows what it shows.`, `Describe el contenido multimedia de ${es} para que todos sepan qué se ve o se oye.`);
      if (media?.fragmentStartSeconds != null && (!Number.isInteger(media.fragmentStartSeconds) ||
        media.fragmentStartSeconds < 0 || media.fragmentStartSeconds > 7200 || !['audio', 'youtube'].includes(media.kind)))
        add(`${id}-fragment-start`, 'Kies voor een muziekfragment een starttijd van 0 tot 7200 seconden en audio of YouTube.',
          'For a music fragment, choose a start time from 0 to 7200 seconds and audio or YouTube.',
          'Para un fragmento musical, elige un inicio de entre 0 y 7200 segundos y audio o YouTube.');
      if (media?.fragmentStartSeconds != null && URL.canParse(media.url)) {
        const host = new URL(media.url).hostname;
        if (host === 'spotify.com' || host.endsWith('.spotify.com') ||
          media.kind === 'audio' && (['youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(host) || host.endsWith('.youtube.com')))
          add(`${id}-media-url`, 'Gebruik YouTube of een direct audiobestand waarvoor je toestemming hebt; Spotify-fragmenten worden niet ondersteund.',
            'Use YouTube or a direct audio file you have permission to play; Spotify fragments are not supported.',
            'Usa YouTube o un archivo de audio directo que tengas permiso para reproducir; los fragmentos de Spotify no son compatibles.');
      }
    });
  });
  return issues;
}

function preparationSteps(quiz: Quiz, issues: Issue[], published: boolean) {
  const details = Boolean(quiz.title.trim()) &&
    !issues.some(issue => !issue.field.startsWith('round-') && !issue.field.startsWith('q-'));
  const rounds = quiz.rounds.length > 0 && !issues.some(issue => issue.field.startsWith('round-'));
  const questions = countQuestions(quiz) > 0 && !issues.some(issue => issue.field.startsWith('q-'));
  return [
    { label: tr('Quizdetails', 'Quiz details', 'Datos del concurso'), complete: details },
    { label: tr('Rondes', 'Rounds', 'Rondas'), complete: rounds },
    { label: tr('Vragen', 'Questions', 'Preguntas'), complete: questions },
    { label: tr('Gepubliceerd', 'Published', 'Publicado'), complete: details && rounds && questions && published },
  ];
}

function PreparationProgress({ quiz, issues, published, compact = false, next }: {
  quiz: Quiz; issues: Issue[]; published: boolean; compact?: boolean; next?: () => void;
}) {
  const steps = preparationSteps(quiz, issues, published);
  const complete = steps.filter(step => step.complete).length;
  const count = tr(`${complete} van ${steps.length} stappen`, `${complete} of ${steps.length} steps`,
    `${complete} de ${steps.length} pasos`);
  const hint = complete === steps.length
    ? tr('Gepubliceerd en klaar om te spelen.', 'Published and ready to play.', 'Publicado y listo para jugar.')
    : issues.length > 0 ? issues[0].text
      : tr('Controleer je quiz en publiceer om te kunnen spelen.', 'Review your quiz and publish before playing.',
        'Revisa el concurso y publícalo antes de jugar.');
  return <div className="quiz-preparation" data-compact={compact} data-complete={complete === steps.length}>
    <div className="preparation-heading">
      <strong>{tr('Voorbereiding', 'Preparation', 'Preparación')}</strong><span>{count}</span>
    </div>
    <progress max={steps.length} value={complete} aria-valuetext={count}
      aria-label={tr('Voortgang van de voorbereiding', 'Preparation progress', 'Progreso de preparación')} />
    {!compact && <ol className="preparation-steps" role="list">{steps.map((step, index) => <li key={index} data-complete={step.complete}>
      <span className="preparation-marker" aria-hidden="true">{step.complete ? '✓' : index + 1}</span>
      <span><span className="sr-only">{step.complete ? tr('Afgerond', 'Complete', 'Completado') : tr('Nog te doen', 'To do', 'Pendiente')}: </span>{step.label}</span>
    </li>)}</ol>}
    {!compact && next && issues.length > 0
      ? <button type="button" className="preparation-next" onClick={next}>{hint}<span aria-hidden="true"> →</span></button>
      : <p className="preparation-hint">{hint}</p>}
  </div>;
}

function focusField(form: HTMLElement | null, field: string) {
  const target = form?.querySelector<HTMLElement>(`[data-field="${field}"]`);
  if (!target) return;
  for (let parent = target.closest('details'); parent; parent = parent.parentElement?.closest('details') ?? null) parent.open = true;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'center' });
}

function CheckRow({ id, label, hint, checked, onChange }: {
  id: string; label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return <div className="check-field">
    <label className="check-row"><input type="checkbox" checked={checked} aria-describedby={hint ? `${id}-hint` : undefined}
      onChange={event => onChange(event.target.checked)} /><span>{label}</span></label>
    {hint && <small className="check-hint" id={`${id}-hint`}>{hint}</small>}
  </div>;
}

function moved<T>(items: T[], from: number, to: number) {
  if (from === to || from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const result = [...items];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

export function HostDashboard() {
  const [auth, setAuth] = useState<Awaited<ReturnType<typeof hostApi.auth>> | null>(null);
  const [quizzes, setQuizzes] = useState<SavedQuiz[]>([]);
  const [miniGames, setMiniGames] = useState<MiniGameDefinition[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [initialQuiz, setInitialQuiz] = useState<Quiz | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [assistantRequest, setAssistantRequest] = useState<AssistantRequest | null>(null);
  const [reveal, setReveal] = useState(0);
  const [editConflict, setEditConflict] = useState(false);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [requestStage, setRequestStage] = useState<RequestStage>('before');
  const [loaded, setLoaded] = useState(false);
  const helpChats = useHelpChats(auth?.authenticated === true && !auth.administrator);
  const [startTopic] = useState(() => {
    const topic = new URLSearchParams(location.search).get('topic');
    return quizTemplateTopics.some(entry => entry.id === topic) ? topic : null;
  });
  const [startQuiz] = useState(() => new URLSearchParams(location.search).get('quiz'));
  const [templateTopic, setTemplateTopic] = useState(startTopic ?? 'packs');
  const [templateLanguage, setTemplateLanguage] = useState<Language | 'all'>(language);
  const [eveningPacks, setEveningPacks] = useState<typeof import('./eveningPacks') | null>(null);
  const templateChooser = useRef<HTMLDetailsElement>(null);
  const dirty = editing !== null && editing.quiz !== initialQuiz;
  const [backups, setBackups] = useState<EditorBackup[]>([]);
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const backupKey = useRef<string | null>(null);
  const pendingBackup = useRef<(() => void) | null>(null);
  const backupOwner = auth?.authenticated ? auth.profile?.username ?? 'admin' : null;
  const inviting = new URLSearchParams(location.search).get('invite') === '1';
  const activating = new URLSearchParams(location.search).get('activate') === '1';
  const requesting = new URLSearchParams(location.search).get('request') === '1';
  const startChoice = new URLSearchParams(location.search).get('start') === '1';
  const templateLanguages: Language[] = templateLanguage === 'all' ? ['nl', 'en', 'es'] : [templateLanguage];
  const languageLabel = (value: Language) => ({ nl: 'Nederlands', en: 'English', es: 'Español' })[value];

  async function mayLeave() {
    return !dirty || await confirmDialog(tr('Niet-opgeslagen wijzigingen weggooien?', 'Discard unsaved changes?', '¿Descartar los cambios sin guardar?'),
      tr('Weggooien', 'Discard', 'Descartar'));
  }

  // A fresh editor remounts so uncontrolled fields restart; a save keeps the form (and the host's place in it).
  function openEditor(next: Editing | null, fresh = true) {
    setEditing(next);
    setInitialQuiz(next?.quiz ?? null);
    setEditConflict(false);
    if (fresh) {
      setEditorKey(key => key + 1);
      resetBackup(next ? newBackupKey(next.id) : null);
    }
  }

  // Drops the current editor's local copy (saved or deliberately discarded) and starts the next one.
  function resetBackup(nextKey: string | null) {
    pendingBackup.current = null;
    const key = backupKey.current;
    if (key) {
      removeBackup(key);
      setBackups(list => list.filter(item => item.key !== key));
    }
    backupKey.current = nextKey;
    setBackupStatus(null);
  }

  useEffect(() => {
    const key = backupKey.current;
    if (!editing || !dirty || !backupOwner || !key) return;
    const { id: quizId, version, updatedUtc, quiz } = editing;
    const write = () => {
      if (pendingBackup.current !== write) return;
      pendingBackup.current = null;
      setBackupStatus(writeBackup(key, { owner: backupOwner, quizId, version, updatedUtc, quiz }));
    };
    pendingBackup.current = write;
    const timer = window.setTimeout(write, 800);
    return () => {
      window.clearTimeout(timer);
      if (pendingBackup.current === write) pendingBackup.current = null;
    };
  }, [editing, dirty, backupOwner]);

  useEffect(() => {
    const flush = () => pendingBackup.current?.();
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  async function restoreBackup(backup: EditorBackup) {
    if (!await mayLeave()) return;
    const saved = quizzes.find(item => item.id === backup.quizId);
    const quiz = backup.photosDropped && saved ? refillPhotos(backup.quiz, saved.quiz) : backup.quiz;
    // Keep the version the work started from: a newer saved version is never overwritten without choosing that.
    const newer = saved !== undefined && saved.updatedUtc !== backup.updatedUtc;
    startEditing(saved ? { id: saved.id, version: newer ? backup.version : saved.version, updatedUtc: backup.updatedUtc,
      sharedWithMe: saved.sharedWithMe, adminHelp: saved.adminHelp, quiz } : { quiz });
    setInitialQuiz(saved?.quiz ?? null);
    setEditConflict(newer);
    backupKey.current = backup.key;
    setBackups(list => list.filter(item => item.key !== backup.key));
    const lostPhotos = backup.photosDropped && quiz.rounds.some(round => round.questions.some(question => question.media?.kind === 'memory' && !question.media.url));
    flash([newer
      ? tr('Hersteld, maar er is intussen een nieuwere versie opgeslagen. Onderaan bewaar je jouw versie als concept of laad je de nieuwste.',
        'Restored, but a newer version was saved in the meantime. At the bottom you can save your version as a draft or load the latest.',
        'Recuperado, pero mientras tanto se guardó una versión más reciente. Abajo puedes guardar tu versión como borrador o cargar la última.')
      : backup.quizId && !saved
        ? tr('De oorspronkelijke quiz bestaat niet meer. Je wijzigingen staan als nieuwe quiz in de editor.',
          'The original quiz no longer exists. Your changes are in the editor as a new quiz.', 'El concurso original ya no existe. Tus cambios están en el editor como un concurso nuevo.')
        : tr('Je wijzigingen staan weer in de editor. Sla ze op om ze te bewaren.', 'Your changes are back in the editor. Save to keep them.',
          'Tus cambios vuelven a estar en el editor. Guárdalos para conservarlos.'),
    lostPhotos ? tr('Voeg de ontbrekende herinneringsfoto’s opnieuw toe.', 'Add the missing memory photos again.', 'Vuelve a añadir las fotos de recuerdo que faltan.') : '']
      .filter(Boolean).join(' '));
  }

  function discardBackup(backup: EditorBackup) {
    if (discarding !== backup.key) {
      setDiscarding(backup.key);
      return;
    }
    removeBackup(backup.key);
    setBackups(list => list.filter(item => item.key !== backup.key));
    setDiscarding(null);
  }

  function signOutBackups() {
    pendingBackup.current = null;
    clearBackups();
    setBackups([]);
  }

  function startEditing(next: Editing) {
    openEditor(next);
    setReveal(count => count + 1);
  }

  useEffect(() => {
    if (!reveal) return;
    const section = document.getElementById('quiz-editor');
    section?.scrollIntoView({ block: 'start' });
    document.getElementById('editor-title')?.focus({ preventScroll: true });
  }, [reveal]);

  useEffect(() => { if (!editing) setAssistantRequest(null); }, [editing]);
  // The evening packs live in their own chunk so they stay out of the entry bundle.
  useEffect(() => { void import('./eveningPacks').then(setEveningPacks); }, []);

  // Success messages fade after a while; errors stay until the next action.
  function flash(text: string) {
    setMessage(text);
    window.setTimeout(() => setMessage(current => current === text ? '' : current), 8000);
  }

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function load() {
    const identity = await hostApi.auth();
    // Quizmaster invitations now live in the admin console.
    if (identity.authenticated && identity.administrator && inviting) {
      location.replace('/?host=admin&tab=quizmasters');
      return;
    }
    setAuth(identity);
    if (identity.authenticated) {
      const [saved, played, submissions, games] = await Promise.all([
        hostApi.quizzes(), hostApi.sessions(), hostApi.feedback(), hostApi.miniGames(),
      ]);
      setQuizzes(saved);
      setSessions(played);
      setFeedback(submissions);
      setMiniGames(games);
      setBackups(listBackups(identity.profile?.username ?? 'admin').filter(item => item.key !== backupKey.current));
      setLoaded(true);
    } else setLoaded(false);
  }

  function showTemplates() {
    const chooser = templateChooser.current;
    if (!chooser) return;
    chooser.open = true;
    chooser.scrollIntoView({ block: 'nearest' });
    chooser.querySelector('summary')?.focus();
  }

  useEffect(() => { void load().catch(reason => setError(errorMessage(reason))); }, []);

  // Open the requested quiz or template topic once the signed-in library has loaded.
  const deepLink = useRef(startTopic !== null || startQuiz !== null);
  useEffect(() => {
    if (!loaded || !deepLink.current) return;
    deepLink.current = false;
    if (startQuiz !== null) {
      const saved = quizzes.find(quiz => quiz.id === startQuiz);
      if (saved) startEditing(saved);
      else setError(tr('Deze quiz is niet beschikbaar in je bibliotheek.', 'This quiz is not available in your library.',
        'Este concurso no está disponible en tu biblioteca.'));
    } else showTemplates();
  }, [loaded]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (reason) {
      const expired = reason instanceof ApiError && reason.status === 401 && editing;
      if (expired) pendingBackup.current?.();
      setError(expired
        ? backupStatus !== 'failed'
          ? tr('Je sessie is verlopen. Open Roundmates in een nieuw tabblad, meld je aan en kom hier terug om op te slaan. Je wijzigingen staan ook als noodkopie op dit apparaat: na opnieuw laden en aanmelden kun je ze herstellen.',
            'Your session has expired. Open Roundmates in a new tab, sign in and come back here to save. A backup of your changes is also kept on this device: after reloading and signing in you can restore them.',
            'Tu sesión ha caducado. Abre Roundmates en una pestaña nueva, inicia sesión y vuelve aquí para guardar. Además, hay una copia de tus cambios en este dispositivo: puedes recuperarla tras recargar e iniciar sesión.')
          : tr('Je sessie is verlopen. Open Roundmates in een nieuw tabblad, meld je aan en kom hier terug om op te slaan. Laad deze pagina niet opnieuw: dan raak je je wijzigingen kwijt.',
            'Your session has expired. Open Roundmates in a new tab, sign in and come back here to save. Do not reload this page, or you will lose your changes.',
            'Tu sesión ha caducado. Abre Roundmates en una pestaña nueva, inicia sesión y vuelve aquí para guardar. No recargues esta página o perderás tus cambios.')
        : errorMessage(reason));
    }
    finally { setBusy(false); }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = String(new FormData(event.currentTarget).get('key'));
    await act(async () => { await hostApi.login(key); await load(); });
  }

  async function accountLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await act(async () => {
      try { await hostApi.accountLogin(String(data.get('name')), String(data.get('password'))); }
      catch (reason) {
        // A pending request is not an error: say where it stands.
        if (reason instanceof ApiError && reason.status === 403) { form.reset(); setMessage(reason.message); return; }
        throw reason;
      }
      form.reset();
      await load();
    });
  }

  async function redeem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password'));
    if (password !== String(data.get('confirm'))) {
      setError(tr('De wachtwoorden komen niet overeen.', 'The passwords do not match.', 'Las contraseñas no coinciden.'));
      return;
    }
    await act(async () => {
      await hostApi.redeem(String(data.get('code')).trim(), password, String(data.get('displayName')).trim() || undefined);
      form.reset();
      setMessage(tr('Account geactiveerd. Meld je nu aan met je gebruikersnaam en wachtwoord.',
        'Account activated. Sign in with your username and password.', 'Cuenta activada. Inicia sesión con tu nombre de usuario y contraseña.'));
    });
  }

  async function requestAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await act(async () => {
      const result = await hostApi.requestAccess({ name: String(data.get('name')), displayName: String(data.get('displayName')), message: String(data.get('message')),
        email: String(data.get('email')), language, leaveEmpty: String(data.get('leave_empty')) });
      form.reset();
      setRequestStage(result.confirmation === 'queued' ? 'sent' : 'sent-dev');
      setMessage(result.confirmation === 'queued'
        ? tr('Je aanvraag is ontvangen. Controleer je inbox en spammap en bevestig je e-mailadres. Daarna beoordeelt de beheerder je aanvraag; bij goedkeuring ontvang je een e-mail met een link om zelf je wachtwoord te kiezen.',
          'Your request was received. Check your inbox and spam folder and confirm your email address. The administrator then reviews your request; when approved you receive an email with a link to choose your own password.',
          'Tu solicitud se ha recibido. Revisa tu bandeja de entrada y el correo no deseado y confirma tu correo. Después el administrador la revisa; si se aprueba, recibirás un correo con un enlace para elegir tu propia contraseña.')
        : tr('Je aanvraag is opgeslagen, maar in deze ontwikkelomgeving wordt geen e-mail verstuurd.',
          'Your request was saved, but this development environment does not send email.',
          'Tu solicitud se ha guardado, pero este entorno de desarrollo no envía correos.'));
    });
  }

  function save(draft: boolean) {
    if (!editing || editConflict) return;
    void act(async () => {
      const saved = await hostApi.save({ ...editing.quiz, draft }, editing.id, editing.version).catch(reason => {
        if (!(reason instanceof ApiError && reason.status === 409 && editing.id)) throw reason;
        setEditConflict(true);
        return null;
      });
      if (!saved) return;
      resetBackup(newBackupKey(saved.id));
      openEditor(saved, false);
      flash(draft ? tr('Concept opgeslagen.', 'Draft saved.', 'Borrador guardado.') : tr('Quiz gepubliceerd.', 'Quiz published.', 'Concurso publicado.'));
      await load();
    });
  }

  async function reloadQuiz() {
    if (!editing?.id || !await mayLeave()) return;
    const id = editing.id;
    void act(async () => {
      const saved = await hostApi.quizzes();
      setQuizzes(saved);
      const latest = saved.find(item => item.id === id);
      if (!latest) throw new Error(tr('Deze quiz is niet meer beschikbaar.', 'This quiz is no longer available.', 'Este concurso ya no está disponible.'));
      openEditor(latest);
      flash(tr('Nieuwste versie geladen.', 'Latest version loaded.', 'Se ha cargado la última versión.'));
    });
  }

  function saveDraftCopy() {
    if (!editing) return;
    void act(async () => {
      const saved = await hostApi.save({ ...editing.quiz, draft: true });
      openEditor(saved);
      flash(tr('Je wijzigingen staan in een eigen concept. De oorspronkelijke quiz is niet gewijzigd.',
        'Your changes are saved in your own draft. The original quiz was not changed.', 'Tus cambios se han guardado en un borrador propio. El concurso original no se ha modificado.'));
      await load();
    });
  }

  // The switch acts on the stored quiz at once, which gives it a new version. That version is only adopted when nobody saved in between;
  // otherwise the editor keeps its old one, so the next save still reports the conflict instead of overwriting the other change.
  function adoptHelp(saved: SavedQuiz, baseline = editing?.updatedUtc) {
    const unchanged = saved.updatedUtc === baseline;
    setEditing(latest => latest && latest.id === saved.id
      ? { ...latest, adminHelp: saved.adminHelp, ...(unchanged ? { version: saved.version } : {}) } : latest);
    if (editing?.id === saved.id && !unchanged) setEditConflict(true);
    setQuizzes(list => list.map(item => item.id === saved.id ? saved : item));
  }

  function changeAdminHelp(enabled: boolean, note?: string) {
    if (!editing?.id) return Promise.resolve();
    const { id, updatedUtc } = editing;
    return act(async () => {
      const saved = await hostApi.setAdminHelp(id, enabled, note);
      adoptHelp(saved, updatedUtc);
      void helpChats.refresh();
      flash(!enabled
        ? tr('Beheerders hebben geen toegang meer tot deze quiz.', 'Administrators no longer have access to this quiz.', 'Los administradores ya no tienen acceso a este concurso.')
        : note === undefined
          ? tr('Alle beheerders kunnen nu meehelpen met deze quiz.', 'All administrators can now help with this quiz.', 'Todos los administradores ya pueden ayudar con este concurso.')
          : tr('Opmerking opgeslagen.', 'Note saved.', 'Nota guardada.'));
    });
  }

  function downloadTemplate(quiz: Quiz) {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, quiz: { ...quiz, draft: true } }, null, 2)],
      { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'roundmates-template.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importTemplate(file: File) {
    const invalid = tr('Kies een geldig Roundmates-sjabloon.', 'Choose a valid Roundmates template.', 'Elige una plantilla válida de Roundmates.');
    if (file.size > 1_048_576) throw new Error(tr('Het quizsjabloon mag maximaal 1 MB zijn.', 'The quiz template may be at most 1 MB.', 'La plantilla del concurso no puede superar 1 MB.'));
    const json = await file.text();
    let template: unknown;
    try { template = JSON.parse(json); }
    catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new Error(invalid);
    }
    if (template === null || typeof template !== 'object' || Array.isArray(template) ||
      !('version' in template) || template.version !== 1 || !('quiz' in template)) throw new Error(invalid);
    startEditing(await hostApi.importTemplate(template));
    flash(tr('Sjabloon geïmporteerd als concept.', 'Template imported as a draft.', 'Plantilla importada como borrador.'));
    await load();
  }

  async function openAssistantDraft(quiz: Quiz, options: DraftOptions = {}) {
    if (!await mayLeave()) return false;
    let opened = false;
    await act(async () => {
      const saved = await hostApi.importTemplate({ version: 1, quiz: { ...quiz, draft: true } });
      startEditing(saved);
      if (options.ask) setAssistantRequest({ id: Date.now(), text: options.ask, contextId: saved.id });
      flash(options.file
        ? tr('Het bestand is ingelezen als concept. Controleer de vragen voordat je publiceert.',
          'The file was imported as a draft. Check the questions before you publish.', 'El archivo se importó como borrador. Revisa las preguntas antes de publicar.')
        : tr('Assistmate heeft een concept klaargezet. Controleer de vragen voordat je publiceert.',
          'Assistmate prepared a draft. Check the questions before you publish.', 'Assistmate ha preparado un borrador. Revisa las preguntas antes de publicar.'));
      opened = true;
      await load();
    });
    return opened;
  }

  async function exportQuiz(quiz: Quiz, format: 'xlsx' | 'csv') {
    const spreadsheets = await import('./quizSpreadsheet');
    spreadsheets.downloadQuiz(quiz, format, language, miniGames);
    const photos = spreadsheets.countMemoryPhotos(quiz);
    if (photos > 0) flash(tr(`Let op: de ${photos} herinneringsfoto’s zitten niet in het bestand.`,
      `Note: the ${photos} memory photos are not in the file.`, `Atención: las ${photos} fotos de recuerdo no están en el archivo.`));
  }

  // The quiz a revision from Assistmate was prepared for: the one in the editor, or else its saved version in the library.
  function revisionBase(id?: string): Quiz | null {
    if (editing && editing.id === id) return editing.quiz;
    return id ? quizzes.find(saved => saved.id === id)?.quiz ?? null : null;
  }

  // Nothing is saved here: the proposal becomes unsaved editor changes, so the usual save, publish and discard rules apply.
  // `quiet` is used while the assistant panel stays open: the editor then does not scroll or take the focus away from the panel.
  function applyAssistantRevision(revision: QuizRevision, target: RevisionTarget, quiet = false): boolean | Promise<boolean> {
    const base = revisionBase(target.id);
    if (!base || fingerprint(base) !== target.fingerprint) return false;
    const revised = applyRevision(base, revision);
    const applied = () => {
      setEditorKey(key => key + 1);
      if (!quiet) setReveal(count => count + 1);
      flash(tr('Assistmate heeft wijzigingen in de editor klaargezet. Er is nog niets opgeslagen: controleer ze en sla de quiz op als concept of met Publiceren.',
        'Assistmate prepared changes in the editor. Nothing is saved yet: check them, then save the quiz as a draft or with Publish.',
        'Assistmate ha preparado cambios en el editor. Todavía no se ha guardado nada: revísalos y guarda el concurso como borrador o con Publicar.'));
      return true;
    };
    if (editing && editing.id === target.id) {
      setEditing({ ...editing, quiz: revised });
      return applied();
    }
    const saved = quizzes.find(item => item.id === target.id);
    if (!saved) return false;
    return mayLeave().then(ok => {
      if (!ok) return false;
      resetBackup(newBackupKey(saved.id));
      setEditing({ ...saved, quiz: revised });
      setInitialQuiz(saved.quiz);
      setEditConflict(false);
      return applied();
    });
  }

  // Puts the quiz back as it was before Assistmate's changes, but only while the editor still holds exactly those changes.
  function restoreAssistantQuiz(target: RevisionTarget, expected: string, quiz: Quiz) {
    if (!editing || editing.id !== target.id || fingerprint(editing.quiz) !== expected) return false;
    setEditing({ ...editing, quiz });
    setEditorKey(key => key + 1);
    flash(tr('De wijzigingen van Assistmate zijn ongedaan gemaakt in de editor.', 'Assistmate’s changes were undone in the editor.',
      'Los cambios de Assistmate se han deshecho en el editor.'));
    return true;
  }

  return <>
    <div id="host-feedback">{error && <p className="error mb-4" role="alert">{error}</p>}
      {message && <p className="notice mb-4" role="status">{message}</p>}</div>
    {!auth && !error && <p role="status">{tr('Bibliotheek laden…', 'Loading library…', 'Cargando biblioteca…')}</p>}
    {auth && !auth.authenticated && <section className="panel intro">
      <p className="eyebrow">{tr('Quizmaster', 'Quizmaster', 'Anfitrión')}</p>
      <h1>{tr('Quizbibliotheek', 'Quiz library', 'Biblioteca de concursos')}</h1>
      <p className="lead">{tr('Meld je aan met je quizmasteraccount om quizzen voor te bereiden en avonden te starten.',
        'Sign in with your quizmaster account to prepare quizzes and start evenings.', 'Inicia sesión con tu cuenta de anfitrión para preparar concursos e iniciar sesiones.')}</p>
      {inviting && <p className="notice">{tr('Alleen de beheerder kan quizmasters uitnodigen. Open hieronder “Ik ben de beheerder” en meld je eerst aan.',
        'Only the administrator can invite quizmasters. Open “I am the administrator” below and sign in first.', 'Solo el administrador puede invitar a anfitriones. Abre «Soy el administrador» más abajo e inicia sesión primero.')}</p>}
      <form className="grid gap-4 mt-4" onSubmit={accountLogin}>
        <label>{tr('Gebruikersnaam', 'Username', 'Nombre de usuario')}<input name="name" autoComplete="username" autoCapitalize="none" spellCheck={false}
          required maxLength={32} pattern={hostNamePattern} title={hostNameHint} /></label>
        <label>{tr('Wachtwoord', 'Password', 'Contraseña')}<input name="password" type="password" autoComplete="current-password" required maxLength={256} aria-describedby="login-forgot-hint" /></label>
        <small className="muted font-normal" id="login-forgot-hint">        {tr('Wachtwoord kwijt? Vraag de beheerder om een nieuwe uitnodiging en vul de code daarvan hieronder in.',
                  'Forgot your password? Ask the administrator for a new invitation and enter its code below.',
          '¿Olvidaste tu contraseña? Pide al administrador una nueva invitación e introduce su código más abajo.')}</small>
        <button className="button primary" disabled={busy}>{tr('Aanmelden', 'Sign in', 'Iniciar sesión')}</button>
      </form>
      {auth.development && <a className="text-link" href="/?host=new">{tr('Snel één vraag spelen', 'Play one quick question', 'Jugar una pregunta rápida')}</a>}
      <details className="mt-4" open={activating || undefined}><summary>{tr('Uitnodigingscode gebruiken', 'Redeem an invitation code', 'Usar un código de invitación')}</summary>
        <form className="grid gap-4 mt-4" onSubmit={redeem}>
          <label>{tr('Uitnodigingscode', 'Invitation code', 'Código de invitación')}<input name="code" autoComplete="off" required maxLength={43} /></label>
          <label>{tr('Weergavenaam (optioneel)', 'Display name (optional)', 'Nombre para mostrar (opcional)')}
            <input name="displayName" autoComplete="nickname" maxLength={60} aria-describedby="redeem-display-hint" />
          </label>
          <small className="muted font-normal" id="redeem-display-hint">{hostDisplayNameHint} {tr('Laat leeg om je huidige naam te behouden.',
            'Leave empty to keep your current name.', 'Déjalo vacío para conservar tu nombre actual.')}</small>
          <label>{tr('Nieuw wachtwoord', 'New password', 'Nueva contraseña')}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <label>{tr('Herhaal wachtwoord', 'Confirm password', 'Confirmar contraseña')}<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <button className="button" disabled={busy}>{tr('Account activeren', 'Activate account', 'Activar cuenta')}</button>
        </form>
      </details>
      {auth.requestsOpen !== false && <details className="mt-4" open={requesting || undefined}>
        <summary>{tr('Ik wil een avond organiseren', 'I want to host a quiz night', 'Quiero organizar una noche de concursos')}</summary>
        <p className="muted mt-3">{tr('Roundmates is in bèta. We keuren quizmasteraanvragen handmatig goed. Kies een weergavenaam en een gebruikersnaam zonder spaties; een wachtwoord kies je pas na goedkeuring. Bevestig je e-mailadres via de mail die je ontvangt; daarna beoordelen we je aanvraag en krijg je na goedkeuring een mail met een link om je wachtwoord te kiezen. Dit meldt je niet aan voor marketing. Nieuw hier? Dit is de aanvraag voor toegang; heb je al een account, log dan hierboven in. Vragen? Zet ze in het bericht.',
                  'Roundmates is in beta. We review and approve quizmaster requests by hand. Choose a display name and a username without spaces; you choose a password only after approval. Confirm your email address using the email we send; we then review your request and, once approved, you get an email with a link to choose your password. This does not subscribe you to marketing. New here? This is the request for access; if you already have an account, sign in above. Questions? Put them in the message.',
                  'Roundmates está en fase beta. Revisamos y aprobamos manualmente las solicitudes de anfitrión. Elige un nombre para mostrar y un nombre de usuario sin espacios; la contraseña la eliges solo tras la aprobación. Confirma tu correo con el mensaje que recibirás; después revisaremos tu solicitud y, una vez aprobada, recibirás un correo con un enlace para elegir tu contraseña. Esto no te suscribe a publicidad. ¿Eres nuevo? Esta es la solicitud de acceso; si ya tienes cuenta, inicia sesión arriba. ¿Preguntas? Escríbelas en el mensaje.')}</p>
        <p className="rq-form-note">{tr('Na goedkeuring kies je hoe je begint: Snel spelen, Persoonlijk maken of Alles zelf maken.', 'After approval you choose how to start: Quick play, Make it personal or Build it all yourself.', 'Tras la aprobación eliges cómo empezar: Jugar ya, Hacerlo personal o Hacerlo todo tú.')}{' '}
          <a href="/?host=dashboard&start=1">{tr('Bekijk de opties na het inloggen', 'See the options after signing in', 'Ver las opciones tras iniciar sesión')}</a>.</p>
        <RequestSteps stage={requestStage} />
        {requestStage === 'before' && <form className="grid gap-4 mt-4" onSubmit={requestAccess}>
          <p className="rq-form-note">{tr('Na het versturen gebeurt er nog meer: bekijk eerst', 'Sending is only the first step: first read', 'Enviar es solo el primer paso: lee primero')}{' '}
            <a href="#rq-steps">{tr('de vier stappen', 'the four steps', 'los cuatro pasos')}</a>.</p>
          <label>{tr('Weergavenaam', 'Display name', 'Nombre para mostrar')}
            <input name="displayName" required maxLength={60} autoComplete="nickname" aria-describedby="request-display-hint" />
          </label>
          <small className="muted font-normal" id="request-display-hint">{hostDisplayNameHint}</small>
          <label>{tr('Gewenste gebruikersnaam', 'Preferred username', 'Nombre de usuario deseado')}
            <input name="name" required maxLength={32} pattern={hostNamePattern} title={hostNameHint} autoComplete="username"
              autoCapitalize="none" spellCheck={false} aria-describedby="request-name-hint" />
          </label>
          <small className="muted font-normal" id="request-name-hint">{hostNameHint}</small>
          <label>{tr('Waarom wil je quizzen organiseren? (optioneel)', 'Why do you want to host quizzes? (optional)', '¿Por qué quieres organizar concursos? (opcional)')}
            <textarea name="message" maxLength={300} rows={3} />
          </label>
          <label>{tr('E-mailadres', 'Email address', 'Correo electrónico')}
            <input name="email" type="email" required maxLength={254} autoComplete="email" aria-describedby="request-email-hint" />
          </label>
          <small id="request-email-hint" className="muted">{tr('Verplicht voor bevestiging en accountmeldingen. Niet zichtbaar voor deelnemers.',
            'Required for verification and account notifications. Not visible to players.',
            'Obligatorio para verificar la cuenta y recibir avisos. No es visible para los participantes.')}</small>
          <div className="hp-field" aria-hidden="true"><label>{tr('Leave this empty', 'Leave this empty', 'Deja este campo vacío')}<input name="leave_empty" tabIndex={-1} autoComplete="off" /></label></div>
          {!auth.development && !auth.accountEmail && <p role="status">{tr('Aanmelden is tijdelijk niet beschikbaar: e-mail is niet ingesteld.',
            'Sign-up is temporarily unavailable: email is not configured.', 'El registro no está disponible temporalmente: el correo no está configurado.')}</p>}
          <button className="button primary" disabled={busy || !auth.development && !auth.accountEmail}>{tr('Aanvraag versturen', 'Send request', 'Enviar solicitud')}</button>
                  </form>}
        <a className="text-link" href="/?account=confirm">{tr('Geen bevestigingsmail ontvangen?', 'No confirmation email received?', '¿No has recibido el correo de confirmación?')}</a>
      </details>}
      <details className="mt-4" open={inviting || undefined}>
        <summary>{tr('Ik ben de beheerder', 'I am the administrator', 'Soy el administrador')}</summary>
        {auth.development
          ? <form className="grid gap-4 mt-4" onSubmit={login}>
            <label>{tr('Beheerderssleutel', 'Administrator key', 'Clave de administrador')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
            <button className="button" disabled={busy}>{tr('Aanmelden als beheerder', 'Sign in as administrator', 'Iniciar sesión como administrador')}</button>
          </form>
          : <a className="button mt-4" href={`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(inviting ? '/?host=dashboard&invite=1' : startTopic ? `/?host=dashboard&topic=${startTopic}` : '/?host=dashboard')}`}>
            {tr('Aanmelden met Microsoft', 'Sign in with Microsoft', 'Iniciar sesión con Microsoft')}
          </a>}
      </details>
    </section>}
    {auth?.authenticated && <>
      <section className="panel mb-5">
        <p className="eyebrow">{tr('Quizmaster', 'Quizmaster', 'Anfitrión')}</p>
        <h1>{tr('Quizbibliotheek', 'Quiz library', 'Biblioteca de concursos')}</h1>
        {auth.profile && <p className="muted">{tr('Aangemeld als', 'Signed in as', 'Sesión iniciada como')} <strong>{auth.profile.displayName}</strong> (@{auth.profile.username})</p>}
        {inviting && !auth.administrator && <p className="notice">{tr('Alleen de beheerder kan quizmasters uitnodigen.',
          'Only the administrator can invite quizmasters.', 'Solo el administrador puede invitar a anfitriones.')}</p>}
        <div className="actions library-actions">
          <button className="button primary" disabled={busy} onClick={async () => { if (await mayLeave()) startEditing({ quiz: blankQuiz() }); }}>
            {tr('Nieuwe quiz', 'New quiz', 'Nuevo concurso')}
          </button>
          {auth.administrator && <a className="button" href="/?host=admin">
            {tr('Beheerpaneel', 'Admin console', 'Panel de administración')}
            {(auth.pendingRequests ?? 0) > 0 && <span className="admin-count" aria-label={tr(`${auth.pendingRequests} openstaande aanvragen`,
              `${auth.pendingRequests} open requests`, `${auth.pendingRequests} solicitudes pendientes`)}>{auth.pendingRequests}</span>}
          </a>}
          <a className="button" href="/?host=minigames">{tr('Minigames uitproberen', 'Try out mini-games', 'Probar minijuegos')}</a>
          {loaded && quizzes.length === 0 && <button className="button" disabled={busy} onClick={async () => { if (await mayLeave()) startEditing({ quiz: sampleQuiz() }); }}>
            {tr('Voorbeeld met 50 vragen', 'Example with 50 questions', 'Ejemplo con 50 preguntas')}
          </button>}
          {auth.development || !auth.administrator
            ? <button className="button sign-out" disabled={busy} onClick={async () => {
              if (await mayLeave()) void act(async () => { await hostApi.logout(); openEditor(null); signOutBackups(); await load(); });
            }}>
              {tr('Afmelden', 'Sign out', 'Cerrar sesión')}
            </button>
            : <a className="button sign-out" href="/.auth/logout?post_logout_redirect_uri=%2F" onClick={() => { clearAssistantHistory(); signOutBackups(); }}>{tr('Afmelden', 'Sign out', 'Cerrar sesión')}</a>}
        </div>
        {auth.profile && <details className="mt-4" id="host-profile">
          <summary>{tr('Mijn profiel', 'My profile', 'Mi perfil')}</summary>
          <form className="grid gap-4 mt-4" key={auth.profile.displayName} onSubmit={event => {
            event.preventDefault();
            const displayName = String(new FormData(event.currentTarget).get('displayName'));
            void act(async () => {
              const profile = await hostApi.saveProfile(displayName);
              setAuth(current => current ? { ...current, profile } : current);
              flash(tr('Weergavenaam opgeslagen.', 'Display name saved.', 'Nombre para mostrar guardado.'));
            });
          }}>
            <label>{tr('Gebruikersnaam', 'Username', 'Nombre de usuario')}
              <input value={auth.profile.username} readOnly aria-describedby="profile-name-hint" />
            </label>
            <small className="muted font-normal" id="profile-name-hint">{hostNameHint} {tr('Je gebruikersnaam kan niet worden gewijzigd.',
              'Your username cannot be changed.', 'No puedes cambiar tu nombre de usuario.')}</small>
            <label>{tr('Weergavenaam', 'Display name', 'Nombre para mostrar')}
              <input name="displayName" defaultValue={auth.profile.displayName} required maxLength={60} autoComplete="nickname" aria-describedby="profile-display-hint" />
            </label>
            <small className="muted font-normal" id="profile-display-hint">{hostDisplayNameHint}</small>
            <button className="button" disabled={busy}>{tr('Weergavenaam opslaan', 'Save display name', 'Guardar nombre para mostrar')}</button>
          </form>
        </details>}
        {backups.length > 0 && <div className="notice backup-offer mt-4" role="region" aria-labelledby="backup-offer-title">
          <h2 id="backup-offer-title">{tr('Niet-opgeslagen werk', 'Unsaved work', 'Trabajo sin guardar')}</h2>
          <p>{tr('Op dit apparaat staan wijzigingen die nog niet zijn opgeslagen.', 'This device holds changes that were not saved.', 'Este dispositivo tiene cambios sin guardar.')}</p>
          <ul>{backups.map(backup => {
            const saved = quizzes.find(item => item.id === backup.quizId);
            const title = backup.quiz.title.trim() || tr('Naamloze quiz', 'Untitled quiz', 'Concurso sin título');
            return <li key={backup.key}>
              <p><strong>{title}</strong> <span className="muted">· {formatWhen(backup.savedAt)}</span></p>
              {saved && saved.updatedUtc !== backup.updatedUtc && <p>{tr('Er is intussen een nieuwere versie opgeslagen; die wordt niet overschreven.',
                'A newer version was saved since; it will not be overwritten.', 'Después se guardó una versión más reciente; no se sobrescribirá.')}</p>}
              <div className="actions">
                <button type="button" className="button primary" disabled={busy} onClick={() => restoreBackup(backup)}>{tr('Herstellen', 'Restore', 'Recuperar')}</button>
                <button type="button" className="button" disabled={busy} onClick={() => discardBackup(backup)}>
                  {discarding === backup.key ? tr('Definitief weggooien', 'Discard for good', 'Descartar del todo') : tr('Weggooien', 'Discard', 'Descartar')}
                </button>
              </div>
            </li>;
          })}</ul>
        </div>}
        <LibraryOrder returning={quizzes.length > 0 && !startChoice}><>
        {loaded && <HostQuickstart hasQuiz={quizzes.length > 0} canPlay={quizzes.some(item => !item.quiz.draft)} busy={busy} onChooseTemplate={showTemplates}
          playTitle={latestPublished(quizzes)?.quiz.title}
          onPlay={async () => {
            const first = latestPublished(quizzes);
            if (first && await mayLeave()) void act(async () => { const room = await hostApi.play(first.id); openEditor(null); enterHostRoom(room); });
          }} />}
        {loaded && !editing && (quizzes.length === 0 || startChoice) && <Suspense fallback={null}><QuickstartChoice busy={busy} assistant={Boolean(auth?.assistant && auth.assistantSession)}
          onAdvanced={async () => { if (await mayLeave()) startEditing({ quiz: blankQuiz() }); }}
          onQuiz={async quiz => {
            if (!await mayLeave()) return;
            startEditing({ quiz });
            flash(tr('Je quiz staat klaar als concept. Bekijk hem, pas aan wat je wilt en publiceer hem om te starten.', 'Your quiz is ready as a draft. Review it, change what you like and publish it to start.',
              'Tu concurso está listo como borrador. Revísalo, cambia lo que quieras y publícalo para empezar.'));
          }} /></Suspense>}
        {loaded && quizzes.length === 0 && <div className="empty-state empty-art-row">
          <EmptyArt id="empty-library" />
          <div>
            <h2>{tr('Nog geen quizzen.', 'No quizzes yet.', 'Todavía no hay concursos.')}</h2>
            <p className="muted">{tr('Je eerste staat in één klik klaar.', 'Your first one is ready in one click.', 'Tu primer concurso estará listo con un clic.')}</p>
            <button className="button primary" disabled={busy} onClick={showTemplates}>{tr('Kies een sjabloon', 'Choose a template', 'Elegir una plantilla')}</button>
          </div>
        </div>}
        <details className="mt-4" id="quiz-templates" ref={templateChooser}><summary>{tr('Kies een quizsjabloon', 'Choose a quiz template', 'Elegir una plantilla de concurso')}</summary>
          <p className="muted mt-3">{tr(`${templatesPerLanguage} voorbeeldquizzen per taal: ${regularTemplatesPerTopic} per onderwerp en ${socialTemplateCount} voor de borrelavond (18+). Kies de taal van de quiz los van je eigen schermtaal. Pas een kopie aan voordat je hem opslaat.`,
            `${templatesPerLanguage} example quizzes per language: ${regularTemplatesPerTopic} per topic and ${socialTemplateCount} for the social evening (18+). Choose the quiz language independently of your interface language. Customize a copy before saving it.`,
            `${templatesPerLanguage} concursos de ejemplo por idioma: ${regularTemplatesPerTopic} por tema y ${socialTemplateCount} para la noche de reunión (18+). Elige el idioma del concurso independientemente del idioma de la interfaz. Personaliza una copia antes de guardarla.`)}</p>
          <label className="template-filter">{tr('Quiztaal', 'Quiz language', 'Idioma del concurso')}
            <select value={templateLanguage} onChange={event => {
              const next = event.target.value;
              if (next === 'all' || next === 'nl' || next === 'en' || next === 'es') setTemplateLanguage(next);
            }}>
              <option value="all">{tr('Alle talen', 'All languages', 'Todos los idiomas')}</option>
              <option value="nl">🇳🇱 Nederlands</option>
              <option value="en">🇬🇧 English</option>
              <option value="es">🇪🇸 Español</option>
            </select>
          </label>
          <label className="template-filter">{tr('Onderwerp', 'Topic', 'Tema')}
            <select value={templateTopic} onChange={event => setTemplateTopic(event.target.value)}>
              <option value="all">{tr('Alle onderwerpen', 'All topics', 'Todos los temas')}</option>
              <option value="packs">{tr('Avondklare packs', 'Evening-ready packs', 'Packs listos para la noche')}</option>
              {quizTemplateTopics.map(topic => <option key={topic.id} value={topic.id}>{tr(topic.label, topic.labelEn, topic.label)}</option>)}
            </select>
          </label>
          {eveningPacks && (templateTopic === 'all' || templateTopic === 'packs') && <div className="template-topic pack-section" role="group" aria-label={tr('Avondklare packs', 'Evening-ready packs', 'Packs listos para la noche')}>
            <h3>{tr('Avondklare packs', 'Evening-ready packs', 'Packs listos para la noche')} <span className="muted">· {eveningPacks.eveningPackIds.length * templateLanguages.length}</span></h3>
            <p className="muted">{tr('Klaar voor één avond, met sfeer, tempo en duur erbij. Alles blijft vriendelijk.', 'Ready for one evening, with mood, pace and duration. Everything stays friendly.', 'Listos para una noche, con ambiente, ritmo y duración. Todo sigue siendo amable.')}</p>
            <ul className="library-list">{templateLanguages.flatMap(quizLanguage => eveningPacks.eveningPacksFor(quizLanguage)).map(pack => <li key={`${pack.quizLanguage}-${pack.id}`} data-pack={pack.id}>
              <div className="min-w-0">
                <h4>{pack.title}</h4>
                <p>{pack.description}</p>
                <ul className="pack-tags" aria-label={tr('Kenmerken', 'Characteristics', 'Características')}>
                  {pack.tags.map(tag => <li key={tag} className="pack-tag">{eveningPacks.packTagLabel(tag)}</li>)}
                  <li className="pack-tag" data-sensitivity={pack.sensitivity}>{eveningPacks.packSensitivityLabel(pack.sensitivity)}</li>
                  <li className="pack-tag" data-pace={pack.pace}>{eveningPacks.packPaceLabel(pack.pace)}</li>
                </ul>
                <p className="muted">{languageLabel(pack.quizLanguage)} · {tr(`± ${pack.minutes} min`, `~${pack.minutes} min`, `~${pack.minutes} min`)} · {questionsLabel(pack.questionCount)}</p>
              </div>
              <button className="button" disabled={busy} onClick={async () => { if (await mayLeave()) startEditing({ quiz: pack.create() }); }}>
                {tr(`Open pack ${pack.title}`, `Open pack ${pack.title}`, `Abrir pack ${pack.title}`)}{templateLanguage === 'all' && ` (${languageLabel(pack.quizLanguage)})`}
              </button>
            </li>)}</ul>
          </div>}
          {templateTopic === 'packs' && <button type="button" className="button mt-4" onClick={() => setTemplateTopic('all')}>
            {tr('Alle sjablonen tonen', 'Show all templates', 'Ver todas las plantillas')}
          </button>}
          {(templateTopic === 'all' || templateTopic === 'friends') && <div className="template-topic">
            <h3>{tr('Voorbeeld met 50 vragen', 'Example with 50 questions', 'Ejemplo con 50 preguntas')}</h3>
            <ul className="library-list">{templateLanguages.map(quizLanguage => {
              const quiz = sampleQuiz(quizLanguage);
              return <li key={quizLanguage}>
                <div className="min-w-0"><h4>{quiz.title}</h4>
                  <p className="muted">{languageLabel(quizLanguage)} · {roundsLabel(quiz.rounds.length)} · {questionsLabel(countQuestions(quiz))}</p>
                </div>
                <button className="button" disabled={busy} onClick={async () => { if (await mayLeave()) startEditing({ quiz }); }}>
                  {tr(`Open voorbeeld (${languageLabel(quizLanguage)})`, `Open example (${languageLabel(quizLanguage)})`, `Abrir ejemplo (${languageLabel(quizLanguage)})`)}
                </button>
              </li>;
            })}</ul>
          </div>}
          {quizTemplateTopics.filter(topic => templateTopic === 'all' || topic.id === templateTopic).map(topic => {
            const templates = templateLanguages.flatMap(quizLanguage =>
              quizTemplatesFor(quizLanguage).filter(template => template.topic === topic.id)
                .map(template => ({ ...template, quizLanguage })));
            return <section className="template-topic" key={topic.id} aria-label={tr(topic.label, topic.labelEn, topic.label)}>
              <h3>{tr(topic.label, topic.labelEn, topic.label)} <span className="muted">· {tr(`${templates.length} quizzen`, `${templates.length} quizzes`, `${templates.length} concursos`)}</span></h3>
              <ul className="library-list">{templates.map(({ create, description, quizLanguage }) => {
                const quiz = create();
                return <li key={`${quizLanguage}-${quiz.title}`}>
                  <div className="min-w-0">
                    <h4>{quiz.title}</h4>
                    <p>{description}</p>
                    <p className="muted">{languageLabel(quizLanguage)} · {roundsLabel(quiz.rounds.length)} · {questionsLabel(countQuestions(quiz))}{quiz.socialMode && ` · ${socialMoodName(quiz.socialLevel)}`}</p>
                  </div>
                  <button className="button" disabled={busy} onClick={async () => { if (await mayLeave()) startEditing({ quiz }); }}>
                    {tr(`Gebruik ${quiz.title}`, `Use ${quiz.title}`, `Usar ${quiz.title}`)}{templateLanguage === 'all' && ` (${languageLabel(quizLanguage)})`}
                  </button>
                </li>;
              })}</ul>
            </section>;
          })}
        </details>
        <details className="mt-4"><summary>{tr('Roundmates-bestand (.json) importeren', 'Import a Roundmates file (.json)', 'Importar un archivo de Roundmates (.json)')}</summary>
          <label className="mt-3">{tr('Roundmates JSON-bestand', 'Roundmates JSON file', 'Archivo JSON de Roundmates')}
            <input type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file && await mayLeave()) void act(() => importTemplate(file));
            }} />
          </label>
        </details>
        <SpreadsheetImport miniGames={miniGames} busy={busy} assistant={Boolean(auth?.assistant && auth.assistantSession)}
          onCreate={(quiz, ask) => openAssistantDraft(quiz, { ask, file: true })} />
        </>
        <ul className="library-list quiz-grid">{libraryOrder(quizzes).map(({ id, quiz, sharedWithMe, adminHelp, version, updatedUtc }) => <li key={id} className="quiz-card" aria-labelledby={`quiz-title-${id}`}>
          <div className="quiz-card-heading">
            <div className="quiz-card-tags">
              <span className="quiz-status" data-draft={quiz.draft}>{quiz.draft ? tr('Concept', 'Draft', 'Borrador') : tr('Gepubliceerd', 'Published', 'Publicado')}</span>
              <span className="quiz-language">{quiz.language === 'en' ? '🇬🇧' : quiz.language === 'es' ? '🇪🇸' : '🇳🇱'} {languageLabel(quiz.language ?? 'nl')}</span>
            </div>
            <h2 id={`quiz-title-${id}`}>{quiz.title}</h2>
            <p className="muted">{roundsLabel(quiz.rounds.length)} · {questionsLabel(countQuestions(quiz))}</p>
            {quiz.socialMode && <p className="quiz-context">{tr('Borrelspel (18+)', 'Social edition (18+)', 'Edición social (18+)')} · {socialMoodName(quiz.socialLevel)}</p>}
            {sharedWithMe && <p className="quiz-context"><strong>{tr('Met mij gedeeld', 'Shared with me', 'Compartido conmigo')}</strong></p>}
            {adminHelp?.enabled && <span className="quiz-help">{tr('Beheerders mogen meekijken', 'Administrators may look along', 'Los administradores pueden ver')}</span>}
          </div>
          <PreparationProgress quiz={quiz} issues={publishIssues(quiz, miniGames)} published={!quiz.draft} compact />
          <div className="quiz-actions">
            <button className={`button${quiz.draft ? '' : ' primary'}`} disabled={busy || quiz.draft} onClick={async () => {
              if (await mayLeave()) void act(async () => { const room = await hostApi.play(id); openEditor(null); enterHostRoom(room); });
            }}>
              {tr('Spelen', 'Play', 'Jugar')}
            </button>
            <button className={`button${quiz.draft ? ' primary' : ''}`} disabled={busy} onClick={async () => {
              if (await mayLeave()) startEditing({ id, version, updatedUtc, quiz, sharedWithMe, adminHelp });
            }}>{tr('Bewerken', 'Edit', 'Editar')}</button>
            <RowMenu label={tr(`Meer acties voor ${quiz.title}`, `More actions for ${quiz.title}`, `Más acciones para ${quiz.title}`)}>
              <button className="button" disabled={busy} onClick={async () => {
                if (await mayLeave()) void act(async () => { startEditing(await hostApi.duplicate(id)); await load(); });
              }}>{tr('Dupliceren', 'Duplicate', 'Duplicar')}</button>
              {!sharedWithMe && <button className="button" disabled={busy} onClick={() => downloadTemplate(quiz)}>{tr('Download sjabloon', 'Download template', 'Descargar plantilla')}</button>}
              {!sharedWithMe && <button className="button" disabled={busy} onClick={() => void act(() => exportQuiz(quiz, 'xlsx'))}>{tr('Download als Excel', 'Download as Excel', 'Descargar como Excel')}</button>}
              {!sharedWithMe && <button className="button" disabled={busy} onClick={() => void act(() => exportQuiz(quiz, 'csv'))}>{tr('Download als CSV', 'Download as CSV', 'Descargar como CSV')}</button>}
              {!sharedWithMe && <button className="button danger" disabled={busy} onClick={async () => {
                if (!await confirmDialog(tr('Deze quiz verwijderen?', 'Delete this quiz?', '¿Eliminar este concurso?'), tr('Quiz verwijderen', 'Delete quiz', 'Eliminar concurso'))) return;
                void act(async () => { await hostApi.deleteQuiz(id); if (editing?.id === id) openEditor(null); await load(); });
              }}>{tr('Verwijderen', 'Delete', 'Eliminar')}</button>}
            </RowMenu>
          </div>
          {!sharedWithMe && !auth?.administrator && <div className="quiz-help-row">
            <QuizHelp id={id} quizTitle={quiz.title} help={adminHelp} summary={helpChats.chats[id.toLowerCase()]} variant="card"
              onSaved={adoptHelp} refresh={helpChats.refresh} />
          </div>}
          {!sharedWithMe && <SharingControls id={id} busy={busy} act={act} />}
        </li>)}</ul>
        </LibraryOrder>
      </section>
      {editing && <QuizEditor key={editorKey} editing={editing} miniGames={miniGames} dirty={dirty} backupStatus={backupStatus}
        setQuiz={quiz => setEditing(current => current ? { ...current, quiz } : null)} save={save}
        close={async () => {
          if (!await mayLeave()) return;
          const id = editing.id;
          openEditor(null);
          // The editor sits below the library: bring the card you were working on back into view.
          if (id) requestAnimationFrame(() => document.getElementById(`quiz-title-${id}`)?.closest('li')?.scrollIntoView({ block: 'center' }));
        }} busy={busy}
        help={auth?.administrator ? undefined : changeAdminHelp}
        helpChat={auth?.administrator ? undefined : { summary: editing.id ? helpChats.chats[editing.id.toLowerCase()] : undefined, saved: adoptHelp, refresh: helpChats.refresh }}
        conflict={editConflict ? { reload: reloadQuiz, copy: saveDraftCopy } : undefined} />}
      {(sessions.length > 0 || quizzes.length > 0) && <section className="panel mt-5">
        <h2>{tr('Spelgeschiedenis', 'Game history', 'Historial de partidas')}</h2>
        {sessions.length === 0 && <div className="empty-art-row mt-4">
          <EmptyArt id="empty-evenings" />
          <div><p className="muted">{tr('Nog geen avonden gespeeld. Druk bij een quiz op Spelen.', 'No evenings played yet. Press Play on a quiz.', 'Todavía no se ha jugado ninguna sesión. Pulsa Jugar en un concurso.')}</p></div>
        </div>}
        <ul className="library-list">{sessions.map(session => <li key={session.code}>
          <div><h3 className="font-bold">{session.title}</h3>
            <p className="muted">{session.code} · <time dateTime={session.createdUtc}>{formatWhen(session.createdUtc)}</time> · {session.playerCount} {tr('spelers', 'players', 'participantes')}</p></div>
          <div className="actions">
            {session.finishedUtc
              ? <a className="button" href={`/api/host/sessions/${session.code}/csv`}>{tr('Exporteer CSV', 'Export CSV', 'Exportar CSV')}</a>
              : <button className="button" disabled={busy} onClick={() => void act(async () => {
                if (localStorage.getItem(`friendsquiz:host:${session.code}`)) location.assign(`/?host=${session.code}`);
                else enterHostRoom(await hostApi.resume(session.code));
              })}>{tr('Open sessie', 'Open session', 'Abrir sesión')}</button>}
            <button className="button" disabled={busy} onClick={() => void act(async () => setDetail(await hostApi.session(session.code)))}>
              {tr('Bekijk resultaten', 'View results', 'Ver resultados')}
            </button>
            <RowMenu label={tr(`Meer acties voor ${session.title}`, `More actions for ${session.title}`, `Más acciones para ${session.title}`)}>
              <button className="button" disabled={busy} onClick={async () => {
                if (!await confirmDialog(tr('Deze sessie en alle spelersgegevens verwijderen?', 'Delete this session and its player data?', '¿Eliminar esta sesión y los datos de sus participantes?'),
                  tr('Sessie verwijderen', 'Delete session', 'Eliminar sesión'))) return;
                void act(async () => { await hostApi.deleteSession(session.code); setDetail(null); await load(); });
              }}>{tr('Verwijder sessie', 'Delete session', 'Eliminar sesión')}</button>
            </RowMenu>
          </div>
        </li>)}</ul>
        {detail && <div className="mt-5">
          <h3 className="text-xl font-bold">{detail.title}</h3>
          <ol className="leaderboard">{detail.leaderboard.map(row => <li key={row.playerId}><span>{row.rank}</span><span>{row.name}</span><strong>{row.score} {tr('pt', 'pt', 'pt')}</strong></li>)}</ol>
          <TeamScores rows={detail.teamLeaderboard} />
          {detail.evening && <EveningOverview stats={detail.evening} highlights={detail.highlights} />}
          <AnswerHistory questions={detail.questions} finished />
          <button className="button mt-3" onClick={() => setDetail(null)}>{tr('Sluit resultaten', 'Close results', 'Cerrar resultados')}</button>
        </div>}
      </section>}
      <details className="panel mt-5" id="feedback" open={location.hash === '#feedback' || undefined}>
        <summary>{tr('Feedback & ideeën', 'Feedback & ideas', 'Comentarios e ideas')}</summary>
        <p className="muted mt-3">{tr('Deel een idee, probleem of wens. Je feedback blijft bewaard en kan worden opgevolgd in de backlog.',
          'Share an idea, issue, or request. Your feedback is saved and can be tracked in the backlog.', 'Comparte una idea, un problema o una petición. Tus comentarios se guardan y se pueden seguir en la lista de pendientes.')}</p>
        <form className="grid gap-4 mt-4" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          void act(async () => {
            const item = await hostApi.submitFeedback(data.get('category') as FeedbackItem['category'],
              String(data.get('title')), String(data.get('details')));
            setFeedback(current => [item, ...current]);
            form.reset();
            setMessage(tr('Bedankt! Je feedback is opgeslagen.', 'Thanks! Your feedback has been saved.', '¡Gracias! Tus comentarios se han guardado.'));
          });
        }}>
          <label>{tr('Type', 'Type', 'Tipo')}<select name="category" defaultValue="idea">
            <option value="idea">{tr('Idee', 'Idea', 'Idea')}</option><option value="bug">{tr('Probleem', 'Issue', 'Problema')}</option><option value="other">{tr('Anders', 'Other', 'Otro')}</option>
          </select></label>
          <label>{tr('Titel', 'Title', 'Título')}<input name="title" minLength={4} maxLength={100} required /></label>
          <label>{tr('Beschrijving', 'Description', 'Descripción')}<textarea name="details" minLength={10} maxLength={1500} rows={4} required /></label>
          <button className="button primary" disabled={busy}>{tr('Feedback versturen', 'Send feedback', 'Enviar comentarios')}</button>
        </form>
        <ul className="library-list">{feedback.map(item => <li key={item.id}>
          <div><strong>{item.title}</strong> · {tr(item.category === 'idea' ? 'Idee' : item.category === 'bug' ? 'Probleem' : 'Anders',
            item.category === 'idea' ? 'Idea' : item.category === 'bug' ? 'Issue' : 'Other',
            item.category === 'idea' ? 'Idea' : item.category === 'bug' ? 'Problema' : 'Otro')}
            <p className="muted">{item.details}</p></div>
          <label>{tr('Status', 'Status', 'Estado')}<select value={item.status} disabled={!auth.administrator || busy}
            onChange={event => void act(async () => {
              const updated = await hostApi.updateFeedback(item, event.target.value as FeedbackItem['status']);
              setFeedback(current => current.map(existing => existing.id === updated.id ? updated : existing));
            })}>
            <option value="new">{tr('Nieuw', 'New', 'Nuevo')}</option><option value="backlog">{tr('Backlog', 'Backlog', 'Pendiente')}</option>
            <option value="planned">{tr('Gepland', 'Planned', 'Planificado')}</option><option value="done">{tr('Afgerond', 'Done', 'Completado')}</option>
            <option value="declined">{tr('Niet gepland', 'Declined', 'Rechazado')}</option>
          </select></label>
        </li>)}</ul>
      </details>
    </>}
    {auth?.authenticated && auth.assistant && auth.assistantSession && <Assistant key={auth.assistantSession} account={auth.assistantSession} context={editing?.quiz ?? null} contextId={editing?.id} baseOf={revisionBase}
          onOpenDraft={openAssistantDraft} onApplyRevision={applyAssistantRevision} onRestoreQuiz={restoreAssistantQuiz} request={assistantRequest} miniGames={miniGames} />}
  </>;
}

function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  function close() {
    if (!menu.current?.open) return;
    menu.current.open = false;
    menu.current.querySelector('summary')?.focus();
  }
  return <details className="menu" ref={menu} onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <summary aria-label={label}><span aria-hidden="true">⋯</span></summary>
    <div className="menu-panel" onClick={close}>{children}</div>
  </details>;
}

function SharingControls({ id, busy, act }: { id: string; busy: boolean; act: (action: () => Promise<void>) => Promise<void> }) {
  const [collaborators, setCollaborators] = useState<QuizCollaborator[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  return <details className="mt-3" onToggle={event => {
    if (!event.currentTarget.open || loaded) return;
    void hostApi.collaborators(id).then(setCollaborators).then(() => setLoaded(true))
      .catch(reason => setError(errorMessage(reason)));
  }}>
    <summary>{tr('Quiz delen met quizmaster', 'Share quiz with quizmaster', 'Compartir el concurso con un anfitrión')}</summary>
    {error && <p className="error" role="alert">{error}</p>}
    <form className="actions" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const name = String(new FormData(form).get('name'));
      setError('');
      void act(async () => {
        const added = await hostApi.share(id, name);
        setCollaborators(current => [...current.filter(item => item.name !== added.name), added].sort((a, b) => a.name.localeCompare(b.name)));
        form.reset();
      });
    }}>
      <label>{tr('Gebruikersnaam', 'Username', 'Nombre de usuario')}<input name="name" maxLength={32}
        pattern={hostNamePattern} title={hostNameHint} autoCapitalize="none" spellCheck={false} required /></label>
      <small className="muted">{hostNameHint}</small>
      <button className="button" disabled={busy}>{tr('Toegang geven', 'Grant access', 'Conceder acceso')}</button>
    </form>
    <ul className="library-list">{collaborators.map(item => <li key={item.name}>
      <strong>{item.name}</strong> · {tr('kan deze quiz bekijken en bewerken', 'can view and edit this quiz', 'puede ver y editar este concurso')}
      <button className="button" disabled={busy} onClick={async () => {
        if (!await confirmDialog(tr(`Toegang van ${item.name} tot deze quiz intrekken?`, `Remove ${item.name}'s access to this quiz?`, `¿Retirar a ${item.name} el acceso a este concurso?`),
          tr('Toegang intrekken', 'Remove access', 'Retirar acceso'))) return;
        void act(async () => {
          await hostApi.unshare(id, item.name);
          setCollaborators(current => current.filter(existing => existing.name !== item.name));
        });
      }}>{tr('Toegang intrekken', 'Remove access', 'Retirar acceso')}</button>
    </li>)}</ul>
  </details>;
}

// Icons replace the toolbar words on phones; the buttons keep their aria-label.
function ToolIcon({ path }: { path: string }) {
  return <svg className="tool-icon" aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

// With `support`, an administrator edits a quiz its quizmaster chose to share: the same editor, but saving only stores the setup.
export function QuizEditor({ editing, setQuiz, save, close, busy, conflict, miniGames, dirty, help, helpChat, support, backupStatus }: {
  editing: Editing; setQuiz: (quiz: Quiz) => void; save: (draft: boolean) => void; close: () => void; busy: boolean;
  miniGames: MiniGameDefinition[]; dirty: boolean;
  conflict?: { reload: () => void; copy?: () => void };
  help?: (enabled: boolean, note?: string) => Promise<void>;
  helpChat?: HelpChat;
  support?: { ownerName: string };
  backupStatus?: BackupStatus | null;
}) {
  const { quiz } = editing;
  const form = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    const root = document.documentElement.style;
    const measure = () => root.setProperty('--publish-bar-height', `${element.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); root.removeProperty('--publish-bar-height'); };
  }, []);
  const [preview, setPreview] = useState(false);
  const [dryRun, setDryRun] = useState<{ round: number; question: number } | null | false>(false);
  const [moving, setMoving] = useState<Move | null>(null);
  const [attempted, setAttempted] = useState(false);
  const total = countQuestions(quiz);
  const photos = quiz.rounds.reduce((sum, round) => sum + round.questions.filter(question => question.media?.kind === 'memory').length, 0);
  const issues = publishIssues(quiz, miniGames);
  const live = !quiz.draft && !!editing.id;
  const invalid = (field: string) => attempted && issues.some(issue => issue.field === field) ? true : undefined;
  function publish() {
    if (issues.length > 0) {
      setAttempted(true);
      focusField(form.current, issues[0].field);
      return;
    }
    save(false);
  }
  async function saveDraft() {
    if (!quiz.draft && !await confirmDialog(tr(
      'Terugzetten naar concept? De quiz kan niet meer worden gestart totdat je deze opnieuw publiceert. Lopende avonden blijven werken.',
      'Return to draft? The quiz cannot be started until you publish it again. Ongoing quiz nights keep working.', '¿Volver al borrador? El concurso no se podrá iniciar hasta que lo publiques de nuevo. Las sesiones en curso seguirán funcionando.'),
      tr('Terug naar concept', 'Return to draft', 'Volver al borrador'))) return;
    save(true);
  }
  function changeRound(index: number, round: QuizRound) {
    setQuiz({ ...quiz, rounds: quiz.rounds.map((existing, i) => i === index ? round : existing) });
  }
  function changeQuestion(roundIndex: number, index: number, question: QuizQuestion) {
    const round = quiz.rounds[roundIndex];
    changeRound(roundIndex, { ...round, questions: round.questions.map((existing, i) => i === index ? question : existing) });
  }
  function drag(from: Move, event: DragEvent) {
    event.dataTransfer.setData('text/plain', `${from.round}:${from.question ?? ''}`);
    event.dataTransfer.effectAllowed = 'move';
    setMoving(from);
  }
  function drop(to: Move, event: DragEvent) {
    if (!moving) return;
    if (to.question === undefined && moving.question === undefined) {
      event.preventDefault();
      setQuiz({ ...quiz, rounds: moved(quiz.rounds, moving.round, to.round) });
    } else if (to.question !== undefined && moving.question !== undefined && moving.round === to.round) {
      event.preventDefault();
      event.stopPropagation();
      const round = quiz.rounds[to.round];
      changeRound(to.round, { ...round, questions: moved(round.questions, moving.question, to.question) });
    }
    setMoving(null);
  }

  return <section className="panel editor" id="quiz-editor" aria-labelledby="editor-title">
    <div className="editor-head">
      <p className="eyebrow">{support ? tr('Quizhulp', 'Quiz support', 'Ayuda con el concurso') : tr('Quiz voorbereiden', 'Prepare a quiz', 'Preparar un concurso')}</p>
      <h2 id="editor-title" tabIndex={-1}>{editing.id ? tr('Quiz bewerken', 'Edit quiz', 'Editar concurso') : tr('Nieuwe quiz', 'New quiz', 'Nuevo concurso')}</h2>
      <p className="muted editor-count">{roundsLabel(quiz.rounds.length)} · {questionsLabel(total)}</p>
    </div>
    {backupStatus === 'failed' && <p className="notice mt-3" role="status">{tr('Deze browser kan geen noodkopie van je werk bewaren (opslag vol of geblokkeerd). Sla tussendoor op.',
      'This browser cannot keep a backup of your work (storage full or blocked). Save regularly.', 'Este navegador no puede guardar una copia de tu trabajo (almacenamiento lleno o bloqueado). Guarda a menudo.')}</p>}
    {backupStatus === 'without-photos' && <p className="notice mt-3" role="status">{tr('De noodkopie op dit apparaat bevat geen herinneringsfoto’s (opslag vol). Sla op om ze te bewaren.',
      'The backup on this device leaves out memory photos (storage full). Save to keep them.', 'La copia en este dispositivo no incluye las fotos de recuerdo (almacenamiento lleno). Guarda para conservarlas.')}</p>}
    <PreparationProgress quiz={quiz} issues={issues} published={!quiz.draft && Boolean(editing.id) && !dirty}
      next={() => { if (issues[0]) focusField(form.current, issues[0].field); }} />
    <div className="editor-form" ref={form}>
      <div className="editor-body">
        <div className="editor-basics">
          <label className="title-field">{tr('Quiztitel', 'Quiz title', 'Título del concurso')}<input value={quiz.title} maxLength={70} data-field="title" aria-invalid={invalid('title')}
            placeholder={tr('Bijvoorbeeld: Vrijdagavondquiz', 'For example: Friday night quiz', 'Por ejemplo: Concurso del viernes por la noche')}
            onChange={event => setQuiz({ ...quiz, title: event.target.value })} /></label>
          <label>{tr('Quiztaal voor tv en scorebord', 'Quiz language for TV and scoreboard', 'Idioma del concurso para TV y marcador')}
            <select value={quiz.language ?? 'nl'} onChange={event => {
              const next = event.target.value;
              if (next === 'nl' || next === 'en' || next === 'es') setQuiz({ ...quiz, language: next });
            }}>
              <option value="nl">Nederlands</option><option value="en">English</option><option value="es">Español</option>
            </select>
            <small>{tr('Spelers kiezen hun eigen schermtaal. Eigen vragen en antwoorden worden niet automatisch vertaald.',
              'Players choose their own interface language. Custom questions and answers are not translated automatically.',
              'Los participantes eligen el idioma de su interfaz. Las preguntas y respuestas propias no se traducen automáticamente.')}</small>
          </label>
          <label>{tr('Thema', 'Theme', 'Estilo visual')}
            <select value={quiz.theme} onChange={event => setQuiz({ ...quiz, theme: event.target.value as Theme })}>
              <option value="party">{tr('Feest', 'Party', 'Fiesta')}</option><option value="neon">{tr('Nacht', 'Night', 'Noche')}</option><option value="classic">{tr('Klassiek', 'Classic', 'Clásico')}</option>
              <option value="contrast">{tr('Hoog contrast', 'High contrast', 'Alto contraste')}</option>
              <option value="lounge">{tr('Lounge', 'Lounge', 'Salón')}</option>
            </select>
          </label>
        </div>
        <div className="editor-settings">
          <fieldset className="editor-block">
            <legend>{tr('Spelregels', 'House rules', 'Reglas del juego')}</legend>
            <div className="check-grid">
              <CheckRow id="social-mode" label={tr('Borrelspel (18+)', 'Social edition (18+)', 'Edición social (18+)')} checked={quiz.socialMode ?? false}
                hint={tr('Met of zonder alcohol; normale quizpunten, geen drinkstraffen. Inschakelen zet stemmen op anoniem. De optie staat los van het thema.',
                  'With or without alcohol; normal quiz points, no drinking penalties. Enabling this sets voting to anonymous. Independent of the theme.', 'Con o sin alcohol; puntuación normal, sin castigos de beber. Al activarla, las votaciones pasan a ser anónimas. Es independiente del estilo visual.')}
                onChange={socialMode => setQuiz({ ...quiz, socialMode, ...(socialMode ? { anonymous: true } : {}) })} />
              <CheckRow id="vote-visibility" label={tr('Anoniem stemmen', 'Anonymous voting', 'Votación anónima')} checked={quiz.anonymous}
                hint={quiz.anonymous
                  ? tr('Stemmen blijven anoniem.', 'Votes stay anonymous.', 'Los votos siguen siendo anónimos.')
                  : tr('Stemmen zijn zichtbaar voor de groep na de uitslag.', 'Votes are visible to the group after the results.', 'Los votos son visibles para el grupo después de los resultados.')}
                onChange={anonymous => setQuiz({ ...quiz, anonymous })} />
              <CheckRow id="host-votes" label={tr('Quizmaster mag stemmen', 'Quizmaster may vote', 'El anfitrión puede votar')} checked={quiz.hostVotes}
                hint={tr('Jij doet mee als speler en stemt mee.', 'You join in as a player and vote too.', 'Te unes como participante y también votas.')}
                onChange={hostVotes => setQuiz({ ...quiz, hostVotes })} />
              <CheckRow id="double-finale" label={tr('Dubbele punten voor de finale', 'Double points for the finale', 'Puntos dobles en la final')} checked={quiz.doubleFinale}
                hint={tr('De allerlaatste vraag telt dubbel.', 'The very last question counts double.', 'La última pregunta vale el doble.')}
                onChange={doubleFinale => setQuiz({ ...quiz, doubleFinale })} />
              <CheckRow id="jokers" label={tr('Eén joker per speler voor dubbele vraagpunten', 'One joker per player for double question points', 'Un comodín por participante para duplicar los puntos de una pregunta')} checked={quiz.jokers ?? false}
                hint={tr('Elke speler mag één keer de punten van een vraag verdubbelen.', 'Every player may double the points of one question, once.', 'Cada participante puede duplicar los puntos de una pregunta una sola vez.')}
                onChange={jokers => setQuiz({ ...quiz, jokers })} />
              <CheckRow id="reactions" label={tr('Publieksreacties', 'Audience reactions', 'Reacciones del público')} checked={quiz.reactions ?? false}
                hint={tr('Spelers kunnen tussen vragen een korte reactie sturen. Geen punten.', 'Players can send a short reaction between questions. No points.', 'Los participantes pueden enviar una reacción breve entre preguntas. No da puntos.')}
                onChange={reactions => setQuiz({ ...quiz, reactions })} />
              <CheckRow id="mascot" label={tr('Verborgen eend', 'Hidden duck', 'Pato escondido')} checked={quiz.mascot ?? false}
                hint={tr('Een speelse verrassing zonder punten, buiten actieve vragen.', 'A playful surprise without points, outside active questions.', 'Una sorpresa divertida, sin puntos y fuera de las preguntas activas.')}
                onChange={mascot => setQuiz({ ...quiz, mascot })} />
              <CheckRow id="comeback" label={tr('Comeback op het podium', 'Comeback on the podium', 'Remontada en el podio')} checked={quiz.comebackSpotlight ?? false}
                hint={tr('Zet de grootste stijger aan het eind in het zonnetje, als er een comeback is.', 'Celebrate the biggest comeback at the end, when there is one.', 'Celebra la mayor remontada al final, si la hay.')}
                onChange={comebackSpotlight => setQuiz({ ...quiz, comebackSpotlight })} />
            </div>
            {quiz.socialMode && <>
              <div className="social-mood">
                <label>{tr('Sfeer van de avond', 'Mood of the evening', 'Ambiente de la noche')}
                  <select value={quiz.socialLevel ?? 1} aria-describedby="social-mood-hint"
                    onChange={event => setQuiz({ ...quiz, socialLevel: Number(event.target.value) as SocialLevel })}>
                    {socialLevels.map(level => <option key={level} value={level}>{socialMoodName(level)}</option>)}
                  </select>
                </label>
                <p className="muted" id="social-mood-hint">{socialMoodHint(quiz.socialLevel)}</p>
              </div>
              <BorrelRules />
            </>}
          </fieldset>
          <QuizPresentation quiz={quiz} setQuiz={setQuiz} />
        </div>
        {help && <AdminHelpSwitch id={editing.id} title={quiz.title} help={editing.adminHelp} sharedWithMe={editing.sharedWithMe === true} busy={busy} change={help} chat={helpChat} />}
        <div className="bonus-finale-block" data-field="bonus-finale" tabIndex={-1}>
          <BonusFinaleEditor value={quiz.bonusFinale} onChange={bonusFinale => setQuiz({ ...quiz, bonusFinale })} />
        </div>
        <fieldset className="editor-block">
          <legend>{tr('Muziek tijdens het wachten', 'Music while waiting', 'Música durante la espera')}</legend>
          <LobbyMusicFields value={quiz.lobbyMusic ?? { mode: 'default' }}
            onChange={lobbyMusic => setQuiz({ ...quiz, lobbyMusic })} disabled={busy} invalid={invalid('lobby-music-url')} />
          <p className="muted">{tr(
            'Start op één apparaat: de tv of de quizmaster. Niet op de telefoons van deelnemers. De achtergrondmuziek blijft tijdens de quiz spelen; geluidseffecten staan los van de muziek.',
            'Start on one device: the TV or the host. Not on players’ phones. Background music continues during the quiz; sound effects are independent of the music.',
            'Iníciala en un solo dispositivo: el televisor o el del anfitrión. No en los teléfonos de los participantes. La música de fondo continúa durante el concurso; los efectos de sonido son independientes.')}</p>
        </fieldset>
        <label>{tr('Teams (optioneel, één naam per regel)', 'Teams (optional, one name per line)', 'Equipos (opcional, un nombre por línea)')}
          <textarea rows={3} maxLength={160} defaultValue={quiz.teams?.join('\n') ?? ''} data-field="teams" aria-invalid={invalid('teams')}
            onChange={event => setQuiz({ ...quiz, teams: event.target.value.split('\n').map(team => team.trim()).filter(Boolean) })} />
          <small className="muted">{tr('Laat leeg als iedereen voor zichzelf speelt. Kies twee tot zes teams van ongeveer gelijke grootte.',
            'Leave blank if everyone plays for themselves. Use two to six teams of roughly the same size.', 'Déjalo vacío si cada persona juega por su cuenta. Usa de dos a seis equipos de tamaño similar.')}</small>
        </label>
        <details className="editor-block">
          <summary>{tr('Geheime finale met aanwijzingen', 'Secret finale with clues', 'Final secreta con pistas')}</summary>
          <SecretFinale quiz={quiz} onChange={setQuiz} language={quiz.language ?? 'nl'} uiLanguage={language} />
        </details>
        {quiz.rounds.map((round, ri) => <fieldset className="editor-round" key={ri}
          onDragOver={event => { if (moving?.question === undefined) event.preventDefault(); }}
          onDrop={event => drop({ round: ri }, event)}>
          <legend>{tr('Ronde', 'Round', 'Ronda')} {ri + 1}</legend>
          <div className="editor-tools">
            <span className="drag-handle" aria-hidden="true" draggable onDragStart={event => drag({ round: ri }, event)} onDragEnd={() => setMoving(null)}>⠿</span>
            <button type="button" className="button" aria-label={`${tr('Ronde omhoog', 'Move round up', 'Subir ronda')} ${ri + 1}`} disabled={ri === 0} onClick={() => setQuiz({ ...quiz, rounds: moved(quiz.rounds, ri, ri - 1) })}><span aria-hidden="true">↑</span></button>
            <button type="button" className="button" aria-label={`${tr('Ronde omlaag', 'Move round down', 'Bajar ronda')} ${ri + 1}`} disabled={ri === quiz.rounds.length - 1} onClick={() => setQuiz({ ...quiz, rounds: moved(quiz.rounds, ri, ri + 1) })}><span aria-hidden="true">↓</span></button>
            <button type="button" className="button danger" disabled={quiz.rounds.length < 2}
              aria-label={`${tr('Verwijder ronde', 'Delete round', 'Eliminar ronda')} ${ri + 1}`}
              onClick={async () => {
                const count = round.questions.length;
                // The editor may be remounted while the question is open; then the captured quiz is stale.
                if (!await confirmDialog(tr(`Ronde ${ri + 1} met ${count} ${count === 1 ? 'vraag' : 'vragen'} verwijderen?`, `Delete round ${ri + 1} with ${count} ${count === 1 ? 'question' : 'questions'}?`,
                  `¿Eliminar la ronda ${ri + 1} con ${count} ${count === 1 ? 'pregunta' : 'preguntas'}?`), tr('Ronde verwijderen', 'Delete round', 'Eliminar ronda')) || !form.current) return;
                setQuiz({ ...quiz, rounds: quiz.rounds.filter((_, index) => index !== ri) });
              }}>{tr('Verwijder ronde', 'Delete round', 'Eliminar ronda')}</button>
          </div>
          <div className="round-fields">
            <div className="editor-grid">
              <label>{tr('Rondenaam', 'Round name', 'Nombre de la ronda')}<input value={round.name} maxLength={60} data-field={`round-${ri}-name`} aria-invalid={invalid(`round-${ri}-name`)}
                placeholder={tr('Bijvoorbeeld: Gekke vragen', 'For example: Silly questions', 'Por ejemplo: Preguntas divertidas')}
                onChange={event => changeRound(ri, { ...round, name: event.target.value })} /></label>
              <label>{tr('Puntenvermenigvuldiger', 'Round multiplier', 'Multiplicador de la ronda')}<input value={round.multiplier} type="number" min={1} max={5}
                data-field={`round-${ri}-multiplier`} aria-invalid={invalid(`round-${ri}-multiplier`)}
                onChange={event => changeRound(ri, { ...round, multiplier: event.target.valueAsNumber || 1 })} /></label>
            </div>
            <p className="muted">{tr('Kies 2× of hoger voor een bonusronde. De vermenigvuldiger geldt voor alle vragen in deze ronde.',
              'Choose 2× or higher for a bonus round. The multiplier applies to all questions in the round.', 'Elige 2× o más para una ronda de bonificación. El multiplicador se aplica a todas las preguntas de la ronda.')}</p>
            <label>{tr('Introductie', 'Introduction', 'Introducción')}<input value={round.description} maxLength={180}
              onChange={event => changeRound(ri, { ...round, description: event.target.value })} /></label>
          </div>
        {round.questions.map((question, qi) => {
          const currentMode = editorMode(question);
          const mini = miniGames.find(game => game.id === question.miniGame);
          const pointsActive = question.doublePoints || question.unanimityBonus || (question.speedBonus ?? false);
          return <div className="editor-question" key={qi}
          onDragOver={event => { if (moving?.round === ri && moving.question !== undefined) event.preventDefault(); }}
          onDrop={event => drop({ round: ri, question: qi }, event)}>
          <div className="q-head">
            <span className="q-num" aria-hidden="true">{qi + 1}</span>
            <span className="q-mode">{modeChips[currentMode]}</span>
            <div className="editor-tools">
              <span className="drag-handle" aria-hidden="true" draggable onDragStart={event => drag({ round: ri, question: qi }, event)} onDragEnd={() => setMoving(null)}>⠿</span>
              <button type="button" className="button" aria-label={`${tr('Bekijk deze vraag', 'Preview this question', 'Ver esta pregunta')} ${qi + 1}`}
                onClick={() => setDryRun({ round: ri, question: qi })}><ToolIcon path="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /><span className="tool-text">{tr('Bekijk deze vraag', 'Preview this question', 'Ver esta pregunta')}</span></button>
              <button type="button" className="button" disabled={qi === 0} aria-label={`${tr('Vraag omhoog', 'Move question up', 'Subir pregunta')} ${qi + 1}`}
                onClick={() => changeRound(ri, { ...round, questions: moved(round.questions, qi, qi - 1) })}><span aria-hidden="true">↑</span></button>
              <button type="button" className="button" disabled={qi === round.questions.length - 1} aria-label={`${tr('Vraag omlaag', 'Move question down', 'Bajar pregunta')} ${qi + 1}`}
                onClick={() => changeRound(ri, { ...round, questions: moved(round.questions, qi, qi + 1) })}><span aria-hidden="true">↓</span></button>
              <button type="button" className="button danger" disabled={round.questions.length < 2} aria-label={`${tr('Verwijder vraag', 'Delete question', 'Eliminar pregunta')} ${qi + 1}`}
                onClick={async () => {
                  if (question.text.trim() && (!await confirmDialog(tr(`Vraag ${qi + 1} verwijderen?`, `Delete question ${qi + 1}?`, `¿Eliminar la pregunta ${qi + 1}?`),
                    tr('Vraag verwijderen', 'Delete question', 'Eliminar pregunta')) || !form.current)) return;
                  changeRound(ri, { ...round, questions: round.questions.filter((_, index) => index !== qi) });
                }}><ToolIcon path="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /><span className="tool-text">{tr('Verwijder vraag', 'Delete question', 'Eliminar pregunta')}</span></button>
            </div>
          </div>
          <label>{tr('Vraag', 'Question', 'Pregunta')} {qi + 1}<input value={question.text} maxLength={160} data-field={`q-${ri}-${qi}-text`} aria-invalid={invalid(`q-${ri}-${qi}-text`)}
            onChange={event => changeQuestion(ri, qi, { ...question, text: event.target.value })} /></label>
          <div className="q-meta">
          <label>{tr('Vraagtype', 'Question type', 'Tipo de pregunta')}
            <select value={currentMode} onChange={async event => {
              const mode = event.target.value as QuestionMode;
              const removeAnswers = mode === 'open' || mode === 'majority' || mode === 'minigame' || mode === 'herd';
              if (((removeAnswers && question.answers.length > 0) || (mode !== 'majority' && question.excludedNames.length > 0) ||
                (mode === 'minigame' && question.media)) &&
                (!await confirmDialog(mode === 'minigame'
                  ? tr('De bestaande antwoorden, uitgesloten namen en media worden verwijderd. Doorgaan?',
                    'Existing answers, excluded names and media will be removed. Continue?', 'Se eliminarán las respuestas, los nombres excluidos y los archivos multimedia existentes. ¿Continuar?')
                  : tr('De bestaande antwoorden en uitgesloten namen worden verwijderd. Doorgaan?',
                    'Existing answers and excluded names will be removed. Continue?', 'Se eliminarán las respuestas y los nombres excluidos existentes. ¿Continuar?'),
                  tr('Doorgaan', 'Continue', 'Continuar')) || !form.current)) return;
              changeQuestion(ri, qi, { ...question, mode, correctAnswer: null, speedBonus: false,
                miniGame: mode === 'minigame' ? miniGames[0]?.id ?? null : null,
                miniGameDifficulty: mode === 'minigame' ? 'medium' : null,
                seconds: mode === 'minigame' ? miniGames[0]?.seconds ?? 30 : question.seconds,
                media: mode === 'minigame' ? null : question.media,
                answerStyle: mode === 'minigame' || mode === 'ranking' || mode === 'herd' ? null : question.answerStyle,
                revealStyle: mode === 'minigame' || mode === 'ranking' ? null : question.revealStyle,
                answers: removeAnswers ? [] : question.answers,
                excludedNames: mode === 'majority' ? question.excludedNames : [],
                unanimityBonus: mode === 'ranking' || mode === 'minigame' ? false : question.unanimityBonus });
            }}>
              {Object.entries(questionModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          </label>
          <label>{tr('Tijd in seconden', 'Time in seconds', 'Tiempo en segundos')}<input type="number" min={mini?.minimumSeconds ?? 5} max={180} value={question.seconds}
            data-field={`q-${ri}-${qi}-seconds`} aria-invalid={invalid(`q-${ri}-${qi}-seconds`)}
            onChange={event => changeQuestion(ri, qi, { ...question, seconds: event.target.valueAsNumber || 5 })} /></label>
          </div>
          {currentMode === 'minigame' && <div className="notice">
            <label>{tr('Minigame kiezen', 'Choose mini-game', 'Elegir minijuego')}
              <select value={question.miniGame ?? ''} onChange={event => {
                const selected = miniGames.find(game => game.id === event.target.value);
                if (selected) changeQuestion(ri, qi, { ...question, miniGame: selected.id,
                  miniGameDifficulty: question.miniGameDifficulty ?? 'medium',
                  text: miniGameName(selected), seconds: selected.seconds });
              }}>
                {miniGames.map(game => <option key={game.id} value={game.id}>{miniGameName(game)}</option>)}
              </select>
            </label>
            <label className="mini-difficulty-label">{tr('Moeilijkheidsgraad', 'Difficulty', 'Dificultad')}
              <select aria-label={tr('Moeilijkheidsgraad', 'Difficulty', 'Dificultad')}
                value={question.miniGameDifficulty ?? 'medium'}
                onChange={event => changeQuestion(ri, qi, { ...question, miniGameDifficulty: event.target.value as 'easy' | 'medium' | 'hard' })}>
                {(['easy', 'medium', 'hard'] as const).map(level => <option key={level} value={level}>{difficultyName(level)}</option>)}
              </select>
            </label>
            <p className="mt-2">{mini && miniGameDescription(mini)}</p>
            <p className="mini-difficulty-description" role="status">
              {miniDifficultyDescription(mini, question.miniGameDifficulty ?? 'medium')}
            </p>
            <p className="muted mt-2">{tr('Een minigame levert 0 tot 3 basispunten op, plus de vermenigvuldigers van je ronde. Elke speler start zelf na het lezen. Maximaal 180 seconden speeltijd; pauzes maken de ronde nooit langer dan vijf minuten.',
              '0 to 3 base points, plus your selected multipliers. Each player starts after reading. At most 180 seconds of play; pauses can never extend the round beyond five minutes.', 'De 0 a 3 puntos base, más los multiplicadores elegidos. Cada participante empieza después de leer. Un máximo de 180 segundos de juego; las pausas nunca pueden prolongar la ronda más de cinco minutos.')}</p>
          </div>}
          {(currentMode === 'majority' || currentMode === 'poll') && <p className="muted mode-hint">{tr(
            'Wie met de grootste groep meestemt, scoort.', 'Voting with the largest group scores.', 'Ganas puntos si votas con el grupo mayoritario.')}</p>}
          {question.mode === 'open' && <p className="muted mode-hint">{tr(
            'Spelers sturen anoniem een antwoord in. Controleer de antwoorden voordat iedereen stemt. De tijd geldt voor beide fasen.',
            'Players submit an anonymous answer. Review the answers before everyone votes. The time limit applies to both phases.', 'Los participantes envían una respuesta anónima. Revisa las respuestas antes de que todos voten. El límite de tiempo se aplica a ambas fases.')}</p>}
          {currentMode === 'herd' && <p className="muted mode-hint">{tr(
            'Spelers typen zelf een kort antwoord. Wie hetzelfde antwoord heeft als de meeste anderen, scoort; hoofdletters, accenten, leestekens en een lidwoord vooraan tellen niet. Er moeten minstens twee spelers hetzelfde hebben getypt. Gebruik een vraag met een voor de hand liggend antwoord, zoals "Noem een kleur van de regenboog".',
            'Players type a short answer of their own. Everyone who matches the most common answer scores; capitals, accents, punctuation and a leading article do not matter. At least two players need to type the same thing. Use a question with an obvious answer, such as "Name a colour of the rainbow".',
            'Los participantes escriben una respuesta corta propia. Puntúan quienes coinciden con la respuesta más común; las mayúsculas, los acentos, los signos de puntuación y un artículo inicial no cuentan. Al menos dos participantes deben escribir lo mismo. Usa una pregunta con una respuesta evidente, como "Nombra un color del arcoíris".')}</p>}
          {currentMode !== 'open' && currentMode !== 'minigame' && currentMode !== 'herd' && <details className="editor-more" open={currentMode !== 'majority' ? true : undefined}>
            <summary>{tr('Antwoorden aanpassen', 'Customize answers', 'Personalizar respuestas')}</summary>
            <div className="more-body">
            {currentMode !== 'majority' && <label>{currentMode === 'ranking'
              ? tr('Juiste volgorde (3 tot 6 antwoorden, één per regel)', 'Correct order (3 to 6 answers, one per line)', 'Orden correcto (de 3 a 6 respuestas, una por línea)')
              : question.mode === 'trivia' ? tr('Trivia-antwoorden (één per regel)', 'Trivia answers (one per line)', 'Respuestas de conocimientos (una por línea)')
                : tr('Eigen antwoorden (één per regel)', 'Custom answers (one per line)', 'Respuestas propias (una por línea)')}
              <textarea rows={currentMode === 'ranking' ? 6 : 3} maxLength={650} value={question.answers.join('\n')} data-field={`q-${ri}-${qi}-answers`} aria-invalid={invalid(`q-${ri}-${qi}-answers`)}
                onChange={event => changeQuestion(ri, qi, { ...question, mode: currentMode, answers: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>}
            {question.mode === 'trivia' && <label>{tr('Juiste antwoord', 'Correct answer', 'Respuesta correcta')}
              <select value={question.correctAnswer ?? ''} data-field={`q-${ri}-${qi}-correct`} aria-invalid={invalid(`q-${ri}-${qi}-correct`)}
                onChange={event => changeQuestion(ri, qi, { ...question, correctAnswer: event.target.value || null })}>
                <option value="">{tr('Kies een antwoord', 'Choose an answer', 'Elegir una respuesta')}</option>
                {question.answers.filter(answer => answer.trim()).map((answer, index) =>
                  <option key={index} value={answer.trim()}>{answer.trim()}</option>)}
              </select>
            </label>}
            {currentMode === 'majority' && <label>{tr('Uitgesloten namen (één per regel)', 'Excluded names (one per line)', 'Nombres excluidos (uno por línea)')}
              <textarea rows={2} maxLength={1300} value={question.excludedNames.join('\n')}
                onChange={event => changeQuestion(ri, qi, { ...question, excludedNames: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>}
            </div>
          </details>}
          {currentMode !== 'minigame' && <label>{tr('Vraagmedia', 'Question media', 'Contenido multimedia de la pregunta')}
            <select value={question.media?.kind ?? ''} onChange={event => {
              const kind = event.target.value;
              changeQuestion(ri, qi, { ...question, media: kind === 'image' || kind === 'audio' || kind === 'video' || kind === 'youtube' || kind === 'memory'
                ? { kind, url: kind === 'memory' || question.media?.kind === 'memory' ? '' : question.media?.url ?? '',
                  description: question.media?.description ?? '',
                  fragmentStartSeconds: kind === 'audio' || kind === 'youtube' ? question.media?.fragmentStartSeconds : null } : null });
            }}>
              <option value="">{tr('Geen media', 'No media', 'Sin contenido multimedia')}</option>
              <option value="image">{tr('Afbeelding', 'Image', 'Imagen')}</option>
              <option value="memory" disabled={photos >= 6 && question.media?.kind !== 'memory'}>{tr('Herinneringsfoto uploaden', 'Upload memory photo', 'Subir una foto de un recuerdo')}</option>
              <option value="audio">{tr('Audio', 'Audio', 'Audio')}</option>
              <option value="video">{tr('Video', 'Video', 'Vídeo')}</option>
              <option value="youtube">YouTube</option>
            </select>
          </label>}
          {question.media && <div className="q-media-fields">
            {question.media.kind === 'memory' ? <div tabIndex={-1} data-field={`q-${ri}-${qi}-media-url`}><MemoryPhoto media={question.media} update={url => {
              if (question.media?.kind === 'memory') changeQuestion(ri, qi, { ...question, media: { ...question.media, url } });
            }} /></div> : <label>{question.media.kind === 'youtube' ? tr('HTTPS-link naar een YouTube-video', 'HTTPS link to a YouTube video', 'Enlace HTTPS a un vídeo de YouTube')
              : tr('Openbare HTTPS-link naar het bestand', 'Public HTTPS link to the file', 'Enlace HTTPS público al archivo')}
              <input type="url" maxLength={512} value={question.media.url} data-field={`q-${ri}-${qi}-media-url`} aria-invalid={invalid(`q-${ri}-${qi}-media-url`)}
                onChange={event => {
                  const media = question.media;
                  if (!media) return;
                  const timestamp = media.kind === 'youtube' && media.fragmentStartSeconds != null
                    ? youtubeVideo(event.target.value)?.startSeconds : undefined;
                  changeQuestion(ri, qi, { ...question, media: { ...media, url: event.target.value,
                    fragmentStartSeconds: timestamp ?? media.fragmentStartSeconds } });
                }} />
            </label>}
            <label>{tr('Toegankelijke omschrijving', 'Accessible description', 'Descripción accesible')}
              <input maxLength={180} value={question.media.description} data-field={`q-${ri}-${qi}-media-description`} aria-invalid={invalid(`q-${ri}-${qi}-media-description`)}
                onChange={event => question.media && changeQuestion(ri, qi, { ...question, media: { ...question.media, description: event.target.value } })} />
            </label>
          </div>}
          {(question.media?.kind === 'audio' || question.media?.kind === 'youtube') && <div className="notice">
            <CheckRow id={`q-${ri}-${qi}-fragment`} label={tr('Muziekfragment van 15 seconden', '15-second music fragment', 'Fragmento musical de 15 segundos')}
              checked={question.media.fragmentStartSeconds != null}
              onChange={checked => {
                const media = question.media;
                if (media) changeQuestion(ri, qi, { ...question, media: { ...media,
                  fragmentStartSeconds: checked ? (media.kind === 'youtube' ? youtubeVideo(media.url)?.startSeconds ?? 0 : 0) : null } });
              }} />
            {question.media.fragmentStartSeconds != null && <label>{tr('Starttijd fragment (seconden)', 'Fragment start time (seconds)', 'Inicio del fragmento (segundos)')}
              <input type="number" min={0} max={7200} step={1} value={question.media.fragmentStartSeconds}
                data-field={`q-${ri}-${qi}-fragment-start`} aria-invalid={invalid(`q-${ri}-${qi}-fragment-start`)}
                onChange={event => question.media && changeQuestion(ri, qi, { ...question,
                  media: { ...question.media, fragmentStartSeconds: Number(event.target.value) } })} />
            </label>}
            {question.media.fragmentStartSeconds != null && <p className="muted">{tr(
              'Er wordt geen bestand geknipt of gedownload. De quizmaster speelt 15 seconden op de voorbereide tv of het eigen apparaat. De vraag start met gepauzeerde antwoordtijd. Een tijd in een YouTube-link wordt overgenomen; je kunt die aanpassen. Gebruik alleen muziek waarvoor je toestemming hebt. Spotify is niet beschikbaar voor quizfragmenten.',
              'No file is cut or downloaded. The host plays 15 seconds on the prepared TV or their own device. The question starts with the answer timer paused. A timestamp in a YouTube link is copied and can be changed. Only use music you have permission to play. Spotify is unavailable for quiz fragments.',
              'No se recorta ni descarga ningún archivo. El anfitrión reproduce 15 segundos en la TV preparada o en su dispositivo. La pregunta empieza con el tiempo de respuesta en pausa. Se copia el tiempo del enlace de YouTube y se puede cambiar. Usa solo música que tengas permiso para reproducir. Spotify no está disponible para fragmentos de concursos.')}</p>}
            {question.media.fragmentStartSeconds != null && question.media.kind === 'youtube' && <p className="muted">{tr(
              'YouTube blijft volledig zichtbaar, inclusief titels, logo en eventuele advertenties. Kies een directe audiolink met toestemming als het antwoord geheim moet blijven.',
              'YouTube remains fully visible, including titles, branding and any ads. Choose a permitted direct audio link when the answer must stay hidden.',
              'YouTube permanece totalmente visible, incluidos títulos, marca y anuncios. Elige un enlace de audio directo autorizado si la respuesta debe permanecer oculta.')}</p>}
          </div>}
          {question.media?.kind === 'video' && <p className="muted mode-hint">{tr(
            'Gebruik een directe link naar een videobestand, bijvoorbeeld een MP4. Kies YouTube voor een YouTube-link.',
            'Use a direct link to a video file, such as an MP4. Choose YouTube for a YouTube link.', 'Usa un enlace directo a un archivo de vídeo, como un MP4. Elige YouTube para un enlace de YouTube.')}</p>}
          {question.media?.kind === 'youtube' && <p className="muted mode-hint">{tr(
            'Plak een link naar één video die YouTube op andere websites mag afspelen, geen afspeellijst.',
            'Paste a link to one video that YouTube allows on other sites, not a playlist.', 'Pega un enlace a un único vídeo que YouTube permita reproducir en otros sitios, no a una lista de reproducción.')}</p>}
          <details className="editor-more" open={pointsActive ? true : undefined}>
            <summary>{tr('Punten voor deze vraag', 'Points for this question', 'Puntos de esta pregunta')}
              <span className="more-state">{pointsActive ? tr('Extra punten aan', 'Bonus points on', 'Bonificación activada') : tr('Standaard', 'Standard', 'Estándar')}</span></summary>
            <div className="more-body">
              <CheckRow id={`q-${ri}-${qi}-double`} label={tr('Dubbele punten', 'Double points', 'Puntos dobles')} checked={question.doublePoints}
                hint={tr('Deze vraag levert twee keer zoveel punten op.', 'This question is worth twice the points.', 'Esta pregunta vale el doble de puntos.')}
                onChange={doublePoints => changeQuestion(ri, qi, { ...question, doublePoints })} />
              {question.mode !== 'ranking' && currentMode !== 'minigame' && <CheckRow id={`q-${ri}-${qi}-unanimity`}
                label={tr('Bonus bij unanimiteit', 'Unanimity bonus', 'Bonificación por unanimidad')} checked={question.unanimityBonus}
                hint={tr('Extra punten als iedereen hetzelfde antwoord kiest.', 'Extra points when everyone picks the same answer.', 'Puntos extra cuando todos eligen la misma respuesta.')}
                onChange={unanimityBonus => changeQuestion(ri, qi, { ...question, unanimityBonus })} />}
              {question.mode === 'trivia' && <CheckRow id={`q-${ri}-${qi}-speed`}
                label={tr('Snelheidsbonus voor een juist antwoord in de eerste helft', 'Speed bonus for a correct answer in the first half', 'Bonificación por acertar en la primera mitad del tiempo')}
                checked={question.speedBonus ?? false}
                hint={tr('Wie snel en goed antwoordt, krijgt extra punten.', 'Quick, correct answers earn extra points.', 'Las respuestas rápidas y correctas dan puntos extra.')}
                onChange={speedBonus => changeQuestion(ri, qi, { ...question, speedBonus })} />}
            </div>
          </details>
          {currentMode !== 'minigame' && <details className="editor-more q-advanced"
            open={Boolean(question.answerStyle || question.revealStyle || question.anonymousResults) || undefined}>
            <summary>{tr('Geavanceerd', 'Advanced', 'Avanzado')}
              <span className="more-state">{question.answerStyle || question.revealStyle || question.anonymousResults
                ? tr('Aangepast', 'Customised', 'Personalizado') : tr('Standaard', 'Standard', 'Estándar')}</span></summary>
            <div className="more-body">
              {currentMode !== 'ranking' && <QuestionPresentation question={question} answerDisplay={currentMode !== 'herd'} quiz={quiz}
                change={next => changeQuestion(ri, qi, next)} />}
              <CheckRow id={`q-${ri}-${qi}-privacy`} checked={question.anonymousResults ?? false}
                label={tr('Geen persoonlijke uitlichting bij deze vraag', 'No personal callouts for this question', 'Sin menciones personales en esta pregunta')}
                hint={tr('Verbergt stemnamen, stemavatars en Eigenwijs-uitlichting, ook in de recap. Antwoordnamen en het scorebord blijven zichtbaar; punten veranderen niet.',
                  'Hides voter names, voter avatars and Bold callouts, including the recap. Answer names and the scoreboard remain visible; scoring stays unchanged.', 'Oculta los nombres y avatares de quienes votan y las menciones de Audaz, también en el resumen. Los nombres de las respuestas y el marcador siguen visibles; la puntuación no cambia.')}
                onChange={anonymousResults => changeQuestion(ri, qi, { ...question, anonymousResults })} />
            </div>
          </details>}
          </div>;
        })}
        <div className="editor-round-add">
        <button type="button" className="button" disabled={total >= 60} onClick={() => changeRound(ri, { ...round, questions: [...round.questions, blankQuestion()] })}>
          {tr('Vraag toevoegen', 'Add question', 'Añadir pregunta')}
        </button>
        <button type="button" className="button" disabled={busy || total >= 60} onClick={() => changeRound(ri, { ...round,
          questions: [...round.questions, { ...blankQuestion(), mode: 'trivia',
            text: tr('Welk nummer hoor je?', 'Which song can you hear?', '¿Qué canción escuchas?'),
            media: { kind: 'youtube', url: '', description: tr('Muziekfragment', 'Music fragment', 'Fragmento musical'), fragmentStartSeconds: 0 },
            answers: ['', '', '', ''], correctAnswer: null }] })}>
          {tr('Muziekvraag toevoegen', 'Add music question', 'Añadir pregunta musical')}
        </button>
        </div>
        <MiniGamePicker library={miniGames} questions={round.questions} disabled={busy || total >= 60}
          insert={(definition, position) => {
            const questions = [...round.questions];
            questions.splice(position, 0, { ...blankQuestion(), mode: 'minigame', miniGame: definition.id,
              miniGameDifficulty: 'medium', text: miniGameName(definition), seconds: definition.seconds });
            changeRound(ri, { ...round, questions });
          }} />
      </fieldset>)}
      {conflict && <div className="notice">
        <p role="alert">{tr('Deze quiz is intussen gewijzigd. Je wijzigingen staan nog in de editor.',
          'This quiz was changed in the meantime. Your changes are still in the editor.', 'Este concurso se ha modificado mientras tanto. Tus cambios siguen en el editor.')}</p>
        <div className="actions">
          {conflict.copy && <button type="button" className="button primary" disabled={busy} onClick={conflict.copy}>
            {tr('Bewaar mijn versie als concept', 'Save my version as a draft', 'Guardar mi versión como borrador')}
          </button>}
          <button type="button" className={`button${conflict.copy ? '' : ' primary'}`} disabled={busy} onClick={conflict.reload}>
            {tr('Laad nieuwste versie', 'Load latest version', 'Cargar la última versión')}
          </button>
        </div>
      </div>}
      <div className="editor-add">
        <button type="button" className="button" disabled={quiz.rounds.length >= 12 || total >= 60}
          onClick={() => setQuiz({ ...quiz, rounds: [...quiz.rounds, blankRound()] })}>{tr('Ronde toevoegen', 'Add round', 'Añadir ronda')}</button>
        <button type="button" className="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{tr('Samenvatting', 'Summary', 'Resumen')}</button>
        <button type="button" className="button primary" onClick={() => setDryRun(null)}>{tr('Proefrun starten', 'Start dry run', 'Iniciar ensayo')}</button>
      </div>
      {dryRun !== false && <Suspense fallback={null}>
        <QuizPreview quiz={quiz} miniGames={miniGames} start={dryRun} onClose={() => setDryRun(false)} />
      </Suspense>}
      {preview && <section aria-label={tr('Quizvoorbeeld', 'Quiz preview', 'Vista previa del concurso')} className="notice preview-region">
        <h3 className="text-xl font-bold">{quiz.title}</h3>
        {quiz.rounds.map((round, index) => <div className="mt-3" key={index}>
          <h4 className="font-bold">{round.name}</h4>
          <ol className="list-decimal pl-5">{round.questions.map((question, qi) => <li key={qi}>{question.text}
            <small className="muted block">{questionModes[editorMode(question)]}{question.media && ` · ${question.media.description || (language === 'es' ? mediaLabels[question.media.kind] : question.media.kind)}`}</small>
          </li>)}</ol>
        </div>)}
      </section>}
      </div>
      <div className="publish-bar" ref={bar} role="group" data-support={support ? true : undefined}
        aria-label={support ? tr('Wijzigingen opslaan', 'Save changes', 'Guardar cambios') : tr('Opslaan en publiceren', 'Save and publish', 'Guardar y publicar')}>
        <p className="pb-state" data-dirty={dirty}>
          <span className="pb-dot" aria-hidden="true" />
          <span>{dirty ? tr('Niet opgeslagen', 'Unsaved changes', 'Cambios sin guardar')
            : !editing.id ? tr('Nieuwe quiz', 'New quiz', 'Nuevo concurso')
              : quiz.draft ? tr('Concept bewaard', 'Draft saved', 'Borrador guardado') : tr('Gepubliceerd', 'Published', 'Publicado')}</span>
        </p>
        <button type="button" className="button pb-close" onClick={close}>
          {support ? tr('Terug naar de lijst', 'Back to the list', 'Volver a la lista') : tr('Sluiten', 'Close', 'Cerrar')}
        </button>
        <button type="button" className="button pb-rehearse" onClick={() => setDryRun(null)}>{tr('Proefrun', 'Dry run', 'Ensayo')}</button>
        {support
          ? <p className="pb-reason" id="publish-reason" data-state="info">
            <span>{tr(`${support.ownerName} beslist zelf over publiceren.`, `${support.ownerName} decides when to publish.`, `${support.ownerName} decide cuándo publicar.`)}</span>
          </p>
          : <p className="pb-reason" id="publish-reason" data-state={issues.length === 0 ? 'ready' : 'blocked'} data-attempted={attempted && issues.length > 0 ? true : undefined}>
            <span className="glyph" aria-hidden="true">{issues.length === 0 ? '✓' : '!'}</span>
            <span>{issues.length === 0 ? (live ? (dirty ? tr('Je wijzigingen zijn nog niet opgeslagen.', 'Your changes are not saved yet.', 'Tus cambios aún no están guardados.')
              : tr('Alles bewaard. Klaar om te spelen.', 'Everything is saved. Ready to play.', 'Todo guardado. Listo para jugar.')) : tr('Klaar om te publiceren.', 'Ready to publish.', 'Listo para publicar.'))
              : <><span className="sr-only">{tr('Nog te doen', 'Still to do', 'Pendiente')}: </span>{issues[0].text}{issues.length > 1 ? tr(` (nog ${issues.length - 1} te doen)`, ` (${issues.length - 1} more to do)`, ` (${issues.length - 1} más por hacer)`) : ''}</>}</span>
          </p>}
        {support
          ? <button type="button" className="button primary pb-publish" disabled={busy || !!conflict || !dirty} aria-describedby="publish-reason"
            onClick={() => save(quiz.draft)}>{tr('Wijzigingen opslaan', 'Save changes', 'Guardar cambios')}</button>
          : <>
            <button type="button" className="button pb-save" disabled={busy || !!conflict} onClick={saveDraft}>
              {quiz.draft ? tr('Concept opslaan', 'Save draft', 'Guardar borrador') : tr('Terugzetten naar concept', 'Return to draft', 'Volver al borrador')}
            </button>
            <button type="button" className="button primary pb-publish" disabled={busy || !!conflict} aria-describedby="publish-reason"
              onClick={publish}>{live && dirty ? tr('Wijzigingen opslaan', 'Save changes', 'Guardar cambios') : tr('Publiceren', 'Publish', 'Publicar')}</button>
          </>}
      </div>
    </div>
  </section>;
}

function MiniGamePicker({ library: full, questions, disabled, insert }: {
  library: MiniGameDefinition[]; questions: QuizQuestion[]; disabled: boolean;
  insert: (definition: MiniGameDefinition, position: number) => void;
}) {
  const site = useSite();
  const library = full.filter(game => !site?.miniGamesOff.includes(game.id));
  const [selected, setSelected] = useState('banana');
  const [position, setPosition] = useState('end');
  const definition = library.find(game => game.id === selected) ?? library[0];
  if (library.length === 0) return null;
  return <details className="editor-more picker">
    <summary>{tr('Minigame toevoegen', 'Add mini-game', 'Añadir minijuego')} · {library.length}</summary>
    <div className="more-body">
    <div className="editor-grid">
      <label>{tr('Spel uit de bibliotheek', 'Game from the library', 'Juego de la biblioteca')}
        <select value={definition?.id ?? ''} onChange={event => setSelected(event.target.value)}>
          {library.map(game => <option key={game.id} value={game.id}>
            {miniGameName(game)} · {game.seconds}s
          </option>)}
        </select>
      </label>
      <label>{tr('Invoegen op positie', 'Insert at position', 'Insertar en la posición')}
        <select value={position} onChange={event => setPosition(event.target.value)}>
          <option value="end">{tr('Aan het einde van de ronde', 'At the end of the round', 'Al final de la ronda')}</option>
          <option value="0">{tr('Voor de eerste vraag', 'Before the first question', 'Antes de la primera pregunta')}</option>
          {questions.map((question, index) => <option key={index} value={index + 1}>
            {tr('Na', 'After', 'Después de')} {index + 1}. {question.text}
          </option>)}
        </select>
      </label>
    </div>
    {definition && <div><p>{miniGameDescription(definition)}</p>
      <p className="muted mt-2">{tr('Moeilijkheid', 'Difficulty', 'Dificultad')}: {
        { easy: tr('Makkelijk', 'Easy', 'Fácil'), medium: tr('Gemiddeld', 'Medium', 'Media'), hard: tr('Uitdagend', 'Challenging', 'Difícil') }[definition.difficulty]
      }. {tr('De bestaande verplaatsknoppen werken ook voor minigames.', 'The existing move buttons work for mini-games too.', 'Los botones para mover preguntas también funcionan con los minijuegos.')}</p>
      <a className="text-link" href={`/?host=minigames&game=${definition.id}`} target="_blank" rel="noopener">
        {tr('Probeer dit spel uit (nieuw tabblad)', 'Try this game out (new tab)', 'Probar este juego (pestaña nueva)')}</a></div>}
    <div><button type="button" className="button" disabled={disabled || !definition} onClick={() => {
      if (definition) insert(definition, position === 'end' ? questions.length : Math.min(Number(position), questions.length));
    }}>{tr('Voeg dit spel toe', 'Insert this game', 'Insertar este juego')}</button></div>
    </div>
  </details>;
}
