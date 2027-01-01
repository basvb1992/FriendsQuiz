import { QRCodeSVG } from 'qrcode.react';
import { type CSSProperties, type FormEvent, type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { BorrelRules } from './BorrelRules';
import { createPortal } from 'react-dom';
import { ApiError, chooseTeam, connectionLostMessage, controlRoom, createPairingCode, createRoom, enterHostRoom, errorMessage, hostApi, joinRoom, playMiniGame, readRoom, setPlayerReady, suggestInRoom, typeAnswerInRoom, voteInRoom, type Control, type Game, type QuestionMedia, type Role, type Standing } from './api';
import { MusicFragment } from './MusicFragment';
import { useCountdown, useGame } from './useGame';
import { HostDashboard } from './HostDashboard';
import { AdminConsole } from './AdminConsole';
import { tr } from './language';
import { LanguageSelector } from './LanguageSelector';
import { ThemeSelector } from './ThemeSelector';
import { syncThemeColor } from './themeColor';
import { AnswerChoices, AnswerDisplay, AvatarIcon } from './AnswerChoices';
import { RevealStage, prefersReducedMotion } from './RevealStage';
import { TvApproval, TvCheck, TvSetup } from './TvSetup';
import { EveningOverview, FinaleCard, TeamScores, highlightExplanation, highlightLabel } from './EveningOverview';
import { AnswerHistory } from './AnswerHistory';
import { AnswerReview, AnswerSummary } from './AnswerReview';
import { ProfilePhoto } from './ProfilePhoto';
import { Promotion } from './promotion';
import { ContactLink } from './ContactLink';
import { AccountConfirmation } from './AccountConfirmation';
import { AccountSetup } from './AccountSetup';
import { ContactSignup } from './ContactSignup';
import { PilotFeedback } from './PilotFeedback';
import { FinaleReferral } from './FinaleReferral';
import { MiniGameRound } from './MiniGameRound';
import { DuckEasterEgg } from './DuckEasterEgg';
import { BonusFinalePanel } from './BonusFinale';
import { ConversationControls, ConversationStage, HostBackstage, PlayerWarmup } from './Facilitation';
import { LobbyMusicPlayer, LobbyMusicSettings } from './LobbyMusic';
import { ReactionBar, ReactionDisplay, isReactionPhase } from './Reactions';
import { ScoreboardPage } from './ScoreboardPage';
import { Wordmark } from './Mark';
import { CutOut, EmptyArt } from './BrandArt';
import { HostInvite } from './HostInvite';
import { Mate, MateSprite, mateNames, playerFills } from './Mates';
import { MenuSheet } from './MenuSheet';
import { CastButton } from './cast/CastButton';
import { PairingNotice, StartGuideSlot } from './StartGuide';
import { Faces, LonePickCallout, MyNight, Podium, Scoreboard, VersusGroup, podiumShown, tvColumns, voterFaces } from './Moments';
import { HerdForm, HerdVerdict } from './HerdAnswer';
import { useRoomSound, useRoomTransitions } from './useRoomEffects';
import { useFitStage } from './tvFit';
import { onCastReceiver, pressTvMedia } from './cast/tvMedia';
import { LegalLinks } from './LegalLinks';
import { confirmDialog } from './confirm';

const paths = (code: string) => new URL(`/?room=${encodeURIComponent(code)}`, location.origin).href;
const MiniGameLab = lazy(() => import('./MiniGameLab').then(module => ({ default: module.MiniGameLab })));
const MiniGamePractice = lazy(() => import('./MiniGamePractice').then(module => ({ default: module.MiniGamePractice })));
const DemoRound = lazy(() => import('./DemoRound').then(module => ({ default: module.DemoRound })));
const lazyPage = (page: ReactNode) => <Shell participant><Suspense fallback={<p role="status" className="muted">{tr('Laden…', 'Loading…', 'Cargando…')}</p>}>{page}</Suspense></Shell>;
const tokenKey = (role: Role, code: string) => `friendsquiz:${role}:${code}`;
const awakeKey = 'roundmates:awake';
// The room view does not send back what this player submitted, so the phone remembers it for the echo.
const sentKey = (game: Game) => `roundmates:sent:${game.code}:${game.roundNumber}:${game.questionNumber}`;
function sentOrder(game: Game) {
  try {
    const ids: unknown = JSON.parse(sessionStorage.getItem(sentKey(game)) ?? '[]');
    return Array.isArray(ids) ? ids.flatMap(id => game.answers.filter(answer => answer.id === id)) : [];
  } catch {
    return [];
  }
}
export { Shell, Round, Results, Intro, FinalStandings, Lobby, Recap, OpenAnswers };

export function App() {
  const route = new URLSearchParams(location.search);
  const screen = route.get('screen')?.toUpperCase();
  const scoreboard = route.get('scoreboard')?.toUpperCase();
  const host = route.get('host');
  const room = route.get('room')?.toUpperCase();
  const contact = route.get('contact');
  if (route.get('account') === 'confirm') return <Shell><AccountConfirmation /></Shell>;
  if (route.get('account') === 'setup') return <Shell><AccountSetup /></Shell>;
  if (scoreboard) return <ScoreboardPage code={scoreboard} />;
  if (screen) return <Room role="screen" code={screen} />;
  if (location.pathname.replace(/\/+$/, '') === '/tv') return <Shell><TvSetup /></Shell>;
  if (route.get('tv') === '1') return <Shell><TvSetup /></Shell>;
  if (route.get('tv') === 'check') return <Shell screen><TvCheck /></Shell>;
  if (route.get('tv') === 'approve' && room) return <Shell><TvApproval room={room} /></Shell>;
  if (host === 'dashboard') return <Shell><HostDashboard /></Shell>;
  if (host === 'admin') return <Shell><AdminConsole /></Shell>;
  if (host === 'minigames') return lazyPage(<MiniGameLab />);
  if (route.has('minigame')) return lazyPage(<MiniGamePractice />);
  if (route.get('demo') === '1') return lazyPage(<DemoRound />);
  if (host === 'new') return <StartForm mode="host" />;
  if (host) return <Room role="host" code={host.toUpperCase()} />;
  if (contact === 'confirm' || contact === 'unsubscribe' || contact === 'delete') {
    return <Shell participant><ContactLink action={contact} token={route.get('token') ?? ''} /></Shell>;
  }
  if (room && localStorage.getItem(tokenKey('player', room))) return <Room role="player" code={room} />;
  if (route.get('join') === '1' || room) return <StartForm mode="player" code={room} />;
  if (!pagePaths.test(location.pathname)) return <Shell participant><NotFound /></Shell>;
  // Campaign parameters (utm_*, fbclid, ref, …) must not turn the public page into the player form.
  return <Promotion />;
}

// Any other path is answered with a 404 by the server (StaticEntries.cs).
const pagePaths = /^(\/(index\.html|tv|en|es|vriendenavond|en\/game-night|es\/noche-de-amigos|ontdek|borrel|privacy|voorwaarden|contact))?\/*$/i;

function NotFound() {
  return <div className="empty-art-row room-gone">
    <EmptyArt id="error-404" />
    <div>
      <h1 className="text-2xl font-bold">{tr('Deze pagina bestaat niet.', 'This page does not exist.', 'Esta página no existe.')}</h1>
      <a className="button" href="/?join=1">{tr('Meedoen aan een quiz', 'Join a quiz', 'Unirse a un quiz')}</a>
      <a href="/">{tr('Naar de startpagina', 'Go to the home page', 'Ir a la página de inicio')}</a>
    </div>
  </div>;
}

function Shell({ children, screen = false, bare = false, compact = false, participant = false, legal = true, theme = 'party', stage, bar, onMenu }: {
  children: ReactNode; screen?: boolean; bare?: boolean; compact?: boolean; participant?: boolean; legal?: boolean; theme?: Game['theme']; stage?: 'light'; bar?: ReactNode; onMenu?: () => void;
}) {
  useEffect(() => {
    syncThemeColor();
    const scheme = matchMedia('(prefers-color-scheme: dark)');
    scheme.addEventListener('change', syncThemeColor);
    return () => scheme.removeEventListener('change', syncThemeColor);
  }, [theme, stage, screen, participant]);
  return <main className={screen ? 'shell screen' : 'shell'} data-theme={theme} data-stage={stage} data-participant={participant ? '' : undefined} data-compact={compact ? '' : undefined}>
    <MateSprite />
    {!bare && <a className="skip-link" href="#game-content" onClick={event => { event.preventDefault(); document.getElementById('game-content')?.focus(); }}>
      {tr('Naar hoofdinhoud', 'Skip to main content', 'Saltar al contenido principal')}</a>}
    {!bare && <header className="brand">
      <a className="brand-link" href="/" aria-label={tr('Roundmates startpagina', 'Roundmates home', "Inicio de Roundmates")}><Wordmark /></a>
      <div className="brand-end">
        {bar}
        {onMenu ? <button type="button" className="icon-button" aria-label={tr('Menu', 'Menu', 'Menú')} onClick={onMenu}><span aria-hidden="true">⋯</span></button>
          : !compact && !screen && <a className="brand-guide" href="/#deelnemers" aria-label={tr('Uitleg voor deelnemers', 'Player guide', "Guía para participantes")}>{tr('Uitleg', 'Guide', "Guía")}</a>}
      </div>
    </header>}
    {!bare && !onMenu && <LanguageSelector />}
    {!bare && <div id="game-content" tabIndex={-1} />}
    {children}
    {legal && !bare && !screen && <LegalLinks />}
  </main>;
}

function randomMate() {
  return `mate-${String(1 + Math.floor(Math.random() * mateNames.length)).padStart(2, '0')}`;
}

function StartForm({ mode, code }: { mode: 'host' | 'player'; code?: string }) {
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [mate, setMate] = useState(randomMate);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<'code' | 'name' | null>(null);
  const invalidSeen = useRef(false);
  const [joinedRoom, setJoinedRoom] = useState('');
  const host = mode === 'host';
  const codeReady = /^[A-Za-z0-9]{6}$/.test(code ?? '');
  const [extrasOpen, setExtrasOpen] = useState(false);
  useEffect(() => { if (photo || photoBusy) setExtrasOpen(true); }, [photo, photoBusy]);

  function enterPlayerRoom(room: string) {
    history.replaceState(null, '', paths(room));
    setJoinedRoom(room);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError('');
    setErrorField(null);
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
            enterPlayerRoom(room);
            return;
          } catch (reason) {
            if (!(reason instanceof ApiError) || ![401, 403, 404].includes(reason.status)) throw reason;
            localStorage.removeItem(playerKey);
            setError(tr(
              'Je opgeslagen deelname is niet meer geldig. Controleer je naam en probeer opnieuw mee te doen.',
              'Your saved player session is no longer valid. Check your name and try joining again.', "Tu sesión de participante guardada ya no es válida. Comprueba tu nombre y vuelve a intentar entrar.",
            ));
            setBusy(false);
            return;
          }
        }
        const player = await joinRoom(room, String(form.get('name')), photo || String(form.get('avatar')));
        localStorage.setItem(playerKey, player.token);
        sessionStorage.setItem(awakeKey, '1');
        enterPlayerRoom(room);
      }
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
      if (!host && reason instanceof ApiError && (reason.status === 404 || reason.status === 409)) {
        const field = reason.status === 404 ? 'code' : 'name';
        setErrorField(field);
        queueMicrotask(() => formElement.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus());
      }
    }
  }

  // The browser's own bubble is in the browser's language; show the message in the page language instead and move focus to the first field to fix.
  function invalidInput(event: FormEvent<HTMLFormElement>) {
    if (host) return;
    const input = event.target as HTMLInputElement;
    if (input.name !== 'code' && input.name !== 'name') return;
    event.preventDefault();
    if (invalidSeen.current) return;
    invalidSeen.current = true;
    queueMicrotask(() => { invalidSeen.current = false; });
    setErrorField(input.name);
    setError(input.name === 'code'
      ? tr('Vul de kamercode van 6 tekens in.', 'Enter the 6-character room code.', 'Introduce el código de sala de 6 caracteres.')
      : tr('Vul je naam in.', 'Enter your name.', 'Introduce tu nombre.'));
    input.focus();
  }

  if (joinedRoom) return <Room role="player" code={joinedRoom} />;

  const heading = <>
    <p className="eyebrow">{host ? tr('Quizmaster', 'Quizmaster', 'Anfitrión') : tr('Aan tafel', 'Take a seat', "Siéntate a la mesa")}</p>
    <h1>{host ? tr('Maak een kamer', 'Create a room', "Crea una sala") : tr('Schuif aan.', 'Pull up a chair.', "Acércate a la mesa.")}</h1>
  </>;

  return <Shell participant={!host}>
    <section className={host ? 'panel intro' : 'panel intro join-page'}>
      {host ? heading : <div className="join-head">
        <div>{heading}</div>
        <CutOut id="join-welcome" decorative sizes="(min-width: 40rem) 7.5rem, 5.5rem" className="join-welcome" />
      </div>}
      <p className="lead">{host
        ? tr('Bedenk een vraag en nodig je vrienden uit.', 'Write a question and invite your friends.', "Escribe una pregunta e invita a tus amigos.")
        : tr('Beantwoord elke vraag op je telefoon. De quizmaster legt de regels per vraag uit.', 'Answer every question on your phone. The quizmaster explains the rules for each one.', 'Responde cada pregunta en tu teléfono. El anfitrión explica las reglas de cada una.')}</p>
      <form id="start-form" className="grid gap-4 mt-6" onSubmit={submit} onInvalidCapture={invalidInput}>
        {host ? <>
          <label>{tr('Quizmastersleutel', 'Quizmaster key', "Clave de anfitrión")}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
          <label>{tr('Vraag', 'Question', "Pregunta")}<input name="question" placeholder={tr('Wie komt altijd te laat?', 'Who is always late?', "¿Quién llega siempre tarde?")} maxLength={160} required /></label>
          <label>{tr('Tijd in seconden', 'Time in seconds', "Tiempo en segundos")}<input name="seconds" type="number" defaultValue={30} min={5} max={180} required /></label>
          <label className="check"><input name="double" type="checkbox" /> {tr('Dubbele punten', 'Double points', "Puntos dobles")}</label>
          <label className="check"><input name="unanimous" type="checkbox" /> {tr('Bonus bij unanimiteit', 'Unanimity bonus', "Bonificación por unanimidad")}</label>
        </> : <>
          <label>{tr('Kamercode', 'Room code', "Código de sala")}<input name="code" className="room-input" defaultValue={code} minLength={6} maxLength={6}
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="next" autoFocus={!codeReady} required
            aria-invalid={errorField === 'code' || undefined} aria-describedby={errorField === 'code' ? 'join-error' : undefined} /></label>
          <label>{tr('Je naam', 'Your name', "Tu nombre")}<input name="name" autoComplete="nickname" autoCapitalize="words" autoCorrect="off" enterKeyHint="go"
            maxLength={24} autoFocus={codeReady} required
            aria-invalid={errorField === 'name' || undefined} aria-describedby={errorField === 'name' ? 'join-error' : undefined} /></label>
          <ThemeSelector />
          <details className="join-extras" open={extrasOpen} onToggle={event => setExtrasOpen(event.currentTarget.open)}>
          <summary>{tr('Pas je avatar aan (optioneel)', 'Customise your avatar (optional)', "Personaliza tu avatar (opcional)")}</summary>
          <fieldset className="mates">
            <legend>{tr('Kies je gezicht', 'Pick your face', "Elige tu avatar")}</legend>
            <div className="mates-grid">{mateNames.map((name, index) => {
              const id = `mate-${String(index + 1).padStart(2, '0')}`;
              return <label key={id} className="mate-choice">
                <input className="sr-only" type="radio" name="avatar" value={id} checked={mate === id} disabled={Boolean(photo)}
                  onChange={() => setMate(id)} />
                <Mate id={id} fill={playerFills[index % playerFills.length]} size="100%" />
                <span className="sr-only">{name}</span>
              </label>;
            })}</div>
          </fieldset>
          <ProfilePhoto photo={photo} update={setPhoto} processing={setPhotoBusy} />
          </details>
          <p className="join-note">{tr('Bij een borrelquiz (18+) is alcohol nooit verplicht en zijn er geen drinkstraffen. Je mag vragen laten verlopen of stoppen.',
            'In a social quiz (18+), alcohol is never required and there are no drinking penalties. You may let questions expire or stop.', "En un concurso social (18+), el alcohol nunca es obligatorio y no hay castigos por beber. Puedes dejar pasar las preguntas o parar.")}</p>
          <p className="join-note">{tr('Jullie zien elkaars naam en score. Kies gerust een bijnaam. Stemmen zijn zichtbaar voor de groep of blijven anoniem; de quizmaster kiest.',
            'Everyone sees names and scores, so a nickname is fine. Votes are either visible to the group or stay anonymous; the quizmaster decides.', "Todos ven los nombres y las puntuaciones, así que puedes usar un apodo. El anfitrión decide si los votos son visibles para el grupo o anónimos.")}</p>
          <details>
            <summary>{tr('Wat gebeurt er met mijn gegevens?', 'What happens to my data?', "¿Qué pasa con mis datos?")}</summary>
            <p className="muted mt-2">{tr(
              'Je naam en score zijn zichtbaar in de kamer. Kies gerust een bijnaam. De quizmaster bepaalt of stemmen na de uitslag zichtbaar zijn.',
              'Your name and score are visible in the room. You can use a nickname. The quizmaster decides whether votes are visible after the reveal.', "Tu nombre y tu puntuación son visibles en la sala. Puedes usar un apodo. El anfitrión decide si se muestran los votos después de revelar los resultados.",
            )}</p>
            <p className="muted mt-2">{tr(
              'Een foto is optioneel: gebruik je eigen foto of een foto waarvoor je toestemming hebt. Hij wordt klein en vierkant gemaakt, zonder originele fotometadata, is zichtbaar voor iedereen in de kamer en wordt met de sessie verwijderd.',
              'A photo is optional: use your own photo or one you have permission to use. It is made small and square, without original photo metadata, is visible to everyone in the room and is deleted with the session.', "La foto es opcional: usa una foto propia o una que tengas permiso para usar. Se reduce a un cuadrado pequeño sin los metadatos originales, es visible para todos en la sala y se elimina con la sesión.",
            )}</p>
            <p className="muted mt-2">{tr(
              'De quizmaster kan de sessie verwijderen. Afgeronde sessies worden vanaf 90 dagen automatisch opgeruimd; onafgeronde sessies na zeven dagen zonder activiteit.',
              'The quizmaster can delete the session. Finished sessions are cleaned up automatically from 90 days; unfinished sessions after seven days without activity.', "El anfitrión puede eliminar la sesión. Las sesiones terminadas se limpian automáticamente a partir de los 90 días; las que no han terminado, tras siete días sin actividad.",
            )}</p>
            <p className="muted mt-2">{tr(
              'Je e-mailadres geef je alleen aan het einde van een quiz op, als je dat zelf wilt. Het staat los van je naam, de kamer en de quizmaster; die zien het nooit.',
              'You can leave an email address at the end of a quiz, only if you want to. It is kept apart from your name and the room, and the quizmaster never sees it.', "Puedes dejar tu correo al final de la partida, solo si quieres. Se guarda aparte de tu nombre y de la sala, y el anfitrión nunca lo ve.",
            )}</p>
          </details>
        </>}
      </form>
      <div className="join-actions">
        {error && <p id="join-error" className="error" role="alert">{error}</p>}
        <button className="button primary" form="start-form" disabled={busy || photoBusy}>{host ? tr('Kamer aanmaken', 'Create room', "Crear sala") : tr('Meedoen', 'Join', "Entrar")}</button>
      </div>
      <a className="text-link" href="/?host=dashboard">{host
        ? tr('Meerdere vragen voorbereiden', 'Prepare multiple questions', "Preparar varias preguntas") : tr('Ik ben de quizmaster', 'I’m the quizmaster', "Soy el anfitrión")}</a>
      {!host && <div><a className="text-link" href="/?tv=1">{tr('Dit is een tv-scherm', 'This is a TV screen', "Esta es una pantalla de TV")}</a></div>}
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
  const [settling, setSettling] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [pairing, setPairing] = useState<{ pairingCode: string; expiresUtc: string } | null>(null);
  const [sharedBoard, setSharedBoard] = useState<{ href: string; expiresUtc: string | null } | null>(null);
  const [hostName, setHostName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [rejoining, setRejoining] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [primarySlot, setPrimarySlot] = useState<HTMLElement | null>(null);
  const [lightStage, setLightStage] = useState(() => new URLSearchParams(location.search).get('stage') === 'light');
  const [fragmentEnabled, setFragmentEnabled] = useState(false);
  const { snapshot, error, errorStatus, live, refresh, reaction } = useGame(code, token, screen);
  const reload = useCallback(() => { void refresh.current(); }, [refresh]);
  const remaining = useCountdown(snapshot, reload);
  const game = snapshot?.game;
  const gameEnded = game?.phase === 'GameFinished' || game?.phase === 'Highlights';
  const [offline, setOffline] = useState(false);
  const haveGame = game !== undefined;
  // A short grace period keeps the hint away while the connection is still being set up.
  useEffect(() => {
    if (live || !haveGame) { setOffline(false); return; }
    const timer = window.setTimeout(() => setOffline(true), 2500);
    return () => window.clearTimeout(timer);
  }, [live, haveGame]);
  // The browser knows the phone is offline long before the live connection times out.
  const [browserOffline, setBrowserOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    if (role !== 'player') return;
    const changed = () => {
      setBrowserOffline(!navigator.onLine);
      if (navigator.onLine) void refresh.current();
    };
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    changed();
    return () => {
      window.removeEventListener('online', changed);
      window.removeEventListener('offline', changed);
    };
  }, [role, refresh]);
  const connected = live && !(role === 'player' && browserOffline);
  // Back (gesture or button) first warns a player who is still in a running game; a second back within four seconds leaves.
  const guardBack = role === 'player' && haveGame && !gameEnded;
  const [leaveHint, setLeaveHint] = useState(false);
  useEffect(() => {
    if (!guardBack) return;
    let timer: number | undefined;
    const arm = () => { if (!history.state?.roundmatesBack) history.pushState({ roundmatesBack: true }, ''); };
    const tapped = () => {
      window.clearTimeout(timer);
      setLeaveHint(false);
      arm();
    };
    const popped = () => {
      if (history.state?.roundmatesBack) return;
      window.clearTimeout(timer);
      // Back closes an open menu, as people expect from a sheet.
      if (document.querySelector('dialog[open]')) {
        setMenuOpen(false);
        arm();
        return;
      }
      setLeaveHint(true);
      timer = window.setTimeout(() => { setLeaveHint(false); arm(); }, 4_000);
    };
    // Browsers skip history entries added without a tap, so after a reload the guard waits for the first one.
    if (navigator.userActivation?.hasBeenActive !== false) arm();
    window.addEventListener('click', tapped, true);
    window.addEventListener('popstate', popped);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('click', tapped, true);
      window.removeEventListener('popstate', popped);
      setLeaveHint(false);
    };
  }, [guardBack]);
  useEffect(() => {
    // After the finale one back should leave again.
    if (role === 'player' && gameEnded && history.state?.roundmatesBack) history.back();
  }, [role, gameEnded]);
  const canRename = !gameEnded && game?.phase !== 'ResultsRevealed' && game?.phase !== 'BonusFinale';
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const sound = useRoomSound(game);
  const phaseTarget = useRef<HTMLDivElement>(null);
  const transitions = useRoomTransitions(game, phaseTarget);
  const mainRef = useRef<HTMLDivElement>(null);
  useFitStage(mainRef, phaseTarget, screen);
  const wakeLock = useKeepScreenAwake();
  const autoAwake = useRef(false);
  const soundToggle = sound.toggle;

  useEffect(() => {
    if (role === 'player' && !game && errorStatus !== null && [401, 403, 404].includes(errorStatus))
      localStorage.removeItem(tokenKey(role, code));
  }, [role, code, errorStatus, game]);

  // The "no connection" notice from a failed action would otherwise outlive the outage it describes.
  const outage = useRef(false);
  useEffect(() => {
    if (error) outage.current = true;
    else if (outage.current) {
      outage.current = false;
      setActionError(current => current === connectionLostMessage() ? '' : current);
    }
  }, [error]);

  useEffect(() => {
    if (role !== 'player' || autoAwake.current || sessionStorage.getItem(awakeKey) !== '1') return;
    autoAwake.current = true;
    void wakeLock.toggle();
  }, [role, wakeLock]);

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

  // The TV has no visible controls; a remote keyboard or the browser on the TV drives these keys.
  useEffect(() => {
    if (!screen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'f') {
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);
      } else if (key === 's') {
        void soundToggle();
      } else if (key === 'l') {
        setLightStage(current => !current);
      } else if (['enter', ' ', 'mediaplaypause', 'mediaplay', 'mediapause'].includes(key)
        && !(event.target as Element | null)?.closest?.('a, button, input, select, textarea, summary, audio, video')
        && pressTvMedia()) {
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, soundToggle]);

  if (role === 'player' && rejoining) return <StartForm mode="player" code={code} />;

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setActionError('');
    try {
      await action();
      return true;
    } catch (reason) {
      setActionError(errorMessage(reason));
      return false;
    } finally {
      await refresh.current();
      setBusy(false);
    }
  }

  const screenToken = host ? localStorage.getItem(`friendsquiz:display:${code}`) : null;
  const screenHref = screenToken ? `/?screen=${code}#${screenToken}` : null;
  const issuePairing = async () => {
    setPairing(null);
    setPairing(await createPairingCode(code, token));
  };
  const minigame = game?.questionMode === 'minigame';
  const closeLabel = minigame ? tr('Spel sluiten', 'Close game', "Cerrar juego") : game?.questionMode === 'herd'
    ? tr('Antwoorden sluiten', 'Close answers', "Cerrar respuestas") : tr('Stemmen sluiten', 'Close voting', "Cerrar votación");
  const lastQuestion = game ? game.questionNumber >= game.questionCount : false;
  type Step = { action: Control; label: string };
  const primary: Step | null = !game ? null
    : game.phase === 'Lobby' ? { action: 'start', label: game.prepared ? tr('Start quiz', 'Start quiz', "Empezar concurso") : tr('Start de vraag', 'Start the question', "Empezar pregunta") }
    : game.phase === 'RoundIntroduction' || game.phase === 'QuestionReady'
      ? { action: 'open', label: minigame ? tr('Open minigame', 'Open mini-game', "Abrir minijuego") : tr('Open de vraag', 'Open the question', "Abrir pregunta") }
    : game.phase === 'CollectingAnswers' ? { action: 'review', label: tr('Antwoorden controleren', 'Review answers', "Revisar respuestas") }
    : game.phase === 'QuestionActive' && remaining !== 0
      ? { action: 'close', label: closeLabel }
    : game.phase === 'Paused' ? { action: 'resume', label: game.miniGameBriefing
      ? tr('Start minigame', 'Start mini-game', 'Empezar minijuego')
      : tr('Verder spelen', 'Resume', "Reanudar") }
    : game.phase === 'VotingClosed' ? { action: 'reveal', label: tr('Onthul de uitslag', 'Reveal results', "Revelar resultados") }
    : game.phase === 'ResultsRevealed' && game.prepared ? { action: 'leaderboard', label: tr('Toon scorebord', 'Show leaderboard', "Mostrar clasificación") }
    : game.phase === 'Leaderboard'
      ? lastQuestion ? game.bonusFinale
        ? { action: 'bonusFinale', label: tr('Start bonusfinale', 'Start bonus finale', "Empezar final de bonificación") }
        : { action: 'finish', label: tr('Naar de finale', 'To the finale', "Ir a la final") }
        : { action: 'next', label: tr('Volgende vraag', 'Next question', "Siguiente pregunta") }
    : game.phase === 'BonusFinale' ? { action: 'finish', label: tr('Toon het eindpodium', 'Show final podium', "Mostrar podio final") }
    : game.phase === 'GameFinished' ? { action: 'highlights', label: tr('Toon hoogtepunten', 'Show highlights', "Mostrar momentos destacados") }
    : game.phase === 'Highlights' && (game.highlightIndex ?? 0) + 1 < (game.highlights?.length ?? 0)
      ? { action: 'nextHighlight', label: tr('Volgend hoogtepunt', 'Next highlight', "Siguiente momento destacado") }
    : null;
  const secondary: Step | null = game?.phase === 'Leaderboard' && lastQuestion && game.bonusFinale
    ? { action: 'finish', label: tr('Bonus overslaan', 'Skip bonus', "Omitir bonificación") }
    : game?.phase === 'Paused' && !(game.questionMode === 'open' && game.answers.length === 0) ? { action: 'close', label: closeLabel }
    : game?.phase === 'Highlights' ? { action: 'podium', label: tr('Naar het podium', 'To the podium', "Ir al podio") } : null;
  const canPause = game?.phase === 'QuestionActive' && remaining !== 0;
  const needsPlayers = game !== undefined && (game.phase === 'Lobby' || primary?.action === 'open') && game.players.length < 2;
  const needsBonusScoring = game?.phase === 'BonusFinale' && Boolean(game.bonusFinale?.awards?.some(award => award.points === null));
  // The next step appears under the same thumb. For a moment after a tap the cockpit stays still, so a double tap advances one step, not two.
  const settle = () => {
    setSettling(true);
    window.setTimeout(() => setSettling(false), 400);
  };
  const runStep = async (step: Step) => {
    if (!game) return;
    if (step.action === 'review' && game.suggestionCount < game.eligibleCount &&
      !await confirmDialog(tr('Nog niet iedereen heeft een antwoord ingestuurd. Inzenden nu sluiten?',
        'Not everyone has submitted an answer. Close submissions now?', "Aún faltan respuestas. ¿Cerrar el envío de respuestas ahora?"),
        tr('Inzenden sluiten', 'Close submissions', 'Cerrar envíos'), false)) return;
    if (step.action === 'finish' && game.phase === 'Leaderboard' && game.bonusFinale &&
      !await confirmDialog(tr('De bonusfinale overslaan en het eindpodium tonen?', 'Skip the bonus finale and show the final podium?', "¿Omitir la final de bonificación y mostrar el podio final?"), step.label)) return;
    if (step.action === 'close' && game.phase === 'Paused' && !await confirmDialog(game.miniGameBriefing
      ? tr('Minigame nu sluiten? Niemand krijgt punten.', 'Close the mini-game now? Nobody gets points.', "¿Cerrar el minijuego ahora? Nadie recibe puntos.")
      : game.questionMode === 'herd' ? tr('Antwoorden nu sluiten?', 'Close answers now?', "¿Cerrar las respuestas ahora?")
      : minigame ? tr('Minigame nu sluiten?', 'Close the mini-game now?', "¿Cerrar el minijuego ahora?")
      : tr('Stemmen nu sluiten?', 'Close voting now?', "¿Cerrar la votación ahora?"), step.label)) return;
    settle();
    void act(() => controlRoom(code, token, step.action));
  };
  const closeMenu = () => setMenuOpen(false);
  const allVoted = game?.phase === 'QuestionActive' && game.eligibleCount > 0 && game.voteCount >= game.eligibleCount;
  const inRoom = Boolean(game) && !screen;
  const sheetError = menuOpen && actionError ? <p className="error" role="alert">{actionError}</p> : null;
  const stats = <span className={`connection ${connected ? 'live' : ''}`} role="img"
    aria-label={connected ? tr('Live', 'Live', 'En directo') : tr('Opnieuw verbinden', 'Reconnecting', "Reconectando")}><i aria-hidden="true" />
    <span aria-hidden="true">{connected ? tr('Live', 'Live', 'En directo') : tr('Verbinden…', 'Connecting…', 'Conectando…')}</span></span>;
  const roomBar = inRoom ? <>
    <span className="room-code" aria-label={tr('Kamercode', 'Room code', "Código de sala")}>{code}</span>
    {host && game?.joiningLocked && !gameEnded && <button type="button" className="lock-badge" onClick={() => setMenuOpen(true)}>
      <span aria-hidden="true">🔒</span><span className="lock-label">{tr('Kamer op slot', 'Room locked', 'Sala bloqueada')}</span></button>}
    {stats}
  </> : undefined;
  const lobbyMusic = game?.lobbyMusic ?? { mode: 'default' as const };
  const musicKey = `${code}:${lobbyMusic.mode}:${lobbyMusic.url ?? ''}`;
  const started = game !== undefined && game.phase !== 'Lobby';
  const tvPanelAllowed = started && !gameEnded && game.phase !== 'BonusFinale';
  const tvPanel = tvPanelAllowed && Boolean(game.tvPanel);
  const showCorner = !started || tvPanel;
  const tvPanelLabel = tr('Zijpaneel op tv tonen', 'Show side panel on TV', 'Mostrar panel lateral en la TV');
  const fragmentView = game?.musicFragment && game.media && !game.reviewAnswer && (host || screen)
    ? <MusicFragment key={`${code}:${game.questionNumber}`} game={game} role={screen ? 'screen' : 'host'}
      enabled={fragmentEnabled} onEnable={() => setFragmentEnabled(true)} busy={busy || Boolean(error)}
      onControl={(action, target) => void act(() => controlRoom(code, token, action, undefined, target, game.questionNumber))} />
    : null;

  const canReview = game && ['ResultsRevealed', 'Leaderboard', 'GameFinished', 'Highlights'].includes(game.phase);
  const phaseView = !game ? null
    : game.reviewAnswer && (host || screen) ? <AnswerReview answer={game.reviewAnswer} page={game.reviewPage ?? 0}
      host={host} busy={busy || Boolean(error)} onControl={action => void act(() => controlRoom(code, token, action))} />
    : game.conversation && !host ? <ConversationStage game={game} />
    : game.phase === 'Lobby'
      ? <Lobby game={game} role={role} showCode={host} busy={busy}
        onTeam={team => void act(() => chooseTeam(code, token, team))} />
      : game.phase === 'RoundIntroduction' || game.phase === 'QuestionReady' ? <Intro game={game} host={host} />
        : game.phase === 'CollectingAnswers' || game.phase === 'ReviewingAnswers'
          ? <OpenAnswers key={game.questionNumber} game={game} role={role} remaining={remaining} busy={busy || Boolean(error)}
            actionError={menuOpen ? '' : actionError} slot={primarySlot}
            onSuggest={text => void act(() => suggestInRoom(code, token, text))}
            onRemove={id => void act(() => controlRoom(code, token, 'removeSuggestion', id))}
            onAdd={text => act(() => controlRoom(code, token, 'addSuggestion', undefined, text))}
            onEdit={(id, text) => act(() => controlRoom(code, token, 'editSuggestion', id, text))}
            onOpen={() => void act(() => controlRoom(code, token, 'open'))}
            onClearError={() => setActionError('')} />
        : game.phase === 'BonusFinale' ? <BonusFinalePanel game={game} role={role} token={host ? token : undefined} onChanged={reload} />
        : game.phase === 'Highlights' ? <Recap game={game} host={host} busy={busy || Boolean(error)}
          onControl={(action, name) => void act(() => controlRoom(code, token, action, undefined, name))} />
          : game.phase === 'GameFinished' || game.phase === 'Leaderboard' ? <FinalStandings game={game} tv={screen} player={role === 'player'} />
            : game.questionMode === 'minigame' ? <MiniGameRound key={game.questionNumber} game={game} screen={screen}
              observedAt={snapshot?.observedAt ?? 0} remaining={remaining} busy={busy || Boolean(error)}
              onRefresh={reload} onPlay={action => act(() => playMiniGame(code, token, action))} />
            : <Round key={game.questionNumber} game={game} role={role} remaining={remaining} busy={busy || Boolean(error)}
              onVote={(id, joker) => act(() => voteInRoom(code, token, id, joker))}
              onType={(text, joker) => act(() => typeAnswerInRoom(code, token, text, joker))} />;

  const roomGone = role === 'player' && !game && errorStatus === 404;
  const tvLinkLost = screen && Boolean(error) && !(errorStatus !== null && [401, 403, 404].includes(errorStatus));
  const errorAlert = error && <p className="error" role="alert">{role === 'player' && !game && errorStatus === 401
    ? tr('Je opgeslagen deelname is niet meer geldig. Je kunt opnieuw meedoen als de kamer nog open is.', 'Your saved player session is no longer valid. You can rejoin if the room is still open.', "Tu sesión de participante guardada ya no es válida. Puedes volver a entrar si la sala sigue abierta.")
    : role === 'player' && !game && errorStatus === 403
    ? tr('Je bent uit de kamer verwijderd. Je kunt opnieuw meedoen als de kamer nog open is.', 'You were removed from this room. You can rejoin if it is still open.', "Te han retirado de esta sala. Puedes volver a entrar si sigue abierta.")
    : roomGone
      ? tr('Deze kamer is niet meer beschikbaar. Controleer de kamercode.', 'This room is no longer available. Check the room code.', "Esta sala ya no está disponible. Comprueba el código de sala.")
      : error}</p>;
  const rejoinButton = role === 'player' && !game && errorStatus !== null && [401, 403, 404].includes(errorStatus) &&
    <button className="button" onClick={() => {
      localStorage.removeItem(tokenKey('player', code));
      setToken('');
      setRejoining(true);
    }}>
      {tr('Opnieuw deelnemen', 'Rejoin this game', "Volver a entrar en esta partida")}
    </button>;

  const statusBlocks = <>
    {!token && <p className="error" role="alert">{tr('Deze sessie is niet toegankelijk vanaf dit scherm.', 'This session is not available on this screen.', "Esta sesión no está disponible en esta pantalla.")}</p>}
    {roomGone
      ? <div className="empty-art-row room-gone">
        <EmptyArt id="error-404" />
        <div>{errorAlert}
          <p className="muted">{tr('Vraag de quizmaster om de code.', 'Ask the quizmaster for the code.', "Pide el código al anfitrión.")}</p>
          {rejoinButton}</div>
      </div>
      : <>{!tvLinkLost && errorAlert}{rejoinButton}</>}
    {token && !game && !error && <p role="status">{tr('Kamer laden...', 'Loading room...', "Cargando sala...")}</p>}
  </>;

  if (screen) return <Shell screen bare theme={game?.theme} stage={lightStage ? 'light' : undefined}>
    <div className="tv-stage" data-phase={game?.phase} data-review={game?.reviewAnswer ? '' : undefined} data-panel={showCorner ? undefined : 'off'}>
      <ReactionDisplay event={reaction} enabled={Boolean(game?.reactions && isReactionPhase(game.phase))} />
      {(tvLinkLost || (started && !live)) && <p className="tv-link" role="status"><i aria-hidden="true" />
        {tr('Verbinding wordt hersteld…', 'Restoring the connection…', "Restableciendo la conexión…")}</p>}
      <div ref={mainRef} className="tv-main">
        {statusBlocks}
        <div ref={phaseTarget} className="room-phase" data-transitions={transitions.enabled ? 'on' : 'off'}>{phaseView}{fragmentView}</div>
      </div>
      <aside className="tv-corner" hidden={!showCorner} aria-label={tr('Meedoen', 'Join', "Entrar")}>
        {showCorner && <>
          {tvPanel && <p className="tv-caption">{tr('Scan om mee te doen', 'Scan to join', "Escanea para entrar")}</p>}
          <div className="tv-qr"><QRCodeSVG value={paths(code)} size={160} marginSize={2} bgColor="#ffffff" fgColor="#2A1230"
            title={tr('Scan om mee te doen', 'Scan to join', "Escanea para entrar")} /></div>
          <p className="room-code">{code}</p>
          <p className="tv-url">{location.host}</p>
        </>}
        {!started && <>
          <span className={`connection ${live ? 'live' : ''}`}><i aria-hidden="true" />{live ? tr('Live', 'Live', 'En directo') : tr('Opnieuw verbinden', 'Reconnecting', "Reconectando")}</span>
          <p className="tv-hint">
            <span>F {fullscreen ? tr('verlaat volledig scherm', 'exit fullscreen', "salir de pantalla completa") : tr('volledig scherm', 'fullscreen', "pantalla completa")}</span>
            <span>S {sound.enabled ? tr('Geluid aan', 'Sound on', "Activar sonido") : tr('Geluid uit', 'Sound off', "Desactivar sonido")}</span>
            <span>L {lightStage ? tr('donker', 'dark', "oscuro") : tr('licht', 'light', "claro")}</span>
          </p>
          <div className="tv-effects"><SoundButton sound={sound} /><TransitionButton transitions={transitions} /></div>
          {sound.error && <p className="error" role="alert">{sound.error}</p>}
          {prefersReducedMotion() && transitions.enabled && <p className="tv-hint">{tr('Minder beweging is actief op dit apparaat.', 'Reduced motion is active on this device.', 'La reducción de movimiento está activada en este dispositivo.')}</p>}
        </>}
        <div className="tv-music" hidden={started}>
          {!error && game && lobbyMusic.mode !== 'off' &&
            <LobbyMusicPlayer key={musicKey} music={lobbyMusic} compact suspended={Boolean(game.musicFragment)} />}
        </div>
      </aside>
    </div>
  </Shell>;

  // The host controls sit in a fixed bottom bar during the evening; the legal links stay on the entry screens.
  return <Shell theme={game?.theme} participant={!host} legal={!(inRoom && host)} bar={roomBar} compact={inRoom && host} onMenu={inRoom && !host ? () => setMenuOpen(true) : undefined}>
    {statusBlocks}
    {role === 'player' && game && !error && (browserOffline || offline) && <p className="notice" role="status">{connectionLostMessage()}</p>}
    {leaveHint && <p className="notice back-hint" role="status">{tr('Nog een keer terug om te verlaten. Je plek blijft bewaard.',
      'Press back again to leave. Your seat is saved.', 'Pulsa atrás otra vez para salir. Tu sitio queda guardado.')}</p>}
    {game && <>
      {host && game.phase === 'Lobby' && <StartGuideSlot game={game} code={code} token={token} joinUrl={paths(code)} screenHref={screenHref}
        pairing={pairing} onHidePairing={() => setPairing(null)} onCreatePairing={issuePairing} busy={busy} />}
      <div ref={phaseTarget} className="room-phase" data-transitions={transitions.enabled ? 'on' : 'off'}>{phaseView}{fragmentView}</div>
      {gameEnded && !host && game.myPlayerId && <FinaleReferral role="player" />}
      {host && !error && lobbyMusic.mode !== 'off' && (game.phase === 'Lobby' || gameEnded) &&
        <LobbyMusicPlayer key={musicKey} music={lobbyMusic} suspended={Boolean(game.musicFragment)} />}
      {game.phase === 'Lobby' && game.myPlayerId && <PlayerWarmup game={game} busy={busy || Boolean(error)}
        onReady={ready => {
          if (ready && !wakeLock.enabled) wakeLock.toggle();
          void act(() => setPlayerReady(code, token, ready));
        }} />}
      <ReactionDisplay event={reaction} enabled={Boolean(game.reactions && isReactionPhase(game.phase))} />
      {game.reactions && game.myPlayerId && <ReactionBar code={code} token={token} phase={game.phase} live={live} />}
      {game.mascot && game.myPlayerId && <DuckEasterEgg roomCode={code} phase={game.phase} />}
      {game.answerHistory && <AnswerHistory questions={game.answerHistory} finished={gameEnded}
        onShow={host && canReview ? number => void act(() => controlRoom(code, token, 'showAnswerReview', undefined, String(number))) : undefined}
        busy={busy || Boolean(error)} />}
      {/* Feedback comes last: podium, highlights and sharing first. */}
      {gameEnded && (host || game.myPlayerId) && <WrapUp host={host}>
        {host && <FinaleReferral role="host" />}
        {token && <PilotFeedback key={`${code}:${host}`} code={code} token={token} role={host ? 'host' : 'player'} />}
      </WrapUp>}
      {host && pairing && game.phase !== 'Lobby' && <PairingNotice code={code} pairing={pairing} onHide={() => setPairing(null)} />}
      {host && game.phase === 'Lobby' && game.hostVotes && !game.myPlayerId &&
        <form className="actions items-end" onSubmit={event => {
          event.preventDefault(); void act(() => controlRoom(code, token, 'joinHost', undefined, hostName));
        }}>
          <label>{tr('Je spelersnaam', 'Your player name', "Tu nombre de participante")}<input value={hostName} onChange={event => setHostName(event.target.value)} maxLength={24} required /></label>
          <button className="button" disabled={busy}>{tr('Speel als quizmaster', 'Play as quizmaster', "Jugar como anfitrión")}</button>
        </form>}
      {actionError && actionError !== error && !menuOpen && !(host && game.phase === 'ReviewingAnswers') && <p className="error mt-4" role="alert">{actionError}</p>}
      {copyStatus && <p className="notice mt-4" role="status">{copyStatus}</p>}
      {host && <div className="cockpit-spacer" aria-hidden="true" />}
      {host && <div className="cockpit">
        {offline && <p className="cockpit-hint cockpit-offline" role="status">{tr('Geen verbinding, we proberen opnieuw…', 'No connection, trying again…', "Sin conexión, reintentando…")}</p>}
        {needsPlayers && <p className="cockpit-hint" role="status">{tr(`Nog ${2 - game.players.length} ${2 - game.players.length === 1 ? 'speler' : 'spelers'} nodig`,
          `${2 - game.players.length} more ${2 - game.players.length === 1 ? 'player' : 'players'} needed`, `Falta${2 - game.players.length === 1 ? '' : 'n'} ${2 - game.players.length} participante${2 - game.players.length === 1 ? '' : 's'}`)}</p>}
        {needsBonusScoring && <p className="cockpit-hint" role="status">{tr('Bevestig voor iedere speler punten, ook nul.', 'Confirm points for every player, including zero.', "Confirma los puntos de todos los participantes, incluso si son cero.")}</p>}
        {!needsPlayers && allVoted && primary?.action === 'close' && <p className="cockpit-hint is-ready" role="status">{tr('Iedereen heeft gestemd.', 'Everyone has voted.', "Todos han votado.")}</p>}
        {!error && !offline && !game.reviewAnswer && Boolean(game.pendingPlayerIds?.length) && <PendingHint game={game} />}
        <div className="cockpit-row">
          {canPause && <button type="button" className="icon-button" aria-label={tr('Pauzeren', 'Pause', "Pausar")} disabled={busy || settling || Boolean(error)}
            onClick={() => { settle(); void act(() => controlRoom(code, token, 'pause')); }}><span aria-hidden="true">❚❚</span></button>}
          {game.reviewAnswer && host ? <button type="button" className="button primary" disabled={busy || settling || Boolean(error)}
            onClick={() => { settle(); void act(() => controlRoom(code, token, 'closeAnswerReview')); }}>
            {tr('Sluit terugblik', 'Close review', "Cerrar revisión")}</button>
          : game.phase === 'ReviewingAnswers'
            ? <div className="cockpit-slot" ref={setPrimarySlot} />
            : primary && <button type="button" className={`button primary${allVoted && primary.action === 'close' ? ' is-ready' : ''}`} disabled={busy || settling || Boolean(error) || needsPlayers || needsBonusScoring}
              onClick={() => void runStep(primary)}>{primary.label}</button>}
          {!game.reviewAnswer && secondary && <button type="button" className="button cockpit-secondary" disabled={busy || settling || Boolean(error)} onClick={() => void runStep(secondary)}>{secondary.label}</button>}
          <button type="button" className="icon-button" aria-label={tr('Meer opties', 'More options', "Más opciones")} onClick={() => setMenuOpen(true)}><span aria-hidden="true">⋯</span></button>
        </div>
      </div>}
      <MenuSheet open={menuOpen} onClose={closeMenu} title={tr('Menu', 'Menu', 'Menú')}>
        {game.socialMode && <BorrelRules level={game.socialLevel} />}
        {sheetError}
        {host ? <div className="sheet-list">
          <HostBackstage game={game} />
          <LobbyMusicSettings key={musicKey} music={lobbyMusic} busy={busy || Boolean(error)}
            onControl={(action, name) => void act(() => controlRoom(code, token, action, undefined, name))} />
          {!gameEnded && game.phase !== 'BonusFinale' && <button className="button" type="button" disabled={busy}
            aria-pressed={game.joiningLocked} onClick={() => void act(() => controlRoom(code, token, game.joiningLocked ? 'unlockJoining' : 'lockJoining'))}>
            {game.joiningLocked ? tr('Nieuwe deelnemers toelaten', 'Allow new participants', "Permitir nuevos participantes") : tr('Nieuwe deelnemers blokkeren', 'Block new participants', "Bloquear nuevos participantes")}
          </button>}
          <p className="muted">{tr('Blokkeren houdt nieuwe spelers tegen. Bestaande spelers kunnen op hetzelfde browserprofiel terugkeren.',
            'Blocking prevents new players from joining. Existing players can return using the same browser profile.', "El bloqueo impide que entren nuevos participantes. Los que ya están pueden volver con el mismo perfil del navegador.")}</p>
          <ConversationControls game={game} busy={busy} onControl={(action, name) => void act(() => controlRoom(code, token, action, undefined, name))} />
          {tvPanelAllowed && <>
            <button className="button" type="button" disabled={busy || Boolean(error)} aria-pressed={Boolean(game.tvPanel)}
              onClick={() => void act(() => controlRoom(code, token, game.tvPanel ? 'hideTvPanel' : 'showTvPanel'))}>
              <span>{tvPanelLabel}<span aria-hidden="true">: {game.tvPanel ? tr('aan', 'on', 'activado') : tr('uit', 'off', 'desactivado')}</span></span>
            </button>
            <p className="muted">{tr('Na de start toont de tv alleen de quiz, zonder instellingen. Het zijpaneel toont de QR-code en kamercode voor laatkomers.',
              'After the start the TV shows only the quiz, with no settings. The side panel shows the QR code and room code for latecomers.',
              'Tras el inicio, la TV muestra solo el concurso, sin ajustes. El panel lateral muestra el código QR y el código de sala para quienes lleguen tarde.')}</p>
          </>}
          {screenToken && <a className="button" href={`/?screen=${code}#${screenToken}`} target="_blank" rel="noreferrer" onClick={closeMenu}>
            {tr('Open tv-scherm', 'Open TV screen', "Abrir pantalla de TV")}
          </a>}
          {screenToken && <a className="button" href={`/?scoreboard=${code}#${screenToken}`} target="_blank" rel="noreferrer" onClick={closeMenu}>
            {tr('Open privé-scorebord', 'Open private scoreboard', "Abrir marcador privado")}
          </a>}
          {screenToken && <p className="muted">{tr('De scorebordlink bevat een schermsleutel. Deel hem alleen met vertrouwde personen.',
            'The scoreboard link contains a screen key. Share it only with trusted people.', "El enlace del marcador contiene una clave de pantalla. Compártelo solo con personas de confianza.")}</p>}
          {screenToken && <button type="button" className="button" onClick={() => {
            const link = new URL(`/?screen=${code}#${screenToken}`, location.origin).href;
            setCopyStatus('');
            if (!navigator.clipboard) {
              setActionError(tr('Kopiëren is niet beschikbaar in deze browser.', 'Copying is not available in this browser.', "Este navegador no permite copiar."));
              return;
            }
            void navigator.clipboard.writeText(link).then(() => {
              setActionError('');
              setCopyStatus(tr('Privé-tv-link gekopieerd. Deel deze alleen met vertrouwde schermen.', 'Private TV link copied. Share it only with trusted displays.', "Enlace privado de TV copiado. Compártelo solo con pantallas de confianza."));
              closeMenu();
            })
              .catch(reason => setActionError(errorMessage(reason)));
          }}>{tr('Kopieer tv-link', 'Copy TV link', "Copiar enlace de TV")}</button>}
          <details>
            <summary>{tr('Scorebord delen', 'Share scoreboard', "Compartir marcador")}</summary>
            <p className="mt-2 muted">{tr('Een alleen-lezen link met een eigen sleutel: alleen de stand, geen quizmasterrechten. De link verloopt vanzelf en je kunt hem intrekken.',
              'A read-only link with its own key: standings only, no host powers. The link expires by itself and you can revoke it.',
              'Un enlace de solo lectura con su propia clave: solo la clasificación, sin permisos de anfitrión. Caduca solo y puedes revocarlo.')}</p>
            <button type="button" className="button" disabled={busy} onClick={() => void act(async () => {
              const issued = await hostApi.issueScoreboardToken(code);
              setSharedBoard({ href: new URL(`/?scoreboard=${code}#${issued.token}`, location.origin).href, expiresUtc: issued.expiresUtc });
            })}>{sharedBoard ? tr('Nieuwe scorebordlink', 'New scoreboard link', "Nuevo enlace de marcador") : tr('Scorebordlink maken', 'Create scoreboard link', "Crear enlace de marcador")}</button>
            {sharedBoard && <>
              <div className="qr-card"><QRCodeSVG value={sharedBoard.href} size={152} marginSize={3} title={tr('Scan voor het scorebord', 'Scan for the scoreboard', "Escanea para el marcador")} /></div>
              {sharedBoard.expiresUtc && <p className="muted">{tr('Geldig tot', 'Valid until', "Válido hasta")} {new Date(sharedBoard.expiresUtc).toLocaleString()}</p>}
              <button type="button" className="button" onClick={() => {
                setCopyStatus('');
                if (!navigator.clipboard) {
                  setActionError(tr('Kopiëren is niet beschikbaar in deze browser.', 'Copying is not available in this browser.', "Este navegador no permite copiar."));
                  return;
                }
                void navigator.clipboard.writeText(sharedBoard.href).then(() => {
                  setActionError('');
                  setCopyStatus(tr('Scorebordlink gekopieerd.', 'Scoreboard link copied.', "Enlace del marcador copiado."));
                }).catch(reason => setActionError(errorMessage(reason)));
              }}>{tr('Kopieer scorebordlink', 'Copy scoreboard link', "Copiar enlace del marcador")}</button>
            </>}
            <button type="button" className="button" disabled={busy} onClick={() => void act(async () => {
              await hostApi.revokeScoreboardToken(code);
              setSharedBoard(null);
              setCopyStatus(tr('Scorebordlink ingetrokken.', 'Scoreboard link revoked.', "Enlace del marcador revocado."));
            })}>{tr('Scorebordlink intrekken', 'Revoke scoreboard link', "Revocar enlace del marcador")}</button>
          </details>
          <button type="button" className="button" disabled={busy} onClick={() => void act(async () => {
            await issuePairing();
            closeMenu();
          })}>{tr('Tv-code maken', 'Create TV code', "Crear código de TV")}</button>
          <CastButton code={code} token={token} />
          <details>
            <summary>{tr('Tv koppelen met QR', 'Pair TV with QR', "Vincular TV con QR")}</summary>
            <p className="mt-2">{tr('Open op de tv', 'On the TV, open', "En el televisor, abre")} {location.origin}/tv. {tr(
              `Vul ${code} in, toon de QR-code en scan die met dit toestel.`,
              `Enter ${code}, show the QR code, and scan it with this device.`, `Introduce ${code}, muestra el código QR y escanéalo con este dispositivo.`)}</p>
          </details>
          <details>
            <summary>{tr('Toon QR-code', 'Show QR code', "Mostrar código QR")}</summary>
            <div className="qr-card"><QRCodeSVG value={paths(code)} size={152} marginSize={3} title={tr('Scan om mee te doen', 'Scan to join', "Escanea para entrar")} />
              <a href={paths(code)}>{code}</a></div>
          </details>
          {!gameEnded && (game.prepared || canRename) &&
            <details><summary>{tr('Spelers beheren', 'Manage players', "Gestionar participantes")}</summary>
              <ul className="library-list">{game.players.map(player => <li key={player.id}>
                <strong>{player.name}</strong>
                {canRename && renaming?.id === player.id && <form className="actions items-end" onSubmit={event => {
                  event.preventDefault();
                  void act(async () => {
                    await controlRoom(code, token, 'rename', player.id, renaming.name);
                    setRenaming(null);
                  });
                }}>
                  <label>{tr('Nieuwe spelersnaam', 'New player name', "Nuevo nombre de participante")}<input value={renaming.name} maxLength={24} required disabled={busy}
                    onChange={event => setRenaming({ id: player.id, name: event.target.value })} /></label>
                  <button className="button primary" disabled={busy || !renaming.name.trim() || renaming.name.trim() === player.name}>
                    {tr('Naam opslaan', 'Save name', "Guardar nombre")}
                  </button>
                  <button className="button" type="button" disabled={busy} onClick={() => { setRenaming(null); setActionError(''); }}>
                    {tr('Annuleren', 'Cancel', "Cancelar")}
                  </button>
                </form>}
                <div className="actions">
                  {canRename && renaming?.id !== player.id && <button className="button" disabled={busy}
                    aria-label={tr(`Naam wijzigen: ${player.name}`, `Rename player: ${player.name}`, `Cambiar nombre de participante: ${player.name}`)}
                    onClick={() => { setRenaming({ id: player.id, name: player.name }); setActionError(''); }}>
                    {tr('Naam wijzigen', 'Rename player', "Cambiar nombre de participante")}
                  </button>}
                  {game.canExclude && <button className="button" disabled={busy} aria-pressed={game.excluded?.includes(player.id) ?? false}
                    onClick={() => void act(() => controlRoom(code, token, 'exclude', player.id))}>
                    {game.excluded?.includes(player.id) ? tr('Weer als antwoord', 'Restore as answer', "Restaurar como respuesta") : tr('Uitsluiten als antwoord', 'Exclude as answer', "Excluir como respuesta")}
                  </button>}
                  {game.prepared && (['Lobby', 'RoundIntroduction', 'QuestionReady', 'Leaderboard', 'QuestionActive'] as Game['phase'][]).includes(game.phase) &&
                    <button className="button button-remove" disabled={busy} onClick={() => void (async () => {
                      if (await confirmDialog(tr(`Verwijder ${player.name} uit de kamer?`, `Remove ${player.name} from the room?`, `¿Retirar a ${player.name} de la sala?`),
                        tr('Verwijder speler', 'Remove player', "Retirar participante")))
                        await act(() => controlRoom(code, token, 'remove', player.id));
                    })()}>{tr('Verwijder speler', 'Remove player', "Retirar participante")}</button>}
                </div>
              </li>)}</ul>
            </details>}
          <details>
            <summary>{tr('Hulp nodig?', 'Need help?', '¿Necesitas ayuda?')}</summary>
            <dl className="host-help">
              <dt>{tr('De tv blijft leeg', 'The TV stays blank', 'La TV sigue en blanco')}</dt>
              <dd>{tr(`Open ${location.origin}/tv op de tv. Koppel die met “Tv-code maken” of “Tv koppelen met QR”, of vernieuw de tv-pagina.`,
                `Open ${location.origin}/tv on the TV. Pair it with “Create TV code” or “Pair TV with QR”, or reload the TV page.`,
                `Abre ${location.origin}/tv en la TV. Vincúlala con «Crear código de TV» o «Vincular TV con QR», o recarga la página de la TV.`)}</dd>
              <dt>{tr('Een speler kan niet meedoen', 'A player cannot join', 'Alguien no puede entrar')}</dt>
              <dd>{tr(`Laat de QR-code zien of geef code ${code}. Controleer of nieuwe deelnemers niet geblokkeerd zijn en kies eventueel een andere naam.`,
                `Show the QR code or share code ${code}. Check that new participants are not blocked, and try another name.`,
                `Muestra el código QR o comparte el código ${code}. Comprueba que no se hayan bloqueado nuevos participantes y prueba otro nombre.`)}</dd>
              <dt>{tr('Een speler is eruit gevallen', 'A player dropped out', 'Alguien se ha desconectado')}</dt>
              <dd>{tr('Scan opnieuw op dezelfde telefoon en browser; de punten blijven staan.', 'Scan again on the same phone and browser; the points are kept.',
                'Que vuelva a escanear con el mismo teléfono y navegador; conserva los puntos.')}</dd>
              <dt>{tr('Verbindingsproblemen', 'Connection problems', 'Problemas de conexión')}</dt>
              <dd>{tr('Vernieuw de pagina. Het spel blijft bewaard.', 'Reload the page. The game is kept.', 'Recarga la página. La partida se conserva.')}</dd>
            </dl>
          </details>
          <SoundButton sound={sound} />
          <TransitionButton transitions={transitions} />
          <EffectsHelp sound={sound} transitions={transitions} />
          {game.prepared && <div className="sheet-danger">
            <a className="button" href="/?host=dashboard" target="_blank" rel="noreferrer">{tr('Bibliotheek', 'Library', "Biblioteca")}<span aria-hidden="true"> ↗</span></a>
            {!gameEnded && primary?.action !== 'finish' &&
              <button type="button" className="button danger" disabled={busy} onClick={() => void (async () => {
                if (!await confirmDialog(tr('Dit spel vroegtijdig beëindigen?', 'End this game early?', "¿Terminar esta partida antes de tiempo?"),
                  tr('Stop spel', 'Stop game', "Terminar partida"))) return;
                closeMenu();
                await act(() => controlRoom(code, token, 'finish'));
              })()}>{tr('Stop spel', 'Stop game', "Terminar partida")}</button>}
          </div>}
        </div> : <div className="sheet-list">
          <ThemeSelector />
          <LanguageSelector />
          <a className="button" href={`/?scoreboard=${code}`} target="_blank" rel="noreferrer">{tr('Open scorebord', 'Open scoreboard', "Abrir marcador")}</a>
          <a className="button" href="/#deelnemers">{tr('Uitleg voor deelnemers', 'Player guide', "Guía para participantes")}</a>
          <button className="button" type="button" aria-pressed={wakeLock.enabled} onClick={() => void wakeLock.toggle()}>
            {wakeLock.enabled
              ? wakeLock.active ? tr('Scherm actief', 'Screen awake', "Pantalla activa") : tr('Scherm actief houden', 'Keep screen awake', "Mantener pantalla activa")
              : tr('Houd scherm actief', 'Keep screen awake', "Mantener pantalla activa")}
          </button>
          {wakeLock.enabled && <p className="notice" role="status">
            {tr('Het scherm blijft actief zolang deze pagina zichtbaar is. Tik na terugkeer opnieuw als je telefoon dit niet automatisch hervat.',
              'The screen stays awake while this page is visible. Tap again after returning if your phone does not resume it automatically.', "La pantalla permanece activa mientras esta página está visible. Al volver, pulsa otra vez si tu teléfono no la reactiva automáticamente.")}
          </p>}
          {wakeLock.error && <p className="error" role="alert">{wakeLock.error}</p>}
          <SoundButton sound={sound} />
          <TransitionButton transitions={transitions} />
          <EffectsHelp sound={sound} transitions={transitions} />
        </div>}
      </MenuSheet>
    </>}
  </Shell>;
}

function SoundButton({ sound }: { sound: ReturnType<typeof useRoomSound> }) {
  const label = tr('Geluidseffecten', 'Sound effects', 'Efectos de sonido');
  return <button className="button" type="button" disabled={sound.busy} aria-pressed={sound.enabled} onClick={() => void sound.toggle()}>
    {label}: {sound.enabled ? tr('aan', 'on', 'activados') : tr('uit', 'off', 'desactivados')}
  </button>;
}

function TransitionButton({ transitions }: { transitions: ReturnType<typeof useRoomTransitions> }) {
  const label = tr('Schermovergangen', 'Screen transitions', 'Transiciones de pantalla');
  return <button className="button" type="button" aria-pressed={transitions.enabled} onClick={transitions.toggle}>
    {label}: {transitions.enabled ? tr('aan', 'on', 'activadas') : tr('uit', 'off', 'desactivadas')}
  </button>;
}

function EffectsHelp({ sound, transitions }: { sound: ReturnType<typeof useRoomSound>; transitions: ReturnType<typeof useRoomTransitions> }) {
  return <>
    <p className="muted">{tr('Geluid speelt alleen op dit apparaat. Bij inschakelen hoor je een testgeluid; na herladen zet je geluid opnieuw aan.',
      'Sound plays only on this device. Turning it on plays a test sound; enable it again after reloading.',
      'El sonido solo se reproduce en este dispositivo. Al activarlo suena una prueba; vuelve a activarlo después de recargar.')}</p>
    {sound.error && <p className="error" role="alert">{sound.error}</p>}
    {prefersReducedMotion() && transitions.enabled && <p className="muted">{tr('Minder beweging is actief op dit apparaat; schermovergangen blijven uit.',
      'Reduced motion is active on this device; screen transitions remain off.',
      'La reducción de movimiento está activada; las transiciones de pantalla permanecen desactivadas.')}</p>}
  </>;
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
      setError(tr('Deze browser kan het scherm niet actief houden. Pas zo nodig de scherminstellingen aan.', 'This browser cannot keep the screen awake. Adjust your display settings if needed.', "Este navegador no puede mantener la pantalla activa. Ajusta la configuración de pantalla si lo necesitas."));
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
      setError(tr('Het scherm kan niet actief worden gehouden. Tik om het opnieuw te proberen.', 'Could not keep the screen awake. Tap to try again.', "No se pudo mantener la pantalla activa. Pulsa para volver a intentarlo."));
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

function OpenAnswers({ game, role, remaining, busy, actionError, slot, onSuggest, onRemove, onAdd, onEdit, onOpen, onClearError }: {
  game: Game; role: Role; remaining: number | null; busy: boolean; actionError: string; slot: HTMLElement | null;
  onSuggest: (text: string) => void; onRemove: (id: string) => void;
  onAdd: (text: string) => Promise<boolean>; onEdit: (id: string, text: string) => Promise<boolean>;
  onOpen: () => void; onClearError: () => void;
}) {
  const [text, setText] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const collecting = game.phase === 'CollectingAnswers';
  const participant = role === 'player' || (role === 'host' && game.myPlayerId !== null);
  const options = game.suggestions ?? [];
  const tv = role === 'screen';
  const sent = collecting && participant && game.hasSubmitted ? sessionStorage.getItem(sentKey(game)) : null;
  return <section className="panel">
    <div className="round-meta">
      <p className="eyebrow">{game.roundName} · {game.questionNumber}/{game.questionCount}</p>
      {collecting && remaining !== null && <span className="countdown" aria-label={tr(`${remaining} seconden over`, `${remaining} seconds left`, `Quedan ${remaining} segundos`)}>{remaining}s</span>}
    </div>
    <h1 className="question">{game.question}</h1>
    {game.media && game.media.fragmentStartSeconds == null && <PromptMedia key={game.media.url} media={game.media} />}
    {game.musicFragment && role === 'player' && <p className="notice">{tr('Luister naar het fragment op de tv of bij de quizmaster.',
      'Listen to the fragment on the TV or the quizmaster’s device.', 'Escucha el fragmento en la TV o en el dispositivo del anfitrión.')}</p>}
    <p className={tv ? 'vote-status' : 'muted mt-4'} role="status">{collecting
      ? tr(`${game.suggestionCount} van ${game.eligibleCount} antwoorden ontvangen`, `${game.suggestionCount} of ${game.eligibleCount} answers received`, `${game.suggestionCount} de ${game.eligibleCount} respuestas recibidas`)
      : tr('De quizmaster controleert de antwoorden.', 'The quizmaster is reviewing the answers.', "El anfitrión está revisando las respuestas.")}</p>
    {collecting && participant && game.hasSubmitted && <p className="notice">{tr('Je antwoord is ingestuurd.', 'Your answer was submitted.', "Tu respuesta se ha enviado.")}</p>}
    {sent && <p className="muted mt-2 break-words">{tr(`Je antwoord: ${sent}`, `Your answer: ${sent}`, `Tu respuesta: ${sent}`)}</p>}
    {collecting && participant && !game.mayVote && <p className="notice">{tr('Je kunt vanaf de volgende vraag meedoen.', 'You can participate starting with the next question.', "Podrás participar a partir de la siguiente pregunta.")}</p>}
    {collecting && participant && game.mayVote && !game.hasSubmitted && <form className="grid gap-4 mt-4" onSubmit={event => {
      event.preventDefault(); sessionStorage.setItem(sentKey(game), text.trim()); onSuggest(text);
    }}>
      <label>{tr('Jouw anonieme antwoord', 'Your anonymous answer', "Tu respuesta anónima")}<input value={text} onChange={event => setText(event.target.value)} maxLength={50} required /></label>
      <button className="button primary" disabled={busy || remaining === 0}>{tr('Antwoord insturen', 'Submit answer', "Enviar respuesta")}</button>
    </form>}
    {!collecting && role === 'host' && <>
      <h2 className="mt-4">{tr('Controleer de antwoorden', 'Review the answers', "Revisar las respuestas")}</h2>
      <p className="muted mt-2">{tr(
        'Antwoorden zijn anoniem; gelijke antwoorden staan maar één keer in de lijst. Bewerk of verwijder ongepaste antwoorden voordat je de stemming opent.',
        'Answers are anonymous; duplicates appear only once. Edit or remove inappropriate answers before opening the vote.', "Las respuestas son anónimas y las duplicadas aparecen una sola vez. Edita o elimina las respuestas inapropiadas antes de abrir la votación.")}</p>
      <p className="notice">{tr(
        'Na het openen zien alle spelers deze antwoorden en stemmen zij. De app kent punten toe aan wie met de meeste stemmen meestemt.',
        'Once voting opens, all players see these answers and vote. The app awards points to players who voted with the majority.', "Al abrir la votación, todos los participantes ven estas respuestas y votan. La aplicación da puntos a quienes votaron con la mayoría.")}</p>
      {actionError && <p className="error" role="alert">{actionError}</p>}
      <p className="muted mt-4" role="status">{tr(`${options.length} antwoorden klaar · minimaal 2 nodig`,
        `${options.length} answers ready · at least 2 required`, `${options.length} respuestas listas · se necesitan al menos 2`)}</p>
      {options.length === 0 && <p className="muted mt-2">{tr('Nog geen antwoorden. Voeg hieronder een antwoord toe.',
        'No answers yet. Add an answer below.', "Aún no hay respuestas. Añade una abajo.")}</p>}
      <ul className="library-list review-list">{options.map(option => <li key={option.id} className={editing?.id === option.id ? 'is-editing' : undefined}>
        {editing?.id === option.id ? <form className="review-form" onSubmit={event => {
          event.preventDefault();
          void onEdit(option.id, editing.text).then(saved => { if (saved) setEditing(null); });
        }}>
          <label>{tr('Antwoord wijzigen', 'Edit answer', "Editar respuesta")}<input value={editing.text} maxLength={50} required disabled={busy}
            onChange={event => setEditing({ id: option.id, text: event.target.value })} /></label>
          <div className="review-buttons">
            <button className="button" disabled={busy || !editing.text.trim()}>{tr('Opslaan', 'Save', "Guardar")}</button>
            <button className="button" type="button" disabled={busy} onClick={() => { setEditing(null); onClearError(); }}>
              {tr('Annuleren', 'Cancel', "Cancelar")}
            </button>
          </div>
        </form> : <>
          <span>{option.name}</span>
          <div className="review-buttons">
            <button className="button" type="button" disabled={busy}
              aria-label={tr(`Bewerken: ${option.name}`, `Edit: ${option.name}`, `Editar: ${option.name}`)}
              onClick={() => { setEditing({ id: option.id, text: option.name }); onClearError(); }}>{tr('Bewerken', 'Edit', "Editar")}</button>
            <button className="button" type="button" disabled={busy} onClick={async () => {
              if (await confirmDialog(tr(`Antwoord "${option.name}" verwijderen?`, `Remove answer "${option.name}"?`, `¿Eliminar la respuesta «${option.name}»?`),
                tr('Verwijderen', 'Remove', 'Eliminar'))) onRemove(option.id);
            }} aria-label={tr(`Verwijderen: ${option.name}`, `Remove: ${option.name}`, `Eliminar: ${option.name}`)}>{tr('Verwijderen', 'Remove', "Eliminar")}</button>
          </div>
        </>}
      </li>)}</ul>
      <form className="review-form mt-4" onSubmit={event => {
        event.preventDefault();
        void onAdd(newAnswer).then(saved => { if (saved) setNewAnswer(''); });
      }}>
        <label>{tr('Antwoord toevoegen', 'Add answer', "Añadir respuesta")}<input value={newAnswer} onChange={event => setNewAnswer(event.target.value)} maxLength={50} required /></label>
        <button className="button" disabled={busy || !newAnswer.trim() || options.length >= 50}>{tr('Toevoegen', 'Add', "Añadir")}</button>
      </form>
      {options.length >= 50 && <p className="muted mt-2">{tr('Maximaal 50 antwoorden toegestaan.', 'A maximum of 50 answers is allowed.', "Se permiten 50 respuestas como máximo.")}</p>}
      {editing && <p className="muted mt-2">{tr('Sla de wijziging op of annuleer voordat je de stemming opent.',
        'Save or cancel the edit before opening the vote.', "Guarda o cancela la edición antes de abrir la votación.")}</p>}
      {newAnswer.trim() && <p className="muted mt-2">{tr('Voeg het ingevulde antwoord toe of maak het veld leeg.',
        'Add the entered answer or clear the field.', "Añade la respuesta escrita o vacía el campo.")}</p>}
      {game.players.length < 2 && <p className="muted mt-2">{tr('Er zijn minstens twee spelers nodig.', 'At least two players are needed.', "Se necesitan al menos dos participantes.")}</p>}
      {slot && createPortal(<button className="button primary" type="button"
        disabled={busy || options.length < 2 || game.players.length < 2 || Boolean(editing) || Boolean(newAnswer.trim())}
        onClick={onOpen}>{tr('Open de stemronde', 'Open the voting round', "Abrir ronda de votación")}</button>, slot)}
    </>}
  </section>;
}

// Quizmaster only: the server sends pendingPlayerIds to hosts, so they can nudge whoever is still thinking.
function PendingHint({ game }: { game: Game }) {
  const ids = game.pendingPlayerIds ?? [];
  const mine = game.myPlayerId !== null && ids.includes(game.myPlayerId);
  const names = ids.filter(id => id !== game.myPlayerId).map(id => {
    const name = game.players.find(player => player.id === id)?.name ?? '?';
    return game.connectedPlayers && !game.connectedPlayers.includes(id) ? `${name} (${tr('offline', 'offline', 'sin conexión')})` : name;
  });
  const list = names.length > 4 ? null : names.join(', ');
  const collecting = game.questionMode === 'open' && game.answers.length === 0;
  return <p className="cockpit-hint cockpit-pending" role="status">
    {mine && <strong>{collecting ? tr('Jij hebt nog niets ingestuurd.', 'You have not submitted anything yet.', 'Aún no has enviado nada.')
      : game.questionMode === 'minigame' ? tr('Jij hebt nog niet gespeeld.', 'You have not played yet.', 'Aún no has jugado.')
      : game.questionMode === 'herd' ? tr('Jij hebt nog niet geantwoord.', 'You have not answered yet.', 'Aún no has respondido.')
      : tr('Jij hebt nog niet gestemd.', 'You have not voted yet.', 'Aún no has votado.')}</strong>}
    {mine && names.length > 0 && ' '}
    {names.length > 0 && (list === null
      ? mine
        ? tr(`Wacht ook op ${names.length} spelers`, `Also waiting for ${names.length} players`, `También esperando a ${names.length} participantes`)
        : tr(`Wacht op ${names.length} spelers`, `Waiting for ${names.length} players`, `Esperando a ${names.length} participantes`)
      : mine
        ? tr(`Wacht ook op: ${list}`, `Also waiting for: ${list}`, `También esperando a: ${list}`)
        : tr(`Wacht op: ${list}`, `Waiting for: ${list}`, `Esperando a: ${list}`))}
  </p>;
}

function Lobby({ game, role, showCode, busy, onTeam }: { game: Game; role: Role; showCode: boolean; busy: boolean; onTeam: (team: string) => void }) {
  const [linkCopied, setLinkCopied] = useState(false);
  const localAddress = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  const me = game.players.find(player => player.id === game.myPlayerId);
  const tv = role === 'screen';
  // A TV can't scroll, so larger groups get compact seats to keep every name on screen.
  const crowd = tv && game.players.length > 8 ? (game.players.length > 30 ? 'packed' : 'many') : undefined;
  const offline = game.connectedPlayers ? game.players.filter(player => !game.connectedPlayers!.includes(player.id)).length : 0;
  return <section className="panel">
    <p className="eyebrow">{tr('Verzamel de groep', 'Gather the group', "Reúne al grupo")}</p>
    <h1>{role === 'player' ? tr('Je zit aan tafel.', 'You’re at the table.', "Ya estás a la mesa.") : tr('Wie zit er al aan tafel?', 'Who’s at the table?', "¿Quién está a la mesa?")}</h1>
    <div className={`lobby-grid ${showCode && !tv ? 'has-qr' : ''}`}>
      <div>
        {(game.question || game.prepared) && <p className="lead">{game.prepared ? game.title : game.question}</p>}
        {game.socialMode && <BorrelRules compact={tv} level={game.socialLevel} />}
        <p className="mt-4 lobby-count" role="status">
          <span>{tr(`${game.players.length} ${game.players.length === 1 ? 'speler' : 'spelers'} in de lobby`,
            `${game.players.length} ${game.players.length === 1 ? 'player' : 'players'} in the lobby`, `${game.players.length} participante${game.players.length === 1 ? '' : 's'} en la sala de espera`)}
            {offline > 0 && ` · ${tr(`${offline} offline`, `${offline} offline`, `${offline} sin conexión`)}`}</span>
          <span className="muted">{tv
            ? tr(`${game.readyPlayers.length}/${game.players.length} klaar`, `${game.readyPlayers.length}/${game.players.length} ready`, `${game.readyPlayers.length}/${game.players.length} listos`)
            : tr(`${game.readyPlayers.length} van ${game.players.length} klaar gemeld`, `${game.readyPlayers.length} of ${game.players.length} marked ready`, `${game.readyPlayers.length} de ${game.players.length} han indicado que están listos`)}
            {game.joiningLocked && ` · ${tr('Nieuwe deelnemers geblokkeerd', 'New participants blocked', "Nuevos participantes bloqueados")}`}</span>
        </p>
        {game.players.length > 0
          ? <ul className="seats" data-crowd={crowd}>{game.players.map(player => <li key={player.id} className={`seat ${player.id === game.myPlayerId ? 'is-me' : ''}`}>
            <AvatarIcon avatar={player.avatar} seed={player.id} size={44} />
            <span className="seat-name" data-long={player.name.length > 14 ? '' : undefined}>{player.name}</span>
            {player.id === game.myPlayerId && <small className="seat-you">{tr('Jij', 'You', "Tú")}</small>}
            {player.team && <small className="muted">· {player.team}</small>}
            {game.readyPlayers.includes(player.id) && <small className="seat-ready">{tr('Klaar', 'Ready', "Listo")}</small>}
            {game.connectedPlayers && (game.connectedPlayers.includes(player.id)
              ? <small className="muted">{tr('online', 'online', "conectado")}</small>
              : <small className="seat-offline">{tr('offline', 'offline', "desconectado")}</small>)}
          </li>)}</ul>
          : <p className="muted mt-2">{tr('Er heeft nog niemand meegedaan.', 'No one has joined yet.', "Aún no ha entrado nadie.")}</p>}
        {game.players.length < 2 && <p className="muted mt-4">{tr('De quizmaster start zodra er minstens twee spelers zijn.', 'The quizmaster can start when at least two players have joined.', "El anfitrión puede empezar cuando hayan entrado al menos dos participantes.")}</p>}
        {me && game.teams.length > 0 && <label className="mt-3">{tr('Jouw team', 'Your team', "Tu equipo")}
          <select value={me.team ?? ''} disabled={busy} onChange={event => onTeam(event.target.value)}>
            {game.teams.map(team => <option key={team}>{team}</option>)}
          </select>
          <small className="muted">{tr('Je kunt wisselen tot de quiz start. Iedereen speelt op zijn eigen toestel; punten worden per team opgeteld.',
            'You can switch until the quiz starts. Everyone plays on their own device; points are added up per team.', "Puedes cambiar hasta que empiece el concurso. Todos juegan en su propio dispositivo; los puntos se suman por equipo.")}</small>
        </label>}
      </div>
      {showCode && !tv && <div className="qr-card">
        <QRCodeSVG value={paths(game.code)} size={152} marginSize={3} title={tr('Scan om mee te doen', 'Scan to join', "Escanea para entrar")} />
        <a href={paths(game.code)}>{game.code}</a>
        {navigator.clipboard && <button type="button" className="button" onClick={() => {
          void navigator.clipboard.writeText(new URL(paths(game.code), location.origin).href)
            .then(() => setLinkCopied(true), () => setLinkCopied(false));
        }}>{tr('Link kopiëren', 'Copy link', "Copiar enlace")}</button>}
        {linkCopied && <p role="status">{tr('Link gekopieerd.', 'Link copied.', "Enlace copiado.")}</p>}
        {localAddress && <p className="muted">{tr('Gebruik voor telefoons het netwerkadres van de quiz.', 'Use the quiz’s network address for phones.', "Usa la dirección de red del concurso para los teléfonos.")}</p>}
      </div>}
    </div>
  </section>;
}

function Round({ game, role, remaining, busy, onVote, onType }: {
  game: Game; role: Role; remaining: number | null; busy: boolean; onVote: (choice: string | string[], joker: boolean) => Promise<unknown> | void;
  onType: (text: string, joker: boolean) => Promise<unknown> | void;
}) {
  const [joker, setJoker] = useState(false);
  // Only one answer form is edited at a time; the key keeps it to the current question.
  const questionKey = `${game.roundNumber}-${game.questionNumber}`;
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const submitVote = (choice: string | string[]) => {
    const key = sentKey(game), previous = sessionStorage.getItem(key);
    if (Array.isArray(choice)) sessionStorage.setItem(key, JSON.stringify(choice));
    return Promise.resolve(onVote(choice, joker && game.canUseJoker)).then(ok => {
      if (ok !== false) setEditingKey(null);
      else if (previous !== null) sessionStorage.setItem(key, previous);
    });
  };
  const herd = game.questionMode === 'herd';
  const player = role === 'player' || (role === 'host' && game.myPlayerId !== null);
  const answersOpen = game.phase === 'QuestionActive' && remaining !== 0;
  const editing = editingKey === questionKey && answersOpen;
  const chosen = game.answers.find(option => option.id === game.myVote);
  const timer = game.phase === 'Paused' && game.pausedMilliseconds !== null
    ? Math.ceil(game.pausedMilliseconds / 1_000) : remaining;
  const tv = role === 'screen';
  const interactive = game.questionMode !== 'ranking' && !herd && player && game.mayVote && ((answersOpen && !chosen) || Boolean(chosen));
  const typing = herd && player && game.mayVote && (!game.myAnswer || editing) && (game.phase === 'QuestionActive' || game.phase === 'Paused');
  const canRevise = player && game.mayVote && answersOpen && !editing && (game.hasRanked || Boolean(game.myAnswer));
  const fill = timer !== null && game.questionSeconds > 0 ? Math.max(0, Math.min(1, timer / game.questionSeconds)) : 0;

  // Players see the answers first; the turnout moves below them so the tiles stay in view on a small phone.
  const progress = game.phase !== 'ResultsRevealed' && <div className="vote-progress">
    <span className="voter-dock" aria-hidden="true">{Array.from({ length: Math.min(game.eligibleCount, 24) }, (_, index) =>
      <i key={index} className={index < game.voteCount ? 'is-in' : undefined} />)}</span>
    <p className={tv ? 'vote-status' : 'muted'} role="status">
      {herd
        ? tr(`${game.voteCount} van ${game.eligibleCount} antwoorden binnen`, `${game.voteCount} of ${game.eligibleCount} answers received`, `${game.voteCount} de ${game.eligibleCount} respuestas recibidas`)
        : tr(`${game.voteCount} van ${game.eligibleCount} stemmen binnen`, `${game.voteCount} of ${game.eligibleCount} votes received`, `${game.voteCount} de ${game.eligibleCount} votos recibidos`)}
    </p>
  </div>;

  const results = game.result && <Results key={`${game.roundNumber}-${game.questionNumber}`} game={game} result={game.result} tv={tv} />;
  const verdict = player && game.questionMode === 'trivia' && game.result && chosen && (() => {
    const winners = game.result.distribution.filter(entry => entry.winner);
    const right = winners.some(entry => entry.playerId === chosen.id);
    return <p className={`notice verdict ${right ? 'is-correct' : 'is-wrong'}`} role="status">
      <span aria-hidden="true">{right ? '✓ ' : '✗ '}</span>{right ? tr('Goed!', 'Correct!', '¡Correcto!')
        : tr(`Helaas, het was ${winners.map(entry => entry.name).join(' & ')}`, `Sorry, it was ${winners.map(entry => entry.name).join(' & ')}`, `Lástima, era ${winners.map(entry => entry.name).join(' y ')}`)}</p>;
  })();

  return <section className="panel">
    <div className="round-meta">
      <p className="eyebrow">{game.prepared ? `${game.roundName} · ${game.questionNumber}/${game.questionCount}` : tr('De vraag', 'The question', "La pregunta")}</p>
      {timer !== null && <span className="countdown" aria-label={tr(`${timer} seconden over`, `${timer} seconds left`, `Quedan ${timer} segundos`)}>{timer}s</span>}
    </div>
    {timer !== null && <div className="timer-bar" aria-hidden="true"><i style={{ transform: `scaleX(${fill})` }} /></div>}
    <h1 className="question" data-length={(game.question?.length ?? 0) > 90 ? 'long' : (game.question?.length ?? 0) > 50 ? 'medium' : 'short'}>{game.question}</h1>
    {game.media && game.media.fragmentStartSeconds == null && <PromptMedia key={game.media.url} media={game.media} live />}
    {game.musicFragment && role === 'player' && <p className="notice">{tr('Luister naar het fragment op de tv of bij de quizmaster.',
      'Listen to the fragment on the TV or the quizmaster’s device.', 'Escucha el fragmento en la TV o en el dispositivo del anfitrión.')}</p>}
    <div className={`chips scoring-chips${player ? ' is-strip' : ''}`} tabIndex={player ? 0 : undefined} role={player ? 'group' : undefined} aria-label={tr('Puntentelling', 'Scoring', "Puntuación")}>
      <span>{game.questionMode === 'ranking' ? tr('Alleen de exacte volgorde scoort', 'Only the exact order scores', "Solo puntúa el orden exacto")
        : game.questionMode === 'trivia' ? tr('Goed antwoord scoort', 'Correct answer scores', "Puntúa la respuesta correcta")
          : herd ? tr('Meest gegeven antwoord scoort', 'Most common answer scores', 'Puntúa la respuesta más común')
            : tr('Meeste stemmen wint', 'Most votes wins', "Gana la opción más votada")}</span>
      {game.speedBonus && <span>{tr('Bonus voor een juist antwoord in de eerste helft', 'Bonus for a correct answer in the first half', "Bonificación por acertar en la primera mitad del tiempo")}</span>}
      {game.doublePoints && <span>{tr('Dubbele punten', 'Double points', "Puntos dobles")}</span>}
      {game.unanimityBonus && <span>{tr('Unanimiteitsbonus', 'Unanimity bonus', "Bonificación por unanimidad")}</span>}
      {game.multiplier > 1 && <span>{game.multiplier}× {tr('rondepunten', 'round points', "puntos de ronda")}</span>}
      {game.prepared && <span>{(game.anonymousResults ?? game.anonymous) ? tr('Anoniem', 'Anonymous', "Anónimo")
        : herd ? tr('Antwoorden zichtbaar na de uitslag', 'Answers shown after reveal', 'Respuestas visibles tras revelar resultados')
          : tr('Stemmen zichtbaar na de uitslag', 'Votes shown after reveal', "Votos visibles tras revelar resultados")}</span>}
      {game.socialMode && <span>{tr('Borrelquiz · alcoholvrij kan', 'Social quiz · alcohol optional', "Concurso social · alcohol opcional")}</span>}
    </div>
    {player && !game.result && <details className="scoring-help">
      <summary>{tr('Hoe werkt de puntentelling?', 'How does scoring work?', "¿Cómo se puntúa?")}</summary>
      <p>{game.questionMode === 'ranking'
        ? tr('Alleen de volledige juiste volgorde levert een punt op.', 'Only the complete correct order earns a point.', "Solo el orden completo correcto da un punto.")
        : game.questionMode === 'trivia'
          ? tr('Alleen het juiste antwoord levert een punt op.', 'Only the correct answer earns a point.', "Solo la respuesta correcta da un punto.")
          : herd
            ? tr('Typ een kort antwoord. Iedereen die hetzelfde typt als de grootste groep spelers, krijgt één punt. Hoofdletters, accenten, leestekens en een lidwoord vooraan tellen niet mee. Minstens twee spelers moeten hetzelfde hebben getypt; bij een gelijke stand scoren alle bovenste antwoorden.',
              'Type a short answer. Everyone who types the same as the largest group of players earns one point. Capitals, accents, punctuation and a leading article do not matter. At least two players must have typed the same thing; all tied top answers score.',
              'Escribe una respuesta corta. Todos los que escriben lo mismo que el grupo más numeroso suman un punto. Las mayúsculas, los acentos, los signos de puntuación y un artículo inicial no cuentan. Al menos dos participantes deben haber escrito lo mismo; si hay empate, puntúan todas las respuestas empatadas en primer lugar.')
          : tr('Kies een van de antwoorden met de meeste stemmen voor één punt. Bij een gelijke stand scoren alle bovenste antwoorden.',
            'Choose one of the answers with the most votes to earn one point. All tied top answers score.', "Elige una de las respuestas más votadas para sumar un punto. Todas las respuestas empatadas en primer lugar puntúan.")}</p>
      <p>{herd
        ? tr('Je kunt je antwoord wijzigen tot het stemmen sluit; je laatste antwoord telt. Zonder antwoord krijg je geen punten.',
          'You can change your answer until voting closes; your last answer counts. Without an answer, you earn no points.', 'Puedes cambiar tu respuesta hasta que termine la votación; cuenta la última. Si no respondes, no sumas puntos.')
        : tr('Je kunt je stem wijzigen tot het stemmen sluit; je laatste stem telt. Zonder stem krijg je geen punten.',
          'You can change your vote until voting closes; your last vote counts. Without a vote, you earn no points.', 'Puedes cambiar tu voto hasta que termine la votación; cuenta el último. Si no votas, no sumas puntos.')}</p>
      {game.unanimityBonus && <p>{herd
        ? tr('Typt iedereen hetzelfde antwoord en scoor je, dan krijg je één bonuspunt.',
          'If everyone types the same answer and you score, you earn one bonus point.', 'Si todos escriben la misma respuesta y tú puntúas, sumas un punto extra.')
        : tr('Kiest iedereen hetzelfde en scoor je, dan krijg je één bonuspunt.',
          'If everyone chooses the same answer and you score, you earn one bonus point.', "Si todos eligen la misma respuesta y tú puntúas, sumas un punto extra.")}</p>}
      {game.speedBonus && <p>{tr('Een juist antwoord in de eerste helft van de tijd levert één bonuspunt op.',
        'A correct answer in the first half of the time earns one bonus point.', "Una respuesta correcta en la primera mitad del tiempo da un punto extra.")}</p>}
      {(game.doublePoints || game.multiplier > 1) && <p>{tr('De getoonde vermenigvuldigers gelden ook voor bonuspunten.',
        'The displayed multipliers also apply to bonus points.', "Los multiplicadores mostrados también se aplican a las bonificaciones.")}</p>}
      {(game.canUseJoker || game.myJokerPlayed) && <p>{tr('Een joker verdubbelt je vraagpunten en wordt ook bij nul punten verbruikt.',
        'A joker doubles your points for this question and is used even if you score zero.', "Un comodín duplica tus puntos en esta pregunta y se consume aunque no puntúes.")}</p>}
    </details>}
    {game.phase === 'Paused' && <p className={tv ? 'notice tv-banner' : 'notice'} role="status">{tv && game.musicFragment
      ? tr('Luister goed… de tijd staat stil.', 'Listen closely… the clock is stopped.', 'Escucha bien… el tiempo está parado.')
      : tr('De vraag is gepauzeerd.', 'The question is paused.', "La pregunta está en pausa.")}</p>}
    {(game.phase === 'VotingClosed' || (game.phase === 'QuestionActive' && !answersOpen)) &&
      <p className={tv ? 'notice tv-banner' : 'notice'} role="status">{herd
        ? tr('Antwoorden gesloten. Wacht op de uitslag.', 'Answers are closed. Wait for the reveal.', "Las respuestas han terminado. Espera a que se revelen los resultados.")
        : tr('Stemmen gesloten. Wacht op de uitslag.', 'Voting is closed. Wait for the reveal.', "La votación ha terminado. Espera a que se revelen los resultados.")}</p>}
    {!player && progress}
    {player && chosen && <p className="notice" role="status">{tr(`Je koos ${chosen.name} ✓`, `You chose ${chosen.name} ✓`, `Has elegido ${chosen.name} ✓`)}</p>}
    {player && herd && game.myAnswer && !game.result && <p className="notice" role="status">{tr(`Je antwoord: ${game.myAnswer} ✓`, `Your answer: ${game.myAnswer} ✓`, `Tu respuesta: ${game.myAnswer} ✓`)}</p>}
    {herd && !player && (game.phase === 'QuestionActive' || game.phase === 'Paused') && <p className="lead mt-4">{tr(
      'Typ op je telefoon een kort antwoord. Wie hetzelfde antwoord heeft als de meeste anderen, scoort.',
      'Type a short answer on your phone. Everyone who matches the most common answer scores.',
      'Escribe una respuesta corta en tu teléfono. Puntúan quienes coinciden con la respuesta más común.')}</p>}
    {player && game.hasRanked && <p className="notice" role="status">{tr('Je volgorde is ingestuurd.', 'Your order was submitted.', "Tu orden se ha enviado.")}</p>}
    {player && game.hasRanked && !editing && !game.result && sentOrder(game).length > 0 && <>
      <p className="muted mt-2">{tr('Jouw volgorde', 'Your order', 'Tu orden')}</p>
      <ol className="list-decimal list-inside break-words" aria-label={tr('Jouw volgorde', 'Your order', 'Tu orden')}>
        {sentOrder(game).map(answer => <li key={answer.id}>{answer.name}</li>)}
      </ol>
    </>}
    {canRevise && <button type="button" className="button mt-2" onClick={() => setEditingKey(questionKey)}>
      {herd ? tr('Wijzig antwoord', 'Change answer', 'Cambiar respuesta') : tr('Wijzig volgorde', 'Change order', 'Cambiar orden')}</button>}
    {game.myJokerPlayed && <p className="notice" role="status">{tr('Joker ingezet voor deze vraag.', 'Joker played for this question.', "Comodín usado en esta pregunta.")}</p>}
    {player && answersOpen && game.canUseJoker && !chosen && !game.hasRanked && !game.myAnswer &&
      <label className="check mt-4"><input type="checkbox" checked={joker} disabled={busy} onChange={event => setJoker(event.target.checked)} />
        {tr('Zet mijn joker in (×2)', 'Play my joker (×2)', "Usar mi comodín (×2)")}</label>}
    {player && !game.mayVote && answersOpen && <p className="notice">{tr('Je kunt vanaf de volgende vraag stemmen.', 'You can vote starting with the next question.', "Podrás votar a partir de la siguiente pregunta.")}</p>}
    {game.questionMode === 'ranking' && !game.result && (player && game.mayVote && (!game.hasRanked || editing)
      ? <Ranking answers={editing && sentOrder(game).length ? sentOrder(game) : game.answers} busy={busy || !answersOpen} onSubmit={submitVote} />
      : !player && <ul className="chips">{game.answers.map(answer => <li key={answer.id}>{answer.name}</li>)}</ul>)}
    {typing && <HerdForm busy={busy || !answersOpen} initial={game.myAnswer ?? ''}
      onSubmit={text => void Promise.resolve(onType(text, joker && game.canUseJoker)).then(ok => { if (ok !== false) setEditingKey(null); })} />}
    {player && verdict}
    {player && results}
    {interactive && answersOpen && game.questionMode !== 'open' &&
      <p className="muted vote-final">{tr('Je kunt je keuze nog wijzigen tot het stemmen sluit.', 'You can change your choice until voting closes.', 'Puedes cambiar tu elección hasta que termine la votación.')}</p>}
    {interactive &&
      <AnswerChoices style={game.answerStyle} answers={game.answers} busy={busy} chosenId={game.myVote ?? undefined} onPick={submitVote}
        changeable={answersOpen}
        correctIds={game.questionMode === 'trivia' && game.result ? game.result.distribution.filter(entry => entry.winner).map(entry => entry.playerId) : undefined} />}
    {player && progress}
    {game.questionMode !== 'ranking' && !player && !game.result && game.answers.length > 0 &&
      <AnswerDisplay style={game.answerStyle} answers={game.answers} people={tv ? game.players : undefined} />}
    {!player && results}  </section>;
}

function PromptMedia({ media, live }: { media: QuestionMedia; live?: boolean }) {
  const [failed, setFailed] = useState(false);
  const onError = () => setFailed(true);
  const image = media.kind === 'image' || media.kind === 'memory';
  const videoId = media.kind === 'youtube' ? /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/.exec(media.url)?.[1] : undefined;
  // A Chromecast has nothing to click, so the question's media starts by itself there, muted when the TV insists.
  const autoPlays = Boolean(live) && onCastReceiver();
  const player = useRef<HTMLMediaElement | null>(null);
  const [sound, setSound] = useState<'on' | 'muted' | 'blocked'>('on');
  const playerRef = useCallback((element: HTMLMediaElement | null) => { player.current = element; }, []);
  useEffect(() => {
    const element = player.current;
    if (!autoPlays || !element) return;
    void element.play().catch((error: unknown) => {
      if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') return;
      if (!(element instanceof HTMLVideoElement)) { setSound('blocked'); return; }
      element.muted = true;
      void element.play().then(() => setSound('muted'), () => setSound('blocked'));
    });
  }, [autoPlays]);
  return <figure className="question-media">
    {failed || (media.kind === 'youtube' && !videoId)
      ? <p className="notice" role="status">{tr('De media konden niet worden geladen.', 'The media could not be loaded.', "No se pudo cargar el contenido multimedia.")}</p>
      : videoId ? <YouTubePlayer videoId={videoId} title={media.description} autoPlay={autoPlays} />
        : image ? <img src={media.url} alt={media.description} referrerPolicy="no-referrer" onError={onError} />
          : media.kind === 'audio' ? <audio ref={playerRef} src={media.url} controls preload="none" aria-label={media.description} onError={onError} />
            : <video ref={playerRef} src={media.url} controls playsInline preload="none" aria-label={media.description} onError={onError} />}
    {sound !== 'on' && <p className="notice" role="status">{sound === 'muted'
      ? tr('Deze tv speelt de video zonder geluid af.', 'This TV plays the video without sound.', 'Esta TV reproduce el vídeo sin sonido.')
      : tr('Deze tv blokkeert automatisch afspelen.', 'This TV blocks automatic playback.', 'Esta TV bloquea la reproducción automática.')}</p>}
    {(media.kind !== 'image' || failed) && <figcaption className="muted mt-2">{media.description}</figcaption>}
  </figure>;
}

function YouTubePlayer({ videoId, title, autoPlay }: { videoId: string; title: string; autoPlay: boolean }) {
  const receiver = onCastReceiver();
  const [open, setOpen] = useState(receiver);
  // Opened with a remote on the TV: nobody can click inside the player, so it starts right away.
  const [remote, setRemote] = useState(false);
  const starts = autoPlay || remote;
  return <>
    {!receiver && <button className="button" type="button" aria-expanded={open} onClick={event => {
      setRemote(event.detail === 0 && Boolean(event.currentTarget.closest('.tv-stage')));
      setOpen(!open);
    }}>
      {open ? tr('YouTube-speler sluiten', 'Close YouTube player', "Cerrar reproductor de YouTube") : tr('YouTube-speler laden', 'Load YouTube player', "Cargar reproductor de YouTube")}
    </button>}
    {open && <>
      <iframe className="mt-2" title={title} src={`https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1${starts ? '&autoplay=1' : ''}`}
        referrerPolicy="strict-origin-when-cross-origin" allow={starts ? 'autoplay; encrypted-media' : 'encrypted-media'} allowFullScreen />
      {!receiver && <a className="text-link" href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer">
        {tr('Open op YouTube', 'Open on YouTube', "Abrir en YouTube")}
      </a>}
    </>}
  </>;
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
    <p className="muted">{tr('Gebruik de pijlen om de antwoorden te verplaatsen.', 'Use the arrows to move the answers.', "Usa las flechas para mover las respuestas.")}</p>
    <ol className="ranking-list mt-3">{ordered.map((answer, index) => <li key={answer.id}>
      <span>{index + 1}. {answer.name}</span>
      <button type="button" className="button" disabled={busy || index === 0} onClick={() => move(index, -1)}
        aria-label={tr(`Verplaats ${answer.name} omhoog`, `Move ${answer.name} up`, `Subir ${answer.name}`)}>↑</button>
      <button type="button" className="button" disabled={busy || index === ordered.length - 1} onClick={() => move(index, 1)}
        aria-label={tr(`Verplaats ${answer.name} omlaag`, `Move ${answer.name} down`, `Bajar ${answer.name}`)}>↓</button>
    </li>)}</ol>
    <button className="button primary mt-4" disabled={busy || ordered.length === 0}>{tr('Volgorde insturen', 'Submit order', "Enviar orden")}</button>
  </form>;
}

function Results({ game, result, tv }: { game: Game; result: NonNullable<Game['result']>; tv: boolean }) {
  const winners = result.distribution.filter(entry => entry.winner);
  const mine = result.leaderboard.find(entry => entry.playerId === game.myPlayerId);
  const herd = game.questionMode === 'herd';
  const style = tv && (result.distribution.length > 4 || result.distribution.some(entry => entry.name.length > 20)) ? 'bars' : game.revealStyle;
  const [staged] = useState(() => style !== 'bars' && winners.length > 0 && !result.correctOrder && !prefersReducedMotion());
  const [phase, setPhase] = useState<'playing' | 'finished' | 'skipped'>(staged ? 'playing' : 'skipped');
  const playing = phase === 'playing';
  const finish = useCallback(() => setPhase(current => current === 'playing' ? 'finished' : current), []);
  // The TV has no skip button: OK on the remote shows the result at once.
  useEffect(() => {
    if (!tv || !playing) return;
    const skip = (event: KeyboardEvent) => {
      if ((event.key !== 'Enter' && event.key !== ' ') || (event.target as Element | null)?.closest?.('a, button, input, select, textarea, summary')) return;
      event.preventDefault();
      event.stopPropagation();
      setPhase('skipped');
    };
    window.addEventListener('keydown', skip, true);
    return () => window.removeEventListener('keydown', skip, true);
  }, [tv, playing]);
  const shownAnswers = herd ? Math.max(tv ? 5 : 8, winners.length) : tv ? 5 : result.distribution.length;
  const distribution = result.distribution.slice(0, shownAnswers);
  const hiddenAnswers = result.distribution.length - distribution.length;
  const standings = tv ? result.leaderboard.slice(0, 5) : result.leaderboard;
  const unseen = result.leaderboard.length - standings.length;
  const faces = voterFaces(result, game.players);
  const winnerNames = winners.map(entry => entry.name).join(' & ');
  const winnerLine = herd
    ? winners.length > 0 ? `${tr('Meest gegeven antwoord', 'Most common answer', "Respuesta más común")}: ${winnerNames}`
      : game.voteCount > 0 ? tr('Niemand had hetzelfde antwoord. Geen punten dit keer.', 'Nobody had the same answer. No points this time.', "Nadie coincidió. Sin puntos esta vez.")
        : tr('Geen antwoorden, geen punten.', 'No answers, no points.', "Sin respuestas, sin puntos.")
    : winners.length > 0 ? `${game.questionMode === 'trivia' ? tr('Juist antwoord', 'Correct answer', "Respuesta correcta") : tr('Winnaar', 'Winner', "Ganador")}: ${winnerNames}`
      : tr('Geen stemmen, geen winnaar.', 'No votes, no winner.', "Sin votos, no hay ganador.");
  return <div className="results" data-playing={playing || undefined}>
    <div>
      <h2>{tr('De uitslag', 'Results', "Resultados")}</h2>
      {staged && style !== 'bars' && phase !== 'skipped' && <RevealStage style={style} entries={result.distribution}
        trivia={game.questionMode === 'trivia'} herd={herd} onDone={finish} />}
      {playing && <>
        <p className="sr-only" role="status">{tr('De uitslag wordt onthuld…', 'The result is being revealed…', "Se está revelando el resultado…")}</p>
        {!tv && <button type="button" className="button mt-3" onClick={() => setPhase('skipped')}>{tr('Animatie overslaan', 'Skip animation', "Omitir animación")}</button>}
      </>}
      {!playing && (result.correctOrder ? <>
        <h3 className="mt-3 font-bold">{tr('Juiste volgorde', 'Correct order', "Orden correcto")}</h3>
        <ol className={`list-decimal list-inside ${style === 'bars' ? '' : 'reveal-cascade'}`}>{result.correctOrder.map((answer, index) =>
          <li key={answer} style={{ '--i': index } as CSSProperties}>{answer}</li>)}</ol>
        <p className="notice">{tr(`${result.correctCount} van ${game.voteCount} juist`, `${result.correctCount} of ${game.voteCount} correct`, `${result.correctCount} de ${game.voteCount} respuestas correctas`)}</p>
      </> : <>
        <p className="notice winner-line">{winnerLine}</p>
        {result.unanimous && <p className="mt-2">{herd
          ? tr('Iedereen typte hetzelfde antwoord. Bonus!', 'Everyone typed the same answer. Bonus!', "Todos escribieron la misma respuesta. ¡Bonificación!")
          : tr('Iedereen koos hetzelfde. Bonus!', 'Everyone picked the same answer. Bonus!', "Todos eligieron la misma respuesta. ¡Bonificación!")}</p>}
        {result.speedBonusCount > 0 && <p className="mt-2">{tr(`Snelheidsbonus toegekend: ${result.speedBonusCount}`, `Speed bonuses awarded: ${result.speedBonusCount}`, `Bonificaciones por rapidez: ${result.speedBonusCount}`)}</p>}
        <LonePickCallout game={game} result={result} tv={tv} />
        {!tv && <VersusGroup game={game} result={result} />}
        {!tv && herd && game.myPlayerId !== null && game.mayVote && game.voteCount > 0 && <HerdVerdict points={game.myPoints} />}
        <ul className="chart" aria-label={herd ? tr('Antwoordverdeling', 'Answer distribution', "Distribución de respuestas") : tr('Stemverdeling', 'Vote distribution', "Distribución de votos")}>
          {distribution.map((entry, index) => <li key={entry.playerId}>
            <div className="flex justify-between gap-3"><span className="chart-name">{entry.name}<Faces people={faces.get(entry.name) ?? []} limit={tv ? 6 : 8} /></span><strong>{entry.votes}</strong></div>
            <div className="bar" aria-hidden="true">
              <div className={entry.winner ? 'winning' : ''} style={{ width: `${game.voteCount ? entry.votes / game.voteCount * 100 : 0}%`, '--i': index } as CSSProperties} />
            </div>
          </li>)}
        </ul>
        {hiddenAnswers > 0 && <p className="muted mt-2">{tr(`+${hiddenAnswers} andere antwoorden`, `+${hiddenAnswers} other answers`, `+${hiddenAnswers} respuestas más`)}</p>}
      </>)}
    </div>
    <div hidden={playing}>
      <h2>{tr('Scorebord', 'Leaderboard', "Clasificación")}</h2>
      {mine && <p className="notice">{tr('Jouw score', 'Your score', "Tu puntuación")}: {mine.score}{game.prepared && <> (+{game.myPoints})</>}</p>}
      <Scoreboard rows={standings} all={result.leaderboard} you={game.myPlayerId} players={tv ? game.players : undefined} />
      {tv && unseen > 0 && <p className="muted">{tr(`en nog ${unseen} andere spelers`, `and ${unseen} more players`, `y ${unseen} jugadores más`)}</p>}
      {!tv && <TeamScores rows={game.teamLeaderboard} />}
      {!tv && result.individualVotes && result.individualVotes.length > 0 && <details className="mt-4">
        <summary>{tr('Individuele stemmen', 'Individual votes', "Votos individuales")}</summary>
        <ul className="mt-2">{result.individualVotes.map((vote, index) => <li key={index}>{vote.player} → {vote.answer}</li>)}</ul>
      </details>}
    </div>
  </div>;
}

function Intro({ game, host }: { game: Game; host: boolean }) {
  return <section className="panel stage">
    <p className="eyebrow">{tr('Ronde', 'Round', "Ronda")} {game.roundNumber}/{game.roundCount} · {tr('Vraag', 'Question', "Pregunta")} {game.questionNumber}/{game.questionCount}</p>
    <h1>{game.phase === 'RoundIntroduction' ? game.roundName : tr('Klaar voor de volgende vraag?', 'Ready for the next question?', "¿Listos para la siguiente pregunta?")}</h1>
    {game.phase === 'RoundIntroduction' && game.multiplier > 1 && <p className="notice">{tr('Bonusronde', 'Bonus round', "Ronda de bonificación")} · {game.multiplier}× {tr('punten', 'points', "puntos")}</p>}
    {game.phase === 'RoundIntroduction' && game.roundDescription && <p className="lead">{game.roundDescription}</p>}
    {host ? <p className="notice">{game.question}</p>
      : <p className="muted">{tr('Pak je telefoon erbij, zo gaat de vraag open.', 'Grab your phone, the question opens in a moment.', "Coge tu teléfono, la pregunta se abrirá enseguida.")}</p>}
  </section>;
}

function FinalStandings({ game, tv, player }: { game: Game; tv: boolean; player: boolean }) {
  const final = game.phase === 'GameFinished';
  const rows = game.leaderboard ?? [];
  // The TV lists everyone who is not already named on the podium.
  const onPodium = tv && final ? podiumShown(rows, true) : null;
  const listed = onPodium ? rows.filter(entry => !onPodium.has(entry.playerId)) : rows;
  const comeback = final && game.comebackSpotlight ? game.highlights?.find(item => item.key === 'comeback') : null;
  return <section className={`panel ${final ? 'stage final-stage' : ''}`}>
    <p className="eyebrow">{game.title}</p>
    <h1>{final ? tr('Jullie podium', 'Your podium', "Tu podio") : tr('Zo staat het ervoor', 'How it stands', "Así va la partida")}</h1>
    {!final && game.nextRoundName && <p className="next-up"><span>{tr('Straks', 'Up next', "A continuación")}</span>{game.nextRoundName}</p>}
    {final && !tv && game.myNight && <MyNight night={game.myNight} players={rows.length} />}
    {final && rows.length > 0 && <Podium rows={rows} players={game.players} tv={tv} />}
    {comeback && <p className="notice comeback-spotlight"><strong>{tr('Comeback van de avond', 'Comeback of the night', "Remontada de la noche")}</strong>
      {' · '}{comeback.value} · {tr(`${comeback.count} ${comeback.count === 1 ? 'plaats' : 'plaatsen'} gestegen`,
        `up ${comeback.count} ${comeback.count === 1 ? 'place' : 'places'}`, `ha subido ${comeback.count} puesto${comeback.count === 1 ? '' : 's'}`)}</p>}
    {final && rows.length > 0 && <div className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, index) =>
      <i key={index} style={{ left: `${7 * index}%`, animationDelay: `${(index % 5) * 90}ms` }} />)}</div>}
    <Scoreboard rows={listed} all={rows} you={game.myPlayerId} crowns={!final} players={tv ? game.players : undefined}
      columns={tv ? tvColumns(listed.length) : 1} />
    <TeamScores rows={game.teamLeaderboard} />
    {final && !tv && game.evening && <EveningOverview stats={game.evening} highlights={game.highlights ?? []} />}
    {final && !tv && game.evening && <FinaleCard stats={game.evening} />}
    {final && player && <ContactSignup />}
    {final && player && <HostInvite />}
  </section>;
}

// The host's finale is already long: feedback and the next-evening links wait in one collapsed section.
function WrapUp({ host, children }: { host: boolean; children: ReactNode }) {
  if (!host) return <>{children}</>;
  return <details className="host-wrapup">
    <summary>{tr('Afsluiten: feedback en volgende avond', 'Wrap up: feedback and next evening', 'Para cerrar: opinión y próxima velada')}</summary>
    {children}
  </details>;
}

function Recap({ game, host, busy, onControl }: { game: Game; host: boolean; busy: boolean;
  onControl: (action: Control, name?: string) => void }) {
  const cards = game.highlights ?? [];
  const index = Math.min(Math.max(0, game.highlightIndex ?? 0), Math.max(0, cards.length - 1));
  const slide = cards[index];
  const answer = game.answerHistory?.find(item => item.number === slide?.questionNumber);
  return <section className="panel stage">
    <p className="eyebrow">{tr('Wat jullie onthouden', 'What you’ll remember', "Lo que recordaréis")} {cards.length > 0 && `${index + 1}/${cards.length}`}</p>
    {slide ? <div key={index} className="recap-slide">
      <h1>{highlightLabel(slide.key)}</h1>
      <p className="lead">{slide.value}</p>
      <p className="recap-count">{slide.count}{slide.key === 'unanimous' || slide.key === 'controversial' ? '%' : ''}</p>
      <p className="recap-explanation">{highlightExplanation(slide)}</p>
      {answer && <AnswerSummary answer={answer} />}
    </div> : <h1>{tr('Er zijn geen stemmen om samen te vatten.', 'There are no votes to recap.', "No hay votos que resumir.")}</h1>}
    {host && <div className="actions recap-actions">
      {index > 0 && <button type="button" className="button" disabled={busy} onClick={() => onControl('previousHighlight')}>
        {tr('Vorig hoogtepunt', 'Previous highlight', "Momento destacado anterior")}</button>}
      {answer && <button type="button" className="button" disabled={busy}
        onClick={() => onControl('showAnswerReview', String(answer.number))}>{tr('Bespreek deze vraag op tv', 'Discuss this question on TV', "Comentar esta pregunta en TV")}</button>}
    </div>}
  </section>;
}
