import { useEffect, useId, useRef, useState } from 'react';
import { tr } from './language';
import './startguide.css';

const storageKey = 'roundmates:quickstart:dismissed';
const checklistKey = 'roundmates:checklist';

function readChecked(): number[] {
  try { const value = JSON.parse(localStorage.getItem(checklistKey) ?? '[]'); return Array.isArray(value) ? value.filter(item => Number.isInteger(item)) : []; } catch { return []; }
}

function writeChecked(value: number[]) {
  try { localStorage.setItem(checklistKey, JSON.stringify(value)); } catch { /* private mode: the ticks just aren't remembered */ }
}

function readDismissed() {
  try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
}

function writeDismissed(value: boolean) {
  try { if (value) localStorage.setItem(storageKey, '1'); else localStorage.removeItem(storageKey); } catch { /* private mode: the choice just isn't remembered */ }
}

const eveningChecklist = () => [
  tr('Quiz gepubliceerd en één keer doorgelopen', 'Quiz published and played through once', 'Concurso publicado y probado una vez'),
  tr('Tv of laptop aan, geluid getest', 'TV or laptop on, sound tested', 'Tele o portátil encendido, sonido probado'),
  tr('Wifi werkt voor iedereen', 'Wi-Fi works for everyone', 'El wifi funciona para todos'),
  tr('Deelnamelink of QR-code klaar om te delen', 'Join link or QR code ready to share', 'Enlace o código QR listo para compartir'),
  tr('Teams en spelregels in één zin uitgelegd', 'Teams and rules explained in one sentence', 'Equipos y reglas explicados en una frase'),
  tr('Snacks, drinken en een pauzemoment', 'Snacks, drinks and a break planned', 'Snacks, bebida y un descanso previsto'),
];

// A short path to a first evening: pick a quiz, check the screen, share the link, start. Dismissal is remembered on this device only.
export function HostQuickstart({ hasQuiz, canPlay, busy, playTitle, onChooseTemplate, onPlay }: {
  hasQuiz: boolean; canPlay: boolean; busy: boolean; playTitle?: string; onChooseTemplate: () => void; onPlay: () => void;
}) {
  const id = useId();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [checked, setChecked] = useState(readChecked);
  const [focus, setFocus] = useState<'heading' | 'reopen' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reopen = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus === 'heading') heading.current?.focus();
    if (focus === 'reopen') reopen.current?.focus();
  }, [focus, dismissed]);

  function change(value: boolean) {
    writeDismissed(value);
    setFocus(value ? 'reopen' : 'heading');
    setDismissed(value);
  }

  function printChecklist() {
    const root = document.documentElement;
    const done = () => { root.classList.remove('print-checklist'); window.removeEventListener('afterprint', done); };
    root.classList.add('print-checklist');
    window.addEventListener('afterprint', done);
    window.print();
  }

  if (dismissed) {
    return <div className="guide-reopen" id="host-quickstart">
      <p>{tr('Eerste keer hosten? Vier stappen naar je eerste avond.', 'First time hosting? Four steps to your first evening.', '¿Primera vez como anfitrión? Cuatro pasos hacia tu primera velada.')}</p>
      <button type="button" className="button" ref={reopen} onClick={() => change(false)}>{tr('Toon de quickstart', 'Show the quickstart', 'Mostrar el inicio rápido')}</button>
    </div>;
  }

  const playName = playTitle ? (playTitle.length > 28 ? `${playTitle.slice(0, 27)}…` : playTitle) : '';
  const steps = [
    {
      title: tr('Kies of maak een quiz', 'Pick or create a quiz', 'Elige o crea un concurso'),
      text: tr('Een sjabloon is in één klik jouw eigen, bewerkbare quiz.', 'A template becomes your own editable quiz in one click.', 'Una plantilla es tu propio concurso editable con un clic.'),
      done: hasQuiz,
      action: <button type="button" className="button" disabled={busy} onClick={onChooseTemplate}>{tr('Sjablonen bekijken', 'Browse templates', 'Ver plantillas')}</button>,
    },
    {
      title: tr('Check de tv of cast', 'Check the TV or cast', 'Comprueba la tele o la emisión'),
      text: tr('Open /tv op de tv-browser of cast een Chrome-tabblad. Alleen telefoons kan ook.', 'Open /tv in the TV browser or cast a Chrome tab. Phones only works too.', 'Abre /tv en el navegador de la tele o envía una pestaña de Chrome. Solo móviles también vale.'),
      done: false,
      action: <a className="button" href="/tv" target="_blank" rel="noreferrer">{tr('Open het tv-scherm', 'Open the TV screen', 'Abrir la pantalla de TV')}</a>,
    },
    {
      title: tr('Deel de deelnamelink', 'Share the join link', 'Comparte el enlace para unirse'),
      text: tr('In de lobby staan de link en QR-code groot in beeld. Laat gasten scannen.', 'The lobby shows the link and QR code big on screen. Let guests scan it.', 'En el vestíbulo verás el enlace y el código QR en grande. Que los invitados lo escaneen.'),
      done: false,
      action: null,
    },
    {
      title: tr('Start de avond', 'Start the evening', 'Empieza la velada'),
      text: canPlay
        ? tr('De startgids in de kamer loopt scherm, geluid en regels met je door.', 'The start-up guide in the room walks you through screen, sound and rules.', 'La guía de inicio de la sala te acompaña con pantalla, sonido y reglas.')
        : tr('Publiceer eerst een quiz; concepten kunnen nog niet gespeeld worden.', 'Publish a quiz first; drafts cannot be played yet.', 'Publica primero un concurso; los borradores aún no se pueden jugar.'),
      done: false,
      action: <button type="button" className="button primary" disabled={busy || !canPlay} onClick={onPlay}>{playName ? tr(`Start “${playName}”`, `Start “${playName}”`, `Empezar «${playName}»`) : tr('Eerste quiz starten', 'Start the first quiz', 'Empezar el primer concurso')}</button>,
    },
  ];

  return <section className="panel host-quickstart mt-4" id="host-quickstart" aria-labelledby={`${id}-title`}>
    <header className="guide-head">
      <p className="eyebrow">{tr('Aan de slag', 'Getting started', 'Primeros pasos')}</p>
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{tr('Je eerste avond in vier stappen', 'Your first evening in four steps', 'Tu primera velada en cuatro pasos')}</h2>
      <p className="muted">{tr('Met een pack ben je in ±5 minuten klaar: kies een pack, publiceer en test met een proefrun.',
        'With a pack you are ready in about 5 minutes: pick a pack, publish it and test it with a dry run.',
        'Con un pack lo tienes listo en unos 5 minutos: elige un pack, publícalo y pruébalo con un ensayo.')}</p>
    </header>
    <ol className="quickstart-steps">
      {steps.map(step => <li key={step.title} data-done={step.done}>
        <div>
          <strong>{step.title}{step.done && <span className="sr-only"> ({tr('afgerond', 'done', 'completado')})</span>}</strong>
          <p className="muted">{step.text}</p>
        </div>
        {step.action}
      </li>)}
    </ol>
    <details className="evening-checklist-box">
      <summary>{tr('Avond-checklist', 'Evening checklist', 'Lista para la velada')}</summary>
      <div className="evening-checklist">
        <h3>{tr('Avond-checklist · Roundmates', 'Evening checklist · Roundmates', 'Lista para la velada · Roundmates')}</h3>
        <ul>{eveningChecklist().map((item, index) => <li key={item}><label><input type="checkbox" checked={checked.includes(index)} onChange={event => {
          const next = event.target.checked ? [...checked, index] : checked.filter(value => value !== index);
          setChecked(next);
          writeChecked(next);
        }} /> {item}</label></li>)}</ul>
      </div>
      <button type="button" className="button" onClick={printChecklist}>{tr('Print de checklist', 'Print the checklist', 'Imprimir la lista')}</button>
    </details>
    <div className="actions">
      <button type="button" className="button" onClick={() => change(true)}>{tr('Verberg de quickstart', 'Hide the quickstart', 'Ocultar el inicio rápido')}</button>
    </div>
  </section>;
}
