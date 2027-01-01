import { useState } from 'react';
import { tr } from './language';

// A "same answer" question: every player types a short answer of their own. The server groups equal answers once voting closes.
export function HerdForm({ busy, initial = '', onSubmit }: { busy: boolean; initial?: string; onSubmit: (text: string) => void }) {
  const [text, setText] = useState(initial);
  return <form className="grid gap-4 mt-4" onSubmit={event => {
    event.preventDefault();
    if (!busy && text.trim()) onSubmit(text.trim());
  }}>
    <label>{tr('Jouw antwoord', 'Your answer', 'Tu respuesta')}
      <input value={text} onChange={event => setText(event.target.value)} maxLength={50} required autoComplete="off" enterKeyHint="send" /></label>
    <p className="muted">{tr('Typ wat de meeste anderen ook zouden zeggen.', 'Type what most others would say too.', 'Escribe lo que diría la mayoría.')}</p>
    <button className="button primary" disabled={busy || !text.trim()}>{tr('Antwoord insturen', 'Submit answer', 'Enviar respuesta')}</button>
  </form>;
}

// Phone only. An anonymous quiz forgets who typed what at the reveal, so this reads the points instead of the answer.
export function HerdVerdict({ points }: { points: number }) {
  const scored = points > 0;
  return <p className="versus" data-good={scored || undefined}>
    <span className="versus-badge">
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        {scored ? <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m2 6.5 2.6 2.6L10 3.4" />
          : <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M2.5 9.5 9.5 2.5M5 2.5h4.5V7" />}
      </svg>{scored ? tr('Met de groep', 'With the group', 'Con el grupo') : tr('Geen match', 'No match', 'Sin coincidencia')}
    </span>
    <span>{scored ? tr('Jouw antwoord scoorde.', 'Your answer scored.', 'Tu respuesta puntuó.') : tr('Dit keer geen punten.', 'No points this time.', 'Sin puntos esta vez.')}</span>
  </p>;
}
