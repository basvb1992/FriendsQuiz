import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage, hostApi, type SystemSnapshot, type SystemStatusLevel } from './api';
import { locale, tr } from './language';
import './admin-system.css';

type Line = SystemSnapshot['config'][number];
type Dependency = SystemSnapshot['dependencies'][number];

const levels: Record<SystemStatusLevel, { glyph: string; label: string }> = {
  ok: { glyph: '✓', label: tr('In orde', 'All good', 'En orden') },
  warn: { glyph: '▲', label: tr('Let op', 'Attention', 'Atención') },
  bad: { glyph: '✕', label: tr('Probleem', 'Problem', 'Problema') },
  unknown: { glyph: '–', label: tr('Onbekend', 'Unknown', 'Desconocido') },
};

const overallNotes: Record<SystemStatusLevel, string> = {
  ok: tr('Alles wat hier gecontroleerd wordt, is in orde.', 'Everything checked here is fine.', 'Todo lo que se comprueba aquí está en orden.'),
  warn: tr('Er is iets om op te letten; lees de regels hieronder.', 'Something needs attention; read the lines below.', 'Hay algo que revisar; lee las líneas de abajo.'),
  bad: tr('Er is een probleem dat aandacht nodig heeft; lees de regels hieronder.', 'There is a problem that needs attention; read the lines below.', 'Hay un problema que requiere atención; lee las líneas de abajo.'),
  unknown: tr('Er is nog niets om te beoordelen.', 'There is nothing to judge yet.', 'Todavía no hay nada que valorar.'),
};

const configLabels: Record<string, string> = {
  mail: tr('E-mail', 'Email', 'Correo'),
  assistant: 'Assistmate',
  cast: 'Chromecast',
  canonicalHost: tr('Vast publiek adres', 'Canonical host', 'Dirección pública fija'),
  forwardedHeaders: tr('Doorgestuurde headers', 'Forwarded headers', 'Cabeceras reenviadas'),
  storageMode: tr('Toegang tot opslag', 'Storage access', 'Acceso al almacenamiento'),
  backup: tr('Back-up van de gegevens', 'Data backup', 'Copia de seguridad de los datos'),
};

const configNotes: Record<string, string> = {
  'mail:off': tr('E-mail is niet ingesteld: er gaat geen enkele mail uit, ook geen accountmails.',
    'Email is not set up: no mail goes out at all, not even account emails.',
    'El correo no está configurado: no sale ningún correo, ni siquiera los de cuenta.'),
  'mail:acs': tr('Mail wordt echt verstuurd via Azure Email.', 'Mail is really sent through Azure Email.', 'El correo se envía de verdad mediante Azure Email.'),
  'mail:test-transport': tr('Mail gaat naar een testkanaal en bereikt niemand.', 'Mail goes to a test channel and reaches nobody.', 'El correo va a un canal de prueba y no llega a nadie.'),
  'assistant:on': tr('Assistmate staat aan en gebruikt het model hiernaast.', 'Assistmate is on and uses the model shown next to it.', 'Assistmate está activo y usa el modelo indicado.'),
  'assistant:off': tr('Assistmate is niet ingesteld: quizmasters krijgen geen schrijfhulp.', 'Assistmate is not set up: quizmasters get no writing help.', 'Assistmate no está configurado: los anfitriones no reciben ayuda para escribir.'),
  'cast:on': tr('Chromecast is ingesteld: quizmasters kunnen naar een tv casten.', 'Chromecast is set up: quizmasters can cast to a TV.', 'Chromecast está configurado: los anfitriones pueden enviar a una tele.'),
  'cast:off': tr('Chromecast is niet ingesteld: casten naar een tv is niet beschikbaar.', 'Chromecast is not set up: casting to a TV is not available.', 'Chromecast no está configurado: no se puede enviar a una tele.'),
  'cast:invalid': tr('Het Chromecast-ID in de instellingen is ongeldig: casten werkt niet.', 'The Chromecast ID in the settings is invalid: casting does not work.', 'El ID de Chromecast de los ajustes no es válido: no funciona el envío.'),
  'canonicalHost:set': tr('Het vaste publieke adres is ingesteld: andere hostnamen worden doorverwezen.', 'The canonical public address is set: other host names are redirected.', 'La dirección pública fija está definida: los demás nombres de host se redirigen.'),
  'canonicalHost:missing': tr('Er is geen vast publiek adres ingesteld: er wordt niet doorverwezen naar één hoofdadres.', 'No canonical public address is set: nothing redirects to one main address.', 'No hay dirección pública fija: no se redirige a una dirección principal.'),
  'forwardedHeaders:on': tr('Het echte IP-adres en https komen van de proxy door: limieten per bezoeker werken.', 'The real IP address and https come through from the proxy: per-visitor limits work.', 'La IP real y https llegan desde el proxy: los límites por visitante funcionan.'),
  'forwardedHeaders:off': tr('Staat uit: achter de Azure-proxy ziet de server alle bezoekers als één adres, dus limieten werken niet goed.', 'Off: behind the Azure proxy the server sees all visitors as one address, so limits do not work well.', 'Desactivado: tras el proxy de Azure el servidor ve a todos los visitantes como una sola dirección, así que los límites no funcionan bien.'),
  'storageMode:managed-identity': tr('Opslag werkt met de beheerde identiteit van de app: er staat geen sleutel in de instellingen.', 'Storage uses the app’s managed identity: no key sits in the settings.', 'El almacenamiento usa la identidad administrada de la app: no hay ninguna clave en los ajustes.'),
  'storageMode:development': tr('Lokale ontwikkelopslag, niet bedoeld voor de live site.', 'Local development storage, not meant for the live site.', 'Almacenamiento local de desarrollo, no pensado para el sitio en vivo.'),
  'backup:ok': tr('De laatste nachtelijke back-up van alle tabellen is gelukt.', 'The last nightly backup of all tables succeeded.', 'La última copia nocturna de todas las tablas se hizo bien.'),
  'backup:never': tr('De back-up staat aan, maar er is nog geen back-up gemaakt.', 'Backup is on, but no backup has been made yet.', 'La copia está activada, pero todavía no se ha hecho ninguna.'),
  'backup:late': tr('De laatste gelukte back-up is ouder dan een dag: controleer of de nachtelijke run draait.', 'The last successful backup is more than a day old: check that the nightly run works.', 'La última copia correcta tiene más de un día: comprueba que la ejecución nocturna funciona.'),
  'backup:stale': tr('Er is al meer dan twee dagen geen back-up gelukt: herstel dit, anders ontbreken er straks gegevens bij een ramp.', 'No backup has succeeded for over two days: fix this, or data will be missing after a disaster.', 'Hace más de dos días que no se hace ninguna copia: arréglalo o faltarán datos tras un desastre.'),
  'backup:failed': tr('De laatste back-up is mislukt (reden hiernaast): zie docs/ops/backup.md.', 'The last backup failed (reason shown next to it): see docs/ops/backup.md.', 'La última copia falló (motivo al lado): consulta docs/ops/backup.md.'),
};

const dependencyLabels: Record<string, string> = {
  storage: tr('Opslag (Azure Tables)', 'Storage (Azure Tables)', 'Almacenamiento (Azure Tables)'),
  mail: tr('E-mail', 'Email', 'Correo'),
  ai: tr('AI-eindpunt (Assistmate)', 'AI endpoint (Assistmate)', 'Punto de IA (Assistmate)'),
};

const dependencyNotes: Record<string, string> = {
  'storage:not-checked': tr('Nog niet gecontroleerd.', 'Not checked yet.', 'Aún sin comprobar.'),
  'storage:ok': tr('Opslag antwoordt snel.', 'Storage answers quickly.', 'El almacenamiento responde rápido.'),
  'storage:slow': tr('Opslag antwoordt traag (500 ms of meer).', 'Storage answers slowly (500 ms or more).', 'El almacenamiento responde despacio (500 ms o más).'),
  'storage:very-slow': tr('Opslag antwoordt zeer traag (2 seconden of meer).', 'Storage answers very slowly (2 seconds or more).', 'El almacenamiento responde muy despacio (2 segundos o más).'),
  'storage:timeout': tr('Opslag antwoordde niet binnen 3 seconden.', 'Storage did not answer within 3 seconds.', 'El almacenamiento no respondió en 3 segundos.'),
  'storage:denied': tr('Opslag weigert de toegang: controleer de rechten van de app.', 'Storage refuses access: check the app’s permissions.', 'El almacenamiento rechaza el acceso: revisa los permisos de la app.'),
  'storage:unreachable': tr('Opslag is niet bereikbaar.', 'Storage cannot be reached.', 'No se puede acceder al almacenamiento.'),
  'storage:other': tr('De opslagcontrole gaf een onbekende fout.', 'The storage check returned an unknown error.', 'La comprobación del almacenamiento dio un error desconocido.'),
  'mail:unavailable': tr('De mailgegevens zijn nu niet te lezen, waarschijnlijk omdat opslag niet antwoordt.', 'The mail data cannot be read right now, most likely because storage is not answering.', 'Ahora no se pueden leer los datos del correo, probablemente porque el almacenamiento no responde.'),
  'mail:not-configured': tr('Mail is niet ingesteld; er is niets te controleren.', 'Mail is not set up; there is nothing to check.', 'El correo no está configurado; no hay nada que comprobar.'),
  'mail:ok': tr('De mailwachtrij is gezond.', 'The mail queue is healthy.', 'La cola de correo está sana.'),
  'mail:attention': tr('Er valt iets op in de mailwachtrij; zie de mailstatus op het tabblad Overzicht.', 'Something stands out in the mail queue; see the mail health on the Overview tab.', 'Algo llama la atención en la cola de correo; mira el estado del correo en la pestaña Resumen.'),
  'mail:problem': tr('Er zijn mislukte of vastgelopen mails; zie de mailstatus op het tabblad Overzicht.', 'There are failed or stuck emails; see the mail health on the Overview tab.', 'Hay correos fallidos o atascados; mira el estado del correo en la pestaña Resumen.'),
  'ai:not-configured': tr('Assistmate is niet ingesteld, dus er is geen AI-eindpunt.', 'Assistmate is not set up, so there is no AI endpoint.', 'Assistmate no está configurado, así que no hay punto de IA.'),
  'ai:no-calls': tr('Sinds de start van deze instance is er nog geen aanvraag gedaan.', 'No request has been made since this instance started.', 'Desde que arrancó esta instancia no se ha hecho ninguna petición.'),
  'ai:ok': tr('De laatste aanvraag is gelukt.', 'The last request succeeded.', 'La última petición salió bien.'),
  'ai:error': tr('De laatste aanvraag is mislukt.', 'The last request failed.', 'La última petición falló.'),
};

const failureNotes: Record<string, string> = {
  'not-configured': tr('e-mail niet ingesteld', 'email not set up', 'correo no configurado'),
  address: tr('ongeldig e-mailadres', 'invalid email address', 'dirección de correo no válida'),
  auth: tr('aanmelden bij Azure mislukt', 'signing in to Azure failed', 'falló el inicio de sesión en Azure'),
  refused: tr('door Azure geweigerd', 'refused by Azure', 'rechazado por Azure'),
  throttled: tr('Azure beperkt het aantal aanvragen', 'Azure is limiting requests', 'Azure limita las peticiones'),
  provider: tr('Azure gaf een fout', 'Azure returned an error', 'Azure devolvió un error'),
  timeout: tr('geen antwoord binnen de tijd', 'no answer in time', 'sin respuesta a tiempo'),
  unavailable: tr('eindpunt niet beschikbaar', 'endpoint unavailable', 'punto no disponible'),
  busy: tr('eindpunt is te druk', 'endpoint is too busy', 'punto demasiado ocupado'),
  other: tr('onbekende fout', 'unknown error', 'error desconocido'),
};

const platforms = {
  'app-service': 'Azure App Service',
  local: tr('Lokaal', 'Local', 'Local'),
};

const count = (value: number) => value.toLocaleString(locale);
const when = (value: string | null) => value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' }) : '—';

function uptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const hourUnit = tr('u', 'h', 'h');
  if (days > 0) return `${days} d ${hours} ${hourUnit}`;
  if (hours > 0) return `${hours} ${hourUnit} ${minutes} min`;
  return minutes > 0 ? `${minutes} min` : `${seconds} s`;
}

function waited(seconds: number | null) {
  if (seconds === null) return '—';
  const minutes = Math.floor(seconds / 60);
  return minutes < 1 ? '< 1 min' : minutes < 120 ? `${minutes} min` : `${Math.floor(minutes / 60)} ${tr('u', 'h', 'h')}`;
}

// A read-only operations view for the administrator. Every word comes from a fixed code the server sends; the server sends no secret
// and no value from the configuration, so this page can only explain what the codes mean.
export default function AdminSystem() {
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [checking, setChecking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      setSnapshot(await hostApi.adminSystem());
      setError('');
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, []);

  useEffect(() => {
    void load();
    return () => window.clearTimeout(timer.current);
  }, [load]);

  async function check() {
    setChecking(true);
    setNote('');
    setError('');
    try {
      setSnapshot(await hostApi.adminSystemCheck());
      setWaiting(true);
      timer.current = window.setTimeout(() => setWaiting(false), 5000);
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'cooldown') {
        setNote(tr('De opslag is zojuist gecontroleerd; de getoonde gegevens zijn actueel. Wacht een paar seconden voor een nieuwe controle.',
          'Storage was just checked; the data shown is current. Wait a few seconds before checking again.',
          'El almacenamiento acaba de comprobarse; los datos mostrados están al día. Espera unos segundos para volver a comprobar.'));
        await load();
      } else setError(errorMessage(reason));
    } finally {
      setChecking(false);
    }
  }

  return <section className="panel admin-sys" aria-labelledby="admin-sys-title" data-system-overall={snapshot?.overall}>
    <div className="admin-sys-head">
      <div>
        <h2 id="admin-sys-title">{tr('Systeem', 'System', 'Sistema')}</h2>
        <p className="muted">{tr('Alleen lezen. De staat van de server: wat is ingesteld, of afhankelijkheden antwoorden en wat er sinds de start gebeurde. Er staan nooit waarden of geheimen op deze pagina.',
          'Read-only. The state of the server: what is set up, whether dependencies answer and what happened since the start. No values or secrets ever appear on this page.',
          'Solo lectura. El estado del servidor: qué está configurado, si responden las dependencias y qué pasó desde el arranque. En esta página nunca hay valores ni secretos.')}</p>
      </div>
      <div className="admin-sys-actions">
        {snapshot && <Light level={snapshot.overall} />}
        <button type="button" className="button" disabled={checking || waiting} onClick={() => void check()} data-system-check>
          {checking ? tr('Bezig met controleren…', 'Checking…', 'Comprobando…') : tr('Nu controleren', 'Check now', 'Comprobar ahora')}
        </button>
      </div>
    </div>
    {snapshot && <p className="admin-sys-overall">{overallNotes[snapshot.overall]}</p>}
    {note && <p className="admin-sys-notice" role="status">{note}</p>}
    {error && <p className="error mt-2" role="alert">{error}</p>}
    {!snapshot && !error && <p className="muted mt-2" role="status">{tr('Systeemstatus laden…', 'Loading system status…', 'Cargando el estado del sistema…')}</p>}
    {snapshot && <>
      <Instance snapshot={snapshot} />
      <section className="admin-sys-block" aria-labelledby="admin-sys-config">
        <h3 id="admin-sys-config">{tr('Instellingen', 'Configuration', 'Configuración')}</h3>
        <p className="muted">{tr('Alleen de status van elke instelling, nooit de waarde.', 'Only the status of each setting, never its value.', 'Solo el estado de cada ajuste, nunca su valor.')}</p>
        <ul className="admin-sys-lines">{snapshot.config.map(line => <ConfigLine key={line.key} line={line} />)}</ul>
      </section>
      <section className="admin-sys-block" aria-labelledby="admin-sys-deps">
        <h3 id="admin-sys-deps">{tr('Afhankelijkheden', 'Dependencies', 'Dependencias')}</h3>
        <p className="muted">{tr('„Nu controleren” doet één begrensde opslagcontrole en meer niet. Het kan maar eens per paar seconden.',
          '“Check now” runs one bounded storage check and nothing more. It can only be used once every few seconds.',
          '«Comprobar ahora» hace una sola comprobación acotada del almacenamiento y nada más. Solo se puede usar una vez cada pocos segundos.')}</p>
        <ul className="admin-sys-lines">{snapshot.dependencies.map(item => <DependencyLine key={item.key} item={item} />)}</ul>
      </section>
      <Counters snapshot={snapshot} />
      <Errors snapshot={snapshot} />
      <p className="muted admin-sys-stamp">{tr('Opgehaald op', 'Fetched at', 'Obtenido el')} {when(snapshot.generatedUtc)}</p>
    </>}
  </section>;
}

function Light({ level }: { level: SystemStatusLevel }) {
  return <span className="admin-sys-light" data-level={level}><span aria-hidden="true">{levels[level].glyph}</span>{levels[level].label}</span>;
}

function Facts({ items }: { items: { label: string; value: ReactNode; name: string }[] }) {
  return <dl className="admin-sys-facts">{items.map(item => <div key={item.name} data-system-fact={item.name}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>;
}

function Instance({ snapshot }: { snapshot: SystemSnapshot }) {
  const { instance } = snapshot;
  return <section className="admin-sys-block" aria-labelledby="admin-sys-instance">
    <h3 id="admin-sys-instance">{tr('Release en instance', 'Release and instance', 'Versión e instancia')}</h3>
    <Facts items={[
      { name: 'release', label: tr('Release (commit)', 'Release (commit)', 'Versión (commit)'),
        value: instance.releaseShort ? <code title={instance.release ?? undefined}>{instance.releaseShort}</code> : tr('niet bekend', 'not known', 'no se conoce') },
      { name: 'deployed', label: tr('Uitgerold', 'Deployed', 'Desplegada'), value: when(instance.deployedUtc) },
      { name: 'environment', label: tr('Omgeving', 'Environment', 'Entorno'), value: instance.environment },
      { name: 'platform', label: tr('Platform', 'Platform', 'Plataforma'), value: platforms[instance.platform] ?? '—' },
      { name: 'runtime', label: tr('Runtime', 'Runtime', 'Runtime'), value: instance.runtime ?? '—' },
      { name: 'started', label: tr('Instance gestart', 'Instance started', 'Instancia iniciada'), value: when(instance.startedUtc) },
      { name: 'uptime', label: tr('Draait al', 'Uptime', 'Tiempo en marcha'), value: uptime(instance.uptimeSeconds) },
      { name: 'instance', label: tr('Instance', 'Instance', 'Instancia'), value: instance.instanceId ? <code>{instance.instanceId}</code> : '—' },
    ]} />
  </section>;
}

function ConfigLine({ line }: { line: Line }) {
  return <li className="admin-sys-line" data-system-config={line.key} data-level={line.status} data-code={line.code}>
    <div className="admin-sys-line-head">
      <strong>{configLabels[line.key] ?? line.key}</strong>
      {line.detail && <code className="admin-sys-detail">{line.detail}</code>}
      <Light level={line.status} />
    </div>
    <p>{configNotes[`${line.key}:${line.code}`] ?? tr('Onbekende status.', 'Unknown status.', 'Estado desconocido.')}</p>
  </li>;
}

function DependencyLine({ item }: { item: Dependency }) {
  const failure = item.failure ? failureNotes[item.failure] : null;
  const facts: { label: string; value: string }[] = [];
  if (item.key === 'storage') {
    facts.push({ label: tr('Laatst gecontroleerd', 'Last checked', 'Última comprobación'), value: when(item.checkedUtc) });
    if (item.latencyMs !== null) facts.push({ label: tr('Reactietijd', 'Response time', 'Tiempo de respuesta'), value: `${count(item.latencyMs)} ms` });
    facts.push({ label: tr('Laatst gelukt', 'Last success', 'Último acierto'), value: when(item.okUtc) });
  } else if (item.key === 'mail') {
    facts.push({ label: tr('Laatst verzonden', 'Last sent', 'Último envío'), value: when(item.okUtc) });
  } else {
    facts.push({ label: tr('Laatste geslaagde aanvraag', 'Last successful request', 'Última petición correcta'), value: when(item.okUtc) });
  }
  if (item.errorUtc || (item.key === 'storage' && item.checkedUtc)) {
    facts.push({ label: tr('Laatste fout', 'Last error', 'Último error'), value: item.errorUtc ? `${when(item.errorUtc)}${failure ? ` · ${failure}` : ''}` : tr('geen vastgelegd', 'none recorded', 'ninguno registrado') });
  }
  return <li className="admin-sys-line" data-system-dependency={item.key} data-level={item.status} data-code={item.code}
    data-system-checked={item.key === 'storage' ? item.checkedUtc ?? undefined : undefined}>
    <div className="admin-sys-line-head">
      <strong>{dependencyLabels[item.key] ?? item.key}</strong>
      <Light level={item.status} />
    </div>
    <p>{dependencyNotes[`${item.key}:${item.code}`] ?? tr('Onbekende status.', 'Unknown status.', 'Estado desconocido.')}</p>
    <dl className="admin-sys-facts admin-sys-facts-tight">{facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
  </li>;
}

function Stat({ name, label, value, hint }: { name: string; label: string; value: string; hint?: string }) {
  return <div className="admin-sys-stat" data-system-counter={name}>
    <dt>{label}</dt>
    <dd>{value}</dd>
    {hint && <dd className="admin-sys-stat-hint">{hint}</dd>}
  </div>;
}

function Counters({ snapshot }: { snapshot: SystemSnapshot }) {
  const { counters, mail } = snapshot;
  return <section className="admin-sys-block" aria-labelledby="admin-sys-counters">
    <h3 id="admin-sys-counters">{tr('Tellers sinds de start', 'Counters since start', 'Contadores desde el arranque')}</h3>
    <p className="admin-sys-notice" data-system-note="per-instance">
      {tr('Deze tellers gelden alleen voor de server-instance die dit antwoord gaf. Ze staan in het geheugen en beginnen weer bij nul na elke herstart of nieuwe release.',
        'These counters apply only to the server instance that gave this answer. They live in memory and start again from zero after every restart or new release.',
        'Estos contadores solo valen para la instancia del servidor que dio esta respuesta. Están en memoria y vuelven a cero con cada reinicio o nueva versión.')}
    </p>
    <dl className="admin-sys-stats">
      <Stat name="requests" label={tr('Verzoeken', 'Requests', 'Peticiones')} value={count(counters.requests)} />
      <Stat name="serverErrors" label={tr('Serverfouten (5xx)', 'Server errors (5xx)', 'Errores del servidor (5xx)')} value={count(counters.serverErrors)} />
      <Stat name="rateLimited" label={tr('Afgewezen: te veel verzoeken (429)', 'Rejected: too many requests (429)', 'Rechazadas: demasiadas peticiones (429)')} value={count(counters.rateLimited)} />
      <Stat name="connections" label={tr('Live verbindingen', 'Live connections', 'Conexiones en vivo')} value={count(counters.connections)}
        hint={tr('SignalR, nu actief', 'SignalR, active now', 'SignalR, activas ahora')} />
      <Stat name="rooms" label={tr('Actieve kamers', 'Active rooms', 'Salas activas')} value={count(counters.rooms)} />
      <Stat name="players" label={tr('Spelers verbonden', 'Players connected', 'Jugadores conectados')} value={count(counters.players)} />
    </dl>
    <h4>{tr('Afgewezen per limietgroep', 'Rejected per limit group', 'Rechazadas por grupo de límite')}</h4>
    {counters.rateGroups.length === 0
      ? <p className="muted" data-system-groups="empty">{tr('Er is sinds de start nog niets afgewezen.', 'Nothing has been rejected since the start.', 'Desde el arranque no se ha rechazado nada.')}</p>
      : <ul className="admin-sys-groups">{counters.rateGroups.map(item => <li key={item.group} data-system-group={item.group} data-count={item.count}>
        <code>{item.group}</code><span>{count(item.count)}</span>
      </li>)}</ul>}
    <h4>{tr('Uitgaande mail', 'Outgoing mail', 'Correo saliente')}</h4>
    {mail
      ? <dl className="admin-sys-stats" data-system-mail={mail.state}>
        <Stat name="mailPending" label={tr('In de wachtrij', 'Waiting', 'En cola')} value={count(mail.pending)}
          hint={mail.retrying > 0 ? tr(`${count(mail.retrying)} opnieuw proberen`, `${count(mail.retrying)} retrying`, `${count(mail.retrying)} reintentando`) : undefined} />
        <Stat name="mailSending" label={tr('Wordt verzonden', 'Sending now', 'Enviándose')} value={count(mail.sending)} />
        <Stat name="mailFailed" label={tr('Mislukt', 'Failed', 'Fallidos')} value={count(mail.failed)} />
        <Stat name="mailOldest" label={tr('Oudste wachtende mail', 'Oldest waiting email', 'Correo en espera más antiguo')} value={waited(mail.oldestPendingSeconds)} />
        <Stat name="mailHour" label={tr('Uurlimiet', 'Hourly limit', 'Límite por hora')} value={`${count(mail.usedThisHour)} / ${count(mail.hourlyCap)}`}
          hint={tr('verzonden in het laatste uur', 'sent in the last hour', 'enviados en la última hora')} />
        <Stat name="mailLast" label={tr('Laatst verzonden', 'Last sent', 'Último envío')} value={when(mail.lastSentUtc)} />
      </dl>
      : <p className="muted" data-system-mail="unavailable">{tr('De mailwachtrij is nu niet te lezen.', 'The mail queue cannot be read right now.', 'Ahora no se puede leer la cola de correo.')}</p>}
  </section>;
}

function Errors({ snapshot }: { snapshot: SystemSnapshot }) {
  return <section className="admin-sys-block" aria-labelledby="admin-sys-errors">
    <h3 id="admin-sys-errors">{tr('Laatste serverfouten', 'Latest server errors', 'Últimos errores del servidor')}</h3>
    <p className="muted">{tr('Alleen het fouttype, het tijdstip en de route, nieuwste eerst. Nooit gegevens van bezoekers, tokens, berichten of adressen met parameters. Maximaal 20, sinds de start van deze instance.',
      'Only the error type, the time and the route, newest first. Never visitor data, tokens, messages or addresses with parameters. At most 20, since this instance started.',
      'Solo el tipo de error, la hora y la ruta, lo más reciente primero. Nunca datos de visitantes, tokens, mensajes ni direcciones con parámetros. Máximo 20, desde que arrancó esta instancia.')}</p>
    {snapshot.errors.length === 0
      ? <p className="muted" data-system-errors="empty">{tr('Geen serverfouten sinds de start.', 'No server errors since the start.', 'Ningún error del servidor desde el arranque.')}</p>
      : <ol className="admin-sys-errors" data-system-errors={snapshot.errors.length}>{snapshot.errors.map((item, index) => <li key={`${item.atUtc}-${index}`}>
        <time dateTime={item.atUtc}>{when(item.atUtc)}</time>
        <code>{item.type}</code>
        <span>HTTP {item.status}</span>
        <code>{item.route}</code>
      </li>)}</ol>}
  </section>;
}
