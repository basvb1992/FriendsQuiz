import { useEffect, useState } from 'react';
import { type AdminHelp, type AdminHelpActivity, hostApi } from './api';
import { locale, tr } from './language';
import { type HelpChat, QuizHelp } from './SupportChat';

const when = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
// Same normalisation as the server: single spaces, no leading or trailing whitespace.
const tidy = (value: string) => value.split(/\s+/).filter(Boolean).join(' ');

/**
 * The quizmaster's consent for administrators to help with one saved quiz. It acts on the stored quiz at once, so it is not part
 * of the editor's unsaved changes; the parent keeps the editor's version in step with the stored one.
 */
export function AdminHelpSwitch({ id, title, help, sharedWithMe, busy, change, chat }: {
  id?: string; title?: string; help?: AdminHelp | null; sharedWithMe: boolean; busy: boolean;
  change: (enabled: boolean, note?: string) => Promise<void>; chat?: HelpChat;
}) {
  const enabled = help?.enabled === true;
  const stored = help?.note ?? '';
  const [note, setNote] = useState(stored);
  const since = help?.sinceUtc ?? null;
  const [activity, setActivity] = useState<AdminHelpActivity | null>(null);

  useEffect(() => { setNote(stored); }, [stored, enabled]);
  useEffect(() => {
    if (!id || !enabled || sharedWithMe) { setActivity(null); return; }
    let current = true;
    hostApi.adminHelp(id).then(result => { if (current) setActivity(result); }).catch(() => { if (current) setActivity(null); });
    return () => { current = false; };
  }, [id, enabled, sharedWithMe, help?.sinceUtc, help?.editedUtc, stored]);

  const legend = tr('Hulp van beheerders', 'Help from administrators', 'Ayuda de los administradores');
  if (sharedWithMe) return enabled
    ? <fieldset className="editor-block admin-help">
      <legend>{legend}</legend>
      <p className="muted">{tr('De eigenaar van deze quiz laat beheerders meehelpen. Alleen de eigenaar kan dat wijzigen.',
        'The owner of this quiz lets administrators help. Only the owner can change that.',
        'El propietario de este concurso permite que los administradores ayuden. Solo el propietario puede cambiarlo.')}</p>
    </fieldset>
    : null;

  return <fieldset className="editor-block admin-help">
    <legend>{legend}</legend>
    <div className="check-field">
      <label className="check-row">
        <input type="checkbox" checked={enabled} disabled={!id || busy} aria-describedby="admin-help-hint"
          onChange={event => void change(event.target.checked)} />
        <span>{tr('Beheerders mogen meehelpen', 'Administrators may help', 'Los administradores pueden ayudar')}</span>
      </label>
      <small className="check-hint" id="admin-help-hint">{!id
        ? tr('Sla de quiz eerst op. Daarna kun je beheerders laten meehelpen.',
          'Save the quiz first. After that you can let administrators help.',
          'Guarda primero el concurso. Después podrás pedir ayuda a los administradores.')
        : enabled
          ? tr('Alle beheerders kunnen de rondes, vragen, antwoorden, instellingen, foto’s en links bekijken en aanpassen. Haal het vinkje weg om de toegang direct in te trekken.',
            'All administrators can view and edit the rounds, questions, answers, settings, photos and links. Untick to withdraw access right away.',
            'Todos los administradores pueden ver y editar las rondas, preguntas, respuestas, ajustes, fotos y enlaces. Desmárcalo para retirar el acceso de inmediato.')
          : tr('Zet dit aan als je hulp wilt bij het bouwen van je quiz. Alle beheerders kunnen dan de quizopzet bekijken en aanpassen; andere quizmasters niet.',
            'Turn this on if you want help building your quiz. All administrators can then view and edit the quiz setup; other quizmasters cannot.',
            'Actívalo si quieres ayuda para crear tu concurso. Todos los administradores podrán ver y editar la configuración del concurso; otros anfitriones no.')}</small>
    </div>
    <p className="muted block-hint">{tr('Spelers, avonden en resultaten zijn nooit zichtbaar voor beheerders. Een wijziging aan dit vinkje geldt direct; je hoeft de quiz er niet voor op te slaan.',
      'Players, evenings and results are never visible to administrators. A change to this switch applies right away; you do not need to save the quiz for it.',
      'Los administradores nunca ven a los participantes, las sesiones ni los resultados. Un cambio en esta casilla se aplica de inmediato; no hace falta guardar el concurso.')}</p>
    {chat && id && <div className="admin-help-chat">
      <p className="muted block-hint">{tr('Liever eerst uitleggen waar je tegenaan loopt? Vraag hulp met een bericht: dan start er een gesprek met de beheerders, en je kunt de hulp altijd weer stoppen.',
        'Rather explain what you are stuck on first? Ask for help with a message: that starts a conversation with the administrators, and you can stop the help at any time.',
        '¿Prefieres explicar primero con qué te has atascado? Pide ayuda con un mensaje: así empieza una conversación con los administradores y puedes detener la ayuda en cualquier momento.')}</p>
      <QuizHelp id={id} quizTitle={title ?? ''} help={help} summary={chat.summary} variant="editor" onSaved={chat.saved} refresh={chat.refresh} />
    </div>}
    {enabled && <>
      <div className="admin-help-note">
        <label>{tr('Opmerking voor de beheerder (optioneel)', 'Note for the administrator (optional)', 'Nota para el administrador (opcional)')}
          <input value={note} maxLength={200} aria-describedby="admin-help-note-hint"
            placeholder={tr('Bijvoorbeeld: ronde 3 voelt te moeilijk, kun je meekijken?', 'For example: round 3 feels too hard, can you take a look?',
              'Por ejemplo: la ronda 3 parece demasiado difícil, ¿puedes echarle un vistazo?')}
            onChange={event => setNote(event.target.value)} />
        </label>
        <button type="button" className="button" disabled={busy || tidy(note) === stored}
          onClick={() => void change(true, tidy(note))}>{tr('Opmerking opslaan', 'Save note', 'Guardar nota')}</button>
        <small className="muted" id="admin-help-note-hint">{tr('Beheerders zien dit in hun lijst bij jouw quiz. Maximaal 200 tekens.',
          'Administrators see this next to your quiz in their list. At most 200 characters.',
          'Los administradores lo ven junto a tu concurso en su lista. Máximo 200 caracteres.')}</small>
      </div>
      {since && <ul className="admin-help-activity" aria-label={tr('Activiteit van beheerders', 'Administrator activity', 'Actividad de los administradores')}>
        <li>{tr(`Gedeeld sinds ${when(since)}.`, `Shared since ${when(since)}.`, `Compartido desde ${when(since)}.`)}</li>
        {activity && <li>{activity.openedUtc
          ? tr(`Een beheerder heeft de quiz voor het laatst geopend op ${when(activity.openedUtc)}.`,
            `An administrator last opened the quiz on ${when(activity.openedUtc)}.`,
            `Un administrador abrió el concurso por última vez el ${when(activity.openedUtc)}.`)
          : tr('Nog geen beheerder heeft de quiz geopend.', 'No administrator has opened the quiz yet.', 'Ningún administrador ha abierto el concurso todavía.')}</li>}
        {activity?.editedUtc && <li>{tr(`Een beheerder paste de quiz voor het laatst aan op ${when(activity.editedUtc)}.`,
          `An administrator last changed the quiz on ${when(activity.editedUtc)}.`,
          `Un administrador modificó el concurso por última vez el ${when(activity.editedUtc)}.`)}</li>}
      </ul>}
    </>}
  </fieldset>;
}
