import { useId } from 'react';
import { CutOut } from './BrandArt';
import { tr } from './language';

/** The first step from player to quizmaster: one sentence and one link, on the player's own phone after the last question. Never on the TV, never for the host. */
export function HostInvite() {
  const id = useId();
  return <section className="host-invite" aria-labelledby={`${id}-title`}>
    <CutOut id="cast-celebrate" decorative sizes="(min-width: 40rem) 9rem, 10rem" className="host-invite-art" />
    <div>
      <h2 id={`${id}-title`}>{tr('Goed gespeeld.', 'Well played.', 'Bien jugado.')}</h2>
      <p>{tr('Zelf een avond organiseren? Jij kiest de vragen. De groep beslist.',
        'Want to host an evening yourself? You pick the questions. The group decides.',
        '¿Quieres organizar una velada tú? Tú eliges las preguntas. El grupo decide.')}</p>
      <a className="button" href="/ontdek/#organiseer">{tr('Organiseer een avond', 'Host a night', 'Organiza una velada')}</a>
    </div>
  </section>;
}
