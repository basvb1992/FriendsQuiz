import { lazy, StrictMode, Suspense, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { CastReceiver, type ReceiverView } from './cast/receiver';
import { language, tr } from './language';
import './fonts';
import './styles.css';
import './presentation.css';
import './room.css';
import './moments.css';
import './cast-receiver.css';

const LiveScreen = lazy(() => import('./cast/LiveScreen'));
const receiver = new CastReceiver();

function Waiting({ view }: { view: ReceiverView }) {
  const text = view.kind === 'unavailable'
    ? { title: tr('Dit is de Chromecast-ontvanger van Roundmates', 'This is the Roundmates Chromecast receiver', "Este es el receptor de Chromecast de Roundmates"),
      detail: tr('Open Roundmates als quizmaster en kies Cast naar tv in Chrome of Edge. Deze pagina werkt alleen op een Chromecast.',
        'Open Roundmates as the quizmaster and choose Cast to TV in Chrome or Edge. This page only works on a Chromecast.', "Abre Roundmates como anfitrión y elige Enviar a TV en Chrome o Edge. Esta página solo funciona en un Chromecast.") }
    : view.kind === 'waiting' && view.failed
      ? { title: tr('Koppelen mislukt', 'Pairing failed', "No se pudo vincular"),
        detail: tr('De quizmaster kan het opnieuw proberen via Cast naar tv.', 'The quizmaster can try again with Cast to TV.', "El anfitrión puede volver a intentarlo con Enviar a TV.") }
      : view.kind === 'pairing'
        ? { title: tr('Verbinden…', 'Connecting…', "Conectando…"), detail: '' }
        : { title: tr('Wacht op de quizmaster…', 'Waiting for the quizmaster…', "Esperando al anfitrión…"),
          detail: tr('Open Roundmates als quizmaster en kies Cast naar tv.', 'Open Roundmates as the quizmaster and choose Cast to TV.', "Abre Roundmates como anfitrión y elige Enviar a TV.") };
  return <main className="cast-wait" role="status" aria-busy={view.kind === 'loading'}>
    {view.kind !== 'loading' && <div className="cast-drift">
      <p className="cast-brand">ROUND<span>MATES</span></p>
      <h1>{text.title}</h1>
      {text.detail && <p className="cast-detail">{text.detail}</p>}
    </div>}
  </main>;
}

function Receiver() {
  const view = useSyncExternalStore(receiver.subscribe, receiver.getView);
  if (view.kind !== 'live') return <Waiting view={view} />;
  return <div className="cast-live">
    <Suspense fallback={<Waiting view={{ kind: 'pairing' }} />}><LiveScreen key={view.generation} /></Suspense>
  </div>;
}

// On a Chromium that is too old for this view, the inline script of cast-receiver/index.html has already taken over the page.
if (!window.__castUnsupported) {
  receiver.start();
  document.documentElement.lang = language;
  createRoot(document.getElementById('root')!).render(<StrictMode><Receiver /></StrictMode>);
}
