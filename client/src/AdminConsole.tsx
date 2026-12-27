import { type FormEvent, useEffect, useState } from 'react';
import { type AdminHost, type AdminOverview, errorMessage, type HostAccount, type HostAudit, type HostAuth, hostApi,
  type HostInvite } from './api';
import { AppearanceEditor } from './Appearance';
import { hostNameHint, hostNamePattern } from './hostNames';
import { InvitationDetails } from './InvitationDetails';
import { locale, tr } from './language';
import './admin.css';

const tabs = ['overview', 'requests', 'quizmasters', 'appearance', 'activity'] as const;
type Tab = typeof tabs[number];
const tabLabels: Record<Tab, string> = {
  overview: tr('Overzicht', 'Overview', 'Resumen'),
  requests: tr('Aanvragen', 'Requests', 'Solicitudes'),
  quizmasters: tr('Quizmasters', 'Quizmasters', 'Anfitriones'),
  appearance: tr('Weergave', 'Appearance', 'Apariencia'),
  activity: tr('Activiteit', 'Activity', 'Actividad'),
};
const auditActions: Record<HostAudit['action'], string> = {
  created: tr('Uitgenodigd', 'Invited', 'Invitado'),
  reissued: tr('Code vernieuwd', 'Code renewed', 'Código renovado'),
  reset: tr('Wachtwoordherstel gestart', 'Password reset started', 'Restablecimiento de contraseña iniciado'),
  revoked: tr('Toegang ingetrokken', 'Access revoked', 'Acceso revocado'),
  deleted: tr('Account verwijderd', 'Account deleted', 'Cuenta eliminada'),
  requested: tr('Toegang aangevraagd', 'Access requested', 'Acceso solicitado'),
  approved: tr('Aanvraag goedgekeurd', 'Request approved', 'Solicitud aprobada'),
  declined: tr('Aanvraag afgewezen', 'Request declined', 'Solicitud rechazada'),
};
const stateLabels: Record<HostAccount['state'], string> = {
  active: tr('Actief', 'Active', 'Activo'),
  pending: tr('Uitgenodigd', 'Invited', 'Invitado'),
  revoked: tr('Ingetrokken', 'Revoked', 'Revocado'),
  requested: tr('Aanvraag', 'Requested', 'Solicitud'),
  declined: tr('Afgewezen', 'Declined', 'Rechazado'),
};

function initialTab(): Tab {
  const requested = new URLSearchParams(location.search).get('tab');
  return tabs.find(tab => tab === requested) ?? 'overview';
}

const stateGlyphs: Record<HostAccount['state'], string> = { active: '✓', pending: '✉', revoked: '–', requested: '…', declined: '✕' };
const when = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

function Badge({ state }: { state: HostAccount['state'] }) {
  return <span className="admin-badge" data-state={state}><span aria-hidden="true">{stateGlyphs[state]}</span>{stateLabels[state]}</span>;
}

function Empty({ title, children }: { title: string; children?: string }) {
  return <div className="admin-empty"><p><strong>{title}</strong></p>{children && <p className="muted">{children}</p>}</div>;
}

export function AdminConsole() {
  const [auth, setAuth] = useState<HostAuth | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [accounts, setAccounts] = useState<HostAccount[]>([]);
  const [audit, setAudit] = useState<HostAudit[]>([]);
  const [invite, setInvite] = useState<{ details: HostInvite; reset: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const requests = accounts.filter(account => account.state === 'requested');

  async function load() {
    const identity = await hostApi.auth();
    setAuth(identity);
    if (!identity.administrator) return;
    const [summary, list, history] = await Promise.all([hostApi.adminOverview(), hostApi.accounts(), hostApi.accountAudit()]);
    setOverview(summary);
    setAccounts(list);
    setAudit(history);
  }

  useEffect(() => { void load().catch(reason => setError(errorMessage(reason))); }, []);

  function choose(next: Tab) {
    setTab(next);
    history.replaceState(null, '', `/?host=admin&tab=${next}`);
  }

  async function act(action: () => Promise<void>, done?: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      if (done) setMessage(done);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = String(new FormData(event.currentTarget).get('key'));
    await act(async () => { await hostApi.login(key); await load(); });
  }

  return <div className="admin">
    <div className="admin-feedback">{error && <p className="error" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}</div>
    {!auth && !error && <p role="status" className="muted">{tr('Beheerpaneel laden…', 'Loading admin console…', 'Cargando panel de administración…')}</p>}
    {auth && !auth.authenticated && <section className="panel intro">
      <p className="eyebrow">{tr('Beheerder', 'Administrator', 'Administrador')}</p>
      <h1>{tr('Beheerpaneel', 'Admin console', 'Panel de administración')}</h1>
      <p className="muted mt-2">{tr('Hier bepaal je wie quizzen mag organiseren en zie je hoe Roundmates wordt gebruikt.',
        'Decide who may host quizzes and see how Roundmates is used.', 'Decide quién puede organizar concursos y consulta cómo se utiliza Roundmates.')}</p>
      {auth.development
        ? <form className="grid gap-4 mt-4" onSubmit={login}>
          <label>{tr('Beheerderssleutel', 'Administrator key', 'Clave de administrador')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
          <button className="button primary" disabled={busy}>{tr('Aanmelden', 'Sign in', 'Iniciar sesión')}</button>
        </form>
        : <a className="button primary mt-4" href={`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent('/?host=admin')}`}>
          {tr('Aanmelden met Microsoft', 'Sign in with Microsoft', 'Iniciar sesión con Microsoft')}
        </a>}
      <p className="mt-4"><a className="text-link" href="/?host=dashboard">{tr('Naar de quizbibliotheek', 'Go to the quiz library', 'Ir a la biblioteca de concursos')}</a></p>
    </section>}
    {auth?.authenticated && !auth.administrator && <section className="panel intro">
      <p className="eyebrow">{tr('Beheerder', 'Administrator', 'Administrador')}</p>
      <h1>{tr('Beheerpaneel', 'Admin console', 'Panel de administración')}</h1>
      <p className="notice">{tr('Alleen de beheerder heeft toegang tot het beheerpaneel.',
        'Only the administrator can open the admin console.', 'Solo el administrador puede acceder al panel de administración.')}</p>
      <p className="mt-4"><a className="button primary" href="/?host=dashboard">{tr('Naar de quizbibliotheek', 'Go to the quiz library', 'Ir a la biblioteca de concursos')}</a></p>
    </section>}
    {auth?.administrator && <>
      <section className="panel admin-head">
        <div className="admin-head-top">
          <div>
            <p className="eyebrow">{tr('Beheerder', 'Administrator', 'Administrador')}</p>
            <h1>{tr('Beheerpaneel', 'Admin console', 'Panel de administración')}</h1>
            <p className="muted">{tr('Keur quizmasters goed en zie hoe er gespeeld wordt. Quizinhoud blijft privé.',
              'Approve quizmasters and see how Roundmates is played. Quiz content stays private.', 'Aprueba anfitriones y consulta cómo se juega a Roundmates. El contenido de los concursos sigue siendo privado.')}</p>
          </div>
          <div className="admin-head-actions">
            <a className="button" href="/?host=dashboard">{tr('Quizbibliotheek', 'Quiz library', 'Biblioteca de concursos')}</a>
            <button className="button" disabled={busy} onClick={() => void act(load)}>{tr('Ververs', 'Refresh', 'Actualizar')}</button>
            {auth.development
              ? <button className="button" disabled={busy} onClick={() => void act(async () => { await hostApi.logout(); await load(); })}>
                {tr('Afmelden', 'Sign out', 'Cerrar sesión')}
              </button>
              : <a className="button" href="/.auth/logout?post_logout_redirect_uri=%2F">{tr('Afmelden', 'Sign out', 'Cerrar sesión')}</a>}
          </div>
        </div>
        <div className="admin-tabs" role="tablist" aria-label={tr('Beheeronderdelen', 'Admin sections', 'Secciones de administración')}>
          {tabs.map(id => <button key={id} role="tab" id={`admin-tab-${id}`} aria-selected={tab === id}
            aria-controls={`admin-panel-${id}`} className="admin-tab" onClick={() => choose(id)}>
            {tabLabels[id]}{id === 'requests' && requests.length > 0 && <>
              <span className="admin-count" aria-hidden="true">{requests.length}</span>
              <span className="sr-only">{tr(` (${requests.length} openstaand)`, ` (${requests.length} waiting)`, ` (${requests.length} pendientes)`)}</span>
            </>}
          </button>)}
        </div>
      </section>
      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`} className="admin-body">
        {tab === 'overview' && (overview
          ? <Overview overview={overview} pending={requests.length} openRequests={() => choose('requests')} />
          : <p role="status">{tr('Overzicht laden…', 'Loading overview…', 'Cargando resumen…')}</p>)}
        {tab === 'requests' && <Requests accounts={requests} open={auth.requestsOpen !== false} busy={busy}
          decide={(name, approve) => void act(async () => {
            if (approve) await hostApi.approveAccount(name); else await hostApi.declineAccount(name);
            await load();
          }, approve ? tr(`${name} is nu quizmaster.`, `${name} is now a quizmaster.`, `${name} ya es anfitrión.`)
            : tr(`De aanvraag van ${name} is afgewezen.`, `The request from ${name} was declined.`, `Se ha rechazado la solicitud de ${name}.`))}
          toggle={next => void act(async () => { await hostApi.setRequestsOpen(next); await load(); },
            next ? tr('Aanvragen zijn geopend.', 'Requests are open.', 'Las solicitudes están abiertas.') : tr('Aanvragen zijn gesloten.', 'Requests are closed.', 'Las solicitudes están cerradas.'))} />}
        {tab === 'quizmasters' && <section className="panel" id="quizmasters">
          <h2>{tr('Quizmasters beheren', 'Manage quizmasters', 'Gestionar anfitriones')}</h2>
          <p className="muted mt-2">{tr('Maak een account en deel de eenmalige code veilig. De ontvanger kiest zelf een wachtwoord. De code verloopt na zeven dagen.',
            'Create an account and share the single-use code securely. The recipient chooses their own password. The code expires after seven days.', 'Crea una cuenta y comparte el código de un solo uso de forma segura. El destinatario elige su propia contraseña. El código caduca a los siete días.')}</p>
          <form className="admin-invite" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const name = String(new FormData(form).get('name'));
            setInvite(null);
            void act(async () => { const created = await hostApi.createAccount(name); setInvite({ details: created, reset: false }); form.reset(); await load(); });
          }}>
            <label>{tr('Nieuwe quizmasternaam', 'New quizmaster name', 'Nombre del nuevo anfitrión')}
              <input name="name" maxLength={32} pattern={hostNamePattern} aria-describedby="invite-name-hint" required />
            </label>
            <button className="button primary" disabled={busy}>{tr('Uitnodiging maken', 'Create invitation', 'Crear invitación')}</button>
            <small className="muted font-normal" id="invite-name-hint">{hostNameHint}</small>
          </form>
          {invite && <InvitationDetails key={invite.details.code} invite={invite.details} reset={invite.reset}
            emailEnabled={auth.invitationEmail === true} close={() => setInvite(null)} />}
          {accounts.length === 0 && <Empty title={tr('Er zijn nog geen quizmasters.', 'There are no quizmasters yet.', 'Todavía no hay anfitriones.')}>
            {tr('Maak hierboven een uitnodiging, of keur een aanvraag goed.', 'Create an invitation above, or approve a request.', 'Crea una invitación arriba o aprueba una solicitud.')}
          </Empty>}
          <ul className="admin-list">{accounts.map(account => <li key={account.name} className="admin-row">
            <div className="admin-who"><strong>{account.name}</strong><Badge state={account.state} /></div>
            <div className="admin-row-actions">
              {account.state === 'requested' && <button className="button" onClick={() => choose('requests')}>
                {tr('Bekijk aanvraag', 'View request', 'Ver solicitud')}
              </button>}
              {account.state === 'pending' && <button className="button" disabled={busy} onClick={() => {
                if (!window.confirm(tr('De vorige code wordt ongeldig. Nieuwe code maken?', 'The previous code will stop working. Create a new code?', 'El código anterior dejará de funcionar. ¿Crear un código nuevo?'))) return;
                setInvite(null);
                void act(async () => { setInvite({ details: await hostApi.reissueInvite(account.name), reset: false }); await load(); });
              }}>{tr('Nieuwe code', 'New code', 'Nuevo código')}</button>}
              {account.state === 'active' && <button className="button" disabled={busy} onClick={() => {
                if (!window.confirm(tr(`Wachtwoord van ${account.name} herstellen? De huidige toegang stopt direct.`,
                  `Reset ${account.name}'s password? Current access stops immediately.`, `¿Restablecer la contraseña de ${account.name}? El acceso actual se revocará de inmediato.`))) return;
                setInvite(null);
                void act(async () => { const created = await hostApi.resetAccount(account.name); setInvite({ details: created, reset: true }); await load(); });
              }}>{tr('Wachtwoord herstellen', 'Reset password', 'Restablecer contraseña')}</button>}
              {(account.state === 'active' || account.state === 'pending') && <button className="button danger" disabled={busy} onClick={() => {
                if (!window.confirm(tr(`Toegang van ${account.name} intrekken?`, `Revoke access for ${account.name}?`, `¿Revocar el acceso de ${account.name}?`))) return;
                void act(async () => { await hostApi.revokeAccount(account.name); setInvite(null); await load(); });
              }}>{tr('Toegang intrekken', 'Revoke access', 'Revocar acceso')}</button>}
              {(account.state === 'revoked' || account.state === 'declined') && <button className="button danger" disabled={busy} onClick={() => {
                if (!window.confirm(tr(`${account.name} definitief verwijderen, met alle quizzen, avonden en spelersgegevens?`,
                  `Permanently delete ${account.name}, including their quizzes, sessions and player data?`, `¿Eliminar definitivamente a ${account.name}, incluidos sus concursos, sesiones y datos de participantes?`))) return;
                void act(async () => { await hostApi.deleteAccount(account.name); setInvite(null); await load(); });
              }}>{tr('Account en gegevens verwijderen', 'Delete account and data', 'Eliminar cuenta y datos')}</button>}
            </div>
          </li>)}</ul>
        </section>}
        {tab === 'appearance' && <AppearanceEditor />}
        {tab === 'activity' && <section className="panel">
          <h2>{tr('Recente beheeracties', 'Recent admin activity', 'Actividad administrativa reciente')}</h2>
          <p className="muted mt-2">{tr('Wie wat deed, nieuwste bovenaan.', 'Who did what, newest first.', 'Quién hizo qué, empezando por lo más reciente.')}</p>
          {audit.length === 0 && <Empty title={tr('Nog geen beheeracties.', 'No admin activity yet.', 'Todavía no hay actividad administrativa.')}>
            {tr('Goedkeuren, uitnodigen en afwijzen verschijnt hier.', 'Approvals, invitations and declines show up here.', 'Las aprobaciones, invitaciones y solicitudes rechazadas aparecen aquí.')}
          </Empty>}
          <ul className="admin-list admin-log">{audit.map((entry, index) => <li key={index} className="admin-row">
            <strong className="admin-who">{entry.name}</strong>
            <span className="admin-action">{auditActions[entry.action]}</span>
            <time dateTime={entry.occurredUtc}>{when(entry.occurredUtc)}</time>
          </li>)}</ul>
        </section>}
      </div>
    </>}
  </div>;
}

function Kpi({ label, value, hint, tag }: { label: string; value: number; hint?: string; tag?: string }) {
  return <div className="admin-kpi" data-attention={tag ? '' : undefined}>
    <dt>{label}</dt>
    <dd>{value}</dd>
    {hint && <small className="muted">{hint}</small>}
    {tag && <small className="admin-tag">{tag}</small>}
  </div>;
}

function Overview({ overview, pending, openRequests }: { overview: AdminOverview; pending: number; openRequests: () => void }) {
  const { totals, quizmasters, days, hosts } = overview;
  const peak = Math.max(1, ...days.map(day => day.sessions));
  const label = (host: AdminHost) => host.kind === 'administrator' ? tr('Beheerder', 'Administrator', 'Administrador')
    : host.kind === 'unknown' ? tr('Onbekend (verwijderd of oud account)', 'Unknown (deleted or old account)', 'Desconocido (cuenta eliminada o antigua)') : host.name ?? '';
  const nights = (count: number) => tr(`${count} ${count === 1 ? 'avond' : 'avonden'}`, `${count} ${count === 1 ? 'session' : 'sessions'}`, `${count} ${count === 1 ? 'sesión' : 'sesiones'}`);
  const players = (count: number) => tr(`${count} ${count === 1 ? 'speler' : 'spelers'}`, `${count} ${count === 1 ? 'player' : 'players'}`, `${count} ${count === 1 ? 'participante' : 'participantes'}`);
  return <>
    {pending > 0 && <section className="admin-callout" role="status">
      <strong>{pending === 1 ? tr('1 aanvraag wacht op je beslissing.', '1 request is waiting for your decision.', 'Hay 1 solicitud esperando tu decisión.')
        : tr(`${pending} aanvragen wachten op je beslissing.`, `${pending} requests are waiting for your decision.`, `Hay ${pending} solicitudes esperando tu decisión.`)}</strong>
      <button className="button primary" onClick={openRequests}>{tr('Aanvragen bekijken', 'Review requests', 'Revisar solicitudes')}</button>
    </section>}
    <section className="panel">
      <h2>{tr('Gebruik in één oogopslag', 'Usage at a glance', 'Uso de un vistazo')}</h2>
      <dl className="admin-kpis">
        <Kpi label={tr('Actieve quizmasters', 'Active quizmasters', 'Anfitriones activos')} value={quizmasters.active}
          hint={tr(`${quizmasters.invited} uitgenodigd · ${quizmasters.revoked} ingetrokken`,
            `${quizmasters.invited} invited · ${quizmasters.revoked} revoked`, `${quizmasters.invited} invitados · ${quizmasters.revoked} revocados`)} />
        <Kpi label={tr('Open aanvragen', 'Open requests', 'Solicitudes pendientes')} value={quizmasters.requested}
          hint={overview.requestsOpen ? tr('Aanvragen staan open', 'Requests are open', 'Las solicitudes están abiertas') : tr('Aanvragen zijn gesloten', 'Requests are closed', 'Las solicitudes están cerradas')}
          tag={quizmasters.requested > 0 ? tr('Wacht op jou', 'Needs you', 'Requiere tu atención') : undefined} />
        <Kpi label={tr('Quizzen', 'Quizzes', 'Concursos')} value={totals.quizzes} />
        <Kpi label={tr('Avonden', 'Sessions', 'Sesiones')} value={totals.sessions}
          hint={tr(`${totals.liveSessions} live · ${totals.finishedSessions} afgerond`, `${totals.liveSessions} live · ${totals.finishedSessions} finished`, `${totals.liveSessions} en curso · ${totals.finishedSessions} finalizadas`)} />
        <Kpi label={tr('Spelers', 'Players', 'Participantes')} value={totals.players} />
        <Kpi label={tr('Nieuwe feedback', 'New feedback', 'Comentarios nuevos')} value={totals.newFeedback} />
      </dl>
      <p className="muted mt-3">{tr('Avonden en spelers komen uit bewaarde kamers (maximaal 90 dagen). Quizinhoud en spelersnamen zie je hier nooit.',
        'Sessions and players count retained rooms (up to 90 days). Quiz content and player names are not shown here.', 'Las sesiones y los participantes se cuentan a partir de las salas conservadas (hasta 90 días). Aquí nunca se muestra el contenido de los concursos ni los nombres de los participantes.')}</p>
    </section>
    <section className="panel">
      <h2>{tr('Avonden per dag (laatste 14 dagen)', 'Sessions per day (14 days)', 'Sesiones por día (últimos 14 días)')}</h2>
      {days.every(day => day.sessions === 0) && <p className="muted mt-2">{tr('Nog geen avonden in deze periode.', 'No sessions in this period yet.', 'Todavía no hay sesiones en este periodo.')}</p>}
      <ol className="admin-bars" data-empty={days.every(day => day.sessions === 0) || undefined}>{days.map(day => {
        const date = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        return <li key={day.date} title={`${date}: ${nights(day.sessions)}, ${players(day.players)}`}>
          <span className="admin-bar-value">{day.sessions}</span>
          <span className="admin-bar" style={{ height: `${Math.max(day.sessions > 0 ? 6 : 2, day.sessions / peak * 100)}%` }} />
          <span className="admin-bar-label">{date}</span>
          <span className="sr-only">{tr(`${date}: ${nights(day.sessions)} en ${players(day.players)}`, `${date}: ${nights(day.sessions)} and ${players(day.players)}`, `${date}: ${nights(day.sessions)} y ${players(day.players)}`)}</span>
        </li>;
      })}</ol>
    </section>
    <section className="panel">
      <h2>{tr('Activiteit per quizmaster', 'Activity per quizmaster', 'Actividad por anfitrión')}</h2>
      <p className="muted mt-2">{tr(
        overview.activeHosts === 1 ? '1 quizmaster was de afgelopen 7 dagen actief.' : `${overview.activeHosts} quizmasters waren de afgelopen 7 dagen actief.`,
        `${overview.activeHosts} quizmaster(s) active in the last 7 days.`,
        overview.activeHosts === 1 ? '1 anfitrión ha estado activo en los últimos 7 días.' : `${overview.activeHosts} anfitriones han estado activos en los últimos 7 días.`)}</p>
      <div className="admin-table-wrap" role="region" tabIndex={0} aria-label={tr('Activiteit per quizmaster, scrolbaar', 'Activity per quizmaster, scrollable', 'Actividad por anfitrión, desplazable')}>
        <table className="admin-table">
          <caption className="sr-only">{tr('Activiteit per quizmaster', 'Activity per quizmaster', 'Actividad por anfitrión')}</caption>
          <thead><tr>
            <th scope="col">{tr('Quizmaster', 'Quizmaster', 'Anfitrión')}</th><th scope="col">{tr('Status', 'Status', 'Estado')}</th>
            <th scope="col">{tr('Quizzen', 'Quizzes', 'Concursos')}</th><th scope="col">{tr('Avonden', 'Sessions', 'Sesiones')}</th>
            <th scope="col">{tr('Spelers', 'Players', 'Participantes')}</th><th scope="col">{tr('Laatst actief', 'Last active', 'Última actividad')}</th>
          </tr></thead>
          <tbody>{hosts.map(host => <tr key={`${host.kind}-${host.name ?? ''}`}>
            <th scope="row">{label(host)}</th>
            <td>{host.state ? <Badge state={host.state} /> : '—'}</td>
            <td>{host.quizzes}</td><td>{host.sessions}</td><td>{host.players}</td>
            <td>{host.lastActiveUtc ? when(host.lastActiveUtc) : tr('Nog niet', 'Not yet', 'Todavía no')}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  </>;
}

function Requests({ accounts, open, busy, decide, toggle }: {
  accounts: HostAccount[]; open: boolean; busy: boolean; decide: (name: string, approve: boolean) => void;
  toggle: (open: boolean) => void;
}) {
  return <section className="panel" id="requests">
    <h2>{tr('Aanvragen om quizmaster te worden', 'Quizmaster access requests', 'Solicitudes de acceso para organizar concursos')}</h2>
    <p className="muted mt-2">{tr('Mensen vragen toegang aan via de quizbibliotheek. Pas na jouw goedkeuring kunnen ze quizzen maken en organiseren.',
      'People can ask for access from the quiz library. They can only create and host quizzes after you approve.', 'Las personas pueden solicitar acceso desde la biblioteca de concursos. Solo podrán crear y organizar concursos cuando las apruebes.')}</p>
    <div className="admin-switch" data-open={open}>
      <div>
        <p role="status"><strong>{open ? tr('Aanvragen staan open.', 'Requests are open.', 'Las solicitudes están abiertas.') : tr('Aanvragen zijn gesloten.', 'Requests are closed.', 'Las solicitudes están cerradas.')}</strong></p>
        <small className="muted">{open ? tr('Iedereen kan toegang aanvragen.', 'Anyone can ask for access.', 'Cualquiera puede solicitar acceso.')
          : tr('Niemand kan nu toegang aanvragen.', 'Nobody can ask for access right now.', 'Ahora nadie puede solicitar acceso.')}</small>
      </div>
      <button className="button" disabled={busy} onClick={() => toggle(!open)}>
        {open ? tr('Aanvragen sluiten', 'Close requests', 'Cerrar solicitudes') : tr('Aanvragen openen', 'Open requests', 'Abrir solicitudes')}
      </button>
    </div>
    {accounts.length === 0 && <Empty title={tr('Geen openstaande aanvragen.', 'No open requests.', 'No hay solicitudes pendientes.')}>
      {tr('Zodra iemand toegang vraagt, staat de aanvraag hier.', 'When someone asks for access, the request shows up here.', 'Cuando alguien solicite acceso, su solicitud aparecerá aquí.')}
    </Empty>}
    <ul className="admin-queue">{accounts.map(account => <li key={account.name} className="admin-request">
      <div className="admin-request-head">
        <h3>{account.name}</h3>
        <Badge state="requested" />
      </div>
      <p className="muted"><time dateTime={account.createdUtc}>{when(account.createdUtc)}</time>
        {account.contact && <> · {tr('Contact', 'Contact', 'Contacto')}: {account.contact}</>}</p>
      {account.message && <blockquote className="admin-message">{account.message}</blockquote>}
      <div className="admin-decision">
        <button className="button primary" disabled={busy} aria-label={tr(`Keur ${account.name} goed`, `Approve ${account.name}`, `Aprobar a ${account.name}`)} onClick={() => {
          if (window.confirm(tr(`${account.name} goedkeuren als quizmaster?`, `Approve ${account.name} as a quizmaster?`, `¿Aprobar a ${account.name} como anfitrión?`))) decide(account.name, true);
        }}>{tr('Goedkeuren', 'Approve', 'Aprobar')}</button>
        <button className="button danger" disabled={busy} aria-label={tr(`Wijs ${account.name} af`, `Decline ${account.name}`, `Rechazar a ${account.name}`)} onClick={() => {
          if (window.confirm(tr(`Aanvraag van ${account.name} afwijzen?`, `Decline the request from ${account.name}?`, `¿Rechazar la solicitud de ${account.name}?`))) decide(account.name, false);
        }}>{tr('Afwijzen', 'Decline', 'Rechazar')}</button>
      </div>
    </li>)}</ul>
  </section>;
}
