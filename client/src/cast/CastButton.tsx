import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPairingCode } from '../api';
import { tr } from '../language';
import './cast.css';
import type { CastConfig } from './protocol';
import { castSender, fetchCastConfig, isCastCapableBrowser, type CastFailure } from './sender';

const failureText: Record<CastFailure, () => string> = {
  unavailable: () => tr('Chromecast is niet beschikbaar in deze browser.', 'Chromecast is not available in this browser.', 'Chromecast no está disponible en este navegador.'),
  nodevice: () => tr('Geen Chromecast gevonden op dit netwerk.', 'No Chromecast found on this network.', 'No se ha encontrado ningún Chromecast en esta red.'),
  receiver: () => tr('Roundmates kon niet starten op de Chromecast. Probeer het opnieuw.', 'Roundmates could not start on the Chromecast. Try again.', 'Roundmates no pudo iniciarse en el Chromecast. Vuelve a intentarlo.'),
  pairing: () => tr('De tv kon niet worden gekoppeld. Probeer het opnieuw.', 'The TV could not be paired. Try again.', 'No se pudo vincular la TV. Vuelve a intentarlo.'),
  unsupported: () => tr('Deze Chromecast is te oud voor Roundmates. Open de tv-link in een eigen Chrome-tabblad en cast dat tabblad via het Chrome-menu.',
    'This Chromecast is too old for Roundmates. Open the TV link in its own Chrome tab and cast that tab from the Chrome menu.',
    'Este Chromecast es demasiado antiguo para Roundmates. Abre el enlace de TV en una pestaña de Chrome y transmite esa pestaña desde el menú de Chrome.'),
};

function CastIcon() {
  return <svg className="cast-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z" />
  </svg>;
}

// Whether this browser and this server can offer the built-in Chromecast integration at all.
// "unsupported" is the browser (no Cast sender), "unconfigured" is the server (no Cast application).
export type CastAvailability =
  | { status: 'checking' }
  | { status: 'unsupported' }
  | { status: 'unconfigured' }
  | { status: 'available'; config: CastConfig };

export function useCastAvailability(): CastAvailability {
  const [availability, setAvailability] = useState<CastAvailability>(
    () => isCastCapableBrowser() ? { status: 'checking' } : { status: 'unsupported' });

  useEffect(() => {
    if (!isCastCapableBrowser()) return;
    const controller = new AbortController();
    void fetchCastConfig(controller.signal).then(next => {
      if (!controller.signal.aborted) setAvailability(next ? { status: 'available', config: next } : { status: 'unconfigured' });
    });
    return () => controller.abort();
  }, []);

  return availability;
}

// Casts this room to a Chromecast. Renders nothing unless the server has Cast configured and the browser can cast.
// The Google sender script is only requested after the host presses the button.
export function CastButton({ code, token, label }: { code: string; token: string; label?: string }) {
  const availability = useCastAvailability();
  return availability.status === 'available'
    ? <CastControl code={code} token={token} label={label} config={availability.config} />
    : null;
}

export function CastControl({ code, token, label, config }: { code: string; token: string; label?: string; config: CastConfig }) {
  const state = useSyncExternalStore(castSender.subscribe, castSender.getState);

  const start = () => void castSender.start({
    applicationId: config.applicationId,
    room: code,
    createCode: async () => (await createPairingCode(code, token)).pairingCode,
  });

  return <div className="cast-control">
    {state.kind === 'connected' ? <>
      <p className="cast-status" role="status">{tr(`Verbonden met ${state.device}`, `Connected to ${state.device}`, `Conectado a ${state.device}`)}</p>
      <button type="button" className="button" onClick={() => castSender.stop()}><CastIcon />{tr('Stop casten', 'Stop casting', 'Dejar de transmitir')}</button>
    </> : <button type="button" className="button" disabled={state.kind === 'connecting'} onClick={start}>
      <CastIcon />{state.kind === 'connecting' ? tr('Verbinden…', 'Connecting…', 'Conectando…') : label ?? tr('Cast naar tv', 'Cast to TV', 'Enviar a TV')}
    </button>}
    {state.kind === 'error' && <p className="error" role="alert">{failureText[state.reason]()}</p>}
  </div>;
}
