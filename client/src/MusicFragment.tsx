import { useCallback, useEffect, useRef, useState } from 'react';
import type { FragmentTarget, Game } from './api';
import { tr } from './language';
import { fragmentSeconds, loadYouTubeApi, youtubeVideo, type YouTubePlayer } from './musicFragments';
import { readStartGuide } from './startGuideState';
import { onCastReceiver } from './cast/tvMedia';
import './music-fragment.css';

async function seekAudio(audio: HTMLAudioElement, start: number) {
  if (!audio.seeking && Math.abs(audio.currentTime - start) < .05) return;
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      window.clearTimeout(timeout);
      audio.removeEventListener('seeked', finish);
      if (Math.abs(audio.currentTime - start) < .05) resolve();
      else reject(new Error('The audio start position is not seekable.'));
    };
    const timeout = window.setTimeout(() => {
      audio.removeEventListener('seeked', finish);
      reject(new Error('Seeking the audio timed out.'));
    }, 4000);
    audio.addEventListener('seeked', finish);
    audio.currentTime = start;
    if (!audio.seeking) finish();
  });
}

export function MusicFragment({ game, role, enabled, onEnable, busy, onControl }: {
  game: Game; role: FragmentTarget; enabled: boolean; onEnable: () => void; busy: boolean;
  onControl: (action: 'playFragment' | 'stopFragment', target: FragmentTarget) => void;
}) {
  const media = game.media!;
  const tv = role === 'screen';
  // The Chromecast prepares and plays on the quizmaster's request: there is nothing to click on it.
  const receiver = tv && onCastReceiver();
  const pending = useRef(false);
  // A quizmaster who told the start guide there is no TV plays the fragment on this phone; there is no screen to send it to.
  const phonesOnly = role === 'host' && readStartGuide(game.code)?.tv === 'phones';
  const start = media.fragmentStartSeconds!;
  const end = start + fragmentSeconds;
  const video = media.kind === 'youtube' ? youtubeVideo(media.url) : undefined;
  const videoId = video?.id;
  const audio = useRef<HTMLAudioElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const readyRef = useRef(false);
  const generation = useRef(0);
  const lastRevision = useRef(game.fragmentPlayback?.revision ?? 0);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'idle' | 'ready' | 'playing' | 'finished'>('idle');
  const [error, setError] = useState('');
  const [target, setTarget] = useState<FragmentTarget>(() => phonesOnly ? 'host' : 'screen');
  const allowed = ['Paused', 'QuestionActive', 'CollectingAnswers', 'ResultsRevealed'].includes(game.phase);
  const unavailable = useCallback(() => setError(tr(
    'Het fragment kan niet laden. Controleer de link, starttijd en toestemming om deze media af te spelen.',
    'The fragment could not load. Check the link, start time and permission to play this media.',
    'No se pudo cargar el fragmento. Comprueba el enlace, el inicio y el permiso para reproducir este contenido.')), []);
  const blocked = useCallback(() => setError(receiver ? tr(
    'Deze tv blokkeert automatisch afspelen. Kies bij de quizmaster Dit apparaat en speel het fragment daar.',
    'This TV blocks automatic playback. Choose This device on the host and play the fragment there.',
    'Esta TV bloquea la reproducción automática. Elige Este dispositivo en el anfitrión y reproduce allí el fragmento.') : tr(
    'Afspelen is geblokkeerd. Klik op dit apparaat op Speel fragment hier, of gebruik de zichtbare YouTube-speler.',
    'Playback was blocked. Click Play fragment here on this device, or use the visible YouTube player.',
    'La reproducción está bloqueada. Pulsa Reproducir fragmento aquí en este dispositivo o usa el reproductor visible de YouTube.')), [receiver]);
  const stop = useCallback(() => {
    pending.current = false;
    generation.current++;
    audio.current?.pause();
    if (readyRef.current) player.current?.pauseVideo();
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    readyRef.current = false;
    setReady(false);
    setError('');
    setStatus('idle');
    if (media.kind !== 'youtube') return;
    const element = container.current;
    if (!element || !videoId) { unavailable(); return; }
    void loadYouTubeApi().then(api => {
      if (disposed) return;
      const frame = document.createElement('iframe');
      frame.title = media.description;
      frame.allow = 'autoplay; encrypted-media; fullscreen';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      const query = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1',
        autoplay: '0', start: String(start), end: String(end) });
      frame.src = `https://www.youtube-nocookie.com/embed/${videoId}?${query}`;
      element.append(frame);
      player.current = new api.Player(frame, { events: {
        onReady: event => {
          if (disposed) return;
          event.target.cueVideoById({ videoId, startSeconds: start, endSeconds: end });
          readyRef.current = true;
          setReady(true);
          setStatus('ready');
        },
        onStateChange: event => {
          if (!disposed) setStatus(event.data === 1 ? 'playing' : event.data === 0 ? 'finished' : 'ready');
        },
        onError: () => { if (!disposed) { stop(); unavailable(); } },
        onAutoplayBlocked: () => { if (!disposed) blocked(); },
      } });
    }).catch(() => { if (!disposed) unavailable(); });
    return () => {
      disposed = true;
      generation.current++;
      readyRef.current = false;
      player.current?.destroy();
      player.current = null;
      element.replaceChildren();
    };
  }, [enabled, attempt, media.kind, media.description, start, end, videoId, unavailable, blocked, stop]);

  const play = useCallback(async () => {
    if (!allowed) return;
    setError('');
    if (!readyRef.current) {
      setError(tr('Bereid eerst dit apparaat voor en vraag de quizmaster het fragment opnieuw te starten.',
        'Prepare this device first, then ask the host to replay the fragment.',
        'Prepara primero este dispositivo y pide al anfitrión que vuelva a iniciar el fragmento.'));
      return;
    }
    const current = ++generation.current;
    if (player.current && videoId) {
      const frame = container.current?.querySelector('iframe');
      frame?.scrollIntoView({ block: 'center' });
      const rect = frame?.getBoundingClientRect();
      if (!rect || Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0)) *
        Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0)) < rect.width * rect.height / 2) {
        setError(tr('Breng de YouTube-speler in beeld en speel het fragment opnieuw.',
          'Bring the YouTube player into view and replay the fragment.',
          'Muestra el reproductor de YouTube y vuelve a reproducir el fragmento.'));
        return;
      }
      player.current.loadVideoById({ videoId, startSeconds: start, endSeconds: end });
    } else if (audio.current) {
      const element = audio.current;
      try { await seekAudio(element, start); }
      catch {
        if (generation.current === current) setError(tr(
          'De starttijd kon niet worden geladen. Gebruik een audiobestand dat zoeken ondersteunt, of kies een andere starttijd.',
          'The start position could not load. Use an audio file that supports seeking, or choose another start time.',
          'No se pudo cargar el inicio. Usa un archivo de audio que permita buscar o elige otro inicio.'));
        return;
      }
      if (generation.current !== current) return;
      try { await element.play(); }
      catch { if (generation.current === current) blocked(); }
    }
  }, [allowed, blocked, videoId, start, end]);

  useEffect(() => {
    const request = game.fragmentPlayback;
    if (!request || request.revision === lastRevision.current) return;
    lastRevision.current = request.revision;
    stop();
    if (request.target !== role || !request.requestedUtc) return;
    if (Date.parse(game.serverNow) - Date.parse(request.requestedUtc) > 30_000) {
      setError(tr('Dit afspeelverzoek is verlopen. Vraag de quizmaster het fragment opnieuw te starten.',
        'This playback request has expired. Ask the host to replay the fragment.',
        'Esta solicitud de reproducción ha caducado. Pide al anfitrión que vuelva a iniciar el fragmento.'));
      return;
    }
    if (receiver && !readyRef.current) {
      pending.current = true;
      if (!enabled) onEnable();
      return;
    }
    void play();
  }, [game.fragmentPlayback, game.serverNow, role, play, stop, receiver, enabled, onEnable]);

  useEffect(() => {
    if (!ready || !pending.current) return;
    pending.current = false;
    void play();
  }, [ready, play]);

  // Audio needs no third party, so the Chromecast can have it ready before the quizmaster presses play.
  useEffect(() => {
    if (receiver && !enabled && media.kind !== 'youtube') onEnable();
  }, [receiver, enabled, media.kind, onEnable]);

  useEffect(() => {
    if (!allowed) stop();
  }, [allowed, stop]);

  useEffect(() => {
    if (status !== 'playing') return;
    const timer = window.setInterval(() => {
      const position = player.current?.getCurrentTime() ?? audio.current?.currentTime ?? 0;
      if (position >= end) { stop(); setStatus('finished'); }
    }, 50);
    return () => window.clearInterval(timer);
  }, [status, end, stop]);

  useEffect(() => {
    const element = audio.current;
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      generation.current++;
      element?.pause();
      document.removeEventListener('visibilitychange', hide);
    };
  }, [enabled, attempt, stop]);

  const source = new URL(media.url);
  source.hash = `t=${start},${end}`;
  return <section className="panel music-fragment question-media" data-playing={status === 'playing' || undefined}
    aria-label={tr('Muziekfragment', 'Music fragment', 'Fragmento musical')}>
    <h2>{tr('Muziekfragment', 'Music fragment', 'Fragmento musical')}{!tv && ' · 15 s'}</h2>
    <p className="muted">{tv ? media.description : `${media.description} · ${start}–${end} s`}</p>
    {role === 'host' && <>
      <p>{game.phase === 'Paused' ? tr(
        'De antwoordtijd staat stil. Speel het fragment en kies daarna Verder spelen om de stemming te openen.',
        'The answer timer is paused. Play the fragment, then choose Resume to open voting.',
        'El tiempo de respuesta está en pausa. Reproduce el fragmento y pulsa Reanudar para abrir la votación.') : phonesOnly ? tr(
        'Speel op één apparaat. Dit is jouw telefoon: bereid de muziek hieronder eerst voor; de telefoons van de spelers spelen geen muziek.',
        'Play on one device. That is your phone: prepare the music below first; the players\' phones do not play music.',
        'Reproduce en un solo dispositivo. Es tu móvil: prepara primero la música más abajo; los móviles de los participantes no reproducen música.') : tr(
        'Speel op één apparaat. Bereid de tv eerst lokaal voor (bij casten naar Chromecast gaat dat vanzelf); de telefoons spelen geen muziek.',
        'Play on one device. Prepare the TV locally first (Chromecast does this by itself); phones do not play music.',
        'Reproduce en un solo dispositivo. Prepara primero la TV localmente (Chromecast lo hace solo); los móviles no reproducen música.')}</p>
      <div className="actions">
        <label>{tr('Fragment afspelen op', 'Play fragment on', 'Reproducir fragmento en')}
          <select value={target} onChange={event => setTarget(event.target.value === 'host' ? 'host' : 'screen')}>
            <option value="screen">{tr('Tv-scherm', 'TV screen', 'Pantalla de TV')}</option>
            <option value="host">{tr('Dit apparaat', 'This device', 'Este dispositivo')}</option>
          </select>
        </label>
        <button type="button" className="button primary" disabled={busy || !allowed} onClick={() => onControl('playFragment', target)}>
          {tr('Speel 15 seconden', 'Play 15 seconds', 'Reproducir 15 segundos')}
        </button>
        <button type="button" className="button" disabled={busy} onClick={() => onControl('stopFragment', target)}>
          {tr('Stop fragment', 'Stop fragment', 'Detener fragmento')}
        </button>
      </div>
    </>}
    {!ready && !receiver && <button type="button" className="button" onClick={() => { onEnable(); setAttempt(value => value + 1); }}>
      {enabled ? tr('Opnieuw voorbereiden', 'Retry preparation', 'Reintentar preparación') : role === 'screen'
        ? tr('Muziek op deze tv voorbereiden', 'Prepare music on this TV', 'Preparar música en esta TV')
        : tr('Muziek op dit apparaat voorbereiden', 'Prepare music on this device', 'Preparar música en este dispositivo')}
    </button>}
    {enabled && (media.kind === 'youtube' ? <div className="fragment-youtube" ref={container} /> :
      <audio key={attempt} ref={audio} src={source.href} preload="metadata" hidden aria-label={media.description}
        onLoadedMetadata={() => {
          const element = audio.current;
          if (!element || !Number.isFinite(element.duration) || element.duration + .05 < end) { unavailable(); return; }
          readyRef.current = true;
          setReady(true);
          setStatus('ready');
        }}
        onPlaying={() => setStatus('playing')} onPause={() => setStatus((audio.current?.currentTime ?? 0) >= end - .05 ? 'finished' : 'ready')} onEnded={() => setStatus('finished')}
        onError={unavailable} />)}
    {ready && !receiver && <div className="actions">
      <button type="button" className="button" disabled={!allowed} onClick={() => void play()}>
        {tr('Speel fragment hier', 'Play fragment here', 'Reproducir fragmento aquí')}
      </button>
      <button type="button" className="button" data-stop onClick={stop}>{tr('Stop op dit apparaat', 'Stop on this device', 'Detener en este dispositivo')}</button>
    </div>}
    <p className="muted" role="status">{status === 'playing' ? tr('Fragment speelt.', 'Fragment playing.', 'Reproduciendo fragmento.')
      : status === 'finished' ? tr('Fragment afgelopen.', 'Fragment finished.', 'Fragmento terminado.')
      : ready ? tr('Klaar voor het afspeelverzoek van de quizmaster.', 'Ready for the host to request playback.', 'Listo para la solicitud del anfitrión.')
      : receiver ? tr('De muziek start zodra de quizmaster op Speel drukt.', 'The music starts when the host presses Play.', 'La música empieza cuando el anfitrión pulse Reproducir.')
      : tv ? tr('Bereid deze tv eerst voor: klik, of druk op OK op de afstandsbediening. Er start niets vanzelf.', 'Prepare this TV first: click, or press OK on the remote. Nothing starts automatically.', 'Prepara primero esta TV: haz clic o pulsa OK en el mando. Nada empieza automáticamente.')
      : tr('Bereid dit apparaat eerst voor. Er start niets vanzelf.', 'Prepare this device first. Nothing starts automatically.', 'Prepara primero este dispositivo. Nada empieza automáticamente.')}</p>
    {media.kind === 'youtube' && (!tv || (!enabled && !receiver)) && <p className="muted">
      {tr('YouTube blijft zichtbaar; titels of advertenties kunnen het antwoord verklappen. Laden deelt apparaatgegevens met YouTube. Door te laden ga je akkoord met de ',
        'YouTube stays visible; titles or ads can reveal the answer. Loading shares device data with YouTube. By loading you agree to the ',
        'YouTube permanece visible; los títulos o anuncios pueden revelar la respuesta. Al cargar se comparten datos del dispositivo con YouTube y aceptas las ')}
      <a className="text-link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms</a>
      {' · '}<a className="text-link" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy</a>
      {' · '}<a className="text-link" href={media.url} target="_blank" rel="noreferrer">{tr('Open op YouTube', 'Open on YouTube', 'Abrir en YouTube')}</a>
    </p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
