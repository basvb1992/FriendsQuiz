import { type DragEvent, type FormEvent, useEffect, useState } from 'react';
import { ApiError, enterHostRoom, errorMessage, hostApi, type Quiz, type QuizQuestion, type QuizRound, type SavedQuiz,
  type Session, type SessionDetail, type Theme, type HostAccount, type HostAudit, type HostInvite, type QuestionMode,
  type FeedbackItem, type QuizCollaborator, type MiniGameDefinition } from './api';
import { english, tr } from './language';
import { quizTemplates } from './quizTemplates';
import { AnswerHistory } from './AnswerHistory';
import { MemoryPhoto } from './MemoryPhoto';
import { EveningOverview, TeamScores } from './EveningOverview';
import { sampleQuiz } from './sample';
import { AppearanceEditor } from './Appearance';

const hostNamePattern = '[A-Za-z0-9_\\-]{3,32}';
const hostNameHint = tr('Gebruik 3 tot 32 letters (A-Z), cijfers, streepjes of underscores. Geen e-mailadres.',
  'Use 3 to 32 letters (A–Z), numbers, hyphens or underscores. Do not use an email address.');

const blankQuestion = (): QuizQuestion => ({ text: '', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] });
const blankRound = (): QuizRound => ({ name: '', description: '', multiplier: 1, questions: [blankQuestion()] });
const blankQuiz = (): Quiz => ({ title: '', theme: 'party', draft: true, anonymous: true, hostVotes: false, doubleFinale: false, rounds: [blankRound()] });
const questionModes = {
  majority: tr('Wie van jullie? (spelersnamen)', 'Who among you? (player names)'),
  poll: tr('Meerderheidspeiling (eigen antwoorden)', 'Majority poll (custom answers)'),
  trivia: tr('Kennisvraag: juist antwoord', 'Trivia: correct answer'),
  open: tr('Open antwoorden en stemmen', 'Open answers and voting'),
  ranking: tr('Zet op volgorde', 'Put in order'),
  minigame: tr('Minigame', 'Mini-game'),
} satisfies Record<QuestionMode, string>;
const editorMode = (question: QuizQuestion): QuestionMode =>
  (!question.mode || question.mode === 'majority') && question.answers.length > 0 ? 'poll' : question.mode ?? 'majority';
const auditActions: Record<HostAudit['action'], string> = {
  created: tr('Uitgenodigd', 'Invited'),
  reissued: tr('Code vernieuwd', 'Code renewed'),
  reset: tr('Wachtwoordherstel gestart', 'Password reset started'),
  revoked: tr('Toegang ingetrokken', 'Access revoked'),
  deleted: tr('Account verwijderd', 'Account deleted'),
};

type Editing = { id?: string; version?: string; quiz: Quiz };
type Move = { round: number; question?: number };

function moved<T>(items: T[], from: number, to: number) {
  if (from === to || from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const result = [...items];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

export function HostDashboard() {
  const [auth, setAuth] = useState<Awaited<ReturnType<typeof hostApi.auth>> | null>(null);
  const [accounts, setAccounts] = useState<HostAccount[]>([]);
  const [audit, setAudit] = useState<HostAudit[]>([]);
  const [invite, setInvite] = useState<{ details: HostInvite; reset: boolean } | null>(null);
  const [quizzes, setQuizzes] = useState<SavedQuiz[]>([]);
  const [miniGames, setMiniGames] = useState<MiniGameDefinition[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [initialQuiz, setInitialQuiz] = useState<Quiz | null>(null);
  const [editConflict, setEditConflict] = useState(false);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = editing !== null && editing.quiz !== initialQuiz;
  const inviting = new URLSearchParams(location.search).get('invite') === '1';
  const activating = new URLSearchParams(location.search).get('activate') === '1';

  function mayLeave() {
    return !dirty || window.confirm(tr('Niet-opgeslagen wijzigingen weggooien?', 'Discard unsaved changes?'));
  }

  function openEditor(next: Editing | null) {
    setEditing(next);
    setInitialQuiz(next?.quiz ?? null);
    setEditConflict(false);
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
    setAuth(identity);
    if (identity.authenticated) {
      const [saved, played, submissions, games] = await Promise.all([
        hostApi.quizzes(), hostApi.sessions(), hostApi.feedback(), hostApi.miniGames(),
      ]);
      setQuizzes(saved);
      setSessions(played);
      setFeedback(submissions);
      setMiniGames(games);
      if (identity.administrator) await loadAccounts();
    }
  }

  async function loadAccounts() {
    const [list, history] = await Promise.all([hostApi.accounts(), hostApi.accountAudit()]);
    setAccounts(list);
    setAudit(history);
  }

  useEffect(() => { void load().catch(reason => setError(errorMessage(reason))); }, []);

  useEffect(() => {
    if (inviting && auth?.authenticated && auth.administrator)
      document.getElementById('quizmasters')?.scrollIntoView();
  }, [inviting, auth]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (reason) { setError(errorMessage(reason)); location.hash = 'host-feedback'; }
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
      await hostApi.accountLogin(String(data.get('name')), String(data.get('password')));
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

  function save(draft: boolean) {
    if (!editing || editConflict) return;
    void act(async () => {
      const saved = await hostApi.save({ ...editing.quiz, draft }, editing.id, editing.version).catch(reason => {
        if (!(reason instanceof ApiError && reason.status === 409 && editing.id)) throw reason;
        setEditConflict(true);
        return null;
      });
      if (!saved) return;
      openEditor(saved);
      setMessage(draft ? tr('Concept opgeslagen.', 'Draft saved.') : tr('Quiz gepubliceerd.', 'Quiz published.'));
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
      setMessage(tr('Nieuwste versie geladen.', 'Latest version loaded.'));
    });
  }

  function saveDraftCopy() {
    if (!editing) return;
    void act(async () => {
      const saved = await hostApi.save({ ...editing.quiz, draft: true });
      openEditor(saved);
      setMessage(tr('Je wijzigingen staan in een eigen concept. De oorspronkelijke quiz is niet gewijzigd.',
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
    openEditor(await hostApi.importTemplate(template));
    setMessage(tr('Sjabloon geïmporteerd als concept.', 'Template imported as a draft.'));
    await load();
  }

  return <>
    <div id="host-feedback">{error && <p className="error mb-4" role="alert">{error}</p>}
      {message && <p className="notice mb-4" role="status">{message}</p>}</div>
    {!auth && !error && <p role="status">{tr('Bibliotheek laden…', 'Loading library…')}</p>}
    {auth && !auth.authenticated && <section className="panel intro">
      <p className="eyebrow">{tr('Quizmaster', 'Quizmaster')}</p>
      <h1>{tr('Quizbibliotheek', 'Quiz library')}</h1>
      {inviting && <p className="notice">{tr('Alleen de beheerder kan quizmasters uitnodigen. Meld je eerst aan als beheerder.',
        'Only the administrator can invite quizmasters. Sign in as administrator first.')}</p>}
      {auth.development
        ? <form className="grid gap-4 mt-4" onSubmit={login}>
          <label>{tr('Quizmastersleutel', 'Quizmaster key')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
          <button className="button primary" disabled={busy}>{tr('Aanmelden', 'Sign in')}</button>
        </form>
        : <a className="button primary mt-4" href={`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(inviting ? '/?host=dashboard&invite=1' : '/?host=dashboard')}`}>
          {tr('Aanmelden met Microsoft', 'Sign in with Microsoft')}
        </a>}
      {auth.development && <a className="text-link" href="/?host=new">{tr('Snel één vraag spelen', 'Play one quick question')}</a>}
      <details className="mt-4"><summary>{tr('Aanmelden met quizmasteraccount', 'Sign in with a quizmaster account')}</summary>
        <form className="grid gap-4 mt-4" onSubmit={accountLogin}>
          <label>{tr('Quizmasternaam', 'Quizmaster name')}<input name="name" autoComplete="username" required maxLength={32} /></label>
          <label>{tr('Wachtwoord', 'Password')}<input name="password" type="password" autoComplete="current-password" required maxLength={256} /></label>
          <button className="button" disabled={busy}>{tr('Account aanmelden', 'Sign in to account')}</button>
        </form>
      </details>
      <details className="mt-4" open={activating || undefined}><summary>{tr('Uitnodigingscode gebruiken', 'Redeem an invitation code')}</summary>
        <form className="grid gap-4 mt-4" onSubmit={redeem}>
          <label>{tr('Uitnodigingscode', 'Invitation code')}<input name="code" autoComplete="off" required maxLength={43} /></label>
          <label>{tr('Nieuw wachtwoord', 'New password')}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <label>{tr('Herhaal wachtwoord', 'Confirm password')}<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          <button className="button" disabled={busy}>{tr('Account activeren', 'Activate account')}</button>
        </form>
      </details>
    </section>}
    {auth?.authenticated && <>
      <section className="panel mb-5">
        <p className="eyebrow">{tr('Quizmaster', 'Quizmaster')}</p>
        <h1>{tr('Quizbibliotheek', 'Quiz library')}</h1>
        {inviting && !auth.administrator && <p className="notice">{tr('Alleen de beheerder kan quizmasters uitnodigen.',
          'Only the administrator can invite quizmasters.')}</p>}
        <div className="actions">
          <button className="button primary" disabled={busy} onClick={() => { if (mayLeave()) openEditor({ quiz: blankQuiz() }); }}>
            {tr('Nieuwe quiz', 'New quiz')}
          </button>
          <button className="button" disabled={busy} onClick={() => { if (mayLeave()) openEditor({ quiz: sampleQuiz() }); }}>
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
        <details className="mt-4"><summary>{tr('Kies een quizsjabloon', 'Choose a quiz template')}</summary>
          <p className="muted mt-3">{tr('Nederlandstalige quizzen die je kunt aanpassen voordat je ze opslaat.',
            'Dutch-language quizzes you can customize before saving.')}</p>
          <ul className="library-list">{quizTemplates.map(({ create, description, descriptionEn }) => {
            const quiz = create();
            const count = quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
            return <li key={quiz.title}>
              <div className="min-w-0">
                <h3>{quiz.title}</h3>
                <p>{tr(description, descriptionEn)}</p>
                <p className="muted">{quiz.rounds.length} {tr('rondes', 'rounds')} · {count} {tr('vragen', 'questions')}</p>
              </div>
              <button className="button" disabled={busy} onClick={() => { if (mayLeave()) openEditor({ quiz }); }}>
                {tr(`Gebruik ${quiz.title}`, `Use ${quiz.title}`)}
              </button>
            </li>;
          })}</ul>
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
        {quizzes.length === 0 && <p className="muted mt-4">{tr('Er zijn nog geen opgeslagen quizzen.', 'No quizzes saved yet.')}</p>}
        <ul className="library-list">{quizzes.map(({ id, quiz, sharedWithMe }) => <li key={id}>
          <div className="min-w-0">
            <h2>{quiz.title}</h2>
              <p className="muted">{quiz.rounds.length} {tr('rondes', 'rounds')} · {quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0)} {tr('vragen', 'questions')} · {quiz.draft ? tr('Concept', 'Draft') : tr('Gepubliceerd', 'Published')}
                {sharedWithMe && <> · <strong>{tr('Met mij gedeeld', 'Shared with me')}</strong></>}</p>
          </div>
          <div className="actions">
            <button className="button" disabled={busy} onClick={() => {
              if (mayLeave()) openEditor({ id, version: quizzes.find(saved => saved.id === id)?.version, quiz });
            }}>{tr('Bewerken', 'Edit')}</button>
            <button className="button" disabled={busy} onClick={() => {
              if (mayLeave()) void act(async () => { openEditor(await hostApi.duplicate(id)); await load(); });
            }}>{tr('Dupliceren', 'Duplicate')}</button>
            {!sharedWithMe && <button className="button" disabled={busy} onClick={() => downloadTemplate(quiz)}>{tr('Download sjabloon', 'Download template')}</button>}
            <button className="button primary" disabled={busy || quiz.draft} onClick={() => {
              if (mayLeave()) void act(async () => { const room = await hostApi.play(id); openEditor(null); enterHostRoom(room); });
            }}>
              {tr('Spelen', 'Play')}
            </button>
            {!sharedWithMe && <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr('Deze quiz verwijderen?', 'Delete this quiz?'))) return;
              void act(async () => { await hostApi.deleteQuiz(id); if (editing?.id === id) openEditor(null); await load(); });
            }}>{tr('Verwijderen', 'Delete')}</button>}
          </div>
          {!sharedWithMe && <SharingControls id={id} busy={busy} act={act} />}
        </li>)}</ul>
      </section>
      {editing && <QuizEditor key={editing.id ?? 'new'} editing={editing} miniGames={miniGames}
        setQuiz={quiz => setEditing(current => current ? { ...current, quiz } : null)} save={save}
        close={() => { if (mayLeave()) openEditor(null); }} busy={busy}
        conflict={editConflict ? { reload: reloadQuiz, copy: saveDraftCopy } : undefined} />}
      {auth.administrator && <AppearanceEditor />}
      {auth.administrator && <section className="panel mt-5" id="quizmasters">
        <h2>{tr('Quizmasters beheren', 'Manage quizmasters')}</h2>
        <button className="button mt-3" disabled={busy} onClick={() => void act(loadAccounts)}>
          {tr('Ververs quizmasters', 'Refresh quizmasters')}
        </button>
        <p className="muted mt-2">{tr('Maak een account en deel de eenmalige code veilig. De ontvanger kiest zelf een wachtwoord; de code verloopt na zeven dagen.',
          'Create an account and share the single-use code securely. The recipient chooses their own password; the code expires after seven days.')}</p>
        <form className="actions" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const name = String(new FormData(form).get('name'));
          setInvite(null);
          void act(async () => { const created = await hostApi.createAccount(name); setInvite({ details: created, reset: false }); form.reset(); await loadAccounts(); });
        }}>
          <div>
            <label>{tr('Nieuwe quizmasternaam', 'New quizmaster name')}
              <input name="name" maxLength={32} pattern={hostNamePattern} aria-describedby="invite-name-hint" required />
            </label>
            <small className="muted font-normal" id="invite-name-hint">{hostNameHint}</small>
          </div>
          <button className="button" disabled={busy}>{tr('Uitnodiging maken', 'Create invitation')}</button>
        </form>
        {invite && <InvitationDetails key={invite.details.code} invite={invite.details} reset={invite.reset}
          emailEnabled={auth?.invitationEmail === true} close={() => setInvite(null)} />}
        <ul className="library-list">{accounts.map(account => <li key={account.name}>
          <div><strong>{account.name}</strong> · {account.state === 'active' ? tr('Actief', 'Active') : account.state === 'pending' ? tr('Uitgenodigd', 'Invited') : tr('Ingetrokken', 'Revoked')}</div>
          {account.state === 'pending' && <button className="button" disabled={busy} onClick={() => {
            if (!window.confirm(tr('De vorige code wordt ongeldig. Nieuwe code maken?', 'The previous code will stop working. Create a new code?'))) return;
            setInvite(null);
            void act(async () => { setInvite({ details: await hostApi.reissueInvite(account.name), reset: false }); await loadAccounts(); });
          }}>{tr('Nieuwe code', 'New code')}</button>}
          {account.state === 'active' && <button className="button" disabled={busy} onClick={() => {
            if (!window.confirm(tr(`Wachtwoord van ${account.name} herstellen? De huidige toegang stopt direct.`,
              `Reset ${account.name}'s password? Current access stops immediately.`))) return;
            setInvite(null);
            void act(async () => { const created = await hostApi.resetAccount(account.name); setInvite({ details: created, reset: true }); await loadAccounts(); });
          }}>{tr('Wachtwoord herstellen', 'Reset password')}</button>}
          {account.state !== 'revoked' && <button className="button" disabled={busy} onClick={() => {
            if (!window.confirm(tr(`Toegang van ${account.name} intrekken?`, `Revoke access for ${account.name}?`))) return;
            void act(async () => { await hostApi.revokeAccount(account.name); setInvite(null); await loadAccounts(); });
          }}>{tr('Toegang intrekken', 'Revoke access')}</button>}
          {account.state === 'revoked' && <button className="button" disabled={busy} onClick={() => {
            if (!window.confirm(tr(`Verwijder ${account.name} definitief, inclusief quizzen, sessies en spelersgegevens?`,
              `Permanently delete ${account.name}, including their quizzes, sessions and player data?`))) return;
            void act(async () => { await hostApi.deleteAccount(account.name); setInvite(null); await loadAccounts(); });
          }}>{tr('Account en gegevens verwijderen', 'Delete account and data')}</button>}
        </li>)}</ul>
        <details className="mt-4"><summary>{tr('Recente beheeracties', 'Recent admin activity')}</summary>
          {audit.length === 0 && <p className="muted mt-2">{tr('Nog geen beheeracties.', 'No admin activity yet.')}</p>}
          <ul className="library-list">{audit.map((entry, index) => <li key={index}>
            <strong>{entry.name}</strong> · {auditActions[entry.action]} · <time dateTime={entry.occurredUtc}>{new Date(entry.occurredUtc).toLocaleString()}</time>
          </li>)}</ul>
        </details>
      </section>}
      <section className="panel mt-5" id="feedback">
        <h2>{tr('Feedback & ideeën', 'Feedback & ideas')}</h2>
        <p className="muted">{tr('Deel een idee, probleem of wens. Je feedback blijft bewaard en kan worden opgevolgd in de backlog.',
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
      </section>
      <section className="panel mt-5">
        <h2>{tr('Spelgeschiedenis', 'Game history')}</h2>
        {sessions.length === 0 && <p className="muted mt-4">{tr('Nog geen gespeelde sessies.', 'No game sessions yet.')}</p>}
        <ul className="library-list">{sessions.map(session => <li key={session.code}>
          <div><h3 className="font-bold">{session.title}</h3>
            <p className="muted">{session.code} · {new Date(session.createdUtc).toLocaleDateString()} · {session.playerCount} {tr('spelers', 'players')}</p></div>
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
            <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr('Deze sessie en alle spelersgegevens verwijderen?', 'Delete this session and its player data?'))) return;
              void act(async () => { await hostApi.deleteSession(session.code); setDetail(null); await load(); });
            }}>{tr('Verwijder sessie', 'Delete session')}</button>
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
      </section>
    </>}
  </>;
}

function InvitationDetails({ invite, reset, emailEnabled, close }: {
  invite: HostInvite; reset: boolean; emailEnabled: boolean; close: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const [copyError, setCopyError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState('');
  const url = new URL('/?host=dashboard&activate=1', location.origin).href;
  const expires = new Date(invite.expiresUtc).toLocaleString(undefined, { timeZoneName: 'short' });
  const subject = reset ? tr('Herstel je Roundmates-quizmasteraccount', 'Reset your Roundmates quizmaster account')
    : tr('Uitnodiging voor Roundmates-quizmaster', 'Your Roundmates quizmaster invitation');
  const message = [
    reset ? tr('Je kunt het wachtwoord van je Roundmates-quizmasteraccount herstellen.',
      'You can reset the password for your Roundmates quizmaster account.')
      : tr('Je bent uitgenodigd om quizmaster te worden bij Roundmates.',
        'You have been invited to become a Roundmates quizmaster.'),
    '',
    `${tr('Quizmasternaam', 'Quizmaster name')}: ${invite.name}`,
    `${tr('Eenmalige code', 'One-time code')}: ${invite.code}`,
    `${tr('Geldig tot', 'Expires')}: ${expires}`,
    '',
    tr('Zo werkt het:', 'How to get started:'),
    `1. ${tr('Open', 'Open')} ${url}`,
    `2. ${tr('Vul de uitnodigingscode in en kies een wachtwoord van minimaal 12 tekens.',
      'Enter the invitation code and choose a password of at least 12 characters.')}`,
    `3. ${tr('Meld je daarna aan via "Aanmelden met quizmasteraccount" met je quizmasternaam en nieuwe wachtwoord.',
      'Then choose "Sign in with a quizmaster account" and sign in with your quizmaster name and new password.')}`,
    '',
    tr('Deze code werkt één keer. Deel hem niet met anderen. Je hebt hiervoor geen Microsoft-aanmelding nodig.',
      'This code works once. Do not share it with others. Microsoft sign-in is not required.'),
  ].join('\n');
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  return <section className="notice mt-4" aria-label={tr('Uitnodiging delen', 'Share invitation')}>
    <p>{tr('Deel deze code veilig met', 'Share this code securely with')} <strong>{invite.name}</strong>. {tr('De code wordt maar één keer getoond.', 'The code is shown only once.')}</p>
    <p><code>{invite.code}</code></p>
    <p>{tr('Geldig tot', 'Expires')}: {expires}</p>
    {emailEnabled && <form className="mt-2" onSubmit={async event => {
      event.preventDefault();
      if (sending || sent) return;
      const recipient = String(new FormData(event.currentTarget).get('recipient'));
      setSending(true);
      setSendError('');
      try {
        await hostApi.sendInvite(invite.code, recipient, english);
        setSent(true);
      } catch (reason) {
        setSendError(errorMessage(reason));
      } finally {
        setSending(false);
      }
    }}>
      <label>{tr('E-mailadres van de ontvanger', 'Recipient email address')}
        <input name="recipient" type="email" autoComplete="off" maxLength={254} required disabled={sending || sent} />
      </label>
      <div className="actions">
        <button className="button primary" disabled={sending || sent}>{sending
          ? tr('Bezig met verzenden…', 'Sending…')
          : tr('Verstuur uitnodiging', 'Send invitation')}</button>
      </div>
      {sent && <p role="status">{tr('Azure heeft de mail voor verzending geaccepteerd. Bezorging is nog niet bevestigd.',
        'Azure accepted the email for sending. Delivery is not yet confirmed.')}</p>}
      {sendError && <p className="error" role="alert">{sendError}</p>}
    </form>}
    {!emailEnabled && <p className="mt-2">{tr(
      'De e-mail bevat de eenmalige code en instructies. Je mailprogramma opent een concept; kies daar de ontvanger en verstuur het zelf.',
      'The email contains the one-time code and instructions. Your email app opens a draft; choose the recipient and send it yourself.')}</p>}
    {emailEnabled && <p className="mt-2">{tr(
      'Je kunt de uitnodiging ook kopiëren of als concept openen als terugvaloptie.',
      'You can also copy the invitation or open it as a draft as a fallback.')}</p>}
    <div className="actions">
      <a className={emailEnabled ? 'button' : 'button primary'} href={mailto}>{tr('Open uitnodigingsmail', 'Open invitation email')}</a>
      <button className="button" type="button" onClick={() => {
        setCopyStatus('');
        setCopyError('');
        if (!navigator.clipboard) {
          setCopyError(tr('Kopiëren is niet beschikbaar in deze browser.', 'Copying is not available in this browser.'));
          return;
        }
        void navigator.clipboard.writeText(`${subject}\n\n${message}`).then(() => setCopyStatus(tr(
          'Uitnodiging gekopieerd. Deel deze alleen met de bedoelde ontvanger.',
          'Invitation copied. Share it only with the intended recipient.')))
          .catch(() => setCopyError(tr('Kopiëren is mislukt. Gebruik de mailknop of deel de code handmatig.',
            'Copying failed. Use the email button or share the code manually.')));
      }}>{tr('Kopieer uitnodiging', 'Copy invitation')}</button>
      <button className="button" type="button" onClick={close} disabled={sending}>{tr('Code verbergen', 'Hide code')}</button>
    </div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {copyError && <p className="error" role="alert">{copyError}</p>}
  </section>;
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

function QuizEditor({ editing, setQuiz, save, close, busy, conflict, miniGames }: {
  editing: Editing; setQuiz: (quiz: Quiz) => void; save: (draft: boolean) => void; close: () => void; busy: boolean;
  miniGames: MiniGameDefinition[];
  conflict?: { reload: () => void; copy: () => void };
}) {
  const { quiz } = editing;
  const [preview, setPreview] = useState(false);
  const [moving, setMoving] = useState<Move | null>(null);
  const total = quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
  const photos = quiz.rounds.reduce((sum, round) => sum + round.questions.filter(question => question.media?.kind === 'memory').length, 0);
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

  return <section className="panel">
    <h2>{tr('Quiz voorbereiden', 'Prepare a quiz')}</h2>
    <form className="grid gap-4 mt-4" onSubmit={event => { event.preventDefault(); save(false); }}>
      <div className="editor-grid">
        <label>{tr('Quiztitel', 'Quiz title')}<input value={quiz.title} maxLength={70} onChange={event => setQuiz({ ...quiz, title: event.target.value })} /></label>
        <label>{tr('Thema', 'Theme')}
          <select value={quiz.theme} onChange={event => setQuiz({ ...quiz, theme: event.target.value as Theme })}>
            <option value="party">{tr('Feest', 'Party')}</option><option value="neon">Neon</option><option value="classic">{tr('Klassiek', 'Classic')}</option>
            <option value="contrast">{tr('Hoog contrast', 'High contrast')}</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="check"><input type="checkbox" checked={quiz.anonymous} onChange={event => setQuiz({ ...quiz, anonymous: event.target.checked })} />
          {tr('Anoniem stemmen', 'Anonymous voting')}</label>
        <label className="check"><input type="checkbox" checked={quiz.hostVotes} onChange={event => setQuiz({ ...quiz, hostVotes: event.target.checked })} />
          {tr('Quizmaster mag stemmen', 'Quizmaster may vote')}</label>
        <label className="check"><input type="checkbox" checked={quiz.doubleFinale} onChange={event => setQuiz({ ...quiz, doubleFinale: event.target.checked })} />
          {tr('Dubbele punten voor de finale', 'Double points for the finale')}</label>
        <label className="check"><input type="checkbox" checked={quiz.jokers ?? false} onChange={event => setQuiz({ ...quiz, jokers: event.target.checked })} />
          {tr('Eén joker per speler voor dubbele vraagpunten', 'One joker per player for double question points')}</label>
      </div>
      <label>{tr('Teams (optioneel, één naam per regel)', 'Teams (optional, one name per line)')}
        <textarea rows={3} maxLength={160} defaultValue={quiz.teams?.join('\n') ?? ''}
          onChange={event => setQuiz({ ...quiz, teams: event.target.value.split('\n').map(team => team.trim()).filter(Boolean) })} />
        <small className="muted">{tr('Laat leeg voor individueel spelen. Gebruik twee tot zes teams en houd ze ongeveer even groot.',
          'Leave blank for individual play. Use two to six teams and keep them roughly the same size.')}</small>
      </label>
      {quiz.rounds.map((round, ri) => <fieldset className="editor-round" key={ri}
        onDragOver={event => { if (moving?.question === undefined) event.preventDefault(); }}
        onDrop={event => drop({ round: ri }, event)}>
        <legend>{tr('Ronde', 'Round')} {ri + 1}</legend>
        <div className="actions mt-0">
          <span className="drag-handle" aria-hidden="true" draggable onDragStart={event => drag({ round: ri }, event)} onDragEnd={() => setMoving(null)}>⠿</span>
          <button type="button" className="button" aria-label={`${tr('Ronde omhoog', 'Move round up')} ${ri + 1}`} disabled={ri === 0} onClick={() => setQuiz({ ...quiz, rounds: moved(quiz.rounds, ri, ri - 1) })}>↑</button>
          <button type="button" className="button" aria-label={`${tr('Ronde omlaag', 'Move round down')} ${ri + 1}`} disabled={ri === quiz.rounds.length - 1} onClick={() => setQuiz({ ...quiz, rounds: moved(quiz.rounds, ri, ri + 1) })}>↓</button>
          <button type="button" className="button" disabled={quiz.rounds.length < 2}
            onClick={() => setQuiz({ ...quiz, rounds: quiz.rounds.filter((_, index) => index !== ri) })}>{tr('Verwijder ronde', 'Delete round')}</button>
        </div>
        <div className="editor-grid mt-3">
          <label>{tr('Rondenaam', 'Round name')}<input value={round.name} maxLength={60}
            onChange={event => changeRound(ri, { ...round, name: event.target.value })} /></label>
          <label>{tr('Ronde multiplier', 'Round multiplier')}<input value={round.multiplier} type="number" min={1} max={5}
            onChange={event => changeRound(ri, { ...round, multiplier: event.target.valueAsNumber || 1 })} /></label>
        </div>
        <p className="muted mt-2">{tr('Kies 2× of hoger voor een bonusronde. De vermenigvuldiger geldt voor alle vragen in deze ronde.',
          'Choose 2× or higher for a bonus round. The multiplier applies to all questions in the round.')}</p>
        <label className="mt-3">{tr('Introductie', 'Introduction')}<input value={round.description} maxLength={180}
          onChange={event => changeRound(ri, { ...round, description: event.target.value })} /></label>
        {round.questions.map((question, qi) => {
          const currentMode = editorMode(question);
          const mini = miniGames.find(game => game.id === question.miniGame);
          return <div className="editor-question" key={qi}
          onDragOver={event => { if (moving?.round === ri && moving.question !== undefined) event.preventDefault(); }}
          onDrop={event => drop({ round: ri, question: qi }, event)}>
          <div className="actions mt-0">
            <span className="drag-handle" aria-hidden="true" draggable onDragStart={event => drag({ round: ri, question: qi }, event)} onDragEnd={() => setMoving(null)}>⠿</span>
            <button type="button" className="button" disabled={qi === 0} aria-label={`${tr('Vraag omhoog', 'Move question up')} ${qi + 1}`}
              onClick={() => changeRound(ri, { ...round, questions: moved(round.questions, qi, qi - 1) })}>↑</button>
            <button type="button" className="button" disabled={qi === round.questions.length - 1} aria-label={`${tr('Vraag omlaag', 'Move question down')} ${qi + 1}`}
              onClick={() => changeRound(ri, { ...round, questions: moved(round.questions, qi, qi + 1) })}>↓</button>
            <button type="button" className="button" disabled={round.questions.length < 2}
              onClick={() => changeRound(ri, { ...round, questions: round.questions.filter((_, index) => index !== qi) })}>{tr('Verwijder vraag', 'Delete question')}</button>
          </div>
          <div className="editor-grid mt-3">
            <label>{tr('Vraag', 'Question')} {qi + 1}<input value={question.text} maxLength={160}
              onChange={event => changeQuestion(ri, qi, { ...question, text: event.target.value })} /></label>
            <label>{tr('Tijd in seconden', 'Time in seconds')}<input type="number" min={mini?.minimumSeconds ?? 5} max={180} value={question.seconds}
              onChange={event => changeQuestion(ri, qi, { ...question, seconds: event.target.valueAsNumber || 5 })} /></label>
          </div>
          <label className="mt-3">{tr('Vraagtype', 'Question type')}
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
                answers: removeAnswers ? [] : question.answers,
                excludedNames: mode === 'majority' ? question.excludedNames : [],
                unanimityBonus: mode === 'ranking' || mode === 'minigame' ? false : question.unanimityBonus });
            }}>
              {Object.entries(questionModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          </label>
          {currentMode === 'minigame' && <div className="notice mt-3">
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
            <p className="muted mt-2">{tr('0 tot 3 basispunten, plus de gekozen vermenigvuldigers. Elke speler start zelf na het lezen. Maximaal 180 seconden speeltijd; pauzes kunnen de ronde nooit langer dan vijf minuten maken.',
              '0 to 3 base points, plus your selected multipliers. Each player starts after reading. At most 180 seconds of play; pauses can never extend the round beyond five minutes.')}</p>
          </div>}
          {(currentMode === 'majority' || currentMode === 'poll') && <p className="muted mt-2">{tr(
            'Wie met de grootste groep meestemt, scoort.', 'Voting with the largest group scores.')}</p>}
          {question.mode === 'open' && <p className="muted mt-2">{tr(
            'Spelers sturen anoniem een antwoord in. Controleer de antwoorden voordat iedereen stemt. De tijd geldt voor beide fasen.',
            'Players submit an anonymous answer. Review the answers before everyone votes. The time limit applies to both phases.')}</p>}
          <div className="flex flex-wrap gap-4 mt-3">
            <label className="check"><input type="checkbox" checked={question.doublePoints}
              onChange={event => changeQuestion(ri, qi, { ...question, doublePoints: event.target.checked })} />{tr('Dubbele punten', 'Double points')}</label>
            {question.mode !== 'ranking' && currentMode !== 'minigame' && <label className="check"><input type="checkbox" checked={question.unanimityBonus}
              onChange={event => changeQuestion(ri, qi, { ...question, unanimityBonus: event.target.checked })} />{tr('Bonus bij unanimiteit', 'Unanimity bonus')}</label>}
            {question.mode === 'trivia' && <label className="check"><input type="checkbox" checked={question.speedBonus ?? false}
              onChange={event => changeQuestion(ri, qi, { ...question, speedBonus: event.target.checked })} />
              {tr('Snelheidsbonus voor een juist antwoord in de eerste helft', 'Speed bonus for a correct answer in the first half')}</label>}
          </div>
          {currentMode !== 'open' && currentMode !== 'minigame' && <details className="mt-3" open={currentMode !== 'majority' ? true : undefined}><summary>{tr('Antwoorden aanpassen', 'Customize answers')}</summary>
            {currentMode !== 'majority' && <label className="mt-3">{currentMode === 'ranking'
              ? tr('Juiste volgorde (3 tot 6 antwoorden, één per regel)', 'Correct order (3 to 6 answers, one per line)')
              : question.mode === 'trivia' ? tr('Trivia-antwoorden (één per regel)', 'Trivia answers (one per line)')
                : tr('Eigen antwoorden (één per regel)', 'Custom answers (one per line)')}
              <textarea rows={2} maxLength={650} value={question.answers.join('\n')}
                onChange={event => changeQuestion(ri, qi, { ...question, mode: currentMode, answers: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>}
            {question.mode === 'trivia' && <label className="mt-3">{tr('Juiste antwoord', 'Correct answer')}
              <select value={question.correctAnswer ?? ''} onChange={event => changeQuestion(ri, qi, { ...question, correctAnswer: event.target.value || null })}>
                <option value="">{tr('Kies een antwoord', 'Choose an answer')}</option>
                {question.answers.filter(answer => answer.trim()).map((answer, index) =>
                  <option key={index} value={answer.trim()}>{answer.trim()}</option>)}
              </select>
            </label>}
            {currentMode === 'majority' && <label className="mt-3">{tr('Uitgesloten namen (één per regel)', 'Excluded names (one per line)')}
              <textarea rows={2} maxLength={1300} value={question.excludedNames.join('\n')}
                onChange={event => changeQuestion(ri, qi, { ...question, excludedNames: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>}
          </details>}
          {currentMode !== 'minigame' && <label className="mt-3">{tr('Vraagmedia', 'Question media')}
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
          {question.media && <div className="editor-grid mt-3">
            {question.media.kind === 'memory' ? <MemoryPhoto media={question.media} update={url => {
              if (question.media?.kind === 'memory') changeQuestion(ri, qi, { ...question, media: { ...question.media, url } });
            }} /> : <label>{question.media.kind === 'youtube' ? tr('HTTPS-link naar een YouTube-video', 'HTTPS link to a YouTube video')
              : tr('Openbare HTTPS-link naar het bestand', 'Public HTTPS link to the file')}
              <input type="url" maxLength={512} value={question.media.url}
                onChange={event => question.media && changeQuestion(ri, qi, { ...question, media: { ...question.media, url: event.target.value } })} />
            </label>}
            <label>{tr('Toegankelijke omschrijving', 'Accessible description')}
              <input maxLength={180} value={question.media.description}
                onChange={event => question.media && changeQuestion(ri, qi, { ...question, media: { ...question.media, description: event.target.value } })} />
            </label>
          </div>}
          {question.media?.kind === 'video' && <p className="muted mt-2">{tr(
            'Gebruik een directe link naar een videobestand, bijvoorbeeld een MP4. Kies YouTube voor een YouTube-link.',
            'Use a direct link to a video file, such as an MP4. Choose YouTube for a YouTube link.')}</p>}
          {question.media?.kind === 'youtube' && <p className="muted mt-2">{tr(
            'Plak een link naar één video die YouTube op andere websites mag afspelen, geen afspeellijst.',
            'Paste a link to one video that YouTube allows on other sites, not a playlist.')}</p>}
          </div>;
        })}
        <button type="button" className="button mt-3" disabled={total >= 60} onClick={() => changeRound(ri, { ...round, questions: [...round.questions, blankQuestion()] })}>
          {tr('Vraag toevoegen', 'Add question')}
        </button>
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
      <div className="actions">
        <button type="button" className="button" disabled={quiz.rounds.length >= 12 || total >= 60}
          onClick={() => setQuiz({ ...quiz, rounds: [...quiz.rounds, blankRound()] })}>{tr('Ronde toevoegen', 'Add round')}</button>
        <button type="button" className="button" onClick={() => setPreview(!preview)}>{tr('Voorbeeld', 'Preview')}</button>
        <button type="button" className="button" disabled={busy || !!conflict} onClick={() => save(true)}>{tr('Concept opslaan', 'Save draft')}</button>
        <button className="button primary" disabled={busy || !!conflict}>{tr('Publiceren', 'Publish')}</button>
        <button type="button" className="button" onClick={close}>{tr('Sluiten', 'Close')}</button>
      </div>
    </form>
    {preview && <section aria-label={tr('Quizvoorbeeld', 'Quiz preview')} className="notice mt-4">
      <h3 className="text-xl font-bold">{quiz.title}</h3>
      {quiz.rounds.map((round, index) => <div className="mt-3" key={index}>
        <h4 className="font-bold">{round.name}</h4>
        <ol className="list-decimal pl-5">{round.questions.map((question, qi) => <li key={qi}>{question.text}
          <small className="muted block">{questionModes[editorMode(question)]}{question.media && ` · ${question.media.description || question.media.kind}`}</small>
        </li>)}</ol>
      </div>)}
    </section>}
  </section>;
}

function MiniGamePicker({ library, questions, disabled, insert }: {
  library: MiniGameDefinition[]; questions: QuizQuestion[]; disabled: boolean;
  insert: (definition: MiniGameDefinition, position: number) => void;
}) {
  const [selected, setSelected] = useState('banana');
  const [position, setPosition] = useState('end');
  const definition = library.find(game => game.id === selected);
  return <details className="notice mt-3">
    <summary>{tr('Minigame toevoegen', 'Add mini-game')} · {library.length}</summary>
    <div className="editor-grid mt-3">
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
    {definition && <><p className="mt-3">{english ? definition.englishDescription : definition.description}</p>
      <p className="muted mt-2">{tr('Moeilijkheid', 'Difficulty')}: {
        { easy: tr('Makkelijk', 'Easy'), medium: tr('Gemiddeld', 'Medium'), hard: tr('Uitdagend', 'Challenging') }[definition.difficulty]
      }. {tr('De bestaande verplaatsknoppen werken ook voor minigames.', 'The existing move buttons work for mini-games too.')}</p></>}
    <button type="button" className="button mt-3" disabled={disabled || !definition} onClick={() => {
      if (definition) insert(definition, position === 'end' ? questions.length : Math.min(Number(position), questions.length));
    }}>{tr('Voeg dit spel toe', 'Insert this game')}</button>
  </details>;
}
