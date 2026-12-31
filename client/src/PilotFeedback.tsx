import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ApiError, errorMessage, submitPilotFeedback, type PilotFeedbackForm, type PilotFeedbackRole } from './api';
import { language, tr } from './language';
import { useSite } from './siteSettings';
import './pilot-feedback.css';

const maxText = 300;
const storageKey = (code: string, role: PilotFeedbackRole) => `friendsquiz:pilot-feedback:${code}:${role}`;

function remembered(code: string, role: PilotFeedbackRole) {
  try { return localStorage.getItem(storageKey(code, role)) !== null; } catch { return false; }
}

function remember(code: string, role: PilotFeedbackRole, outcome: 'done' | 'dismissed') {
  try { localStorage.setItem(storageKey(code, role), outcome); } catch { /* the form simply shows again after a reload */ }
}

function failure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 400) return tr('Controleer je antwoorden en probeer het opnieuw.', 'Check your answers and try again.', 'Revisa tus respuestas e inténtalo de nuevo.');
    if (error.status === 401 || error.status === 403) return tr('Je kunt hier geen feedback meer geven.', 'You can no longer give feedback here.', 'Ya no puedes dar opiniones aquí.');
    if (error.status === 409) return tr('Feedback geven kan zodra de quiz is afgelopen.', 'You can give feedback once the quiz is over.', 'Puedes dar tu opinión cuando termine el concurso.');
    if (error.status === 429) return tr('Er is veel feedback verstuurd. Probeer het later nog eens.', 'A lot of feedback has been sent. Try again later.', 'Se han enviado muchas opiniones. Inténtalo de nuevo más tarde.');
  }
  return errorMessage(error);
}

function Options({ name, options, value, onChange }: {
  name: string; options: [string, string][]; value?: string; onChange?: (value: string) => void;
}) {
  return <div className="pilot-options">
    {options.map(([key, label]) => <label className="pilot-option" key={key}>
      <input type="radio" name={name} value={key} {...(onChange ? { checked: value === key, onChange: () => onChange(key) } : {})} />
      <span>{label}</span>
    </label>)}
  </div>;
}

/**
 * A voluntary, anonymous minute of feedback, offered on the phone of a player or of the host once the quiz is over. It never appears on the TV,
 * never blocks the finale, and is offered once per room and role: both an answer and "not now" are remembered on this device.
 */
export function PilotFeedback({ code, token, role }: { code: string; token: string; role: PilotFeedbackRole }) {
  const id = useId();
  const [step, setStep] = useState<'invite' | 'form' | 'done' | 'hidden'>(() => remembered(code, role) ? 'hidden' : 'invite');
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const host = role === 'host';
  const site = useSite();

  useEffect(() => { if (step === 'form') heading.current?.focus(); }, [step]);

  function dismiss() {
    remember(code, role, 'dismissed');
    setStep('hidden');
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim() || undefined;
    const rating = Number(data.get('rating')) || undefined;
    const repeat = text('repeat') as PilotFeedbackForm['repeat'];
    const source = host ? text('source') as PilotFeedbackForm['source'] : undefined;
    const improve = text('improve');
    const answer: PilotFeedbackForm = {
      language, rating, repeat, improve, source,
      trouble: trouble === 'yes' ? true : trouble === 'no' ? false : undefined,
      troubleText: trouble === 'yes' ? text('troubleText') : undefined,
    };
    if (!rating && !repeat && !improve && !source && !answer.troubleText && answer.trouble === undefined) {
      setError(tr('Beantwoord minstens één vraag, of kies “Nu niet”.', 'Answer at least one question, or choose “Not now”.', 'Responde al menos una pregunta o elige «Ahora no».'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await submitPilotFeedback(code, token, answer);
      remember(code, role, 'done');
      setStep('done');
    } catch (problem) {
      setError(failure(problem));
    } finally { setBusy(false); }
  }

  if (step === 'hidden' || (site && !site.pilotFeedback && step !== 'done')) return null;

  const rateHint: [string, string] = host
    ? [tr('Erg lastig', 'Very hard', 'Muy difícil'), tr('Heel makkelijk', 'Very easy', 'Muy fácil')]
    : [tr('Helemaal niet leuk', 'Not at all', 'Nada'), tr('Heel erg leuk', 'A lot', 'Muchísimo')];

  return <section className="pilot-card" aria-labelledby={`${id}-title`}>
    <p className="pilot-eyebrow">{tr('Feedback · 60 seconden', 'Feedback · 60 seconds', 'Opiniones · 60 segundos')}</p>
    <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{step === 'done' ? tr('Bedankt!', 'Thank you!', '¡Gracias!')
      : tr('Help ons Roundmates beter te maken', 'Help us make Roundmates better', 'Ayúdanos a mejorar Roundmates')}</h2>

    {step === 'invite' && <>
      <p>{tr('Een paar korte vragen, ongeveer een minuut. Vrijwillig en anoniem: zonder naam, e-mailadres of kamercode.',
        'A few short questions, about a minute. Voluntary and anonymous: no name, email address or room code.',
        'Unas preguntas breves, aproximadamente un minuto. Voluntario y anónimo: sin nombre, correo ni código de sala.')}</p>
      <div className="actions">
        <button className="button primary" type="button" onClick={() => setStep('form')}>{tr('Ja, graag', 'Yes, gladly', 'Sí, claro')}</button>
        <button className="button" type="button" onClick={dismiss}>{tr('Nu niet', 'Not now', 'Ahora no')}</button>
      </div>
    </>}

    {step === 'form' && <form onSubmit={event => void send(event)}>
      <p>{tr('Alles is optioneel. Schrijf geen namen of andere persoonlijke gegevens op.',
        'Everything is optional. Do not write names or other personal details.',
        'Todo es opcional. No escribas nombres ni otros datos personales.')}</p>
      <fieldset>
        <legend>{host ? tr('Hoe makkelijk was het om een avond te starten?', 'How easy was it to start your game night?', '¿Qué tan fácil fue empezar la partida?')
          : tr('Hoe leuk vond je deze avond?', 'How much did you enjoy the game?', '¿Cuánto disfrutaste de la partida?')}</legend>
        <Options name="rating" options={[1, 2, 3, 4, 5].map(value => [String(value), String(value)])} />
        <p className="pilot-hint" aria-hidden="true"><span>1 = {rateHint[0]}</span><span>5 = {rateHint[1]}</span></p>
        <p className="sr-only">{`1 = ${rateHint[0]}, 5 = ${rateHint[1]}`}</p>
      </fieldset>
      <fieldset>
        <legend>{tr('Zou je opnieuw spelen?', 'Would you play again?', '¿Volverías a jugar?')}</legend>
        <Options name="repeat" options={[['yes', tr('Ja', 'Yes', 'Sí')], ['maybe', tr('Misschien', 'Maybe', 'Quizás')], ['no', tr('Nee', 'No', 'No')]]} />
      </fieldset>
      <label>{tr('Wat was het belangrijkste dat beter moet?', 'What is the one thing we should improve?', '¿Qué es lo más importante que deberíamos mejorar?')}
        <textarea name="improve" rows={3} maxLength={maxText} /></label>
      <fieldset>
        <legend>{tr('Is iets niet goed gegaan of voelde iets ongemakkelijk?', 'Did anything go wrong or feel uncomfortable?', '¿Algo salió mal o te hizo sentir incómodo/a?')}</legend>
        <Options name="trouble" value={trouble} onChange={setTrouble} options={[['yes', tr('Ja', 'Yes', 'Sí')], ['no', tr('Nee', 'No', 'No')]]} />
        {trouble === 'yes' && <label>{tr('Wat gebeurde er? (zonder namen)', 'What happened? (without names)', '¿Qué pasó? (sin nombres)')}
          <textarea name="troubleText" rows={3} maxLength={maxText} /></label>}
      </fieldset>
      {host && <fieldset>
        <legend>{tr('Hoe hoorde je van Roundmates?', 'How did you hear about Roundmates?', '¿Cómo conociste Roundmates?')}</legend>
        <Options name="source" options={[['friend', tr('Via een vriend of bekende', 'Through a friend', 'Por un amigo')],
          ['search', tr('Via zoeken op internet', 'Searching online', 'Buscando en internet')], ['other', tr('Anders', 'Something else', 'Otra forma')]]} />
      </fieldset>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button primary" disabled={busy}>{tr('Versturen', 'Send', 'Enviar')}</button>
        <button className="button" type="button" disabled={busy} onClick={dismiss}>{tr('Nu niet', 'Not now', 'Ahora no')}</button>
      </div>
      <details>
        <summary>{tr('Wat bewaren we?', 'What do we keep?', '¿Qué guardamos?')}</summary>
        <p>{tr('Alleen je antwoorden, of je quizmaster of speler was, de taal en de dag. Geen naam, e-mailadres, kamercode, IP-adres of apparaatgegevens, dus het is niet aan jou of deze avond te koppelen.',
          'Only your answers, whether you were the quizmaster or a player, the language and the day. No name, email address, room code, IP address or device details, so it cannot be linked to you or to this evening.',
          'Solo tus respuestas, si eras anfitrión o jugador, el idioma y el día. Sin nombre, correo, código de sala, dirección IP ni datos del dispositivo, así que no se puede vincular contigo ni con esta velada.')}</p>
        <p>{tr('We verwijderen alles na 90 dagen. Er worden geen analyse- of advertentietrackers gebruikt.',
          'Everything is deleted after 90 days. No analytics or advertising trackers are used.',
          'Todo se elimina a los 90 días. No se usan rastreadores de análisis ni de publicidad.')}</p>
      </details>
    </form>}

    <div role="status">{step === 'done' && <>
      <p>{tr('Je antwoorden zijn anoniem opgeslagen.', 'Your answers were saved anonymously.', 'Tus respuestas se han guardado de forma anónima.')}</p>
      {!host && <p>{tr('Wil je ook van ons horen? Dat kan apart bij “Blijf in contact” en blijft los van deze antwoorden.',
        'Want to hear from us too? You can do that separately under “Stay in touch”; it stays apart from these answers.',
        '¿Quieres saber de nosotros? Puedes hacerlo aparte en «Mantente en contacto»; queda separado de estas respuestas.')}</p>}
      <div className="actions"><button className="button" type="button" onClick={() => setStep('hidden')}>{tr('Sluiten', 'Close', 'Cerrar')}</button></div>
    </>}</div>
  </section>;
}
