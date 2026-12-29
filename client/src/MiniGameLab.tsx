import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useId, useRef, useState } from 'react';
import { errorMessage, hostApi, type HostAuth, type MiniGameDefinition, type MiniGameDifficulty } from './api';
import { tr } from './language';
import { miniGameCatalog, miniGameLevels } from './miniGameCatalog';
import { MiniGameArt } from './MiniGameArt';
import { LevelPicker, MiniGameSandbox, gameDescription, gameName, levelName } from './PracticeSandbox';
import { ThemeSelector } from './ThemeSelector';

// The QR code opens the public sandbox on the origin the quizmaster is using, so it also works on the production domain.
const practiceUrl = (game: MiniGameDefinition, level: MiniGameDifficulty) =>
  new URL(`/?minigame=${game.id}&level=${level}`, location.origin).href;

function PhoneQr({ game, level }: { game: MiniGameDefinition; level: MiniGameDifficulty }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const panel = useId();
  const url = practiceUrl(game, level);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(tr('Link gekopieerd.', 'Link copied.', 'Enlace copiado.'));
    } catch {
      setCopied(tr('Kopiëren lukt niet. Selecteer de link hierboven.', 'Copying is not possible. Select the link above.', 'No se puede copiar. Selecciona el enlace de arriba.'));
    }
  }
  return <div className="lab-qr-wrap">
    <button type="button" className="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
      {tr('QR voor je telefoon', 'QR for your phone', 'QR para tu teléfono')}<span className="sr-only">: {gameName(game)}</span>
    </button>
    <div id={panel} className="lab-qr" hidden={!open}>
      {open && <>
        <QRCodeSVG value={url} size={176} marginSize={3}
          title={tr(`Scan om ${gameName(game)} op je telefoon te proberen`, `Scan to try ${gameName(game)} on your phone`, `Escanea para probar ${gameName(game)} en tu teléfono`)} />
        <p className="lab-qr-text">{tr(`Scan met de camera van je telefoon om ${gameName(game)} op niveau ${levelName(level)} te proberen. Je hoeft niet in te loggen.`,
          `Scan with your phone camera to try ${gameName(game)} at the ${levelName(level)} level. No sign-in needed.`,
          `Escanea con la cámara del teléfono para probar ${gameName(game)} en el nivel ${levelName(level)}. No hace falta iniciar sesión.`)}</p>
        <p className="lab-url"><code>{url}</code></p>
        <div className="actions">
          <button type="button" className="button button-quiet" onClick={() => void copy()}>{tr('Kopieer link', 'Copy link', 'Copiar enlace')}</button>
          <a className="button button-quiet" href={url} target="_blank" rel="noopener noreferrer">{tr('Open in nieuw tabblad', 'Open in a new tab', 'Abrir en una pestaña nueva')}</a>
        </div>
        <p className="lab-copied" role="status">{copied}</p>
      </>}
    </div>
  </div>;
}

export function MiniGameLab() {
  const [auth, setAuth] = useState<HostAuth | null>(null);
  const [error, setError] = useState('');
  const [levels, setLevels] = useState(() => {
    const requested = new URLSearchParams(location.search);
    const requestedGame = requested.get('game');
    const requestedLevel = miniGameLevels.find(level => level === requested.get('level'));
    return Object.fromEntries(miniGameCatalog.map(game => [game.id, game.id === requestedGame && requestedLevel ? requestedLevel : game.difficulty])) as Record<string, MiniGameDifficulty>;
  });
  const [timed, setTimed] = useState(true);
  const [playing, setPlaying] = useState<string | null>(() => miniGameCatalog.find(game => game.id === new URLSearchParams(location.search).get('game'))?.id ?? null);
  const root = useRef<HTMLDivElement>(null);
  const returnTo = useRef<string | null>(null);

  useEffect(() => {
    document.title = `${tr('Minigames uitproberen', 'Try out mini-games', 'Probar minijuegos')} · Roundmates`;
    hostApi.auth().then(setAuth, failure => setError(errorMessage(failure)));
  }, []);
  useEffect(() => {
    if (playing) {
      const heading = root.current?.querySelector<HTMLElement>('.mini-round h1');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus();
    } else if (returnTo.current) {
      root.current?.querySelector<HTMLElement>(`[data-game="${returnTo.current}"] .lab-play`)?.focus();
      returnTo.current = null;
    }
  }, [playing]);

  const current = miniGameCatalog.find(game => game.id === playing);
  const setLevel = (game: MiniGameDefinition) => (level: MiniGameDifficulty) => setLevels(all => ({ ...all, [game.id]: level }));
  const timer = <label className="check"><input type="checkbox" checked={timed} onChange={event => setTimed(event.target.checked)} />
    {tr('Met tijdslimiet, zoals in een quiz', 'With a time limit, as in a quiz', 'Con límite de tiempo, como en un concurso')}</label>;

  return <div className="lab" ref={root}>
    {error && <p className="error" role="alert">{error}</p>}
    {!auth && !error && <p role="status" className="muted">{tr('Minigames laden…', 'Loading mini-games…', 'Cargando minijuegos…')}</p>}
    {auth && !auth.authenticated && <section className="panel">
      <p className="eyebrow">{tr('Quizmaster', 'Quizmaster', 'Anfitrión')}</p>
      <h1>{tr('Minigames uitproberen', 'Try out mini-games', 'Probar minijuegos')}</h1>
      <p className="lead">{tr('Meld je aan als quizmaster om de minigames uit te proberen.', 'Sign in as a quizmaster to try out the mini-games.',
        'Inicia sesión como anfitrión para probar los minijuegos.')}</p>
      <div className="actions">
        {!auth.development && <a className="button primary" href={`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent('/?host=minigames')}`}>
          {tr('Aanmelden met Microsoft', 'Sign in with Microsoft', 'Iniciar sesión con Microsoft')}</a>}
        <a className={auth.development ? 'button primary' : 'button'} href="/?host=dashboard">{tr('Naar de quizbibliotheek', 'Go to the quiz library', 'Ir a la biblioteca de concursos')}</a>
      </div>
    </section>}
    {auth?.authenticated && (current ? <div className="lab-play-view">
      <div className="panel practice-controls">
        <button type="button" className="button button-quiet" onClick={() => { returnTo.current = current.id; setPlaying(null); }}>
          ← {tr('Alle minigames', 'All mini-games', 'Todos los minijuegos')}</button>
        <LevelPicker definition={current} level={levels[current.id]} onChange={setLevel(current)} name="lab-play-level" describe={false} />
        {timer}
        <PhoneQr game={current} level={levels[current.id]} />
      </div>
      <MiniGameSandbox key={`${current.id}-${levels[current.id]}-${timed}`} definition={current} level={levels[current.id]} timed={timed} />
    </div> : <>
      <section className="panel lab-head">
        <div className="lab-head-top">
          <p className="eyebrow">{tr('Quizmaster', 'Quizmaster', 'Anfitrión')}</p>
          <ThemeSelector />
        </div>
        <h1>{tr('Minigames uitproberen', 'Try out mini-games', 'Probar minijuegos')}</h1>
        <p className="lead">{tr('Speel elke minigame zelf, op elk niveau, voordat je hem in een quiz zet. Er is geen kamer nodig en er wordt niets opgeslagen. Met de QR-code probeer je hem ook op je telefoon.',
          'Play every mini-game yourself, at every level, before you put it in a quiz. No room is needed and nothing is saved. Use the QR code to try it on your phone too.',
          'Juega tú mismo cada minijuego, en cada nivel, antes de ponerlo en un concurso. No hace falta una sala y no se guarda nada. Con el código QR también puedes probarlo en tu teléfono.')}</p>
        {timer}
        <p><a className="text-link" href="/?host=dashboard">← {tr('Terug naar de quizbibliotheek', 'Back to the quiz library', 'Volver a la biblioteca de concursos')}</a></p>
      </section>
      <ul className="lab-grid" aria-label={tr('Minigames', 'Mini-games', 'Minijuegos')}>
        {miniGameCatalog.map(game => <li key={game.id} className="panel lab-card" data-game={game.id}>
          <div className="lab-card-top">
            <MiniGameArt id={game.id} className="lab-art" />
            <h2>{gameName(game)}</h2>
          </div>
          <p className="lab-description">{gameDescription(game)}</p>
          <LevelPicker definition={game} level={levels[game.id]} onChange={setLevel(game)} name={`lab-level-${game.id}`} />
          <div className="actions lab-actions">
            <button type="button" className="button primary lab-play" onClick={() => setPlaying(game.id)}>
              {tr('Probeer hier', 'Try it here', 'Pruébalo aquí')}<span className="sr-only">: {gameName(game)}</span></button>
            <PhoneQr game={game} level={levels[game.id]} />
          </div>
        </li>)}
      </ul>
    </>)}
  </div>;
}
