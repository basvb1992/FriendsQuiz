import { useEffect, useRef, useState } from 'react';
import type { Control, LobbyMusic } from './api';
import { tr } from './language';
import './lobby-music.css';

export function LobbyMusicFields({ value, onChange, disabled = false, invalid }: {
  value: LobbyMusic; onChange: (music: LobbyMusic) => void; disabled?: boolean; invalid?: boolean;
}) {
  return <>
    <label>{tr('Wachtmuziek', 'Lobby music', "Música de espera")}
      <select value={value.mode} disabled={disabled} onChange={event => {
        const mode = event.target.value;
        if (mode === 'default' || mode === 'off' || mode === 'custom')
          onChange({ mode, url: mode === 'custom' ? value.url ?? '' : null });
      }}>
        <option value="default">{tr('Standaard: Aan tafel', 'Default: At the table', "Predeterminada: A la mesa")}</option>
        <option value="custom">{tr('Eigen audiolink', 'Custom audio link', "Enlace de audio personalizado")}</option>
        <option value="off">{tr('Geen muziek', 'No music', "Sin música")}</option>
      </select>
    </label>
    {value.mode === 'custom' && <label>{tr('Audiolink voor de lobby', 'Lobby audio link', "Enlace de audio de espera")}
      <input type="url" value={value.url ?? ''} maxLength={512} required disabled={disabled}
        data-field="lobby-music-url" aria-invalid={invalid}
        placeholder="https://example.com/music.mp3" onChange={event => onChange({ ...value, url: event.target.value })} />
    </label>}
    <p className="muted">{tr(
      'De standaardmelodie is speciaal voor Roundmates gemaakt. Eigen muziek: een directe openbare HTTPS-audiolink, geen Spotify- of YouTube-pagina. Gebruik muziek die je mag afspelen.',
      'The default tune was made for Roundmates. Custom music needs a direct public HTTPS audio link, not a Spotify or YouTube page. Use music you have permission to play.', "La melodía predeterminada se creó para Roundmates. La música personalizada necesita un enlace HTTPS público y directo al audio, no una página de Spotify o YouTube. Usa música que tengas permiso para reproducir.")}</p>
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
      onControl(value.mode === 'custom' ? 'musicCustom' : value.mode === 'off' ? 'musicOff' : 'musicDefault',
        value.mode === 'custom' ? value.url ?? '' : undefined);
    }}>
      <LobbyMusicFields value={value} onChange={setValue} disabled={busy} />
      <button className="button" disabled={busy}>{tr('Wachtmuziek toepassen', 'Apply lobby music', "Aplicar música de espera")}</button>
      <p className="muted">{tr(
        'Alleen voor deze kamer. De tv krijgt dezelfde keuze, maar start niet vanzelf. Start muziek op de tv óf hier, niet op allebei.',
        'Only for this room. The TV gets the same selection but does not start automatically. Play on the TV or here, not both.', "Solo para esta sala. La TV recibe la misma selección, pero no empieza automáticamente. Reproduce en la TV o aquí, no en ambos.")}</p>
    </form>
  </details>;
}

export function LobbyMusicPlayer({ music, compact = false }: { music: LobbyMusic; compact?: boolean }) {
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
    <button type="button" className="button" aria-pressed={playing} onClick={() => void toggle()}>
      {playing ? tr('Pauzeer wachtmuziek', 'Pause lobby music', "Pausar música de espera") : tr('Speel wachtmuziek', 'Play lobby music', "Reproducir música de espera")}
    </button>
    <label>{tr('Muziekvolume', 'Music volume', "Volumen de música")} · {volume}%
      <input type="range" min={0} max={100} value={volume} onChange={event => {
        const next = event.target.valueAsNumber;
        setVolume(next);
        if (audio.current) audio.current.volume = next / 100;
      }} />
    </label>
    <p className={compact ? 'muted sr-only' : 'muted'} role="status">{playing
      ? tr('Speelt op dit apparaat. Stopt bij de quizstart.', 'Playing on this device. Stops when the quiz starts.', "Reproduciendo en este dispositivo. Se detiene al empezar el concurso.")
      : tr('Klik om op dit apparaat te starten.', 'Click to start on this device.', "Pulsa para empezar en este dispositivo.")}</p>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
