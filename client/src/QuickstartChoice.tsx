import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Quiz } from './api';
import { claims } from './claims';
import { tr } from './language';
import { countQuestions, maxNamedPlayers, maxOwnQuestions, occasionLabel, occasions, personalQuiz, quickPlayQuizzes, splitNames, type Occasion } from './quickstartPlan';
import './quickstartChoice.css';

type View = 'choose' | 'quick' | 'personal';

// Three ways to start for a host without quizzes: ready-made, personalised or from scratch. Every path ends in the normal editor.
export default function QuickstartChoice({ busy, assistant, onQuiz, onAdvanced }: {
  busy: boolean; assistant: boolean; onQuiz: (quiz: Quiz) => void; onAdvanced: () => void;
}) {
  const id = useId();
  const [view, setView] = useState<View>('choose');
  const [occasion, setOccasion] = useState<Occasion>('friends');
  const [names, setNames] = useState('');
  const [own, setOwn] = useState<string[]>(['', '', '']);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) heading.current?.focus(); }, [view]);
  const go = (next: View) => { moved.current = true; setView(next); };
  const quick = quickPlayQuizzes();

  function submit(event: FormEvent) {
    event.preventDefault();
    onQuiz(personalQuiz(occasion, splitNames(names), own));
  }

  const title = view === 'quick' ? tr('Snel spelen', 'Quick play', 'Jugar ya')
    : view === 'personal' ? tr('Persoonlijk maken', 'Make it personal', 'Hacerlo personal')
      : tr('Hoe wil je beginnen?', 'How do you want to start?', '¿Cómo quieres empezar?');

  return <section className="panel qc mt-4" id="host-start-choice" aria-labelledby={`${id}-title`}>
    <header className="qc-head">
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{title}</h2>
      <p className="muted">{view === 'quick'
        ? tr(`Kies een kant-en-klare groepsquiz van ${claims.quickPlayMinQuestions} tot ${claims.quickPlayMaxQuestions} vragen. Je kunt alles nog aanpassen.`,
          `Pick a ready-made group quiz of ${claims.quickPlayMinQuestions} to ${claims.quickPlayMaxQuestions} questions. You can still change everything.`,
          `Elige un concurso de grupo listo, de ${claims.quickPlayMinQuestions} a ${claims.quickPlayMaxQuestions} preguntas. Aún puedes cambiarlo todo.`)
        : view === 'personal'
          ? tr('Vertel kort waarvoor de avond is. Je krijgt een eigen concept dat je daarna bekijkt en publiceert.', 'Tell us briefly what the evening is for. You get your own draft to review and publish.',
            'Cuéntanos para qué es la velada. Recibirás tu propio borrador para revisar y publicar.')
          : tr('Kies de weg die bij je past. Je eindigt altijd in dezelfde editor, waar je alles kunt aanpassen.', 'Pick the route that suits you. You always end up in the same editor, where you can change everything.',
            'Elige el camino que mejor te encaje. Siempre acabas en el mismo editor, donde puedes cambiarlo todo.')}</p>
    </header>

    {view === 'choose' && <ul className="qc-options">
      <li className="qc-option">
        <h3>{tr('Snel spelen', 'Quick play', 'Jugar ya')}</h3>
        <p>{tr(`Een kant-en-klare groepsquiz van ${claims.quickPlayMinQuestions} tot ${claims.quickPlayMaxQuestions} vragen, in één klik jouw eigen quiz.`,
          `A ready-made group quiz of ${claims.quickPlayMinQuestions} to ${claims.quickPlayMaxQuestions} questions, your own quiz in one click.`,
          `Un concurso de grupo listo, de ${claims.quickPlayMinQuestions} a ${claims.quickPlayMaxQuestions} preguntas, tuyo con un clic.`)}</p>
        <button type="button" className="button primary" disabled={busy} onClick={() => go('quick')}>{tr('Kies een quiz', 'Choose a quiz', 'Elegir un concurso')}</button>
      </li>
      <li className="qc-option">
        <h3>{tr('Persoonlijk maken', 'Make it personal', 'Hacerlo personal')}</h3>
        <p>{tr('Kies de gelegenheid, vul namen in en schrijf tot drie eigen vragen.', 'Pick the occasion, add names and write up to three questions of your own.',
          'Elige la ocasión, añade nombres y escribe hasta tres preguntas propias.')}</p>
        <button type="button" className="button" disabled={busy} onClick={() => go('personal')}>{tr('Stel mijn quiz samen', 'Build my quiz', 'Montar mi concurso')}</button>
      </li>
      <li className="qc-option">
        <h3>{tr('Alles zelf maken', 'Build it all yourself', 'Hacerlo todo tú')}</h3>
        <p>{tr('Begin met een lege quiz in de volledige editor.', 'Start with an empty quiz in the full editor.', 'Empieza con un concurso vacío en el editor completo.')}</p>
        <button type="button" className="button" disabled={busy} onClick={onAdvanced}>{tr('Open de editor', 'Open the editor', 'Abrir el editor')}</button>
      </li>
    </ul>}

    {view === 'quick' && <ul className="qc-list">
      {quick.map(({ topic, description, quiz }) => <li key={topic}>
        <div className="min-w-0">
          <h3>{quiz.title}</h3>
          <p>{description}</p>
          <p className="muted">{tr(`${countQuestions(quiz)} vragen`, `${countQuestions(quiz)} questions`, `${countQuestions(quiz)} preguntas`)}</p>
        </div>
        <button type="button" className="button primary" disabled={busy} onClick={() => onQuiz(quiz)}>{tr(`Start met ${quiz.title}`, `Start with ${quiz.title}`, `Empezar con ${quiz.title}`)}</button>
      </li>)}
    </ul>}

    {view === 'personal' && <form className="qc-form" onSubmit={submit}>
      <fieldset>
        <legend>{tr('Gelegenheid', 'Occasion', 'Ocasión')}</legend>
        <div className="qc-occasions">{occasions.map(item => <label key={item} className="qc-occasion">
          <input type="radio" name={`${id}-occasion`} value={item} checked={occasion === item} onChange={() => setOccasion(item)} />
          <span>{occasionLabel(item)}</span>
        </label>)}</div>
      </fieldset>
      <div>
        <label htmlFor={`${id}-names`}>{tr('Namen (optioneel)', 'Names (optional)', 'Nombres (opcional)')}</label>
        <input id={`${id}-names`} value={names} maxLength={120} aria-describedby={`${id}-names-hint`} onChange={event => setNames(event.target.value)} />
        <small id={`${id}-names-hint`}>{tr(`Scheid met komma’s. De eerste ${maxNamedPlayers} worden een “Wie kent … het best?”-vraag.`,
          `Separate with commas. The first ${maxNamedPlayers} become a “Who knows … best?” question.`, `Separa con comas. Los primeros ${maxNamedPlayers} se convierten en una pregunta «¿Quién conoce mejor a…?».`)}</small>
      </div>
      <fieldset>
        <legend>{tr(`Eigen vragen (optioneel, maximaal ${maxOwnQuestions})`, `Your own questions (optional, up to ${maxOwnQuestions})`, `Tus preguntas (opcional, hasta ${maxOwnQuestions})`)}</legend>
        {own.map((text, index) => <div key={index}>
          <label htmlFor={`${id}-own-${index}`} className="sr-only">{tr(`Eigen vraag ${index + 1}`, `Own question ${index + 1}`, `Pregunta propia ${index + 1}`)}</label>
          <input id={`${id}-own-${index}`} value={text} maxLength={160} placeholder={tr(`Eigen vraag ${index + 1}`, `Own question ${index + 1}`, `Pregunta propia ${index + 1}`)}
            onChange={event => setOwn(current => current.map((value, position) => position === index ? event.target.value : value))} />
        </div>)}
      </fieldset>
      {assistant && <p className="qc-note">{tr('Assistmate staat klaar in de editor, rechtsonder, voor extra vraagideeën. Er wordt hier niets naar Assistmate gestuurd.',
        'Assistmate is ready in the editor, bottom right, for extra question ideas. Nothing is sent to Assistmate from here.',
        'Assistmate está listo en el editor, abajo a la derecha, para más ideas de preguntas. Desde aquí no se envía nada a Assistmate.')}</p>}
      <div className="qc-actions">
        <button className="button primary" disabled={busy}>{tr('Maak mijn quiz', 'Create my quiz', 'Crear mi concurso')}</button>
        <button type="button" className="button" onClick={() => go('choose')}>{tr('Terug naar de opties', 'Back to the options', 'Volver a las opciones')}</button>
      </div>
    </form>}

    {view === 'quick' && <div className="qc-actions">
      <button type="button" className="button" onClick={() => go('choose')}>{tr('Terug naar de opties', 'Back to the options', 'Volver a las opciones')}</button>
    </div>}
  </section>;
}
