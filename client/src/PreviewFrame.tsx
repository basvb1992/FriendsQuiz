import { QRCodeSVG } from 'qrcode.react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Game, Role } from './api';
import { Shell, Round, Intro, FinalStandings, Lobby, Recap, OpenAnswers } from './App';
import { BonusFinalePanel } from './BonusFinale';
import { setScreenLanguage, tr } from './language';
import { MiniGameRound } from './MiniGameRound';
import { MusicFragment } from './MusicFragment';
import { frameTag, type FrameEvent, type FrameEventBody, type FrameState } from './previewState';
import './preview.css';

const noop = () => undefined;
const noopAsync = async () => true;

function validUrl(value: string | undefined) {
  try { return Boolean(value && new URL(value)); } catch { return false; }
}

// Renders one real screen (TV or phone) from a synthetic Game sent by the builder. It never talks to the server.
export default function PreviewFrame() {
  const view = new URLSearchParams(location.search).get('view') === 'tv' ? 'tv' : 'phone';
  const [state, setState] = useState<FrameState | null>(null);
  const observedAt = useRef(performance.now());
  const tv = view === 'tv';

  function send(event: FrameEventBody) {
    window.parent.postMessage({ tag: frameTag, ...event }, location.origin);
  }

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const data = event.data as Partial<FrameState> | null;
      if (event.origin !== location.origin || event.source !== window.parent || data?.tag !== frameTag || data.type !== 'state') return;
      observedAt.current = performance.now();
      setState(data as FrameState);
    };
    const block = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('message', receive);
    document.addEventListener('click', block, true);
    window.parent.postMessage({ tag: frameTag, type: 'ready' } satisfies FrameEvent, location.origin);
    return () => {
      window.removeEventListener('message', receive);
      document.removeEventListener('click', block, true);
    };
  }, []);

  // Both frames render a <main>; a distinct name keeps the landmarks unique when the page and its frames are inspected together.
  useEffect(() => {
    document.querySelector('main')?.setAttribute('aria-label', tv
      ? tr('Tv-scherm', 'TV screen', 'Pantalla de TV') : tr('Telefoon van een speler', 'A player’s phone', 'Teléfono de un participante'));
  });

  if (!state) return null;
  const { game, remaining, key } = state;
  if (tv) setScreenLanguage(game.quizLanguage);
  const role: Role = tv ? 'screen' : 'player';
  const mediaOk = game.media && validUrl(game.media.url);

  const phaseView: ReactNode =
    game.phase === 'Lobby' ? <Lobby game={game} role={role} showCode={false} busy={false} onTeam={noop} />
    : game.phase === 'RoundIntroduction' || game.phase === 'QuestionReady' ? <Intro game={game} host={false} />
    : game.phase === 'CollectingAnswers'
      ? <OpenAnswers game={game} role={role} remaining={remaining} busy={false} actionError="" slot={null}
        onSuggest={text => send({ type: 'type', text })} onRemove={noop} onAdd={noopAsync} onEdit={noopAsync} onOpen={noop} onClearError={noop} />
    : game.phase === 'BonusFinale' ? <BonusFinalePanel game={game} role={role} />
    : game.phase === 'Highlights' ? <Recap game={game} host={false} busy={false} onControl={noop} />
    : game.phase === 'GameFinished' || game.phase === 'Leaderboard' ? <FinalStandings game={game} tv={tv} player={false} />
    : game.questionMode === 'minigame'
      ? <MiniGameRound game={game} screen={tv} observedAt={observedAt.current} remaining={remaining} busy={false}
        onRefresh={noop} onPlay={async () => { send({ type: 'play' }); return true; }} />
      : <Round game={game} role={role} remaining={remaining} busy={false}
        onVote={choice => send({ type: 'vote', choice })} onType={text => send({ type: 'type', text })} />;

  const fragment = tv && game.musicFragment && mediaOk && game.phase === 'Paused'
    ? <>
      <MusicFragment game={game} role="screen" enabled={false} onEnable={noop} busy={false} onControl={noop} />
      <p className="notice" role="status">{tr('In het voorbeeld wordt geen muziek afgespeeld.', 'No music is played in the preview.', 'En la vista previa no se reproduce música.')}</p>
    </> : null;

  const body = <div key={key} className="room-phase" data-transitions="off">{phaseView}{fragment}</div>;
  return <div className="preview-frame" data-view={view}>
    {tv
      ? <Shell screen bare theme={game.theme}>
        <div className="tv-stage" data-phase={game.phase}>
          <div className="tv-main">{body}</div>
          <aside className="tv-corner" aria-label={tr('Meedoen', 'Join', 'Entrar')}>
            <div className="tv-qr"><QRCodeSVG value={`${location.origin}/?room=${game.code}`} size={160} marginSize={2} bgColor="#ffffff" fgColor="#2A1230"
              title={tr('Scan om mee te doen', 'Scan to join', 'Escanea para entrar')} /></div>
            <p className="room-code">{game.code}</p>
            <p className="tv-url">{location.host}</p>
          </aside>
        </div>
      </Shell>
      : <Shell theme={game.theme} participant bar={<span className="room-code" aria-label={tr('Kamercode', 'Room code', 'Código de sala')}>{game.code}</span>}>
        {body}
      </Shell>}
  </div>;
}
