import { type DragEvent, type FormEvent, useEffect, useState } from 'react';
import { enterHostRoom, errorMessage, hostApi, type Quiz, type QuizQuestion, type QuizRound, type SavedQuiz,
  type Session, type SessionDetail, type Theme } from './api';
import { tr } from './language';
import { sampleQuiz } from './sample';

const blankQuestion = (): QuizQuestion => ({ text: '', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] });
const blankRound = (): QuizRound => ({ name: '', description: '', multiplier: 1, questions: [blankQuestion()] });
const blankQuiz = (): Quiz => ({ title: '', theme: 'party', draft: true, anonymous: true, hostVotes: false, doubleFinale: false, rounds: [blankRound()] });

type Editing = { id?: string; quiz: Quiz };
type Move = { round: number; question?: number };

function moved<T>(items: T[], from: number, to: number) {
  if (from === to || from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const result = [...items];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

export function HostDashboard() {
  const [auth, setAuth] = useState<{ authenticated: boolean; development: boolean } | null>(null);
  const [quizzes, setQuizzes] = useState<SavedQuiz[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const identity = await hostApi.auth();
    setAuth(identity);
    if (identity.authenticated) {
      const [saved, played] = await Promise.all([hostApi.quizzes(), hostApi.sessions()]);
      setQuizzes(saved);
      setSessions(played);
    }
  }

  useEffect(() => { void load().catch(reason => setError(errorMessage(reason))); }, []);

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

  function save(draft: boolean) {
    if (!editing) return;
    void act(async () => {
      const saved = await hostApi.save({ ...editing.quiz, draft }, editing.id);
      setEditing({ id: saved.id, quiz: saved.quiz });
      setMessage(draft ? tr('Concept opgeslagen.', 'Draft saved.') : tr('Quiz gepubliceerd.', 'Quiz published.'));
      await load();
    });
  }

  return <>
    <div id="host-feedback">{error && <p className="error mb-4" role="alert">{error}</p>}
      {message && <p className="notice mb-4" role="status">{message}</p>}</div>
    {!auth && !error && <p role="status">{tr('Bibliotheek laden…', 'Loading library…')}</p>}
    {auth && !auth.authenticated && <section className="panel intro">
      <p className="eyebrow">{tr('Quizmaster', 'Quizmaster')}</p>
      <h1>{tr('Quizbibliotheek', 'Quiz library')}</h1>
      {auth.development
        ? <form className="grid gap-4 mt-4" onSubmit={login}>
          <label>{tr('Quizmastersleutel', 'Quizmaster key')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
          <button className="button primary" disabled={busy}>{tr('Aanmelden', 'Sign in')}</button>
        </form>
        : <a className="button primary mt-4" href="/.auth/login/aad?post_login_redirect_uri=%2F%3Fhost%3Ddashboard">
          {tr('Aanmelden met Microsoft', 'Sign in with Microsoft')}
        </a>}
      {auth.development && <a className="text-link" href="/?host=new">{tr('Snel één vraag spelen', 'Play one quick question')}</a>}
    </section>}
    {auth?.authenticated && <>
      <section className="panel mb-5">
        <p className="eyebrow">{tr('Quizmaster', 'Quizmaster')}</p>
        <h1>{tr('Quizbibliotheek', 'Quiz library')}</h1>
        <div className="actions">
          <button className="button primary" disabled={busy} onClick={() => setEditing({ quiz: blankQuiz() })}>
            {tr('Nieuwe quiz', 'New quiz')}
          </button>
          <button className="button" disabled={busy} onClick={() => setEditing({ quiz: sampleQuiz() })}>
            {tr('Voorbeeld met 50 vragen', 'Example with 50 questions')}
          </button>
          {auth.development
            ? <button className="button" disabled={busy} onClick={() => void act(async () => { await hostApi.logout(); setEditing(null); await load(); })}>
              {tr('Afmelden', 'Sign out')}
            </button>
            : <a className="button" href="/.auth/logout?post_logout_redirect_uri=%2F">{tr('Afmelden', 'Sign out')}</a>}
        </div>
        {quizzes.length === 0 && <p className="muted mt-4">{tr('Er zijn nog geen opgeslagen quizzen.', 'No quizzes saved yet.')}</p>}
        <ul className="library-list">{quizzes.map(({ id, quiz }) => <li key={id}>
          <div className="min-w-0">
            <h2>{quiz.title}</h2>
            <p className="muted">{quiz.rounds.length} {tr('rondes', 'rounds')} · {quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0)} {tr('vragen', 'questions')} · {quiz.draft ? tr('Concept', 'Draft') : tr('Gepubliceerd', 'Published')}</p>
          </div>
          <div className="actions">
            <button className="button" disabled={busy} onClick={() => setEditing({ id, quiz })}>{tr('Bewerken', 'Edit')}</button>
            <button className="button" disabled={busy} onClick={() => void act(async () => {
              const saved = await hostApi.duplicate(id); setEditing({ id: saved.id, quiz: saved.quiz }); await load();
            })}>{tr('Dupliceren', 'Duplicate')}</button>
            <button className="button primary" disabled={busy || quiz.draft} onClick={() => void act(async () => enterHostRoom(await hostApi.play(id)))}>
              {tr('Spelen', 'Play')}
            </button>
            <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr('Deze quiz verwijderen?', 'Delete this quiz?'))) return;
              void act(async () => { await hostApi.deleteQuiz(id); if (editing?.id === id) setEditing(null); await load(); });
            }}>{tr('Verwijderen', 'Delete')}</button>
          </div>
        </li>)}</ul>
      </section>
      {editing && <QuizEditor key={editing.id ?? 'new'} editing={editing}
        setQuiz={quiz => setEditing(current => current ? { ...current, quiz } : null)} save={save} close={() => setEditing(null)} busy={busy} />}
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
          <ul className="grid gap-2 mt-4">{detail.questions.map((round, index) => <li key={index}>
            <strong>{round.question}</strong> — {round.winners.join(', ') || tr('Geen winnaar', 'No winner')} ({round.total})
          </li>)}</ul>
          <button className="button mt-3" onClick={() => setDetail(null)}>{tr('Sluit resultaten', 'Close results')}</button>
        </div>}
      </section>
    </>}
  </>;
}

function QuizEditor({ editing, setQuiz, save, close, busy }: {
  editing: Editing; setQuiz: (quiz: Quiz) => void; save: (draft: boolean) => void; close: () => void; busy: boolean;
}) {
  const { quiz } = editing;
  const [preview, setPreview] = useState(false);
  const [moving, setMoving] = useState<Move | null>(null);
  const total = quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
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
      </div>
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
        <label className="mt-3">{tr('Introductie', 'Introduction')}<input value={round.description} maxLength={180}
          onChange={event => changeRound(ri, { ...round, description: event.target.value })} /></label>
        {round.questions.map((question, qi) => <div className="editor-question" key={qi}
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
            <label>{tr('Tijd in seconden', 'Time in seconds')}<input type="number" min={5} max={180} value={question.seconds}
              onChange={event => changeQuestion(ri, qi, { ...question, seconds: event.target.valueAsNumber || 5 })} /></label>
          </div>
          <div className="flex flex-wrap gap-4 mt-3">
            <label className="check"><input type="checkbox" checked={question.doublePoints}
              onChange={event => changeQuestion(ri, qi, { ...question, doublePoints: event.target.checked })} />{tr('Dubbele punten', 'Double points')}</label>
            <label className="check"><input type="checkbox" checked={question.unanimityBonus}
              onChange={event => changeQuestion(ri, qi, { ...question, unanimityBonus: event.target.checked })} />{tr('Bonus bij unanimiteit', 'Unanimity bonus')}</label>
          </div>
          <details className="mt-3"><summary>{tr('Antwoorden aanpassen', 'Customize answers')}</summary>
            <label className="mt-3">{tr('Eigen antwoorden (één per regel; leeg gebruikt spelersnamen)', 'Custom answers (one per line; leave blank to use players’ names)')}
              <textarea rows={2} maxLength={650} value={question.answers.join('\n')}
                onChange={event => changeQuestion(ri, qi, { ...question, answers: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>
            <label className="mt-3">{tr('Uitgesloten namen (één per regel)', 'Excluded names (one per line)')}
              <textarea rows={2} maxLength={1300} value={question.excludedNames.join('\n')}
                onChange={event => changeQuestion(ri, qi, { ...question, excludedNames: event.target.value === '' ? [] : event.target.value.split('\n') })} /></label>
          </details>
        </div>)}
        <button type="button" className="button mt-3" disabled={total >= 60} onClick={() => changeRound(ri, { ...round, questions: [...round.questions, blankQuestion()] })}>
          {tr('Vraag toevoegen', 'Add question')}
        </button>
      </fieldset>)}
      <div className="actions">
        <button type="button" className="button" disabled={quiz.rounds.length >= 12 || total >= 60}
          onClick={() => setQuiz({ ...quiz, rounds: [...quiz.rounds, blankRound()] })}>{tr('Ronde toevoegen', 'Add round')}</button>
        <button type="button" className="button" onClick={() => setPreview(!preview)}>{tr('Voorbeeld', 'Preview')}</button>
        <button type="button" className="button" disabled={busy} onClick={() => save(true)}>{tr('Concept opslaan', 'Save draft')}</button>
        <button className="button primary" disabled={busy}>{tr('Publiceren', 'Publish')}</button>
        <button type="button" className="button" onClick={close}>{tr('Sluiten', 'Close')}</button>
      </div>
    </form>
    {preview && <section aria-label={tr('Quizvoorbeeld', 'Quiz preview')} className="notice mt-4">
      <h3 className="text-xl font-bold">{quiz.title}</h3>
      {quiz.rounds.map((round, index) => <div className="mt-3" key={index}>
        <h4 className="font-bold">{round.name}</h4>
        <ol className="list-decimal pl-5">{round.questions.map((question, qi) => <li key={qi}>{question.text}</li>)}</ol>
      </div>)}
    </section>}
  </section>;
}
