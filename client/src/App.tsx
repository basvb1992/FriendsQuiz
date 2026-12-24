import { QRCodeSVG } from 'qrcode.react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { controlRoom, createRoom, enterHostRoom, errorMessage, joinRoom, suggestInRoom, voteInRoom, type Control, type Game, type Role, type Standing } from './api';
import { useCountdown, useGame } from './useGame';
import { HostDashboard } from './HostDashboard';
import { avatars, english, switchLanguage, tr } from './language';

const paths = (code: string) => new URL(`/?room=${encodeURIComponent(code)}`, location.origin).href;
const tokenKey = (role: Role, code: string) => `friendsquiz:${role}:${code}`;
const controls: { action: Control; label: string }[] = [
  { action: 'start', label: tr('Start de vraag', 'Start the question') },
  { action: 'open', label: tr('Open de vraag', 'Open the question') },
  { action: 'review', label: tr('Antwoorden controleren', 'Review answers') },
  { action: 'pause', label: tr('Pauzeren', 'Pause') },
  { action: 'resume', label: tr('Verder spelen', 'Resume') },
  { action: 'close', label: tr('Stemmen sluiten', 'Close voting') },
  { action: 'reveal', label: tr('Onthul de uitslag', 'Reveal results') },
  { action: 'leaderboard', label: tr('Toon scorebord', 'Show leaderboard') },
  { action: 'next', label: tr('Volgende vraag', 'Next question') },
  { action: 'finish', label: tr('Spel beëindigen', 'End game') },
  { action: 'highlights', label: tr('Toon hoogtepunten', 'Show highlights') },
  { action: 'nextHighlight', label: tr('Volgend hoogtepunt', 'Next highlight') },
  { action: 'podium', label: tr('Terug naar het podium', 'Back to podium') },
];

export function App() {
  const route = new URLSearchParams(location.search);
  const screen = route.get('screen')?.toUpperCase();
  const host = route.get('host');
  const room = route.get('room')?.toUpperCase();
  if (screen) return <Room role="screen" code={screen} />;
  if (host === 'dashboard') return <Shell><HostDashboard /></Shell>;
  if (host === 'new') return <StartForm mode="host" />;
  if (host) return <Room role="host" code={host.toUpperCase()} />;
  if (room && localStorage.getItem(tokenKey('player', room))) return <Room role="player" code={room} />;
  return <StartForm mode="player" code={room} />;
}

function Shell({ children, screen = false, theme = 'party' }: { children: ReactNode; screen?: boolean; theme?: Game['theme'] }) {
  return <main className={screen ? 'shell screen' : 'shell'} data-theme={theme}>
    <header className="brand">
      <a href="/" aria-label={tr('Friends Quiz startpagina', 'Friends Quiz home')}>FRIENDS<span>QUIZ</span></a>
      <button className="locale-toggle" type="button" onClick={switchLanguage}
        aria-label={tr('Switch to English', 'Naar Nederlands')}>{english ? 'NL' : 'EN'}</button>
    </header>
    {children}
  </main>;
}

function StartForm({ mode, code }: { mode: 'host' | 'player'; code?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const host = mode === 'host';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (host) {
        const room = await createRoom(String(form.get('key')), {
          question: String(form.get('question')),
          seconds: Number(form.get('seconds')),
          doublePoints: form.has('double'),
          unanimityBonus: form.has('unanimous'),
        });
        enterHostRoom(room);
      } else {
        const room = String(form.get('code')).trim().toUpperCase();
        const player = await joinRoom(room, String(form.get('name')), String(form.get('avatar')));
        localStorage.setItem(tokenKey('player', room), player.token);
        location.assign(paths(room));
      }
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return <Shell>
    <section className="panel intro">
      <p className="eyebrow">{host ? 'Quizmaster' : tr('Het gezelschap beslist', 'Your friends decide')}</p>
      <h1>{host ? tr('Maak een kamer', 'Create a room') : tr('Wie van jullie?', 'Who among you?')}</h1>
      <p className="lead">{host
        ? tr('Bedenk een vraag en nodig je vrienden uit.', 'Write a question and invite your friends.')
        : tr('Kies wie het beste bij de vraag past. Stem je met de grootste groep mee, dan scoor je.', 'Pick who fits the question best. Vote with the biggest group to score.')}</p>
      <form className="grid gap-4 mt-7" onSubmit={submit}>
        {host ? <>
          <label>{tr('Quizmastersleutel', 'Quizmaster key')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
          <label>{tr('Vraag', 'Question')}<input name="question" placeholder={tr('Wie komt altijd te laat?', 'Who is always late?')} maxLength={160} required /></label>
          <label>{tr('Tijd in seconden', 'Time in seconds')}<input name="seconds" type="number" defaultValue={30} min={5} max={180} required /></label>
          <label className="check"><input name="double" type="checkbox" /> {tr('Dubbele punten', 'Double points')}</label>
          <label className="check"><input name="unanimous" type="checkbox" /> {tr('Bonus bij unanimiteit', 'Unanimity bonus')}</label>
        </> : <>
          <label>{tr('Kamercode', 'Room code')}<input name="code" className="room-input" defaultValue={code} minLength={6} maxLength={6}
            autoCapitalize="characters" autoComplete="off" spellCheck={false} required /></label>
          <label>{tr('Je naam', 'Your name')}<input name="name" autoComplete="nickname" maxLength={24} required /></label>
          <label>Avatar<select name="avatar">{Object.entries(avatars).filter(([id]) => id !== 'crown')
            .map(([id, glyph]) => <option value={id} key={id}>{glyph} {avatarLabel(id)}</option>)}</select></label>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{host ? tr('Kamer aanmaken', 'Create room') : tr('Meedoen', 'Join')}</button>
      </form>
      <a className="text-link" href="/?host=dashboard">{host
        ? tr('Meerdere vragen voorbereiden', 'Prepare multiple questions') : tr('Ik ben de quizmaster', 'I’m the quizmaster')}</a>
    </section>
  </Shell>;
}

function Room({ role, code }: { role: Role; code: string }) {
  const screen = role === 'screen';
  const host = role === 'host';
  const [token] = useState(() => screen
    ? location.hash.slice(1) || sessionStorage.getItem(tokenKey(role, code)) || ''
    : localStorage.getItem(tokenKey(role, code)) || '');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [hostName, setHostName] = useState('');
  const { snapshot, error, live, refresh } = useGame(code, token);
  const reload = useCallback(() => { void refresh.current(); }, [refresh]);
  const remaining = useCountdown(snapshot, reload);
  const game = snapshot?.game;

  useEffect(() => {
    if (screen && location.hash && token) {
      sessionStorage.setItem(tokenKey(role, code), token);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, [screen, role, code, token]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setActionError('');
    try {
      await action();
    } catch (reason) {
      setActionError(errorMessage(reason));
    } finally {
      await refresh.current();
      setBusy(false);
    }
  }

  const screenToken = host ? localStorage.getItem(`friendsquiz:display:${code}`) : null;
  const actions = game?.phase === 'Lobby' ? ['start']
    : game?.phase === 'RoundIntroduction' || game?.phase === 'QuestionReady' ? ['open']
    : game?.phase === 'CollectingAnswers' ? ['review']
    : game?.phase === 'ReviewingAnswers' ? ['open']
    : game?.phase === 'QuestionActive' && remaining !== 0 ? ['pause', 'close']
      : game?.phase === 'Paused' ? ['resume', 'close']
        : game?.phase === 'VotingClosed' ? ['reveal']
          : game?.phase === 'ResultsRevealed' && game.prepared ? ['leaderboard']
            : game?.phase === 'Leaderboard' ? [game.questionNumber < game.questionCount ? 'next' : 'finish']
              : game?.phase === 'GameFinished' ? ['highlights']
                : game?.phase === 'Highlights' ? ['nextHighlight', 'podium'] : [];

  return <Shell screen={screen} theme={game?.theme}>
    <div className="room-strip">
      <span className="eyebrow">{host ? 'Quizmaster' : screen ? tr('Presentatie', 'Presentation') : tr('Speler', 'Player')}</span>
      <span className="room-code">{code}</span>
      {game && <span className={`connection ${live ? 'live' : ''}`}>{live ? 'Live' : tr('Opnieuw verbinden', 'Reconnecting')}</span>}
    </div>
    {!token && <p className="error" role="alert">{tr('Deze sessie is niet toegankelijk vanaf dit scherm.', 'This session is not available on this screen.')}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {token && !game && !error && <p role="status">{tr('Kamer laden...', 'Loading room...')}</p>}
    {game && <>
      {game.phase === 'Lobby'
        ? <Lobby game={game} showCode={host || screen} />
        : game.phase === 'RoundIntroduction' || game.phase === 'QuestionReady' ? <Intro game={game} host={host} />
          : game.phase === 'CollectingAnswers' || game.phase === 'ReviewingAnswers'
            ? <OpenAnswers game={game} role={role} remaining={remaining} busy={busy || Boolean(error)}
              onSuggest={text => void act(() => suggestInRoom(code, token, text))}
              onRemove={id => void act(() => controlRoom(code, token, 'removeSuggestion', id))}
              onAdd={text => void act(() => controlRoom(code, token, 'addSuggestion', undefined, text))} />
          : game.phase === 'Highlights' ? <Recap game={game} observedAt={snapshot?.observedAt ?? 0} />
            : game.phase === 'GameFinished' || game.phase === 'Leaderboard' ? <FinalStandings game={game} />
              : <Round game={game} role={role} remaining={remaining} busy={busy || Boolean(error)}
          onVote={id => void act(() => voteInRoom(code, token, id))} />}
      {(host || screen) && game.prepared && !['Lobby', 'GameFinished', 'Highlights'].includes(game.phase) &&
        <details className="panel mt-4">
          <summary>{tr('Toon QR-code', 'Show QR code')}</summary>
          <div className="qr-card"><QRCodeSVG value={paths(code)} size={152} marginSize={3} title={tr('Scan om mee te doen', 'Scan to join')} />
            <a href={paths(code)}>{code}</a></div>
        </details>}
      {host && <div className="actions">
        {controls.filter(({ action }) => actions.includes(action)).map(({ action, label }) =>
          <button key={action} className={`button ${action === 'start' || action === 'reveal' ? 'primary' : ''}`}
            disabled={busy || Boolean(error) || ((action === 'start' || action === 'open') && game.players.length < 2) ||
              (action === 'open' && game.phase === 'ReviewingAnswers' && (game.suggestions?.length ?? 0) < 2)}
            onClick={() => void act(() => controlRoom(code, token, action))}>
            {action === 'start' && game.prepared ? tr('Start quiz', 'Start quiz')
              : action === 'open' && game.phase === 'ReviewingAnswers' ? tr('Open stemming', 'Open voting') : label}
          </button>)}
        {screenToken && <a className="button" href={`/?screen=${code}#${screenToken}`} target="_blank" rel="noreferrer">
          {tr('Open tv-scherm', 'Open TV screen')}
        </a>}
        {screenToken && <button className="button" onClick={() => {
          const link = new URL(`/?screen=${code}#${screenToken}`, location.origin).href;
          setCopyStatus('');
          if (!navigator.clipboard) {
            setActionError(tr('Kopiëren is niet beschikbaar in deze browser.', 'Copying is not available in this browser.'));
            return;
          }
          void navigator.clipboard.writeText(link).then(() => {
            setActionError('');
            setCopyStatus(tr('Privé-tv-link gekopieerd. Deel deze alleen met vertrouwde schermen.', 'Private TV link copied. Share it only with trusted displays.'));
          })
            .catch(reason => setActionError(errorMessage(reason)));
        }}>{tr('Kopieer tv-link', 'Copy TV link')}</button>}
        {game.prepared && <a className="button" href="/?host=dashboard">{tr('Bibliotheek', 'Library')}</a>}
        {game.prepared && !actions.includes('finish') && game.phase !== 'GameFinished' && game.phase !== 'Highlights' &&
          <button className="button" disabled={busy} onClick={() => {
            if (window.confirm(tr('Dit spel vroegtijdig beëindigen?', 'End this game early?'))) void act(() => controlRoom(code, token, 'finish'));
          }}>{tr('Stop spel', 'Stop game')}</button>}
      </div>}
      {host && game.phase === 'Lobby' && game.hostVotes && !game.myPlayerId &&
        <form className="actions items-end" onSubmit={event => {
          event.preventDefault(); void act(() => controlRoom(code, token, 'joinHost', undefined, hostName));
        }}>
          <label>{tr('Je spelersnaam', 'Your player name')}<input value={hostName} onChange={event => setHostName(event.target.value)} maxLength={24} required /></label>
          <button className="button" disabled={busy}>{tr('Speel als quizmaster', 'Play as quizmaster')}</button>
        </form>}
      {host && game.prepared && game.phase !== 'GameFinished' && game.phase !== 'Highlights' &&
        <details className="panel mt-4"><summary>{tr('Spelers beheren', 'Manage players')}</summary>
          <ul className="library-list">{game.players.map(player => <li key={player.id}>
            <strong>{player.name}</strong><div className="actions">
              {game.canExclude && <button className="button" disabled={busy} aria-pressed={game.excluded?.includes(player.id) ?? false}
                onClick={() => void act(() => controlRoom(code, token, 'exclude', player.id))}>
                {game.excluded?.includes(player.id) ? tr('Weer als antwoord', 'Restore as answer') : tr('Uitsluiten als antwoord', 'Exclude as answer')}
              </button>}
              {(['Lobby', 'RoundIntroduction', 'QuestionReady', 'Leaderboard', 'QuestionActive'] as Game['phase'][]).includes(game.phase) &&
                <button className="button" disabled={busy} onClick={() => {
                  if (window.confirm(tr(`Verwijder ${player.name} uit de kamer?`, `Remove ${player.name} from the room?`)))
                    void act(() => controlRoom(code, token, 'remove', player.id));
                }}>{tr('Verwijder speler', 'Remove player')}</button>}
            </div>
          </li>)}</ul>
        </details>}
      {actionError && <p className="error mt-4" role="alert">{actionError}</p>}
      {copyStatus && <p className="notice mt-4" role="status">{copyStatus}</p>}
      {screen && document.fullscreenEnabled && <button className="button mt-4" onClick={() => {
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
          .catch(reason => setActionError(errorMessage(reason)));
      }}>{tr('Volledig scherm', 'Fullscreen')}</button>}
    </>}
  </Shell>;
}

function OpenAnswers({ game, role, remaining, busy, onSuggest, onRemove, onAdd }: {
  game: Game; role: Role; remaining: number | null; busy: boolean;
  onSuggest: (text: string) => void; onRemove: (id: string) => void; onAdd: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const collecting = game.phase === 'CollectingAnswers';
  const participant = role === 'player' || (role === 'host' && game.myPlayerId !== null);
  return <section className="panel">
    <div className="flex flex-wrap gap-3 justify-between items-center">
      <p className="eyebrow">{game.roundName} · {game.questionNumber}/{game.questionCount}</p>
      {collecting && remaining !== null && <span className="countdown" aria-label={tr(`${remaining} seconden over`, `${remaining} seconds left`)}>{remaining}s</span>}
    </div>
    <h1>{game.question}</h1>
    <p className="muted mt-4" role="status">{collecting
      ? tr(`${game.suggestionCount} van ${game.eligibleCount} antwoorden ontvangen`, `${game.suggestionCount} of ${game.eligibleCount} answers received`)
      : tr('De quizmaster controleert de antwoorden.', 'The quizmaster is reviewing the answers.')}</p>
    {collecting && participant && game.hasSubmitted && <p className="notice">{tr('Je antwoord is ingestuurd.', 'Your answer was submitted.')}</p>}
    {collecting && participant && !game.mayVote && <p className="notice">{tr('Je kunt vanaf de volgende vraag meedoen.', 'You can participate starting with the next question.')}</p>}
    {collecting && participant && game.mayVote && !game.hasSubmitted && <form className="grid gap-4 mt-4" onSubmit={event => {
      event.preventDefault(); onSuggest(text);
    }}>
      <label>{tr('Jouw anonieme antwoord', 'Your anonymous answer')}<input value={text} onChange={event => setText(event.target.value)} maxLength={50} required /></label>
      <button className="button primary" disabled={busy || remaining === 0}>{tr('Antwoord insturen', 'Submit answer')}</button>
    </form>}
    {!collecting && role === 'host' && <>
      <p className="notice mt-4">{tr('Verwijder ongepaste antwoorden. Voeg zo nodig antwoorden toe; er zijn er minstens twee nodig.',
        'Remove inappropriate answers. Add answers if needed; at least two are required.')}</p>
      <ul className="library-list">{game.suggestions?.map(option => <li key={option.id}>
        <span>{option.name}</span><button className="button" disabled={busy} onClick={() => onRemove(option.id)}
          aria-label={tr(`Verwijder antwoord ${option.name}`, `Remove answer ${option.name}`)}>{tr('Verwijderen', 'Remove')}</button>
      </li>)}</ul>
      <form className="actions" onSubmit={event => { event.preventDefault(); onAdd(text); }}>
        <label>{tr('Antwoord toevoegen', 'Add answer')}<input value={text} onChange={event => setText(event.target.value)} maxLength={50} required /></label>
        <button className="button" disabled={busy}>{tr('Toevoegen', 'Add')}</button>
      </form>
    </>}
  </section>;
}

function Lobby({ game, showCode }: { game: Game; showCode: boolean }) {
  const localAddress = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  return <section className="panel">
    <p className="eyebrow">{tr('Verzamel de groep', 'Gather the group')}</p>
    <h1>{tr('De lobby', 'The lobby')}</h1>
    <div className={`lobby-grid ${showCode ? 'has-qr' : ''}`}>
      <div>
        {(game.question || game.prepared) && <p className="lead">{game.prepared ? game.title : game.question}</p>}
        <p className="mt-4" role="status">{tr(`${game.players.length} ${game.players.length === 1 ? 'speler' : 'spelers'} in de lobby`,
          `${game.players.length} ${game.players.length === 1 ? 'player' : 'players'} in the lobby`)}</p>
        {game.players.length > 0
          ? <ul className="chips">{game.players.map(player => <li key={player.id}><span aria-hidden="true">{avatars[player.avatar]} </span>{player.name}
            {game.connectedPlayers && <small className="muted ml-2">{game.connectedPlayers.includes(player.id) ? tr('online', 'online') : tr('offline', 'offline')}</small>}
          </li>)}</ul>
          : <p className="muted mt-2">{tr('Er heeft nog niemand meegedaan.', 'No one has joined yet.')}</p>}
        <p className="muted mt-4">{tr('De quizmaster start zodra er minstens twee spelers zijn.', 'The quizmaster can start when at least two players have joined.')}</p>
      </div>
      {showCode && <div className="qr-card">
        <QRCodeSVG value={paths(game.code)} size={152} marginSize={3} title={tr('Scan om mee te doen', 'Scan to join')} />
        <a href={paths(game.code)}>{game.code}</a>
        {localAddress && <p className="muted">{tr('Gebruik voor telefoons het netwerkadres van de quiz.', 'Use the quiz’s network address for phones.')}</p>}
      </div>}
    </div>
  </section>;
}

function Round({ game, role, remaining, busy, onVote }: {
  game: Game; role: Role; remaining: number | null; busy: boolean; onVote: (id: string) => void;
}) {
  const player = role === 'player' || (role === 'host' && game.myPlayerId !== null);
  const answersOpen = game.phase === 'QuestionActive' && remaining !== 0;
  const chosen = game.answers.find(option => option.id === game.myVote);
  const timer = game.phase === 'Paused' && game.pausedMilliseconds !== null
    ? Math.ceil(game.pausedMilliseconds / 1_000) : remaining;

  return <section className="panel">
    <div className="flex flex-wrap gap-3 justify-between items-center">
      <p className="eyebrow">{game.prepared ? `${game.roundName} · ${game.questionNumber}/${game.questionCount}` : tr('De vraag', 'The question')}</p>
      {timer !== null && <span className="countdown" aria-label={tr(`${timer} seconden over`, `${timer} seconds left`)}>{timer}s</span>}
    </div>
    <h1>{game.question}</h1>
    <div className="chips" aria-label={tr('Puntentelling', 'Scoring')}>
      <span>{game.questionMode === 'trivia' ? tr('Goed antwoord scoort', 'Correct answer scores') : tr('Meeste stemmen wint', 'Most votes wins')}</span>
      {game.doublePoints && <span>{tr('Dubbele punten', 'Double points')}</span>}
      {game.unanimityBonus && <span>{tr('Unanimiteitsbonus', 'Unanimity bonus')}</span>}
      {game.multiplier > 1 && <span>{game.multiplier}× {tr('rondepunten', 'round points')}</span>}
      {game.prepared && <span>{game.anonymous ? tr('Anoniem', 'Anonymous') : tr('Stemmen zichtbaar na de uitslag', 'Votes shown after reveal')}</span>}
    </div>
    {game.phase === 'Paused' && <p className="notice" role="status">{tr('De vraag is gepauzeerd.', 'The question is paused.')}</p>}
    {(game.phase === 'VotingClosed' || (game.phase === 'QuestionActive' && !answersOpen)) &&
      <p className="notice" role="status">{tr('Stemmen gesloten. Wacht op de uitslag.', 'Voting is closed. Wait for the reveal.')}</p>}
    {game.phase !== 'ResultsRevealed' && <p className="muted mt-5" role="status">
      {tr(`${game.voteCount} van ${game.eligibleCount} stemmen binnen`, `${game.voteCount} of ${game.eligibleCount} votes received`)}
    </p>}
    {player && chosen && <p className="notice" role="status">{tr(`Je stem op ${chosen.name} is verzonden.`, `Your vote for ${chosen.name} was sent.`)}</p>}
    {player && !game.mayVote && answersOpen && <p className="notice">{tr('Je kunt vanaf de volgende vraag stemmen.', 'You can vote starting with the next question.')}</p>}
    {player && game.mayVote && !chosen && answersOpen && <div className="answer-grid">
      {game.answers.map(answer => <button key={answer.id} className="answer"
        disabled={busy} onClick={() => onVote(answer.id)}>{answer.name}</button>)}
    </div>}
    {game.result && <Results game={game} result={game.result} />}
  </section>;
}

function Results({ game, result }: { game: Game; result: NonNullable<Game['result']> }) {
  const winners = result.distribution.filter(entry => entry.winner);
  const mine = result.leaderboard.find(entry => entry.playerId === game.myPlayerId);
  return <div className="results">
    <div>
      <h2>{tr('De uitslag', 'Results')}</h2>
      <p className="notice">{winners.length > 0 ? `${game.questionMode === 'trivia' ? tr('Juist antwoord', 'Correct answer') : tr('Winnaar', 'Winner')}: ${winners.map(entry => entry.name).join(' & ')}` : tr('Geen stemmen, geen winnaar.', 'No votes, no winner.')}</p>
      {result.unanimous && <p className="mt-2">{tr('Iedereen koos hetzelfde. Bonus!', 'Everyone picked the same answer. Bonus!')}</p>}
      <ul className="chart" aria-label={tr('Stemverdeling', 'Vote distribution')}>
        {result.distribution.map(entry => <li key={entry.playerId}>
          <div className="flex justify-between gap-3"><span>{entry.name}</span><strong>{entry.votes}</strong></div>
          <div className="bar" aria-hidden="true">
            <div className={entry.winner ? 'winning' : ''} style={{ width: `${game.voteCount ? entry.votes / game.voteCount * 100 : 0}%` }} />
          </div>
        </li>)}
      </ul>
    </div>
    <div>
      <h2>{tr('Scorebord', 'Leaderboard')}</h2>
      {mine && <p className="notice">{tr('Jouw score', 'Your score')}: {mine.score}{game.prepared && <> (+{game.myPoints})</>}</p>}
      <Scoreboard rows={result.leaderboard} />
      {result.individualVotes && result.individualVotes.length > 0 && <details className="mt-4">
        <summary>{tr('Individuele stemmen', 'Individual votes')}</summary>
        <ul className="mt-2">{result.individualVotes.map((vote, index) => <li key={index}>{vote.player} → {vote.answer}</li>)}</ul>
      </details>}
    </div>
  </div>;
}

function Intro({ game, host }: { game: Game; host: boolean }) {
  return <section className="panel stage">
    <p className="eyebrow">{tr('Ronde', 'Round')} {game.roundNumber}/{game.roundCount} · {tr('Vraag', 'Question')} {game.questionNumber}/{game.questionCount}</p>
    <h1>{game.phase === 'RoundIntroduction' ? game.roundName : tr('Klaar voor de volgende vraag?', 'Ready for the next question?')}</h1>
    {game.phase === 'RoundIntroduction' && game.roundDescription && <p className="lead">{game.roundDescription}</p>}
    {host ? <p className="notice">{game.question}</p>
      : <p className="muted">{tr('Wacht tot de quizmaster de vraag opent.', 'Wait for the quizmaster to open the question.')}</p>}
  </section>;
}

function Scoreboard({ rows }: { rows: Standing[] }) {
  return <ol className="leaderboard">{rows.map(entry => <li key={entry.playerId}>
    <span className="rank">{entry.rank}</span><span>{entry.name}</span><strong>{entry.score} pt</strong>
  </li>)}</ol>;
}

function FinalStandings({ game }: { game: Game }) {
  const final = game.phase === 'GameFinished';
  const rows = game.leaderboard ?? [];
  return <section className={`panel ${final ? 'stage final-stage' : ''}`}>
    <p className="eyebrow">{game.title}</p>
    <h1>{final ? tr('Het erepodium', 'The podium') : tr('Tussenstand', 'Leaderboard')}</h1>
    {final && rows.length > 0 && <div className="podium">{rows.slice(0, 3).map(entry => <div key={entry.playerId}>
      <strong>{entry.rank}</strong><span>{entry.name}</span><span>{entry.score} pt</span>
    </div>)}</div>}
    {final && rows.length > 0 && <div className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, index) =>
      <i key={index} style={{ left: `${7 * index}%`, animationDelay: `${(index % 5) * 90}ms` }} />)}</div>}
    <Scoreboard rows={rows} />
  </section>;
}

function Recap({ game, observedAt }: { game: Game; observedAt: number }) {
  const [now, setNow] = useState(() => performance.now());
  const cards = game.highlights ?? [];
  const elapsed = game.highlightsStartedUtc
    ? Date.parse(game.serverNow) - Date.parse(game.highlightsStartedUtc) + Math.max(0, now - observedAt) : 0;
  const index = Math.max(0, Math.floor(elapsed / 8_000));
  const slide = cards[index % Math.max(cards.length, 1)];
  const labels: Record<string, string> = {
    unanimous: tr('Meest unanieme vraag', 'Most unanimous question'),
    controversial: tr('Meest verdeelde vraag', 'Most controversial question'),
    closest: tr('Kleinste verschil', 'Closest result'),
    widest: tr('Grootste verschil', 'Biggest winning margin'),
    nominated: tr('Het vaakst gekozen', 'Most selected player'),
    streak: tr('Langste reeks juiste stemmen', 'Longest correct streak'),
    comeback: tr('Grootste comeback', 'Biggest comeback'),
  };
  useEffect(() => {
    if (cards.length < 2) return;
    const timer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, [cards.length]);
  return <section className="panel stage">
    <p className="eyebrow">{tr('Hoogtepunten', 'Highlights')} {cards.length > 0 && `${index % cards.length + 1}/${cards.length}`}</p>
    {slide ? <div key={index} className="recap-slide">
      <h1>{labels[slide.key] ?? slide.key}</h1>
      <p className="lead">{slide.value}</p>
      <p className="recap-count">{slide.count}{slide.key === 'unanimous' || slide.key === 'controversial' ? '%' : ''}</p>
    </div> : <h1>{tr('Er zijn geen stemmen om samen te vatten.', 'There are no votes to recap.')}</h1>}
  </section>;
}

function avatarLabel(id: string) {
  const labels: Record<string, string> = { star: tr('Ster', 'Star'), spark: tr('Vonk', 'Spark'), bolt: tr('Bliksem', 'Bolt'),
    heart: tr('Hart', 'Heart'), moon: tr('Maan', 'Moon'), sun: tr('Zon', 'Sun') };
  return labels[id];
}
