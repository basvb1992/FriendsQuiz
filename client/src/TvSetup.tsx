import { HubConnectionBuilder } from '@microsoft/signalr';
import { QRCodeSVG } from 'qrcode.react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, approveScreen, checkScreen, errorMessage, pairScreen, readRoom, requestScreen } from './api';
import { tr } from './language';

function openScreen(room: string, token: string) {
  sessionStorage.setItem(`friendsquiz:screen:${room}`, token);
  location.assign(`/?screen=${encodeURIComponent(room)}`);
}

export function TvSetup() {
  const [room, setRoom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [qr, setQr] = useState<{ room: string } | null>(null);
  const [link, setLink] = useState('');

  useEffect(() => {
    if (!qr) return;
    let timer: number;
    const controller = new AbortController();
    const { room } = qr;
    const expires = Date.now() + 5 * 60_000;
    async function prepare() {
      const { token, approval } = await requestScreen(room, controller.signal);
      if (controller.signal.aborted) return;
      const url = new URL(`/?tv=approve&room=${encodeURIComponent(room)}`, location.origin);
      url.hash = approval;
      setLink(url.href);
      async function poll() {
        if (controller.signal.aborted) return;
        if (Date.now() >= expires) {
          failed(new Error(tr('De QR-code is verlopen. Maak een nieuwe code.', 'The QR code expired. Generate a new one.', "El código QR ha caducado. Genera uno nuevo.")));
          return;
        }
        try {
          await readRoom(room, token, controller.signal);
          if (!controller.signal.aborted) openScreen(room, token);
        } catch (reason) {
          if (controller.signal.aborted) return;
          if (reason instanceof ApiError && reason.status === 401) timer = window.setTimeout(() => void poll(), 2_500);
          else failed(reason);
        }
      }
      void poll();
    }
    function failed(reason: unknown) {
      if (controller.signal.aborted) return;
      setLink('');
      setQr(null);
      setError(errorMessage(reason));
    }
    void prepare().catch(failed);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [qr]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = room.trim().toUpperCase();
    const form = new FormData(event.currentTarget);
    setError('');
    setLink('');
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !== 'manual') {
      setQr({ room: code });
      return;
    }
    setQr(null);
    const pairingCode = String(form.get('pairing')).trim().toUpperCase();
    if (pairingCode.length !== 8) {
      setError(tr('Vul de acht tekens van de tv-code in.', 'Enter the eight characters of the TV code.', "Introduce los ocho caracteres del código de TV."));
      return;
    }
    setBusy(true);
    try {
      const { token } = await pairScreen(code, pairingCode);
      openScreen(code, token);
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return <section className="panel intro">
    <h1>{tr('Tv-scherm koppelen', 'Pair TV screen', "Vincular pantalla de TV")}</h1>
    <p className="lead">{tr('Vul de kamercode in. Laat de quizmaster de QR-code scannen met het toestel waarop de quiz wordt bestuurd.',
      'Enter the room code. Have the quizmaster scan the QR code with the device controlling the quiz.', "Introduce el código de sala. Pide al anfitrión que escanee el QR con el dispositivo desde el que dirige el concurso.")}</p>
    <form className="grid gap-4 mt-4" onSubmit={submit}>
      <label>{tr('Kamercode', 'Room code', "Código de sala")}<input className="room-input" name="room" value={room}
        onChange={event => { setRoom(event.target.value.toUpperCase()); setQr(null); setLink(''); }}
        autoCapitalize="characters" autoComplete="off" spellCheck={false} minLength={6} maxLength={6} required /></label>
      <button className="button primary" disabled={busy}>{tr('Toon koppel-QR', 'Show pairing QR', "Mostrar QR de vinculación")}</button>
      {qr && <div className="qr-card" role="status">
        {link ? <><QRCodeSVG value={link} size={220} marginSize={4} title={tr('Scan om deze tv te koppelen', 'Scan to pair this TV', "Escanea para vincular esta TV")} />
          <a href={link}>{tr('Open goedkeuringslink', 'Open approval link', "Abrir enlace de aprobación")}</a>
          <p>{tr('Wachten op de quizmaster…', 'Waiting for the quizmaster…', "Esperando al anfitrión…")}</p></>
          : <p>{tr('QR-code laden…', 'Loading QR code…', "Cargando código QR…")}</p>}
      </div>}
      <details><summary>{tr('Handmatig koppelen met tv-code', 'Pair manually with a TV code', "Vincular manualmente con un código de TV")}</summary>
        <label className="mt-3">{tr('Tv-code', 'TV code', "Código de TV")}<input className="room-input" name="pairing"
          autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={8} /></label>
        <button className="button mt-3" value="manual" disabled={busy}>{tr('Koppel scherm', 'Pair screen', "Vincular pantalla")}</button>
      </details>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    <a className="text-link" href="/?tv=check">{tr('Test deze tv eerst', 'Test this TV first', "Probar primero esta TV")}</a>
  </section>;
}

export function TvApproval({ room }: { room: string }) {
  const [approval] = useState(() => location.hash.slice(1));
  const token = localStorage.getItem(`friendsquiz:host:${room}`);
  const [state, setState] = useState<'ready' | 'busy' | 'done'>('ready');
  const [error, setError] = useState('');
  useEffect(() => { history.replaceState(null, '', location.pathname + location.search); }, []);
  async function approve() {
    if (!token || !approval) return;
    setState('busy');
    setError('');
    try {
      await approveScreen(room, token, approval);
      setState('done');
    } catch (reason) {
      setError(errorMessage(reason));
      setState('ready');
    }
  }
  return <section className="panel intro">
    <h1>{tr('Tv-koppeling goedkeuren', 'Approve TV pairing', "Aprobar vinculación de TV")}</h1>
    <p>{tr('Kamercode', 'Room code', "Código de sala")}: <strong>{room}</strong></p>
    {state === 'done' ? <p className="notice" role="status">{tr('De tv is gekoppeld en opent zo de presentatie.', 'The TV is paired and will open the presentation shortly.', "La TV está vinculada y abrirá la presentación enseguida.")}</p>
      : !approval || !token ? <p className="notice">{tr('Scan een nieuwe QR-code met de browser waarin je deze kamer bestuurt.',
        'Scan a fresh QR code with the browser controlling this room.', "Escanea un código QR nuevo con el navegador desde el que diriges esta sala.")}</p>
        : <button className="button primary mt-4" disabled={state === 'busy'} onClick={() => void approve()}>
          {tr('Koppel deze tv', 'Pair this TV', "Vincular esta TV")}
        </button>}
    {error && <p className="error" role="alert">{error}</p>}
    <a className="text-link" href={`/?host=${encodeURIComponent(room)}`}>{tr('Terug naar de kamer', 'Back to the room', "Volver a la sala")}</a>
  </section>;
}

export function TvCheck() {
  const [attempt, setAttempt] = useState(0);
  const [http, setHttp] = useState<boolean | null>(null);
  const [live, setLive] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState(() => [window.innerWidth, window.innerHeight]);
  const frame = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  useEffect(() => {
    const resize = () => { setSize([window.innerWidth, window.innerHeight]); setVisible(false); };
    const fullscreenChange = () => setFullscreen(document.fullscreenElement === frame.current);
    window.addEventListener('resize', resize);
    document.addEventListener('fullscreenchange', fullscreenChange);
    return () => {
      window.removeEventListener('resize', resize);
      document.removeEventListener('fullscreenchange', fullscreenChange);
    };
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const connection = new HubConnectionBuilder().withUrl('/live').build();
    const timeout = window.setTimeout(() => {
      controller.abort();
      if (active) setLive(false);
      void connection.stop();
    }, 8_000);
    const checkingHttp = checkScreen(controller.signal)
      .then(() => { if (active) setHttp(true); }, () => { if (active) setHttp(false); });
    const checkingLive = (async () => {
      try {
        await connection.start();
        const ok = await connection.invoke<boolean>('CheckDisplay');
        if (active) setLive(ok);
      } catch {
        if (active) setLive(false);
      } finally {
        await connection.stop();
      }
    })();
    void Promise.all([checkingHttp, checkingLive]).then(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
      void connection.stop();
    };
  }, [attempt]);
  const status = (value: boolean | null) => value === null ? tr('Testen…', 'Testing…', "Probando…")
    : value ? tr('Geslaagd', 'Passed', "Correcto") : tr('Niet bereikbaar', 'Unavailable', "No disponible");
  return <section className="panel">
    <h1>{tr('Tv-compatibiliteitscheck', 'TV compatibility check', "Comprobación de compatibilidad de TV")}</h1>
    <ul className="chips" aria-live="polite">
      <li>{tr('Serververbinding', 'Server connection', "Conexión con el servidor")}: {status(http)}</li>
      <li>{tr('Live updates', 'Live updates', "Actualizaciones en directo")}: {status(live)}</li>
      <li>{tr('Browservenster', 'Browser viewport', "Área visible del navegador")}: {size[0]} × {size[1]}</li>
      <li>{tr('Volledig scherm', 'Fullscreen', "Pantalla completa")}: {document.fullscreenEnabled ? tr('Beschikbaar', 'Available', "Disponible") : tr('Niet beschikbaar', 'Unavailable', "No disponible")}</li>
    </ul>
    {live === false && http === true && <p className="notice">{tr('Live updates zijn niet bereikbaar. De presentatie kan nog steeds periodiek verversen.',
      'Live updates are unavailable. The presentation can still refresh periodically.', "Las actualizaciones en directo no están disponibles. La presentación aún puede actualizarse periódicamente.")}</p>}
    <div className="tv-test-frame" ref={frame}>
      <div className="tv-test-pattern">
        <span aria-hidden="true">▲</span><span aria-hidden="true">●</span>
        <div className="tv-test-sample">
          <h2>{tr('Wie is er altijd te laat?', 'Who is always late?', "¿Quién llega siempre tarde?")}</h2>
          <p className="lead">{tr('Lees dit vanaf de verste zitplaats.', 'Read this from the farthest seat.', "Lee esto desde el asiento más alejado.")}</p>
        </div>
        <span aria-hidden="true">■</span><span aria-hidden="true">◆</span>
      </div>
      {document.fullscreenEnabled && <button className="button" onClick={() => {
        if (!frame.current) return;
        setFullscreenError('');
        void (fullscreen ? document.exitFullscreen() : frame.current.requestFullscreen())
          .catch(reason => setFullscreenError(errorMessage(reason)));
      }}>{fullscreen ? tr('Volledig scherm verlaten', 'Exit fullscreen', "Salir de pantalla completa") : tr('Test volledig scherm', 'Test fullscreen', "Probar pantalla completa")}</button>}
      {fullscreenError && <p className="error" role="alert">{fullscreenError}</p>}
    </div>
    <label className="check mt-4"><input type="checkbox" checked={visible} onChange={event => setVisible(event.target.checked)} />
      {tr('Ik zie alle vier de hoeken en kan de tekst lezen.', 'I can see all four corners and read the text.', "Puedo ver las cuatro esquinas y leer el texto.")}</label>
    {visible && <p className="notice mt-3" role="status">{tr('Schermweergave bevestigd.', 'Display confirmed.', "Pantalla confirmada.")}</p>}
    <div className="actions">
      <button className="button" onClick={() => { setHttp(null); setLive(null); setAttempt(attempt + 1); }}>{tr('Verbinding opnieuw testen', 'Retest connection', "Volver a probar la conexión")}</button>
      <a className="button primary" href="/?tv=1">{tr('Tv-scherm koppelen', 'Pair TV screen', "Vincular pantalla de TV")}</a>
    </div>
  </section>;
}
