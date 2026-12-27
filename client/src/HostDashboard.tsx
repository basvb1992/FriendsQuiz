import { type DragEvent, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { ApiError, enterHostRoom, errorMessage, hostApi, type Quiz, type QuizQuestion, type QuizRound, type SavedQuiz,
  type Session, type SessionDetail, type Theme, type QuestionMode,
  type FeedbackItem, type QuizCollaborator, type MiniGameDefinition } from './api';
import { english, tr } from './language';
import { quizTemplates, quizTemplateTopics } from './quizTemplates';
import { BorrelRules } from './BorrelRules';
import { BonusFinaleEditor } from './BonusFinale';
import { LobbyMusicFields } from './LobbyMusic';
import { AnswerHistory } from './AnswerHistory';
import { MemoryPhoto } from './MemoryPhoto';
import { QuestionPresentation, QuizPresentation } from './PresentationEditor';
import { SecretFinale } from './SecretFinale';
import { EveningOverview, TeamScores } from './EveningOverview';
import { sampleQuiz } from './sample';
import { hostNameHint, hostNamePattern } from './hostNames';
import './library.css';
import './editor.css';

const formatWhen = (iso: string) => new Date(iso).toLocaleString(english ? 'en-GB' : 'nl-NL',
  { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const roundsLabel = (count: number) => english ? `${count} ${count === 1 ? 'round' : 'rounds'}` : `${count} ${count === 1 ? 'ronde' : 'rondes'}`;
const questionsLabel = (count: number) => english ? `${count} ${count === 1 ? 'question' : 'questions'}` : `${count} ${count === 1 ? 'vraag' : 'vragen'}`;
const countQuestions = (quiz: Quiz) => quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
const blankQuestion = (): QuizQuestion => ({ text: '', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] });
const blankRound = (): QuizRound => ({ name: '', description: '', multiplier: 1, questions: [blankQuestion()] });
const blankQuiz = (): Quiz => ({ title: '', theme: 'party', draft: true, anonymous: false, hostVotes: false, doubleFinale: false, rounds: [blankRound()] });
const questionModes = {
  majority: tr('Wie van jullie? (spelersnamen)', 'Who among you? (player names)'),
  poll: tr('Meerderheidspeiling (eigen antwoorden)', 'Majority poll (custom answers)'),
  trivia: tr('Kennisvraag: juist antwoord', 'Trivia: correct answer'),
  open: tr('Open antwoorden en stemmen', 'Open answers and voting'),
  ranking: tr('Zet op volgorde', 'Put in order'),
  minigame: tr('Minigame', 'Mini-game'),
} satisfies Record<QuestionMode, string>;
const modeChips = {
  majority: tr('Wie van jullie?', 'Who among you?'),
  poll: tr('Peiling', 'Poll'),
  trivia: tr('Kennisvraag', 'Trivia'),
  open: tr('Open vraag', 'Open question'),
  ranking: tr('Volgorde', 'Ranking'),
  minigame: tr('Minigame', 'Mini-game'),
} satisfies Record<QuestionMode, string>;
const editorMode = (question: QuizQuestion): QuestionMode =>
  (!question.mode || question.mode === 'majority') && question.answers.length > 0 ? 'poll' : question.mode ?? 'majority';
type Editing = { id?: string; version?: string; quiz: Quiz };
type Move = { round: number; question?: number };
type Issue = { field: string; text: string };

const filled = (items: string[]) => items.map(item => item.trim()).filter(Boolean);
const validUrl = (value: string) => {
  try { return Boolean(new URL(value)); } catch { return false; }
};

// Mirrors the server's publish rules so the host hears what is missing before pressing Publiceren.
function publishIssues(quiz: Quiz, miniGames: MiniGameDefinition[]): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, nl: string, en: string) => issues.push({ field, text: tr(nl, en) });
  if (!quiz.title.trim()) add('title', 'Geef de quiz een titel.', 'Give the quiz a title.');
  if (quiz.lobbyMusic?.mode === 'custom') {
    const link = quiz.lobbyMusic.url?.trim() ?? '';
    if (!validUrl(link) || !link.startsWith('https://'))
      add('lobby-music-url', 'Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.',
        'Use a direct public HTTPS audio link for lobby music.');
    else {
      const url = new URL(link);
      if (!url.hostname.includes('.') || url.username || url.password)
        add('lobby-music-url', 'Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.',
          'Use a direct public HTTPS audio link for lobby music.');
    }
  }
  const teams = (quiz.teams ?? []).map(team => team.trim().toLowerCase());
  if (teams.length === 1) add('teams', 'Gebruik minstens twee teams, of laat de teams leeg.', 'Use at least two teams, or leave the teams empty.');
  else if (teams.length > 6) add('teams', 'Gebruik maximaal zes teams.', 'Use at most six teams.');
  else if (new Set(teams).size !== teams.length) add('teams', 'Geef elk team een eigen naam.', 'Give every team its own name.');
  if (quiz.bonusFinale) {
    const prompt = quiz.bonusFinale.prompt.trim();
    if (prompt.length < 1 || prompt.length > 160) add('bonus-finale', 'Schrijf een bonusopdracht van 1 tot 160 tekens.', 'Write a bonus task of 1 to 160 characters.');
    else if (!Number.isInteger(quiz.bonusFinale.pointsCap) || quiz.bonusFinale.pointsCap < 1 || quiz.bonusFinale.pointsCap > 10)
      add('bonus-finale', 'Kies voor de bonusfinale een maximum van 1 tot 10 punten.', 'Choose a bonus finale limit from 1 to 10 points.');
  }
  quiz.rounds.forEach((round, ri) => {
    if (!round.name.trim()) add(`round-${ri}-name`, `Geef ronde ${ri + 1} een naam.`, `Name round ${ri + 1}.`);
    if (!Number.isInteger(round.multiplier) || round.multiplier < 1 || round.multiplier > 5)
      add(`round-${ri}-multiplier`, `Kies bij ronde ${ri + 1} een vermenigvuldiger van 1 tot 5.`, `Choose a multiplier from 1 to 5 for round ${ri + 1}.`);
    round.questions.forEach((question, qi) => {
      const id = `q-${ri}-${qi}`;
      const nl = quiz.rounds.length > 1 ? `ronde ${ri + 1}, vraag ${qi + 1}` : `vraag ${qi + 1}`;
      const en = quiz.rounds.length > 1 ? `round ${ri + 1}, question ${qi + 1}` : `question ${qi + 1}`;
      const mode = editorMode(question);
      const minimum = miniGames.find(game => game.id === question.miniGame)?.minimumSeconds ?? 5;
      if (!question.text.trim()) add(`${id}-text`, `Schrijf de tekst van ${nl}.`, `Write the text of ${en}.`);
      if (!(question.seconds >= minimum && question.seconds <= 180))
        add(`${id}-seconds`, `Kies bij ${nl} een tijd van ${minimum} tot 180 seconden.`, `Choose a time of ${minimum} to 180 seconds for ${en}.`);
      const answers = filled(question.answers);
      const lower = answers.map(answer => answer.toLowerCase());
      if ((mode === 'poll' || mode === 'trivia') && answers.length < 2)
        add(`${id}-answers`, `Geef ${nl} minstens twee antwoorden.`, `Give ${en} at least two answers.`);
      else if (mode === 'ranking' && (answers.length < 3 || answers.length > 6))
        add(`${id}-answers`, `Zet bij ${nl} 3 tot 6 antwoorden op volgorde.`, `Put 3 to 6 answers in order for ${en}.`);
      else if (answers.length > 12) add(`${id}-answers`, `Gebruik bij ${nl} maximaal 12 antwoorden.`, `Use at most 12 answers for ${en}.`);
      else if (new Set(lower).size !== lower.length) add(`${id}-answers`, `Gebruik bij ${nl} elk antwoord maar één keer.`, `Use every answer only once for ${en}.`);
      else if (answers.some(answer => answer.length > 50)) add(`${id}-answers`, `Houd de antwoorden bij ${nl} onder de 50 tekens.`, `Keep the answers for ${en} under 50 characters.`);
      else if (mode === 'trivia' && !lower.includes((question.correctAnswer ?? '').trim().toLowerCase()))
        add(`${id}-correct`, `Kies het juiste antwoord bij ${nl}.`, `Choose the correct answer for ${en}.`);
      const media = mode === 'minigame' ? null : question.media;
      if (media?.kind === 'memory' && !media.url) add(`${id}-media-url`, `Kies een foto bij ${nl}.`, `Choose a photo for ${en}.`);
      else if (media && media.kind !== 'memory') {
        if (!media.url.trim()) add(`${id}-media-url`, `Plak een link bij de media van ${nl}.`, `Paste a link for the media of ${en}.`);
        else if (!validUrl(media.url.trim())) add(`${id}-media-url`, `Begin de link bij ${nl} met https://.`, `Start the link for ${en} with https://.`);
      }
      if (media && !media.description.trim())
        add(`${id}-media-description`, `Omschrijf de media bij ${nl}, zodat iedereen weet wat er te zien of horen is.`, `Describe the media for ${en} so everyone knows what it shows.`);
    });
  });
  return issues;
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
  const [reveal, setReveal] = useState(0);
  const [editConflict, setEditConflict] = useState(false);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [templateTopic, setTemplateTopic] = useState('all');
  const templateChooser = useRef<HTMLDetailsElement>(null);
  const dirty = editing !== null && editing.quiz !== initialQuiz;
  const inviting = new URLSearchParams(location.search).get('invite') === '1';
  const activating = new URLSearchParams(location.search).get('activate') === '1';
  const requesting = new URLSearchParams(location.search).get('request') === '1';

  function mayLeave() {
    return !dirty || window.confirm(tr('Niet-opgeslagen wijzigingen weggooien?', 'Discard unsaved changes?'));
  }

  // A fresh editor remounts so uncontrolled fields restart; a save keeps the form (and the host's place in it).
  function openEditor(next: Editing | null, fresh = true) {
    setEditing(next);
    setInitialQuiz(next?.quiz ?? null);
    setEditConflict(false);
    if (fresh) setEditorKey(key => key + 1);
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

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (reason) { setError(errorMessage(reason)); }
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
      setError(tr('De wachtwoorden komen niet overeen.', 'The passwords do not match.'));
      return;
    }
    await act(async () => {
      await hostApi.redeem(String(data.get('code')).trim(), password);
      form.reset();
      setMessage(tr('Account geactiveerd. Meld je nu aan met je quizmasternaam en wachtwoord.',
        'Account activated. Sign in with your quizmaster name and password.'));
    });
  }

  async function requestAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password'));
    if (password !== String(data.get('confirm'))) {
      setError(tr('De wachtwoorden komen niet overeen.', 'The passwords do not match.'));
      return;
    }
    await act(async () => {
      await hostApi.requestAccess({ name: String(data.get('name')).trim(), password, message: String(data.get('message')),
        contact: String(data.get('contact')), leaveEmpty: String(data.get('leave_empty')) });
      form.reset();
      setMessage(tr('Je aanvraag is verstuurd. Zodra de beheerder hem goedkeurt, kun je aanmelden met je quizmasternaam en wachtwoord.',
        'Your request was sent. Once the administrator approves it, you can sign in with your quizmaster name and password.'));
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
      openEditor(saved, false);
      flash(draft ? tr('Concept opgeslagen.', 'Draft saved.') : tr('Quiz gepubliceerd.', 'Quiz published.'));
      await load();
    });
  }

  function reloadQuiz() {
    if (!editing?.id || !mayLeave()) return;
    const id = editing.id;
    void act(async () => {
      const saved = await hostApi.quizzes();
      setQuizzes(saved);
      const latest = saved.find(item => item.id === id);
      if (!latest) throw new Error(tr('Deze quiz is niet meer beschikbaar.', 'This quiz is no longer available.'));
      openEditor(latest);
      flash(tr('Nieuwste versie geladen.', 'Latest version loaded.'));
    });
  }

  function saveDraftCopy() {
    if (!editing) return;
    void act(async () => {
      const saved = await hostApi.save({ ...editing.quiz, draft: true });
      openEditor(saved);
      flash(tr('Je wijzigingen staan in een eigen concept. De oorspronkelijke quiz is niet gewijzigd.',
        'Your changes are saved in your own draft. The original quiz was not changed.'));
      await load();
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
    const invalid = tr('Kies een geldig Roundmates-sjabloon.', 'Choose a valid Roundmates template.');
    if (file.size > 1_048_576) throw new Error(tr('Het quizsjabloon mag maximaal 1 MB zijn.', 'The quiz template may be at most 1 MB.'));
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
    flash(tr('Sjabloon geïmporteerd als concept.', 'Template imported as a draft.'));
    await load();
  }

  return <>
    <div id="host-feedback">{error && <p className="error mb-4" role="alert">{error}</p>}
      {message && <p className="notice mb-4" role="status">{message}</p>}</div>
    {!auth && !error && <p role="status">{tr('Bibliotheek laden…', 'Loading library…')}</p>}
    {auth && !auth.authenticated && <section className="panel intro">
      <p className="eyebrow">{tr('Quizmaster', 'Quizmaster')}</p>
      <h1>{tr('Quizbibliotheek', 'Quiz library')}</h1>
      <p className="lead">{tr('Meld je aan met je quizmasteraccount om quizzen voor te bereiden en avonden te starten.',
        'Sign in with your quizmaster account to prepare quizzes and start evenings.')}</p>
      {inviting && <p className="notice">{tr('Alleen de beheerder kan quizmasters uitnodigen. Open hieronder “Ik ben de beheerder” en meld je eerst aan.',
        'Only the administrator can invite quizmasters. Open “I am the administrator” below and sign in first.')}</p>}
      <form className="grid gap-4 mt-4" onSubmit={accountLogin}>
        <label>{tr('Quizmasternaam', 'Quizmaster name')}<input name="name" autoComplete="username" required maxLength={32} /></label>
        <label>{tr('Wachtwoord', 'Password')}<input name="password" type="password" autoComplete="current-password" required maxLength={256} /></label>
        <button className="button primary" disabled={busy}>{tr('Aanmelden', 'Sign in')}</button>
      </form>
      {auth.development && <a className="text-link" href="/?host=new">{tr('Snel één vraag spelen', 'Play one quick question')}</a>}
      <details className="mt-4" open={activating || undefined}><summary>{tr('Uitnodigingscode gebruiken', 'Redeem an invitation code')}</summary>
        <form className="grid gap-4 mt-4" onSubmit={redeem}>
          <label>{tr('Uitnodigingscode', 'Invitation code')}<input name="code" autoComplete="off" required maxLength={43} /></label>
          <label>{tr('Nieuw wachtwoord', 'New password')}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <label>{tr('Herhaal wachtwoord', 'Confirm password')}<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <button className="button" disabled={busy}>{tr('Account activeren', 'Activate account')}</button>
        </form>
      </details>
      {auth.requestsOpen !== false && <details className="mt-4" open={requesting || undefined}>
        <summary>{tr('Ik wil een avond organiseren', 'I want to host a quiz night')}</summary>
        <p className="muted mt-3">{tr('Kies een naam en wachtwoord en vertel kort waarom je quizzen wilt organiseren. De beheerder beslist; je krijgt geen e-mail, probeer later gewoon aan te melden.',
          'Choose a name and password and briefly say why you want to host quizzes. The administrator decides; you will not get an email, just try signing in later.')}</p>
        <form className="grid gap-4 mt-4" onSubmit={requestAccess}>
          <label>{tr('Gewenste quizmasternaam', 'Preferred quizmaster name')}
            <input name="name" required maxLength={32} pattern={hostNamePattern} autoComplete="username" aria-describedby="request-name-hint" />
          </label>
          <small className="muted font-normal" id="request-name-hint">{hostNameHint}</small>
          <label>{tr('Kies een wachtwoord', 'Choose a password')}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <label>{tr('Herhaal je wachtwoord', 'Repeat your password')}<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <label>{tr('Waarom wil je quizzen organiseren?', 'Why do you want to host quizzes?')}
            <textarea name="message" required minLength={10} maxLength={300} rows={3} />
          </label>
          <label>{tr('Contact (optioneel, alleen zichtbaar voor de beheerder)', 'Contact (optional, only visible to the administrator)')}
            <input name="contact" maxLength={120} autoComplete="off" />
          </label>
          <div className="hp-field" aria-hidden="true"><label>Leave this empty<input name="leave_empty" tabIndex={-1} autoComplete="off" /></label></div>
          <button className="button primary" disabled={busy}>{tr('Aanvraag versturen', 'Send request')}</button>
        </form>
      </details>}
      <details className="mt-4" open={inviting || undefined}>
        <summary>{tr('Ik ben de beheerder', 'I am the administrator')}</summary>
        {auth.development
          ? <form className="grid gap-4 mt-4" onSubmit={login}>
            <label>{tr('Beheerderssleutel', 'Administrator key')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
            <button className="button" disabled={busy}>{tr('Aanmelden als beheerder', 'Sign in as administrator')}</button>
          </form>
          : <a className="button mt-4" href={`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(inviting ? '/?host=dashboard&invite=1' : '/?host=dashboard')}`}>
            {tr('Aanmelden met Microsoft', 'Sign in with Microsoft')}
          </a>}
      </details>
    </section>}
    {auth?.authenticated && <>
      <section className="panel mb-5">
        <p className="eyebrow">{tr('Quizmaster', 'Quizmaster')}</p>
        <h1>{tr('Quizbibliotheek', 'Quiz library')}</h1>
        {inviting && !auth.administrator && <p className="notice">{tr('Alleen de beheerder kan quizmasters uitnodigen.',
          'Only the administrator can invite quizmasters.')}</p>}
        <div className="actions">
          {auth.administrator && <a className="button" href="/?host=admin">
            {tr('Beheerpaneel', 'Admin console')}
            {(auth.pendingRequests ?? 0) > 0 && <span className="admin-count" aria-label={tr(`${auth.pendingRequests} openstaande aanvragen`,
              `${auth.pendingRequests} open requests`)}>{auth.pendingRequests}</span>}
          </a>}
          <button className="button primary" disabled={busy} onClick={() => { if (mayLeave()) startEditing({ quiz: blankQuiz() }); }}>
            {tr('Nieuwe quiz', 'New quiz')}
          </button>
          <button className="button" disabled={busy} onClick={() => { if (mayLeave()) startEditing({ quiz: sampleQuiz() }); }}>
            {tr('Voorbeeld met 50 vragen', 'Example with 50 questions')}
          </button>
          {auth.development || !auth.administrator
            ? <button className="button" disabled={busy} onClick={() => {
              if (mayLeave()) void act(async () => { await hostApi.logout(); openEditor(null); await load(); });
            }}>
              {tr('Afmelden', 'Sign out')}
            </button>
            : <a className="button" href="/.auth/logout?post_logout_redirect_uri=%2F">{tr('Afmelden', 'Sign out')}</a>}
        </div>
        {loaded && quizzes.length === 0 && <div className="empty-state">
          <h2>{tr('Nog geen quizzen.', 'No quizzes yet.')}</h2>
          <p className="muted">{tr('Je eerste staat in één klik klaar.', 'Your first one is ready in one click.')}</p>
          <button className="button primary" disabled={busy} onClick={showTemplates}>{tr('Kies een sjabloon', 'Choose a template')}</button>
        </div>}
        <details className="mt-4" id="quiz-templates" ref={templateChooser}><summary>{tr('Kies een quizsjabloon', 'Choose a quiz template')}</summary>
          <p className="muted mt-3">{tr('25 Nederlandstalige voorbeeldquizzen: vijf per onderwerp. Je kunt elke quiz aanpassen voordat je hem opslaat. Het visuele thema kies je daarna zelf.',
            '25 Dutch-language example quizzes: five per topic. Customize any quiz before saving it, then choose its visual theme yourself.')}</p>
          <label className="template-filter">{tr('Onderwerp', 'Topic')}
            <select value={templateTopic} onChange={event => setTemplateTopic(event.target.value)}>
              <option value="all">{tr('Alle onderwerpen', 'All topics')}</option>
              {quizTemplateTopics.map(topic => <option key={topic.id} value={topic.id}>{tr(topic.label, topic.labelEn)}</option>)}
            </select>
          </label>
          {quizTemplateTopics.filter(topic => templateTopic === 'all' || topic.id === templateTopic).map(topic => {
            const templates = quizTemplates.filter(template => template.topic === topic.id);
            return <section className="template-topic" key={topic.id} aria-label={tr(topic.label, topic.labelEn)}>
              <h3>{tr(topic.label, topic.labelEn)} <span className="muted">· {tr(`${templates.length} quizzen`, `${templates.length} quizzes`)}</span></h3>
              <ul className="library-list">{templates.map(({ create, description, descriptionEn }) => {
                const quiz = create();
                return <li key={quiz.title}>
                  <div className="min-w-0">
                    <h4>{quiz.title}</h4>
                    <p>{tr(description, descriptionEn)}</p>
                    <p className="muted">{roundsLabel(quiz.rounds.length)} · {questionsLabel(countQuestions(quiz))}</p>
                  </div>
                  <button className="button" disabled={busy} onClick={() => { if (mayLeave()) startEditing({ quiz }); }}>
                    {tr(`Gebruik ${quiz.title}`, `Use ${quiz.title}`)}
                  </button>
                </li>;
              })}</ul>
            </section>;
          })}
        </details>
        <details className="mt-4"><summary>{tr('Quizsjabloon importeren', 'Import quiz template')}</summary>
          <label className="mt-3">{tr('Roundmates JSON-bestand', 'Roundmates JSON file')}
            <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file && mayLeave()) void act(() => importTemplate(file));
            }} />
          </label>
        </details>
        <ul className="library-list">{quizzes.map(({ id, quiz, sharedWithMe }) => <li key={id}>
          <div className="min-w-0">
            <h2>{quiz.title}</h2>
              <p className="muted">{roundsLabel(quiz.rounds.length)} · {questionsLabel(countQuestions(quiz))} · {quiz.draft ? tr('Concept', 'Draft') : tr('Gepubliceerd', 'Published')}
                {quiz.socialMode && <> · {tr('Borrelspel (18+)', 'Social edition (18+)')}</>}
                {sharedWithMe && <> · <strong>{tr('Met mij gedeeld', 'Shared with me')}</strong></>}</p>
          </div>
          <div className="actions">
            <button className="button primary" disabled={busy || quiz.draft} onClick={() => {
              if (mayLeave()) void act(async () => { const room = await hostApi.play(id); openEditor(null); enterHostRoom(room); });
            }}>
              {tr('Spelen', 'Play')}
            </button>
            <button className="button" disabled={busy} onClick={() => {
              if (mayLeave()) startEditing({ id, version: quizzes.find(saved => saved.id === id)?.version, quiz });
            }}>{tr('Bewerken', 'Edit')}</button>
            <button className="button" disabled={busy} onClick={() => {
              if (mayLeave()) void act(async () => { startEditing(await hostApi.duplicate(id)); await load(); });
            }}>{tr('Dupliceren', 'Duplicate')}</button>
            {!sharedWithMe && <button className="button" disabled={busy} onClick={() => downloadTemplate(quiz)}>{tr('Download sjabloon', 'Download template')}</button>}
            {!sharedWithMe && <button className="button danger" disabled={busy} onClick={() => {
              if (!window.confirm(tr('Deze quiz verwijderen?', 'Delete this quiz?'))) return;
              void act(async () => { await hostApi.deleteQuiz(id); if (editing?.id === id) openEditor(null); await load(); });
            }}>{tr('Verwijderen', 'Delete')}</button>}
          </div>
          {!sharedWithMe && <SharingControls id={id} busy={busy} act={act} />}
        </li>)}</ul>
      </section>
      {editing && <QuizEditor key={editorKey} editing={editing} miniGames={miniGames} dirty={dirty}
        setQuiz={quiz => setEditing(current => current ? { ...current, quiz } : null)} save={save}
        close={() => { if (mayLeave()) openEditor(null); }} busy={busy}
        conflict={editConflict ? { reload: reloadQuiz, copy: saveDraftCopy } : undefined} />}
      {(sessions.length > 0 || quizzes.length > 0) && <section className="panel mt-5">
        <h2>{tr('Spelgeschiedenis', 'Game history')}</h2>
        {sessions.length === 0 && <p className="muted mt-4">{tr('Nog geen avonden gespeeld. Druk bij een quiz op Spelen.', 'No evenings played yet. Press Play on a quiz.')}</p>}
        <ul className="library-list">{sessions.map(session => <li key={session.code}>
          <div><h3 className="font-bold">{session.title}</h3>
            <p className="muted">{session.code} · <time dateTime={session.createdUtc}>{formatWhen(session.createdUtc)}</time> · {session.playerCount} {tr('spelers', 'players')}</p></div>
          <div className="actions">
            {session.finishedUtc
              ? <a className="button" href={`/api/host/sessions/${session.code}/csv`}>{tr('Exporteer CSV', 'Export CSV')}</a>
              : <button className="button" disabled={busy} onClick={() => void act(async () => {
                if (localStorage.getItem(`friendsquiz:host:${session.code}`)) location.assign(`/?host=${session.code}`);
                else enterHostRoom(await hostApi.resume(session.code));
              })}>{tr('Open sessie', 'Open session')}</button>}
            <button className="button" disabled={busy} onClick={() => void act(async () => setDetail(await hostApi.session(session.code)))}>
              {tr('Bekijk resultaten', 'View results')}
            </button>
            <RowMenu label={tr(`Meer acties voor ${session.title}`, `More actions for ${session.title}`)}>
              <button className="button" disabled={busy} onClick={() => {
                if (!window.confirm(tr('Deze sessie en alle spelersgegevens verwijderen?', 'Delete this session and its player data?'))) return;
                void act(async () => { await hostApi.deleteSession(session.code); setDetail(null); await load(); });
              }}>{tr('Verwijder sessie', 'Delete session')}</button>
            </RowMenu>
          </div>
        </li>)}</ul>
        {detail && <div className="mt-5">
          <h3 className="text-xl font-bold">{detail.title}</h3>
          <ol className="leaderboard">{detail.leaderboard.map(row => <li key={row.playerId}><span>{row.rank}</span><span>{row.name}</span><strong>{row.score} pt</strong></li>)}</ol>
          <TeamScores rows={detail.teamLeaderboard} />
          {detail.evening && <EveningOverview stats={detail.evening} highlights={detail.highlights} />}
          <AnswerHistory questions={detail.questions} finished />
          <button className="button mt-3" onClick={() => setDetail(null)}>{tr('Sluit resultaten', 'Close results')}</button>
        </div>}
      </section>}
      <details className="panel mt-5" id="feedback" open={location.hash === '#feedback' || undefined}>
        <summary>{tr('Feedback & ideeën', 'Feedback & ideas')}</summary>
        <p className="muted mt-3">{tr('Deel een idee, probleem of wens. Je feedback blijft bewaard en kan worden opgevolgd in de backlog.',
          'Share an idea, issue, or request. Your feedback is saved and can be tracked in the backlog.')}</p>
        <form className="grid gap-4 mt-4" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          void act(async () => {
            const item = await hostApi.submitFeedback(data.get('category') as FeedbackItem['category'],
              String(data.get('title')), String(data.get('details')));
            setFeedback(current => [item, ...current]);
            form.reset();
            setMessage(tr('Bedankt! Je feedback is opgeslagen.', 'Thanks! Your feedback has been saved.'));
          });
        }}>
          <label>{tr('Type', 'Type')}<select name="category" defaultValue="idea">
            <option value="idea">{tr('Idee', 'Idea')}</option><option value="bug">{tr('Probleem', 'Issue')}</option><option value="other">{tr('Anders', 'Other')}</option>
          </select></label>
          <label>{tr('Titel', 'Title')}<input name="title" minLength={4} maxLength={100} required /></label>
          <label>{tr('Beschrijving', 'Description')}<textarea name="details" minLength={10} maxLength={1500} rows={4} required /></label>
          <button className="button primary" disabled={busy}>{tr('Feedback versturen', 'Send feedback')}</button>
        </form>
        <ul className="library-list">{feedback.map(item => <li key={item.id}>
          <div><strong>{item.title}</strong> · {tr(item.category === 'idea' ? 'Idee' : item.category === 'bug' ? 'Probleem' : 'Anders',
            item.category === 'idea' ? 'Idea' : item.category === 'bug' ? 'Issue' : 'Other')}
            <p className="muted">{item.details}</p></div>
          <label>{tr('Status', 'Status')}<select value={item.status} disabled={!auth.administrator || busy}
            onChange={event => void act(async () => {
              const updated = await hostApi.updateFeedback(item, event.target.value as FeedbackItem['status']);
              setFeedback(current => current.map(existing => existing.id === updated.id ? updated : existing));
            })}>
            <option value="new">{tr('Nieuw', 'New')}</option><option value="backlog">Backlog</option>
            <option value="planned">{tr('Gepland', 'Planned')}</option><option value="done">{tr('Afgerond', 'Done')}</option>
            <option value="declined">{tr('Niet gepland', 'Declined')}</option>
          </select></label>
        </li>)}</ul>
      </details>
    </>}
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
    <summary>{tr('Quiz delen met quizmaster', 'Share quiz with quizmaster')}</summary>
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
      <label>{tr('Quizmasternaam', 'Quizmaster name')}<input name="name" maxLength={32}
        pattern={hostNamePattern} title={hostNameHint} required /></label>
      <button className="button" disabled={busy}>{tr('Toegang geven', 'Grant access')}</button>
    </form>
    <ul className="library-list">{collaborators.map(item => <li key={item.name}>
      <strong>{item.name}</strong> · {tr('kan deze quiz bekijken en bewerken', 'can view and edit this quiz')}
      <button className="button" disabled={busy} onClick={() => {
        if (!window.confirm(tr(`Toegang van ${item.name} tot deze quiz intrekken?`, `Remove ${item.name}'s access to this quiz?`))) return;
        void act(async () => {
          await hostApi.unshare(id, item.name);
          setCollaborators(current => current.filter(existing => existing.name !== item.name));
        });
      }}>{tr('Toegang intrekken', 'Remove access')}</button>
    </li>)}</ul>
  </details>;
}

function QuizEditor({ editing, setQuiz, save, close, busy, conflict, miniGames, dirty }: {
  editing: Editing; setQuiz: (quiz: Quiz) => void; save: (draft: boolean) => void; close: () => void; busy: boolean;
  miniGames: MiniGameDefinition[]; dirty: boolean;
  conflict?: { reload: () => void; copy: () => void };
}) {
  const { quiz } = editing;
  const form = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState(false);
  const [moving, setMoving] = useState<Move | null>(null);
  const [attempted, setAttempted] = useState(false);
  const total = countQuestions(quiz);
  const photos = quiz.rounds.reduce((sum, round) => sum + round.questions.filter(question => question.media?.kind === 'memory').length, 0);
  const issues = publishIssues(quiz, miniGames);
  const invalid = (field: string) => attempted && issues.some(issue => issue.field === field) ? true : undefined;
  function publish() {
    if (issues.length > 0) {
      setAttempted(true);
      focusField(form.current, issues[0].field);
      return;
    }
    save(false);
  }
  function saveDraft() {
    if (!quiz.draft && !window.confirm(tr(
      'Terugzetten naar concept? De quiz kan niet meer worden gestart totdat je deze opnieuw publiceert. Lopende avonden blijven werken.',
      'Return to draft? The quiz cannot be started until you publish it again. Ongoing quiz nights keep working.'))) return;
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
      <p className="eyebrow">{tr('Quiz voorbereiden', 'Prepare a quiz')}</p>
      <h2 id="editor-title" tabIndex={-1}>{editing.id ? tr('Quiz bewerken', 'Edit quiz') : tr('Nieuwe quiz', 'New quiz')}</h2>
      <p className="muted editor-count">{roundsLabel(quiz.rounds.length)} · {questionsLabel(total)}</p>
    </div>
    <div className="editor-form" ref={form}>
      <div className="editor-body">
        <div className="editor-basics">
          <label className="title-field">{tr('Quiztitel', 'Quiz title')}<input value={quiz.title} maxLength={70} data-field="title" aria-invalid={invalid('title')}
            placeholder={tr('Bijvoorbeeld: Vrijdagavondquiz', 'For example: Friday night quiz')}
            onChange={event => setQuiz({ ...quiz, title: event.target.value })} /></label>
          <label>{tr('Thema', 'Theme')}
            <select value={quiz.theme} onChange={event => setQuiz({ ...quiz, theme: event.target.value as Theme })}>
              <option value="party">{tr('Feest', 'Party')}</option><option value="neon">{tr('Nacht', 'Night')}</option><option value="classic">{tr('Klassiek', 'Classic')}</option>
              <option value="contrast">{tr('Hoog contrast', 'High contrast')}</option>
              <option value="lounge">{tr('Lounge', 'Lounge')}</option>
            </select>
          </label>
        </div>
        <div className="editor-settings">
          <fieldset className="editor-block">
            <legend>{tr('Spelregels', 'House rules')}</legend>
            <div className="check-grid">
              <CheckRow id="social-mode" label={tr('Borrelspel (18+)', 'Social edition (18+)')} checked={quiz.socialMode ?? false}
                hint={tr('Met of zonder alcohol; normale quizpunten, geen drinkstraffen. Inschakelen zet stemmen op anoniem. De optie staat los van het thema.',
                  'With or without alcohol; normal quiz points, no drinking penalties. Enabling this sets voting to anonymous. Independent of the theme.')}
                onChange={socialMode => setQuiz({ ...quiz, socialMode, ...(socialMode ? { anonymous: true } : {}) })} />
              <CheckRow id="vote-visibility" label={tr('Anoniem stemmen', 'Anonymous voting')} checked={quiz.anonymous}
                hint={quiz.anonymous
                  ? tr('Stemmen blijven anoniem.', 'Votes stay anonymous.')
                  : tr('Stemmen zijn zichtbaar voor de groep na de uitslag.', 'Votes are visible to the group after the results.')}
                onChange={anonymous => setQuiz({ ...quiz, anonymous })} />
              <CheckRow id="host-votes" label={tr('Quizmaster mag stemmen', 'Quizmaster may vote')} checked={quiz.hostVotes}
                hint={tr('Jij doet mee als speler en stemt mee.', 'You join in as a player and vote too.')}
                onChange={hostVotes => setQuiz({ ...quiz, hostVotes })} />
              <CheckRow id="double-finale" label={tr('Dubbele punten voor de finale', 'Double points for the finale')} checked={quiz.doubleFinale}
                hint={tr('De allerlaatste vraag telt dubbel.', 'The very last question counts double.')}
                onChange={doubleFinale => setQuiz({ ...quiz, doubleFinale })} />
              <CheckRow id="jokers" label={tr('Eén joker per speler voor dubbele vraagpunten', 'One joker per player for double question points')} checked={quiz.jokers ?? false}
                hint={tr('Elke speler mag één keer de punten van een vraag verdubbelen.', 'Every player may double the points of one question, once.')}
                onChange={jokers => setQuiz({ ...quiz, jokers })} />
              <CheckRow id="reactions" label={tr('Publieksreacties', 'Audience reactions')} checked={quiz.reactions ?? false}
                hint={tr('Spelers kunnen tussen vragen een korte reactie sturen. Geen punten.', 'Players can send a short reaction between questions. No points.')}
                onChange={reactions => setQuiz({ ...quiz, reactions })} />
              <CheckRow id="mascot" label={tr('Verborgen eend', 'Hidden duck')} checked={quiz.mascot ?? false}
                hint={tr('Een speelse verrassing zonder punten, buiten actieve vragen.', 'A playful surprise without points, outside active questions.')}
                onChange={mascot => setQuiz({ ...quiz, mascot })} />
              <CheckRow id="comeback" label={tr('Comeback op het podium', 'Comeback on the podium')} checked={quiz.comebackSpotlight ?? false}
                hint={tr('Zet de grootste stijger aan het eind in het zonnetje, als er een comeback is.', 'Celebrate the biggest comeback at the end, when there is one.')}
                onChange={comebackSpotlight => setQuiz({ ...quiz, comebackSpotlight })} />
            </div>
            {quiz.socialMode && <BorrelRules />}
          </fieldset>
          <QuizPresentation quiz={quiz} setQuiz={setQuiz} />
        </div>
        <div className="bonus-finale-block" data-field="bonus-finale" tabIndex={-1}>
          <BonusFinaleEditor value={quiz.bonusFinale} onChange={bonusFinale => setQuiz({ ...quiz, bonusFinale })} />
        </div>
        <fieldset className="editor-block">
          <legend>{tr('Muziek tijdens het wachten', 'Music while waiting')}</legend>
          <LobbyMusicFields value={quiz.lobbyMusic ?? { mode: 'default' }}
            onChange={lobbyMusic => setQuiz({ ...quiz, lobbyMusic })} disabled={busy} invalid={invalid('lobby-music-url')} />
          <p className="muted">{tr(
            'Start op één apparaat: de tv of de quizmaster. Niet op de telefoons van deelnemers. De muziek stopt zodra de quiz begint.',
            'Start on one device: the TV or the quizmaster. Not on players’ phones. Music stops as soon as the quiz starts.')}</p>
        </fieldset>
        <label>{tr('Teams (optioneel, één naam per regel)', 'Teams (optional, one name per line)')}
          <textarea rows={3} maxLength={160} defaultValue={quiz.teams?.join('\n') ?? ''} data-field="teams" aria-invalid={invalid('teams')}
            onChange={event => setQuiz({ ...quiz, teams: event.target.value.split('\n').map(team => team.trim()).filter(Boolean) })} />
          <small className="muted">{tr('Laat leeg als iedereen voor zichzelf speelt. Kies twee tot zes teams van ongeveer gelijke grootte.',
            'Leave blank if everyone plays for themselves. Use two to six teams of roughly the same size.')}</small>
        </label>
        <details className="editor-block">
          <summary>{tr('Geheime finale met aanwijzingen', 'Secret finale with clues')}</summary>
          <SecretFinale quiz={quiz} onChange={setQuiz} language={english ? 'en' : 'nl'} />
        </details>
        {quiz.rounds.map((round, ri) => <fieldset className="editor-round" key={ri}
          onDragOver={event => { if (moving?.question === undefined) event.preventDefault(); }}
          onDrop={event => drop({ round: ri }, event)}>
          <legend>{tr('Ronde', 'Round')} {ri + 1}</legend>
          <div className="editor-tools">
            <span className="drag-handle" aria-hidden="true" draggable onDragStart={event => drag({ round: ri }, event)} onDragEnd={() => setMoving(null)}>⠿</span>
            <button type="button" className="button" aria-label={`${tr('Ronde omhoog', 'Move round up')} ${ri + 1}`} disabled={ri === 0} onClick={() => setQuiz({ ...quiz, rounds: moved(quiz.rounds, ri, ri - 1) })}><span aria-hidden="true">↑</span></button>
            <button type="button" className="button" aria-label={`${tr('Ronde omlaag', 'Move round down')} ${ri + 1}`} disabled={ri === quiz.rounds.length - 1} onClick={() => setQuiz({ ...quiz, rounds: moved(quiz.rounds, ri, ri + 1) })}><span aria-hidden="true">↓</span></button>
            <button type="button" className="button danger" disabled={quiz.rounds.length < 2}
              aria-label={`${tr('Verwijder ronde', 'Delete round')} ${ri + 1}`}
              onClick={() => setQuiz({ ...quiz, rounds: quiz.rounds.filter((_, index) => index !== ri) })}>{tr('Verwijder ronde', 'Delete round')}</button>
          </div>
          <div className="round-fields">
            <div className="editor-grid">
              <label>{tr('Rondenaam', 'Round name')}<input value={round.name} maxLength={60} data-field={`round-${ri}-name`} aria-invalid={invalid(`round-${ri}-name`)}
                placeholder={tr('Bijvoorbeeld: Gekke vragen', 'For example: Silly questions')}
                onChange={event => changeRound(ri, { ...round, name: event.target.value })} /></label>
              <label>{tr('Ronde multiplier', 'Round multiplier')}<input value={round.multiplier} type="number" min={1} max={5}
                data-field={`round-${ri}-multiplier`} aria-invalid={invalid(`round-${ri}-multiplier`)}
                onChange={event => changeRound(ri, { ...round, multiplier: event.target.valueAsNumber || 1 })} /></label>
            </div>
            <p className="muted">{tr('Kies 2× of hoger voor een bonusronde. De vermenigvuldiger geldt voor alle vragen in deze ronde.',
              'Choose 2× or higher for a bonus round. The multiplier applies to all questions in the round.')}</p>
            <label>{tr('Introductie', 'Introduction')}<input value={round.description} maxLength={180}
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
              <button type="button" className="button" disabled={qi === 0} aria-label={`${tr('Vraag omhoog', 'Move question up')} ${qi + 1}`}
                onClick={() => changeRound(ri, { ...round, questions: moved(round.questions, qi, qi - 1) })}><span aria-hidden="true">↑</span></button>
              <button type="button" className="button" disabled={qi === round.questions.length - 1} aria-label={`${tr('Vraag omlaag', 'Move question down')} ${qi + 1}`}
                onClick={() => changeRound(ri, { ...round, questions: moved(round.questions, qi, qi + 1) })}><span aria-hidden="true">↓</span></button>
              <button type="button" className="button danger" disabled={round.questions.length < 2} aria-label={`${tr('Verwijder vraag', 'Delete question')} ${qi + 1}`}
                onClick={() => changeRound(ri, { ...round, questions: round.questions.filter((_, index) => index !== qi) })}>{tr('Verwijder vraag', 'Delete question')}</button>
            </div>
          </div>
          <label>{tr('Vraag', 'Question')} {qi + 1}<input value={question.text} maxLength={160} data-field={`q-${ri}-${qi}-text`} aria-invalid={invalid(`q-${ri}-${qi}-text`)}
            onChange={event => changeQuestion(ri, qi, { ...question, text: event.target.value })} /></label>
          <div className="q-meta">
          <label>{tr('Vraagtype', 'Question type')}
            <select value={currentMode} onChange={event => {
              const mode = event.target.value as QuestionMode;
              const removeAnswers = mode === 'open' || mode === 'majority' || mode === 'minigame';
              if (((removeAnswers && question.answers.length > 0) || (mode !== 'majority' && question.excludedNames.length > 0) ||
                (mode === 'minigame' && question.media)) &&
                !window.confirm(mode === 'minigame'
                  ? tr('De bestaande antwoorden, uitgesloten namen en media worden verwijderd. Doorgaan?',
                    'Existing answers, excluded names and media will be removed. Continue?')
                  : tr('De bestaande antwoorden en uitgesloten namen worden verwijderd. Doorgaan?',
                    'Existing answers and excluded names will be removed. Continue?'))) return;
              changeQuestion(ri, qi, { ...question, mode, correctAnswer: null, speedBonus: false,
                miniGame: mode === 'minigame' ? miniGames[0]?.id ?? null : null,
                seconds: mode === 'minigame' ? miniGames[0]?.seconds ?? 30 : question.seconds,
                media: mode === 'minigame' ? null : question.media,
                answerStyle: mode === 'minigame' || mode === 'ranking' ? null : question.answerStyle,
                revealStyle: mode === 'minigame' || mode === 'ranking' ? null : question.revealStyle,
                answers: removeAnswers ? [] : question.answers,
                excludedNames: mode === 'majority' ? question.excludedNames : [],
                unanimityBonus: mode === 'ranking' || mode === 'minigame' ? false : question.unanimityBonus });
            }}>
              {Object.entries(questionModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          </label>
          <label>{tr('Tijd in seconden', 'Time in seconds')}<input type="number" min={mini?.minimumSeconds ?? 5} max={180} value={question.seconds}
            data-field={`q-${ri}-${qi}-seconds`} aria-invalid={invalid(`q-${ri}-${qi}-seconds`)}
            onChange={event => changeQuestion(ri, qi, { ...question, seconds: event.target.valueAsNumber || 5 })} /></label>
          </div>
          {currentMode === 'minigame' && <div className="notice">
            <label>{tr('Minigame kiezen', 'Choose mini-game')}
              <select value={question.miniGame ?? ''} onChange={event => {
                const selected = miniGames.find(game => game.id === event.target.value);
                if (selected) changeQuestion(ri, qi, { ...question, miniGame: selected.id,
                  text: english ? selected.englishName : selected.name, seconds: selected.seconds });
              }}>
                {miniGames.map(game => <option key={game.id} value={game.id}>{english ? game.englishName : game.name}</option>)}
              </select>
            </label>
            <p className="mt-2">{mini && (english ? mini.englishDescription : mini.description)}</p>
            <p className="muted mt-2">{tr('Een minigame levert 0 tot 3 basispunten op, plus de vermenigvuldigers van je ronde. Elke speler start zelf na het lezen. Maximaal 180 seconden speeltijd; pauzes maken de ronde nooit langer dan vijf minuten.',
              '0 to 3 base points, plus your selected multipliers. Each player starts after reading. At most 180 seconds of play; pauses can never extend the round beyond five minutes.')}</p>
          </div>}
          {(currentMode === 'majority' || currentMode === 'poll') && <p className="muted mode-hint">{tr(
            'Wie met de grootste groep meestemt, scoort.', 'Voting with the largest group scores.')}</p>}
          {question.mode === 'open' && <p className="muted mode-hint">{tr(
            'Spelers sturen anoniem een antwoord in. Controleer de antwoorden voordat iedereen stemt. De tijd geldt voor beide fasen.',
            'Players submit an anonymous answer. Review the answers before everyone votes. The time limit applies to both phases.')}</p>}
          {currentMode !== 'open' && currentMode !== 'minigame' && <details className="editor-more" open={currentMode !== 'majority' ? true : undefined}>
            <summary>{tr('Antwoorden aanpassen', 'Customize answers')}</summary>
            <div className="more-body">
            {currentMode !== 'majority' && <label>{currentMode === 'ranking'
              ? tr('Juiste volgorde (3 tot 6 antwoorden, één per regel)', 'Correct order (3 to 6 answers, one per line)')
              : question.mode === 'trivia' ? tr('Trivia-antwoorden (één per regel)', 'Trivia answers (one per line)')
                : tr('Eigen antwoorden (één per regel)', 'Custom answers (one per line)')}
              <textarea rows={3} maxLength={650} value={question.answers.join('\n')} data-field={`q-${ri}-${qi}-answers`} aria-invalid={invalid(`q-${ri}-${qi}-answers`)}
                onChange={event => changeQuestion(ri, qi, { ...question, mode: currentMode, answers: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>}
            {question.mode === 'trivia' && <label>{tr('Juiste antwoord', 'Correct answer')}
              <select value={question.correctAnswer ?? ''} data-field={`q-${ri}-${qi}-correct`} aria-invalid={invalid(`q-${ri}-${qi}-correct`)}
                onChange={event => changeQuestion(ri, qi, { ...question, correctAnswer: event.target.value || null })}>
                <option value="">{tr('Kies een antwoord', 'Choose an answer')}</option>
                {question.answers.filter(answer => answer.trim()).map((answer, index) =>
                  <option key={index} value={answer.trim()}>{answer.trim()}</option>)}
              </select>
            </label>}
            {currentMode === 'majority' && <label>{tr('Uitgesloten namen (één per regel)', 'Excluded names (one per line)')}
              <textarea rows={2} maxLength={1300} value={question.excludedNames.join('\n')}
                onChange={event => changeQuestion(ri, qi, { ...question, excludedNames: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>}
            </div>
          </details>}
          {currentMode !== 'minigame' && <label>{tr('Vraagmedia', 'Question media')}
            <select value={question.media?.kind ?? ''} onChange={event => {
              const kind = event.target.value;
              changeQuestion(ri, qi, { ...question, media: kind === 'image' || kind === 'audio' || kind === 'video' || kind === 'youtube' || kind === 'memory'
                ? { kind, url: kind === 'memory' || question.media?.kind === 'memory' ? '' : question.media?.url ?? '',
                  description: question.media?.description ?? '' } : null });
            }}>
              <option value="">{tr('Geen media', 'No media')}</option>
              <option value="image">{tr('Afbeelding', 'Image')}</option>
              <option value="memory" disabled={photos >= 6 && question.media?.kind !== 'memory'}>{tr('Herinneringsfoto uploaden', 'Upload memory photo')}</option>
              <option value="audio">Audio</option>
              <option value="video">Video</option>
              <option value="youtube">YouTube</option>
            </select>
          </label>}
          {question.media && <div className="q-media-fields">
            {question.media.kind === 'memory' ? <div tabIndex={-1} data-field={`q-${ri}-${qi}-media-url`}><MemoryPhoto media={question.media} update={url => {
              if (question.media?.kind === 'memory') changeQuestion(ri, qi, { ...question, media: { ...question.media, url } });
            }} /></div> : <label>{question.media.kind === 'youtube' ? tr('HTTPS-link naar een YouTube-video', 'HTTPS link to a YouTube video')
              : tr('Openbare HTTPS-link naar het bestand', 'Public HTTPS link to the file')}
              <input type="url" maxLength={512} value={question.media.url} data-field={`q-${ri}-${qi}-media-url`} aria-invalid={invalid(`q-${ri}-${qi}-media-url`)}
                onChange={event => question.media && changeQuestion(ri, qi, { ...question, media: { ...question.media, url: event.target.value } })} />
            </label>}
            <label>{tr('Toegankelijke omschrijving', 'Accessible description')}
              <input maxLength={180} value={question.media.description} data-field={`q-${ri}-${qi}-media-description`} aria-invalid={invalid(`q-${ri}-${qi}-media-description`)}
                onChange={event => question.media && changeQuestion(ri, qi, { ...question, media: { ...question.media, description: event.target.value } })} />
            </label>
          </div>}
          {question.media?.kind === 'video' && <p className="muted mode-hint">{tr(
            'Gebruik een directe link naar een videobestand, bijvoorbeeld een MP4. Kies YouTube voor een YouTube-link.',
            'Use a direct link to a video file, such as an MP4. Choose YouTube for a YouTube link.')}</p>}
          {question.media?.kind === 'youtube' && <p className="muted mode-hint">{tr(
            'Plak een link naar één video die YouTube op andere websites mag afspelen, geen afspeellijst.',
            'Paste a link to one video that YouTube allows on other sites, not a playlist.')}</p>}
          {currentMode !== 'minigame' && currentMode !== 'ranking' && <QuestionPresentation question={question} change={next => changeQuestion(ri, qi, next)} />}
          {currentMode !== 'minigame' && <CheckRow id={`q-${ri}-${qi}-privacy`} checked={question.anonymousResults ?? false}
            label={tr('Geen persoonlijke uitlichting bij deze vraag', 'No personal callouts for this question')}
            hint={tr('Verbergt stemnamen, stemavatars en Eigenwijs-uitlichting, ook in de recap. Antwoordnamen en het scorebord blijven zichtbaar; punten veranderen niet.',
              'Hides voter names, voter avatars and Bold callouts, including the recap. Answer names and the scoreboard remain visible; scoring stays unchanged.')}
            onChange={anonymousResults => changeQuestion(ri, qi, { ...question, anonymousResults })} />}
          <details className="editor-more" open={pointsActive ? true : undefined}>
            <summary>{tr('Punten voor deze vraag', 'Points for this question')}
              <span className="more-state">{pointsActive ? tr('Extra punten aan', 'Bonus points on') : tr('Standaard', 'Standard')}</span></summary>
            <div className="more-body">
              <CheckRow id={`q-${ri}-${qi}-double`} label={tr('Dubbele punten', 'Double points')} checked={question.doublePoints}
                hint={tr('Deze vraag levert twee keer zoveel punten op.', 'This question is worth twice the points.')}
                onChange={doublePoints => changeQuestion(ri, qi, { ...question, doublePoints })} />
              {question.mode !== 'ranking' && currentMode !== 'minigame' && <CheckRow id={`q-${ri}-${qi}-unanimity`}
                label={tr('Bonus bij unanimiteit', 'Unanimity bonus')} checked={question.unanimityBonus}
                hint={tr('Extra punten als iedereen hetzelfde antwoord kiest.', 'Extra points when everyone picks the same answer.')}
                onChange={unanimityBonus => changeQuestion(ri, qi, { ...question, unanimityBonus })} />}
              {question.mode === 'trivia' && <CheckRow id={`q-${ri}-${qi}-speed`}
                label={tr('Snelheidsbonus voor een juist antwoord in de eerste helft', 'Speed bonus for a correct answer in the first half')}
                checked={question.speedBonus ?? false}
                hint={tr('Wie snel en goed antwoordt, krijgt extra punten.', 'Quick, correct answers earn extra points.')}
                onChange={speedBonus => changeQuestion(ri, qi, { ...question, speedBonus })} />}
            </div>
          </details>
          </div>;
        })}
        <div className="editor-round-add">
        <button type="button" className="button" disabled={total >= 60} onClick={() => changeRound(ri, { ...round, questions: [...round.questions, blankQuestion()] })}>
          {tr('Vraag toevoegen', 'Add question')}
        </button>
        </div>
        <MiniGamePicker library={miniGames} questions={round.questions} disabled={busy || total >= 60}
          insert={(definition, position) => {
            const questions = [...round.questions];
            questions.splice(position, 0, { ...blankQuestion(), mode: 'minigame', miniGame: definition.id,
              text: english ? definition.englishName : definition.name, seconds: definition.seconds });
            changeRound(ri, { ...round, questions });
          }} />
      </fieldset>)}
      {conflict && <div className="notice">
        <p role="alert">{tr('Deze quiz is intussen gewijzigd. Je wijzigingen staan nog in de editor.',
          'This quiz was changed in the meantime. Your changes are still in the editor.')}</p>
        <div className="actions">
          <button type="button" className="button primary" disabled={busy} onClick={conflict.copy}>
            {tr('Bewaar mijn versie als concept', 'Save my version as a draft')}
          </button>
          <button type="button" className="button" disabled={busy} onClick={conflict.reload}>
            {tr('Laad nieuwste versie', 'Load latest version')}
          </button>
        </div>
      </div>}
      <div className="editor-add">
        <button type="button" className="button" disabled={quiz.rounds.length >= 12 || total >= 60}
          onClick={() => setQuiz({ ...quiz, rounds: [...quiz.rounds, blankRound()] })}>{tr('Ronde toevoegen', 'Add round')}</button>
        <button type="button" className="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{tr('Voorbeeld', 'Preview')}</button>
      </div>
      {preview && <section aria-label={tr('Quizvoorbeeld', 'Quiz preview')} className="notice preview-region">
        <h3 className="text-xl font-bold">{quiz.title}</h3>
        {quiz.rounds.map((round, index) => <div className="mt-3" key={index}>
          <h4 className="font-bold">{round.name}</h4>
          <ol className="list-decimal pl-5">{round.questions.map((question, qi) => <li key={qi}>{question.text}
            <small className="muted block">{questionModes[editorMode(question)]}{question.media && ` · ${question.media.description || question.media.kind}`}</small>
          </li>)}</ol>
        </div>)}
      </section>}
      </div>
      <div className="publish-bar" role="group" aria-label={tr('Opslaan en publiceren', 'Save and publish')}>
        <p className="pb-state" data-dirty={dirty}>
          <span className="pb-dot" aria-hidden="true" />
          <span>{dirty ? tr('Niet opgeslagen', 'Unsaved changes')
            : !editing.id ? tr('Nieuwe quiz', 'New quiz')
              : quiz.draft ? tr('Concept bewaard', 'Draft saved') : tr('Gepubliceerd', 'Published')}</span>
        </p>
        <button type="button" className="button pb-close" onClick={close}>{tr('Sluiten', 'Close')}</button>
        <p className="pb-reason" id="publish-reason" data-state={issues.length === 0 ? 'ready' : 'blocked'} data-attempted={attempted && issues.length > 0 ? true : undefined}>
          <span className="glyph" aria-hidden="true">{issues.length === 0 ? '✓' : '!'}</span>
          <span>{issues.length === 0 ? tr('Klaar om te publiceren.', 'Ready to publish.')
            : <><span className="sr-only">{tr('Nog te doen', 'Still to do')}: </span>{issues[0].text}{issues.length > 1 ? ` (+${issues.length - 1})` : ''}</>}</span>
        </p>
        <button type="button" className="button pb-save" disabled={busy || !!conflict} onClick={saveDraft}>
          {quiz.draft ? tr('Concept opslaan', 'Save draft') : tr('Terugzetten naar concept', 'Return to draft')}
        </button>
        <button type="button" className="button primary pb-publish" disabled={busy || !!conflict} aria-describedby="publish-reason"
          onClick={publish}>{tr('Publiceren', 'Publish')}</button>
      </div>
    </div>
  </section>;
}

function MiniGamePicker({ library, questions, disabled, insert }: {
  library: MiniGameDefinition[]; questions: QuizQuestion[]; disabled: boolean;
  insert: (definition: MiniGameDefinition, position: number) => void;
}) {
  const [selected, setSelected] = useState('banana');
  const [position, setPosition] = useState('end');
  const definition = library.find(game => game.id === selected);
  return <details className="editor-more picker">
    <summary>{tr('Minigame toevoegen', 'Add mini-game')} · {library.length}</summary>
    <div className="more-body">
    <div className="editor-grid">
      <label>{tr('Spel uit de bibliotheek', 'Game from the library')}
        <select value={selected} onChange={event => setSelected(event.target.value)}>
          {library.map(game => <option key={game.id} value={game.id}>
            {english ? game.englishName : game.name} · {game.seconds}s
          </option>)}
        </select>
      </label>
      <label>{tr('Invoegen op positie', 'Insert at position')}
        <select value={position} onChange={event => setPosition(event.target.value)}>
          <option value="end">{tr('Aan het einde van de ronde', 'At the end of the round')}</option>
          <option value="0">{tr('Voor de eerste vraag', 'Before the first question')}</option>
          {questions.map((question, index) => <option key={index} value={index + 1}>
            {tr('Na', 'After')} {index + 1}. {question.text}
          </option>)}
        </select>
      </label>
    </div>
    {definition && <div><p>{english ? definition.englishDescription : definition.description}</p>
      <p className="muted mt-2">{tr('Moeilijkheid', 'Difficulty')}: {
        { easy: tr('Makkelijk', 'Easy'), medium: tr('Gemiddeld', 'Medium'), hard: tr('Uitdagend', 'Challenging') }[definition.difficulty]
      }. {tr('De bestaande verplaatsknoppen werken ook voor minigames.', 'The existing move buttons work for mini-games too.')}</p></div>}
    <div><button type="button" className="button" disabled={disabled || !definition} onClick={() => {
      if (definition) insert(definition, position === 'end' ? questions.length : Math.min(Number(position), questions.length));
    }}>{tr('Voeg dit spel toe', 'Insert this game')}</button></div>
    </div>
  </details>;
}
