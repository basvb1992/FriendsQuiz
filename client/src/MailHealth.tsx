import { useEffect, useState } from 'react';
import { errorMessage, hostApi, type MailFailureReason, type MailHealth, type MailHealthReason, type MailHealthState } from './api';
import { locale, tr } from './language';

const states: Record<MailHealthState, { glyph: string; label: string }> = {
  ok: { glyph: '✓', label: tr('In orde', 'All good', 'En orden') },
  attention: { glyph: '▲', label: tr('Let op', 'Attention', 'Atención') },
  problem: { glyph: '✕', label: tr('Probleem', 'Problem', 'Problema') },
};

const notes: Record<MailHealthReason, string> = {
  'not-configured': tr('E-mail is niet ingesteld in deze omgeving, dus er gaat geen enkele mail uit.',
    'Email is not configured in this environment, so no mail goes out.',
    'El correo no está configurado en este entorno, así que no sale ningún correo.'),
  failed: tr('Een of meer accountmails zijn mislukt. Een mislukte goedkeuringsmail vraag je opnieuw aan bij de quizmaster.',
    'One or more account emails failed. Request a failed approval email again from the quizmaster.',
    'Uno o más correos de cuenta han fallado. Solicita de nuevo un correo de aprobación fallido desde el anfitrión.'),
  stuck: tr('De oudste mail wacht al 30 minuten of langer. Controleer de mailverbinding.',
    'The oldest email has been waiting 30 minutes or more. Check the mail connection.',
    'El correo más antiguo lleva 30 minutos o más esperando. Revisa la conexión de correo.'),
  delayed: tr('De oudste mail wacht al meer dan 10 minuten.',
    'The oldest email has been waiting more than 10 minutes.',
    'El correo más antiguo lleva más de 10 minutos esperando.'),
  budget: tr('Het uurlimiet is bereikt. Wachtende mails gaan zodra er weer ruimte is.',
    'The hourly limit is reached. Waiting emails go out as soon as there is room again.',
    'Se alcanzó el límite por hora. Los correos en espera saldrán en cuanto haya espacio.'),
  retrying: tr('Sommige mails worden na een mislukte poging opnieuw geprobeerd.',
    'Some emails are being retried after a failed attempt.',
    'Algunos correos se reintentan tras un intento fallido.'),
  'recent-failure': tr('De laatste mislukte poging is nieuwer dan de laatste verzending.',
    'The last failed attempt is newer than the last send.',
    'El último intento fallido es más reciente que el último envío.'),
};

const problemReasons = new Set<MailHealthReason>(['not-configured', 'failed', 'stuck']);

const failures: Record<MailFailureReason, string> = {
  'not-configured': tr('e-mail niet ingesteld', 'email not configured', 'correo no configurado'),
  address: tr('ongeldig e-mailadres', 'invalid email address', 'dirección de correo no válida'),
  auth: tr('aanmelden bij Azure Email mislukt', 'signing in to Azure Email failed', 'falló el inicio de sesión en Azure Email'),
  refused: tr('Azure nam de mail niet aan', 'Azure did not accept the email', 'Azure no aceptó el correo'),
  throttled: tr('Azure beperkt het aantal mails', 'Azure is limiting the number of emails', 'Azure limita el número de correos'),
  provider: tr('Azure Email gaf een fout', 'Azure Email returned an error', 'Azure Email devolvió un error'),
  timeout: tr('geen bevestiging van Azure binnen 25 seconden', 'no confirmation from Azure within 25 seconds', 'sin confirmación de Azure en 25 segundos'),
  other: tr('onbekende fout', 'unknown error', 'error desconocido'),
};

const count = (value: number) => value.toLocaleString(locale);
const when = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

function waited(seconds: number | null) {
  if (seconds === null) return '—';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return tr('< 1 min', '< 1 min', '< 1 min');
  return minutes < 120 ? `${minutes} min` : tr(`${Math.floor(minutes / 60)} u`, `${Math.floor(minutes / 60)} h`, `${Math.floor(minutes / 60)} h`);
}

// A read-only summary of the mail queue for the administrator: counts, how late the oldest mail is and the last success and failure.
export function MailHealthCard() {
  const [health, setHealth] = useState<MailHealth | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    setError('');
    try { setHealth(await hostApi.adminMailHealth()); }
    catch (reason) { setHealth(null); setError(errorMessage(reason)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  const state = health ? states[health.state] : null;
  return <section className="panel" aria-labelledby="mail-health-title" data-mail-health={health?.state}>
    <div className="admin-panel-head">
      <h2 id="mail-health-title">{tr('Mailstatus', 'Mail health', 'Estado del correo')}</h2>
      <div className="admin-mail-actions">
        {health && state && <span className="admin-badge" data-health={health.state}><span aria-hidden="true">{state.glyph}</span>{state.label}</span>}
        <button type="button" className="button" disabled={loading} onClick={() => void refresh()}>{tr('Opnieuw controleren', 'Check again', 'Comprobar de nuevo')}</button>
      </div>
    </div>
    {error && <p className="error mt-2" role="alert">{error}</p>}
    {!health && !error && <p className="muted mt-2">{tr('Mailstatus laden…', 'Loading mail health…', 'Cargando el estado del correo…')}</p>}
    {health && <>
      {health.reasons.length > 0 && <ul className="admin-mail-notes mt-3">{health.reasons.map(reason => {
        const severe = problemReasons.has(reason);
        return <li key={reason} data-health={severe ? 'problem' : 'attention'}><span aria-hidden="true">{severe ? '✕' : '▲'}</span>{notes[reason]}</li>;
      })}</ul>}
      <dl className="admin-kpis">
        <Stat label={tr('In de wachtrij', 'Waiting', 'En cola')} value={count(health.counts.pending)}
          hint={health.counts.retrying > 0 ? tr(`${count(health.counts.retrying)} opnieuw proberen`, `${count(health.counts.retrying)} retrying`, `${count(health.counts.retrying)} reintentando`)
            : tr('wachten op verzending', 'waiting to be sent', 'esperando su envío')} />
        <Stat label={tr('Wordt verzonden', 'Sending now', 'Enviándose')} value={count(health.counts.sending)} />
        <Stat label={tr('Aangenomen', 'Accepted', 'Aceptados')} value={count(health.counts.sent)}
          hint={tr('accountmails door Azure aangenomen', 'account emails accepted by Azure', 'correos de cuenta aceptados por Azure')} />
        <Stat label={tr('Mislukt', 'Failed', 'Fallidos')} value={count(health.counts.failed)}
          tag={health.counts.failed > 0 ? tr('Controleren', 'Check', 'Revisar') : undefined} />
        <Stat label={tr('Oudste wachtende mail', 'Oldest waiting email', 'Correo en espera más antiguo')} value={waited(health.oldestPendingSeconds)}
          hint={health.oldestPendingSeconds === null ? tr('er wacht niets', 'nothing is waiting', 'no hay nada esperando') : tr('wacht al zo lang', 'has waited this long', 'lleva esperando')} />
        <Stat label={tr('Uurlimiet', 'Hourly limit', 'Límite por hora')} value={`${count(health.usedThisHour)} / ${count(health.hourlyCap)}`}
          hint={tr('verzonden in het laatste uur', 'sent in the last hour', 'enviados en la última hora')} />
      </dl>
      <p className="mt-3">{tr('Laatst verzonden', 'Last sent', 'Último envío')}: <strong>{health.lastSentUtc ? when(health.lastSentUtc) : tr('nog niet vastgelegd', 'not recorded yet', 'aún sin registrar')}</strong></p>
      <p className="mt-2">{tr('Laatste fout', 'Last failure', 'Último fallo')}: <strong>{health.lastFailedUtc
        ? `${when(health.lastFailedUtc)}${health.lastFailureReason ? ` · ${failures[health.lastFailureReason]}` : ''}`
        : tr('geen vastgelegd', 'none recorded', 'ninguno registrado')}</strong></p>
      <p className="muted mt-3">{tr(
        'Aangenomen is nog niet bezorgd: Azure bevestigt alleen de aanname. Mails voor contacten laten na verzending geen spoor achter; die zie je hier alleen als laatste verzending of laatste fout.',
        'Accepted does not mean delivered: Azure only confirms it took the email. Contact emails leave no trace once sent; you see them here only as the last send or last failure.',
        'Aceptado no significa entregado: Azure solo confirma que recibió el correo. Los correos a contactos no dejan rastro tras enviarse; aquí solo los ves como último envío o último fallo.')}</p>
    </>}
  </section>;
}

function Stat({ label, value, hint, tag }: { label: string; value: string; hint?: string; tag?: string }) {
  return <div className="admin-kpi" data-attention={tag ? '' : undefined}>
    <dt>{label}</dt>
    <dd>{value}</dd>
    {hint && <dd className="admin-kpi-note"><small className="muted">{hint}</small></dd>}
    {tag && <dd className="admin-kpi-note"><small className="admin-tag">{tag}</small></dd>}
  </div>;
}
