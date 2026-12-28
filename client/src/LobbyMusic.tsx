import { useEffect, useRef, useState } from 'react';
import type { Control, LobbyMusic } from './api';
import { tr } from './language';
import './lobby-music.css';

export function spotifyPlaylistUrl(value: string): string | undefined {
  const text = value.trim();
  const uri = /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(text);
  if (uri) return `https://open.spotify.com/playlist/${uri[1]}`;
  if (!URL.canParse(text)) return undefined;
  const url = new URL(text);
  if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com' || url.port || url.username || url.password) return undefined;
  const match = /^\/(?:intl-[a-z]{2}\/)?playlist\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname);
  return match ? `https://open.spotify.com/playlist/${match[1]}` : undefined;
}

export function LobbyMusicFields({ value, onChange, disabled = false, invalid }: {
  value: LobbyMusic; onChange: (music: LobbyMusic) => void; disabled?: boolean; invalid?: boolean;
}) {
  return <>
    <label>{tr('Wachtmuziek', 'Lobby music', "Música de espera")}
      <select value={value.mode} disabled={disabled} onChange={event => {
        const mode = event.target.value;
        if (mode === 'default' || mode === 'off' || mode === 'custom' || mode === 'spotify')
          onChange({ mode, url: mode === 'custom' || mode === 'spotify' ? value.url ?? '' : null });
      }}>
        <option value="default">{tr('Standaard: Aan tafel', 'Default: At the table', "Predeterminada: A la mesa")}</option>
        <option value="custom">{tr('Eigen audiolink', 'Custom audio link', "Enlace de audio personalizado")}</option>
        <option value="spotify">{tr('Spotify-playlistlink (extern)', 'Spotify playlist link (external)', 'Enlace a playlist de Spotify (externo)')}</option>
        <option value="off">{tr('Geen muziek', 'No music', "Sin música")}</option>
      </select>
    </label>
    {value.mode === 'custom' && <label>{tr('Audiolink voor de lobby', 'Lobby audio link', "Enlace de audio de espera")}
      <input type="url" value={value.url ?? ''} maxLength={512} required disabled={disabled}
        data-field="lobby-music-url" aria-invalid={invalid}
        placeholder="https://example.com/music.mp3" onChange={event => onChange({ ...value, url: event.target.value })} />
    </label>}
    {value.mode === 'spotify' && <label>{tr('Spotify-playlistlink', 'Spotify playlist link', 'Enlace a playlist de Spotify')}
      <input type="text" inputMode="url" value={value.url ?? ''} maxLength={512} required disabled={disabled}
        data-field="lobby-music-url" aria-invalid={invalid}
        placeholder="https://open.spotify.com/playlist/…" onChange={event => onChange({ ...value, url: event.target.value })} />
    </label>}
    <p className="muted">{tr(
      'Aan tafel speelt als zachte achtergrond- en wachtmuziek. Eigen audio vereist een directe HTTPS-audiolink. Een Spotify-link opent alleen Spotify: geen ingebouwde speler, automatische start of volumeregeling. Gebruik muziek die je mag afspelen.',
      'At the table plays as quiet background and lobby music. Custom audio needs a direct HTTPS audio link. A Spotify link only opens Spotify: no embedded player, automatic start or volume control. Use music you have permission to play.',
      'A la mesa suena como música suave de fondo y de espera. El audio personalizado necesita un enlace HTTPS directo. Un enlace de Spotify solo abre Spotify: sin reproductor integrado, inicio automático ni control de volumen. Usa música que tengas permiso para reproducir.')}</p>
  </>;
}

export function LobbyMusicSettings({ music, busy, onControl }: {
  music: LobbyMusic; busy: boolean; onControl: (action: Control, name?: string) => void;
}) {
  const [value, setValue] = useState(music);
  return <details className="lobby-music-settings">
    <summary>{tr('Wachtmuziek instellen', 'Configure lobby music', "Configurar música de espera")}</summary>
    <form onSubmit={event => {
      event.preventDefault();
      onControl(value.mode === 'spotify' ? 'musicSpotify' : value.mode === 'custom' ? 'musicCustom' : value.mode === 'off' ? 'musicOff' : 'musicDefault',
        value.mode === 'custom' || value.mode === 'spotify' ? value.url ?? '' : undefined);
    }}>
      <LobbyMusicFields value={value} onChange={setValue} disabled={busy} />
      <button className="button" disabled={busy}>{tr('Wachtmuziek toepassen', 'Apply lobby music', "Aplicar música de espera")}</button>
      <p className="muted">{tr(
        'Alleen voor deze kamer. De tv krijgt dezelfde keuze, maar start niet vanzelf. Start muziek op de tv óf hier, niet op allebei.',
        'Only for this room. The TV gets the same selection but does not start automatically. Play on the TV or here, not both.', "Solo para esta sala. La TV recibe la misma selección, pero no empieza automáticamente. Reproduce en la TV o aquí, no en ambos.")}</p>
    </form>
  </details>;
}

export function LobbyMusicPlayer({ music, compact = false, suspended = false }: { music: LobbyMusic; compact?: boolean; suspended?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(25);
  const [error, setError] = useState('');
  const failed = () => setError(compact ? tr(
    'De wachtmuziek kon niet starten. Probeer opnieuw of kies andere muziek bij de quizmaster.',
    'Lobby music could not start. Retry or ask the host to choose another track.', "No se pudo iniciar la música de espera. Reinténtalo o pide al anfitrión que elija otra pista.") : tr(
    'De wachtmuziek kon niet starten. Controleer de audiolink en probeer opnieuw; de quiz werkt zonder muziek.',
    'Lobby music could not start. Check the audio link and try again; the quiz works without music.', "No se pudo iniciar la música de espera. Comprueba el enlace de audio y reinténtalo; el concurso funciona sin música."));
  const source = music.mode === 'custom' ? music.url : '/music/at-the-table.wav';
  useEffect(() => {
    if (suspended) audio.current?.pause();
  }, [suspended]);

  useEffect(() => {
    const element = audio.current;
    const hide = () => { if (document.hidden) element?.pause(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      if (element) {
        element.pause();
        element.removeAttribute('src');
        element.load();
      }
    };
  }, []);

  if (music.mode === 'spotify') {
    const playlist = spotifyPlaylistUrl(music.url ?? '');
    return <section className="lobby-music" aria-label={tr('Spotify-playlistlink', 'Spotify playlist link', 'Enlace a playlist de Spotify')}>
      <p><strong>{tr('Spotify-playlist · extern', 'Spotify playlist · external', 'Playlist de Spotify · externa')}</strong></p>
      {playlist ? <a className="button" href={playlist} target="_blank" rel="noopener noreferrer">
        {tr('Open playlist in Spotify', 'Open playlist in Spotify', 'Abrir playlist en Spotify')}
      </a> : <p className="error" role="alert">{tr('Ongeldige Spotify-playlistlink. Kies andere muziek bij de quizmaster.',
        'Invalid Spotify playlist link. Ask the host to choose other music.', 'Enlace a playlist de Spotify no válido. Pide al anfitrión que elija otra música.')}</p>}
      <p className="muted">{tr('Afspelen en volume regel je in Spotify zelf.',
        'Control playback and volume in Spotify itself.', 'Controla la reproducción y el volumen en Spotify.')}</p>
      {suspended && <p className="notice">{tr('Pauzeer Spotify zelf tijdens het muziekfragment.',
        'Pause Spotify manually during the music fragment.', 'Pausa Spotify manualmente durante el fragmento musical.')}</p>}
    </section>;
  }

  async function toggle() {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) { element.pause(); return; }
    setError('');
    if (!source) { failed(); return; }
    if (element.getAttribute('src') !== source || element.error) element.src = source;
    element.volume = volume / 100;
    try {
      await element.play();
    } catch {
      if (element.isConnected) failed();
    }
  }

  return <section className="lobby-music" aria-label={tr('Wachtmuziek afspelen', 'Play lobby music', "Reproducir música de espera")}>
    <p><strong>{music.mode === 'custom' ? tr('Eigen lobbymuziek', 'Custom lobby music', "Música de espera personalizada") : tr('Aan tafel · Roundmates', 'At the table · Roundmates', "A la mesa · Roundmates")}</strong></p>
    <audio ref={audio} loop preload="none" hidden onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onError={failed} aria-label={tr('Wachtmuziekspeler', 'Lobby music player', "Reproductor de música de espera")} />
    <button type="button" className="button" aria-pressed={playing} disabled={suspended} onClick={() => void toggle()}>
      {playing ? tr('Pauzeer wachtmuziek', 'Pause lobby music', "Pausar música de espera") : tr('Speel wachtmuziek', 'Play lobby music', "Reproducir música de espera")}
    </button>
    <label>{tr('Muziekvolume', 'Music volume', "Volumen de música")} · {volume}%
      <input type="range" min={0} max={100} value={volume} onChange={event => {
        const next = event.target.valueAsNumber;
        setVolume(next);
        if (audio.current) audio.current.volume = next / 100;
      }} />
    </label>
    {suspended && <p className="notice">{tr('Wachtmuziek is gepauzeerd voor deze muziekvraag. Start haar daarna zelf opnieuw.',
      'Lobby music is paused for this music question. Restart it manually afterwards.',
      'La música de espera está en pausa para esta pregunta musical. Reiníciala manualmente después.')}</p>}
    <p className={compact ? 'muted sr-only' : 'muted'} role="status">{playing
      ? tr('Speelt als achtergrond tijdens de quiz. Geluidseffecten blijven onafhankelijk.',
        'Playing in the background during the quiz. Sound effects remain independent.',
        'Suena de fondo durante el concurso. Los efectos de sonido siguen siendo independientes.')
      : tr('Klik om op dit apparaat te starten.', 'Click to start on this device.', "Pulsa para empezar en este dispositivo.")}</p>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
