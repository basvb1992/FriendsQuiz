import { useId, useRef, useState } from 'react';
import { tr } from './language';
import './finale-referral.css';

// Only the public page and fixed campaign labels: never a room code, token, name or score.
const campaignLink = (medium: 'player' | 'host') =>
  `${location.origin}/?utm_source=finale&utm_medium=${medium}&utm_campaign=referral`;

/**
 * A quiet call to action under the finale on a phone: players are asked whether they want to organise an evening themselves, the host can plan
 * another evening or share Roundmates. It never appears on the TV or in a demo round and is not remembered or tracked.
 */
export function FinaleReferral({ role }: { role: 'host' | 'player' }) {
  const id = useId();
  const host = role === 'host';
  const link = campaignLink(role);
  const field = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [manual, setManual] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copied = tr('Link gekopieerd.', 'Link copied.', 'Enlace copiado.');
  const fallback = tr('Kopiëren lukte niet; de link is geselecteerd, kopieer hem zelf.', 'Copying did not work; the link is selected, copy it yourself.',
    'No se pudo copiar; el enlace está seleccionado, cópialo tú.');

  function showManually() {
    setManual(true);
    setStatus(fallback);
    requestAnimationFrame(() => field.current?.select());
  }

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(link);
      setManual(false);
      setStatus(copied);
    } catch { showManually(); }
  }

  async function share() {
    try {
      await navigator.share({ title: 'Roundmates', text: tr('Een quiz voor vrienden: Roundmates.', 'A quiz for friends: Roundmates.', 'Un concurso para amigos: Roundmates.'), url: link });
    } catch (problem) {
      if (!(problem instanceof DOMException && problem.name === 'AbortError')) void copy();
    }
  }

  return <section className="finale-referral" aria-labelledby={`${id}-title`} data-testid="finale-referral">
    <h2 id={`${id}-title`}>{host ? tr('Nog een avond plannen?', 'Plan another evening?', '¿Planear otra velada?')
      : tr('Wil je zelf een avond organiseren?', 'Want to host an evening yourself?', '¿Quieres organizar una velada tú?')}</h2>
    <p>{host ? tr('Maak een nieuwe quiz, of laat een andere quizmaster Roundmates ontdekken.', 'Create a new quiz, or let another host discover Roundmates.',
        'Crea un nuevo concurso o deja que otro anfitrión descubra Roundmates.')
      : tr('Volgende keer ben jij de quizmaster. Bekijk Roundmates en vraag een avond aan.', 'Next time you could be the quizmaster. Take a look at Roundmates and request an evening.',
        'La próxima vez puedes ser tú el anfitrión. Echa un vistazo a Roundmates y solicita una velada.')}</p>
    <div className="actions">
      {host
        ? <a className="button primary" href="/?host=dashboard">{tr('Nieuwe avond plannen', 'Plan a new evening', 'Planear una nueva velada')}</a>
        : <a className="button primary" href={link}>{tr('Bekijk Roundmates', 'See Roundmates', 'Ver Roundmates')}</a>}
      {host && <>
        {canShare && <button className="button" type="button" onClick={() => void share()}>{tr('Deel Roundmates', 'Share Roundmates', 'Compartir Roundmates')}</button>}
        <button className="button" type="button" onClick={() => void copy()}>{tr('Kopieer link', 'Copy link', 'Copiar enlace')}</button>
      </>}
    </div>
    {manual && <input ref={field} className="finale-referral-link" readOnly value={link} onFocus={event => event.currentTarget.select()}
      aria-label={tr('Link om te delen', 'Link to share', 'Enlace para compartir')} />}
    <p className="finale-referral-note">{tr('De link bevat geen kamercode, namen of scores.', 'The link contains no room code, names or scores.',
      'El enlace no contiene código de sala, nombres ni puntuaciones.')}</p>
    <div role="status" className="sr-only">{status}</div>
    {status && <p className="finale-referral-note" aria-hidden="true">{status}</p>}
  </section>;
}
