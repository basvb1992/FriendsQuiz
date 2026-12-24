import { QRCodeSVG } from 'qrcode.react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, controlRoom, createPairingCode, createRoom, enterHostRoom, errorMessage, joinRoom, pairScreen, readRoom, suggestInRoom, voteInRoom, type Control, type Game, type QuestionMedia, type Role, type Standing } from './api';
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
  if (route.get('tv') === '1') return <ScreenSetup />;
  if (host === 'dashboard') return <Shell><HostDashboard /></Shell>;
  if (host === 'new') return <StartForm mode="host" />;
  if (host) return <Room role="host" code={host.toUpperCase()} />;
  if (room && localStorage.getItem(tokenKey('player', room))) return <Room role="player" code={room} />;
  if (route.get('join') === '1' || room) return <StartForm mode="player" code={room} />;
  if (route.size === 0) return <Home />;
  return <StartForm mode="player" code={room} />;
}

function Home() {
  return <Shell>
    <div className="home">
      <section className="home-hero">
        <div>
          <p className="eyebrow">{tr('Een avond om nooit te vergeten', 'Make tonight unforgettable')}</p>
          <h1>{tr('Glitter & Glamour', 'Glitter & Glamour')}<span className="gold-title"> — New Year’s Eve</span></h1>
          <p className="lead">{tr('Een quiz vol verrassingen, hilarische onthullingen en momenten die je samen beleeft. Jij brengt de vrienden; Friends Quiz maakt er een show van.',
            'A quiz full of surprises, hilarious reveals, and moments to share. Bring your friends; Friends Quiz brings the show.')}</p>
          <div className="actions">
            <a className="button primary" href="/?join=1">{tr('Ik doe mee', 'Join a game')}</a>
            <a className="button" href="/?host=dashboard">{tr('Quizmaster worden', 'I’m the quizmaster')}</a>
          </div>
          <p className="muted home-note">{tr('Geen app installeren. Speel op je telefoon en volg de show op het grote scherm.',
            'No app to install. Play on your phone and follow the show on the big screen.')}</p>
        </div>
        <div className="home-stage" aria-label={tr('Voorbeeld van een Friends Quiz-vraag', 'Friends Quiz question preview')}>
          <div className="stage-sparkle sparkle-one">✦</div><div className="stage-sparkle sparkle-two">✧</div>
          <div className="mock-tv">
            <div className="mock-top"><span>FRIENDS QUIZ</span><span>00:24</span></div>
            <p>{tr('Wie staat om middernacht als eerste op de dansvloer?', 'Who hits the dance floor first at midnight?')}</p>
            <div className="mock-answer">✨ Sophie</div><div className="mock-answer">🥂 Bas</div><div className="mock-answer">🪩 Iedereen!</div>
            <div className="mock-live">{tr('8 vrienden spelen mee', '8 friends are playing')}</div>
          </div>
        </div>
      </section>
      <section className="home-intro">
        <p className="eyebrow">{tr('Zo werkt het', 'How it works')}</p>
        <h2>{tr('Van eerste vraag tot laatste confetti', 'From first question to final confetti')}</h2>
        <div className="home-steps">
          <article><span>01</span><h3>{tr('Maak jouw quiz', 'Create your quiz')}</h3><p>{tr('Kies vragen, rondes en spelregels. Nodig een andere quizmaster uit om samen te bouwen.',
            'Choose questions, rounds, and rules. Invite another quizmaster to build together.')}</p></article>
          <article><span>02</span><h3>{tr('Iedereen doet mee', 'Everyone joins in')}</h3><p>{tr('Deel een code of QR. Vrienden stemmen eenvoudig op hun eigen telefoon.',
            'Share a code or QR. Friends vote easily from their own phones.')}</p></article>
          <article><span>03</span><h3>{tr('Showtime!', 'Showtime!')}</h3><p>{tr('Toon vragen, onthullingen en het scorebord op een tv. De quizmaster houdt de regie.',
            'Show questions, reveals, and the leaderboard on a TV. The quizmaster runs the show.')}</p></article>
        </div>
      </section>
      <section className="home-tour">
        <div className="tour-copy"><p className="eyebrow">{tr('Alles voor de perfecte quizavond', 'Everything for quiz night')}</p>
          <h2>{tr('Jouw quiz. Jouw regels. Jullie verhalen.', 'Your quiz. Your rules. Your stories.')}</h2>
          <p className="lead">{tr('Bewaar quizzen voor later, voeg vragen toe wanneer je wilt en bekijk na afloop de resultaten. Je kunt ook ideeën en verbeteringen rechtstreeks doorgeven.',
            'Save quizzes for later, add questions whenever you like, and review results afterwards. You can also send ideas and improvements straight to the team.')}</p>
          <a className="text-link" href="/?host=dashboard">{tr('Ontdek de quizmasterbibliotheek', 'Explore the quizmaster library')}</a>
        </div>
        <div className="tour-preview">
          <div className="preview-window"><div className="preview-bar"><i></i><i></i><i></i><b>{tr('Jouw quizbibliotheek', 'Your quiz library')}</b></div>
            <div className="preview-content"><strong>🥂 {tr('Glitter & Glamour NYE', 'Glitter & Glamour NYE')}</strong><span>{tr('4 rondes · 20 vragen', '4 rounds · 20 questions')}</span>
              <div className="preview-progress"><i></i></div><strong>✨ {tr('Vrienden & herinneringen', 'Friends & memories')}</strong><span>{tr('Samen samengesteld', 'Co-created together')}</span></div>
          </div>
        </div>
      </section>
      <section className="home-final"><h2>{tr('Klaar om de avond te laten schitteren?', 'Ready to make tonight shine?')}</h2>
        <a className="button primary" href="/?join=1">{tr('Meedoen met een quiz', 'Join a quiz')}</a>
      </section>
    </div>
  </Shell>;
}

function ScreenSetup() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const room = String(form.get('room')).trim().toUpperCase();
    setBusy(true);
    setError('');
    try {
      const { token } = await pairScreen(room, String(form.get('pairing')).trim().toUpperCase());
      sessionStorage.setItem(tokenKey('screen', room), token);
      location.assign(`/?screen=${encodeURIComponent(room)}`);
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }
  return <Shell>
    <section className="panel intro">
      <h1>{tr('Tv-scherm koppelen', 'Pair TV screen')}</h1>
      <p className="lead">{tr('Vraag de quizmaster om de kamercode en een tijdelijke tv-code.', 'Ask the quizmaster for the room code and a temporary TV code.')}</p>
      <form className="grid gap-4 mt-4" onSubmit={submit}>
        <label>{tr('Kamercode', 'Room code')}<input className="room-input" name="room" autoCapitalize="characters" autoComplete="off" spellCheck={false} minLength={6} maxLength={6} required /></label>
        <label>{tr('Tv-code', 'TV code')}<input className="room-input" name="pairing" autoCapitalize="characters" autoComplete="off" spellCheck={false} minLength={8} maxLength={8} required /></label>
        <button className="button primary" disabled={busy}>{tr('Koppel scherm', 'Pair screen')}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  </Shell>;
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
  const [joinedRoom, setJoinedRoom] = useState('');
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
        const playerKey = tokenKey('player', room);
        const savedToken = localStorage.getItem(playerKey);
        if (savedToken) {
          try {
            await readRoom(room, savedToken);
            setJoinedRoom(room);
            return;
          } catch (reason) {
            if (!(reason instanceof ApiError) || ![401, 403, 404].includes(reason.status)) throw reason;
            localStorage.removeItem(playerKey);
            setError(tr(
              'Je opgeslagen deelname is niet meer geldig. Controleer je naam en probeer opnieuw mee te doen.',
              'Your saved player session is no longer valid. Check your name and try joining again.',
            ));
            setBusy(false);
            return;
          }
        }
        const player = await joinRoom(room, String(form.get('name')), String(form.get('avatar')));
        localStorage.setItem(playerKey, player.token);
        setJoinedRoom(room);
      }
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  if (joinedRoom) return <Room role="player" code={joinedRoom} />;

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
      {!host && <div><a className="text-link" href="/?tv=1">{tr('Dit is een tv-scherm', 'This is a TV screen')}</a></div>}
    </section>
  </Shell>;
}

function Room({ role, code }: { role: Role; code: string }) {
  const screen = role === 'screen';
  const host = role === 'host';
  const [token, setToken] = useState(() => screen
    ? location.hash.slice(1) || sessionStorage.getItem(tokenKey(role, code)) || ''
    : localStorage.getItem(tokenKey(role, code)) || '');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [pairing, setPairing] = useState<{ pairingCode: string; expiresUtc: string } | null>(null);
  const [hostName, setHostName] = useState('');
  const [rejoining, setRejoining] = useState(false);
  const { snapshot, error, errorStatus, live, refresh } = useGame(code, token);
  const reload = useCallback(() => { void refresh.current(); }, [refresh]);
  const remaining = useCountdown(snapshot, reload);
  const game = snapshot?.game;
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const sound = useRoomSound(game);
  const wakeLock = useKeepScreenAwake();

  useEffect(() => {
    if (role === 'player' && !game && errorStatus !== null && [401, 403, 404].includes(errorStatus))
      localStorage.removeItem(tokenKey(role, code));
  }, [role, code, errorStatus, game]);

  useEffect(() => {
    if (screen && location.hash && token) {
      sessionStorage.setItem(tokenKey(role, code), token);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, [screen, role, code, token]);

  useEffect(() => {
    if (!screen) return;
    const changed = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [screen]);

  if (role === 'player' && rejoining) return <StartForm mode="player" code={code} />;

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
    {error && <p className="error" role="alert">{role === 'player' && !game && errorStatus === 401
      ? tr('Je opgeslagen deelname is niet meer geldig. Je kunt opnieuw meedoen als de kamer nog open is.', 'Your saved player session is no longer valid. You can rejoin if the room is still open.')
      : role === 'player' && !game && errorStatus === 403
      ? tr('Je bent uit de kamer verwijderd. Je kunt opnieuw meedoen als de kamer nog open is.', 'You were removed from this room. You can rejoin if it is still open.')
      : role === 'player' && !game && errorStatus === 404
        ? tr('Deze kamer is niet meer beschikbaar. Controleer de kamercode.', 'This room is no longer available. Check the room code.')
        : error}</p>}
    {role === 'player' && !game && errorStatus !== null && [401, 403, 404].includes(errorStatus) &&
      <button className="button" onClick={() => {
        localStorage.removeItem(tokenKey('player', code));
        setToken('');
        setRejoining(true);
      }}>
        {tr('Opnieuw deelnemen', 'Rejoin this game')}
      </button>}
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
              : <Round key={game.questionNumber} game={game} role={role} remaining={remaining} busy={busy || Boolean(error)}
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
        <button className="button" disabled={busy} onClick={() => void act(async () => {
          setPairing(null);
          setPairing(await createPairingCode(code, token));
        })}>{tr('Tv-code maken', 'Create TV code')}</button>
        {game.prepared && <a className="button" href="/?host=dashboard">{tr('Bibliotheek', 'Library')}</a>}
        {game.prepared && !actions.includes('finish') && game.phase !== 'GameFinished' && game.phase !== 'Highlights' &&
          <button className="button" disabled={busy} onClick={() => {
            if (window.confirm(tr('Dit spel vroegtijdig beëindigen?', 'End this game early?'))) void act(() => controlRoom(code, token, 'finish'));
          }}>{tr('Stop spel', 'Stop game')}</button>}
      </div>}
      {host && pairing && <div className="notice mt-4" role="status">
        <p>{tr('Open op de tv', 'On the TV, open')} <a className="underline" href="/?tv=1" target="_blank" rel="noreferrer">{location.origin}/?tv=1</a>.</p>
        <p>{tr('Kamercode', 'Room code')}: <strong>{code}</strong> · {tr('Eenmalige tv-code', 'One-time TV code')}: <strong>{pairing.pairingCode}</strong></p>
        <p>{tr('Geldig tot', 'Expires at')} {new Date(pairing.expiresUtc).toLocaleTimeString()}.</p>
        <button className="button mt-2" onClick={() => setPairing(null)}>{tr('Code verbergen', 'Hide code')}</button>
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
      <div className="actions">
        {!host && !screen && <button className="button" type="button" aria-pressed={wakeLock.enabled}
          onClick={() => void wakeLock.toggle()}>
          {wakeLock.enabled
            ? wakeLock.active ? tr('Scherm actief', 'Screen awake') : tr('Scherm actief houden', 'Keep screen awake')
            : tr('Houd scherm actief', 'Keep screen awake')}
        </button>}
        {screen && document.fullscreenEnabled && <button className="button" onClick={() => {
          setActionError('');
          void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
            .catch(reason => setActionError(errorMessage(reason)));
        }}>{fullscreen ? tr('Volledig scherm verlaten', 'Exit fullscreen') : tr('Volledig scherm', 'Fullscreen')}</button>}
        {typeof AudioContext !== 'undefined' && <button className="button" aria-pressed={sound.enabled}
          onClick={() => {
            setActionError('');
            void sound.toggle().catch(reason => setActionError(errorMessage(reason)));
          }}>{tr('Geluidseffecten', 'Sound effects')}</button>}
      </div>
      {!host && !screen && wakeLock.enabled && <p className="notice" role="status">
          {tr('Het scherm blijft actief zolang deze pagina zichtbaar is. Tik na terugkeer opnieuw als je telefoon dit niet automatisch hervat.',
            'The screen stays awake while this page is visible. Tap again after returning if your phone does not resume it automatically.')}
      </p>}
      {!host && !screen && wakeLock.error && <p className="error" role="alert">{wakeLock.error}</p>}
    </>}
  </Shell>;
}

type ScreenWakeLock = {
  release(): Promise<void>;
  addEventListener(type: 'release', listener: (event: Event) => void): void;
};

type ScreenWakeLockApi = { request(type: 'screen'): Promise<ScreenWakeLock> };

function useKeepScreenAwake() {
  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const sentinel = useRef<ScreenWakeLock | null>(null);
  const enabledRef = useRef(false);
  const acquiring = useRef(false);
  const api = (navigator as Navigator & { wakeLock?: ScreenWakeLockApi }).wakeLock;

  const acquire = useCallback(async () => {
    if (!enabledRef.current || document.visibilityState !== 'visible' || sentinel.current || acquiring.current) return;
    if (!api) {
      setError(tr('Deze browser kan het scherm niet actief houden. Pas zo nodig de scherminstellingen aan.', 'This browser cannot keep the screen awake. Adjust your display settings if needed.'));
      enabledRef.current = false;
      setEnabled(false);
      return;
    }
    acquiring.current = true;
    try {
      const next = await api.request('screen');
      if (!enabledRef.current || document.visibilityState !== 'visible') {
          await next.release();
          return;
      }
      sentinel.current = next;
      setActive(true);
      setError('');
      next.addEventListener('release', () => {
          if (sentinel.current === next) {
            sentinel.current = null;
            setActive(false);
          }
      });
    } catch {
      setError(tr('Het scherm kan niet actief worden gehouden. Tik om het opnieuw te proberen.', 'Could not keep the screen awake. Tap to try again.'));
      enabledRef.current = false;
      setEnabled(false);
    } finally {
      acquiring.current = false;
      if (enabledRef.current && document.visibilityState === 'visible' && !sentinel.current)
          void acquire();
    }
  }, [api]);

  useEffect(() => {
    if (!enabled) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [enabled, acquire]);

  useEffect(() => () => {
    enabledRef.current = false;
    const current = sentinel.current;
    sentinel.current = null;
    if (current) void current.release();
  }, []);

  return {
    enabled,
    active,
    error,
    async toggle() {
      if (enabledRef.current) {
          enabledRef.current = false;
          setEnabled(false);
          setActive(false);
          const current = sentinel.current;
          sentinel.current = null;
          if (current) await current.release();
          return;
      }
      enabledRef.current = true;
      setEnabled(true);
      setError('');
      await acquire();
    },
  };
}

function useRoomSound(game: Game | undefined) {
  const context = useRef<AudioContext | null>(null);
  const previous = useRef('');
  const [enabled, setEnabled] = useState(false);
  const phase = game?.phase;
  const number = game?.questionNumber;
  useEffect(() => {
    const key = `${number}:${phase}`;
    if (previous.current === key) return;
    previous.current = key;
    const audio = context.current;
    if (!enabled || audio?.state !== 'running' || (phase !== 'ResultsRevealed' && phase !== 'QuestionActive')) return;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const time = audio.currentTime;
    tone.frequency.value = phase === 'QuestionActive' ? 440 : 660;
    volume.gain.setValueAtTime(0.06, time);
    volume.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    tone.connect(volume).connect(audio.destination);
    tone.start(time);
    tone.stop(time + 0.18);
  }, [enabled, number, phase]);
  useEffect(() => () => { if (context.current) void context.current.close(); }, []);
  return {
    enabled,
    async toggle() {
      if (enabled) {
        setEnabled(false);
      } else {
        const audio = context.current ??= new AudioContext();
        await audio.resume();
        setEnabled(true);
      }
    },
  };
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
    {game.media && <PromptMedia key={game.media.url} media={game.media} />}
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
  game: Game; role: Role; remaining: number | null; busy: boolean; onVote: (choice: string | string[]) => void;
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
    {game.media && <PromptMedia key={game.media.url} media={game.media} />}
    <div className="chips" aria-label={tr('Puntentelling', 'Scoring')}>
      <span>{game.questionMode === 'ranking' ? tr('Alleen de exacte volgorde scoort', 'Only the exact order scores')
        : game.questionMode === 'trivia' ? tr('Goed antwoord scoort', 'Correct answer scores') : tr('Meeste stemmen wint', 'Most votes wins')}</span>
      {game.speedBonus && <span>{tr('Bonus voor een juist antwoord in de eerste helft', 'Bonus for a correct answer in the first half')}</span>}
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
    {player && game.hasRanked && <p className="notice" role="status">{tr('Je volgorde is ingestuurd.', 'Your order was submitted.')}</p>}
    {player && !game.mayVote && answersOpen && <p className="notice">{tr('Je kunt vanaf de volgende vraag stemmen.', 'You can vote starting with the next question.')}</p>}
    {game.questionMode === 'ranking' && !game.result && (player && game.mayVote && !game.hasRanked
      ? <Ranking answers={game.answers} busy={busy || !answersOpen} onSubmit={onVote} />
      : role === 'screen' && <ul className="chips">{game.answers.map(answer => <li key={answer.id}>{answer.name}</li>)}</ul>)}
    {game.questionMode !== 'ranking' && player && game.mayVote && !chosen && answersOpen && <div className="answer-grid">
      {game.answers.map(answer => <button key={answer.id} className="answer"
        disabled={busy} onClick={() => onVote(answer.id)}>{answer.name}</button>)}
    </div>}
    {game.result && <Results game={game} result={game.result} />}
  </section>;
}

function PromptMedia({ media }: { media: QuestionMedia }) {
  const [failed, setFailed] = useState(false);
  return <figure className="question-media">
    {failed ? <p className="notice">{tr('De media konden niet worden geladen.', 'The media could not be loaded.')}</p>
      : media.kind === 'image' ? <img src={media.url} alt={media.description} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <audio src={media.url} controls preload="none" aria-label={media.description} onError={() => setFailed(true)} />}
    {media.kind === 'audio' && <figcaption className="muted mt-2">{media.description}</figcaption>}
    {failed && media.kind === 'image' && <figcaption className="muted mt-2">{media.description}</figcaption>}
  </figure>;
}

function Ranking({ answers, busy, onSubmit }: { answers: Game['answers']; busy: boolean; onSubmit: (ids: string[]) => void }) {
  const [ordered, setOrdered] = useState(answers);
  function move(index: number, offset: number) {
    const updated = [...ordered];
    [updated[index], updated[index + offset]] = [updated[index + offset], updated[index]];
    setOrdered(updated);
  }
  return <form className="mt-4" onSubmit={event => {
    event.preventDefault();
    onSubmit(ordered.map(answer => answer.id));
  }}>
    <p className="muted">{tr('Gebruik de pijlen om de antwoorden te verplaatsen.', 'Use the arrows to move the answers.')}</p>
    <ol className="ranking-list mt-3">{ordered.map((answer, index) => <li key={answer.id}>
      <span>{index + 1}. {answer.name}</span>
      <button type="button" className="button" disabled={busy || index === 0} onClick={() => move(index, -1)}
        aria-label={tr(`Verplaats ${answer.name} omhoog`, `Move ${answer.name} up`)}>↑</button>
      <button type="button" className="button" disabled={busy || index === ordered.length - 1} onClick={() => move(index, 1)}
        aria-label={tr(`Verplaats ${answer.name} omlaag`, `Move ${answer.name} down`)}>↓</button>
    </li>)}</ol>
    <button className="button primary mt-4" disabled={busy || ordered.length === 0}>{tr('Volgorde insturen', 'Submit order')}</button>
  </form>;
}

function Results({ game, result }: { game: Game; result: NonNullable<Game['result']> }) {
  const winners = result.distribution.filter(entry => entry.winner);
  const mine = result.leaderboard.find(entry => entry.playerId === game.myPlayerId);
  return <div className="results">
    <div>
      <h2>{tr('De uitslag', 'Results')}</h2>
      {result.correctOrder ? <>
        <h3 className="mt-3 font-bold">{tr('Juiste volgorde', 'Correct order')}</h3>
        <ol className="list-decimal pl-6">{result.correctOrder.map(answer => <li key={answer}>{answer}</li>)}</ol>
        <p className="notice">{tr(`${result.correctCount} van ${game.voteCount} juist`, `${result.correctCount} of ${game.voteCount} correct`)}</p>
      </> : <>
        <p className="notice">{winners.length > 0 ? `${game.questionMode === 'trivia' ? tr('Juist antwoord', 'Correct answer') : tr('Winnaar', 'Winner')}: ${winners.map(entry => entry.name).join(' & ')}` : tr('Geen stemmen, geen winnaar.', 'No votes, no winner.')}</p>
        {result.unanimous && <p className="mt-2">{tr('Iedereen koos hetzelfde. Bonus!', 'Everyone picked the same answer. Bonus!')}</p>}
        {result.speedBonusCount > 0 && <p className="mt-2">{tr(`Snelheidsbonus toegekend: ${result.speedBonusCount}`, `Speed bonuses awarded: ${result.speedBonusCount}`)}</p>}
        <ul className="chart" aria-label={tr('Stemverdeling', 'Vote distribution')}>
          {result.distribution.map(entry => <li key={entry.playerId}>
            <div className="flex justify-between gap-3"><span>{entry.name}</span><strong>{entry.votes}</strong></div>
            <div className="bar" aria-hidden="true">
              <div className={entry.winner ? 'winning' : ''} style={{ width: `${game.voteCount ? entry.votes / game.voteCount * 100 : 0}%` }} />
            </div>
          </li>)}
        </ul>
      </>}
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
