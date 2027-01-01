import { type FormEvent, lazy, Suspense, useEffect, useState } from 'react';
import { type AccountApproval, type AdminHost, type AdminOverview, type AdminProposal, type AssistantAccount, type AssistantBudget, type AssistantMonitor, clearAssistantHistory, type ContactSummary, errorMessage, type HostAccount,
  type HostAudit, type HostAuth, hostApi, type HostInvite, type Quiz, type SupportItem } from './api';
import { AdminPilotFeedback } from './AdminPilotFeedback';
import { confirmDialog } from './confirm';
import { AdminSettings, SiteAuditList } from './AdminSettingsLazy';
import { AdminNotice } from './AdminNoticeLazy';
import { AdminSystemTab } from './AdminSystemTab';
import { AppearanceEditor } from './Appearance';
import { Assistant } from './Assistant';
import { EmptyArt } from './BrandArt';
import type { BrandArtId } from './brandArt.generated';
import { clearBackups } from './editorBackup';
import { hostDisplayNameHint, hostNameHint, hostNamePattern } from './hostNames';
import { InvitationDetails } from './InvitationDetails';
import { locale, tr } from './language';
import { MailHealthCard } from './MailHealth';
import { NorthStarCard } from './NorthStar';
import { SupportDesk, useSupportSession } from './SupportDesk';
import './admin.css';

const AdminInsights = lazy(() => import('./AdminInsights').then(module => ({ default: module.AdminInsights })));

const tabs = ['overview', 'requests', 'support', 'quizmasters', 'insights', 'assistant', 'contacts', 'feedback', 'appearance', 'activity', 'settings', 'notice', 'system'] as const;
type Tab = typeof tabs[number];
const tabLabels: Record<Tab, string> = {
  overview: tr('Overzicht', 'Overview', 'Resumen'),
  insights: tr('Inzichten', 'Insights', 'Informes'),
  requests: tr('Aanvragen', 'Requests', 'Solicitudes'),
  support: tr('Hulp', 'Support', 'Ayuda'),
  quizmasters: tr('Quizmasters', 'Quizmasters', 'Anfitriones'),
  assistant: 'Assistmate',
  contacts: tr('Contacten', 'Contacts', 'Contactos'),
  feedback: tr('Feedback', 'Feedback', 'Opiniones'),
  appearance: tr('Weergave', 'Appearance', 'Apariencia'),
  activity: tr('Activiteit', 'Activity', 'Actividad'),
  settings: tr('Instellingen', 'Settings', 'Ajustes'),
  notice: tr('Aankondiging', 'Announcement', 'Anuncio'),
  system: tr('Systeem', 'System', 'Sistema'),
};
const auditActions: Record<HostAudit['action'], string> = {
  created: tr('Uitgenodigd', 'Invited', 'Invitado'),
  reissued: tr('Code vernieuwd', 'Code renewed', 'Código renovado'),
  reset: tr('Wachtwoordherstel gestart', 'Password reset started', 'Restablecimiento de contraseña iniciado'),
  revoked: tr('Toegang ingetrokken', 'Access revoked', 'Acceso revocado'),
  deleted: tr('Account verwijderd', 'Account deleted', 'Cuenta eliminada'),
  requested: tr('Toegang aangevraagd', 'Access requested', 'Acceso solicitado'),
  'email-confirmed': tr('E-mailadres bevestigd', 'Email address confirmed', 'Correo confirmado'),
  approved: tr('Aanvraag goedgekeurd', 'Request approved', 'Solicitud aprobada'),
  declined: tr('Aanvraag afgewezen', 'Request declined', 'Solicitud rechazada'),
  'password-set': tr('Wachtwoord gekozen', 'Password chosen', 'Contraseña elegida'),
  'setup-expired': tr('Wachtwoordlink verlopen', 'Password link expired', 'Enlace de contraseña caducado'),
  'request-expired': tr('Onbevestigde aanvraag verlopen', 'Unverified request expired', 'Solicitud sin verificar caducada'),
};
const stateLabels: Record<HostAccount['state'], string> = {
  active: tr('Actief', 'Active', 'Activo'),
  pending: tr('Uitgenodigd', 'Invited', 'Invitado'),
  revoked: tr('Ingetrokken', 'Revoked', 'Revocado'),
  requested: tr('Aanvraag', 'Requested', 'Solicitud'),
  declined: tr('Afgewezen', 'Declined', 'Rechazado'),
};
const actorLabel = (actor: string) => actor === 'applicant' ? tr('Aanvrager', 'Applicant', 'Solicitante')
  : actor === 'system' ? tr('Systeem', 'System', 'Sistema')
    : actor === 'invitee' ? tr('Uitgenodigde', 'Invitee', 'Invitado')
      : `${tr('Beheerder', 'Administrator', 'Administrador')} ${actor}`;
const mailLabels = {
  queued: tr('E-mail staat in de wachtrij', 'Email queued', 'Correo pendiente de envío'),
  sending: tr('E-mail wordt verstuurd', 'Email being sent', 'Enviando correo'),
  accepted: tr('E-mail geaccepteerd door Azure (bezorging niet gegarandeerd)', 'Email accepted by Azure (delivery not guaranteed)', 'Correo aceptado por Azure (entrega no garantizada)'),
  retry: tr('E-mail mislukt; nieuwe poging volgt', 'Email failed; retry scheduled', 'El correo ha fallado; se reintentará'),
  failed: tr('E-mail kon niet worden verstuurd', 'Email could not be sent', 'No se ha podido enviar el correo'),
};

function initialTab(): Tab {
  const requested = new URLSearchParams(location.search).get('tab');
  return tabs.find(tab => tab === requested) ?? 'overview';
}

const stateGlyphs: Record<HostAccount['state'], string> = { active: '✓', pending: '✉', revoked: '–', requested: '…', declined: '✕' };
const when = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

function Badge({ state, approved }: { state: HostAccount['state']; approved?: boolean }) {
  const label = state === 'pending' && approved
    ? tr('Goedgekeurd, kiest wachtwoord', 'Approved, choosing password', 'Aprobado, eligiendo contraseña')
    : stateLabels[state];
  return <span className="admin-badge" data-state={state}><span aria-hidden="true">{stateGlyphs[state]}</span>{label}</span>;
}

// The durable trail of one request, loaded when it is opened: who did what and when, newest first.
function RequestHistory({ name, requestId }: { name: string; requestId?: string | null }) {
  const [entries, setEntries] = useState<HostAudit[] | null>(null);
  const [failed, setFailed] = useState('');
  return <details className="admin-history" onToggle={event => {
    if (!event.currentTarget.open || entries) return;
    hostApi.requestAudit(name).then(setEntries).catch(reason => setFailed(errorMessage(reason)));
  }}>
    <summary>{tr('Verloop van deze aanvraag', 'History of this request', 'Historial de esta solicitud')}</summary>
    {requestId && <p className="muted">{tr('Aanvraag-ID', 'Request ID', 'ID de solicitud')}: <code>{requestId}</code></p>}
    {failed && <p role="alert" className="error">{failed}</p>}
    {!entries && !failed && <p role="status" className="muted">{tr('Laden…', 'Loading…', 'Cargando…')}</p>}
    {entries?.length === 0 && <p className="muted">{tr('Nog geen gebeurtenissen.', 'No events yet.', 'Todavía no hay eventos.')}</p>}
    {entries && entries.length > 0 && <ol className="admin-history-list">{entries.map((entry, index) => <li key={index}>
      <strong>{auditActions[entry.action]}</strong>
      <time dateTime={entry.occurredUtc}>{when(entry.occurredUtc)}</time>
      <span className="admin-history-actor">{actorLabel(entry.actor)}</span>
    </li>)}</ol>}
  </details>;
}

function Empty({ title, art, children }: { title: string; art?: BrandArtId; children?: string }) {
  const text = <><p><strong>{title}</strong></p>{children && <p className="muted">{children}</p>}</>;
  return art
    ? <div className="admin-empty empty-art-row"><EmptyArt id={art} /><div>{text}</div></div>
    : <div className="admin-empty">{text}</div>;
}

const decisionMessage = (name: string, approve: boolean, approval?: AccountApproval) => !approve
  ? tr(`De aanvraag van ${name} is afgewezen.`, `The request from ${name} was declined.`, `Se ha rechazado la solicitud de ${name}.`)
  : approval?.mode === 'password-link'
    ? approval.mail === 'queued'
      ? tr(`${name} is goedgekeurd. Er gaat een e-mail met een link om een wachtwoord te kiezen naar de aanvrager.`,
        `${name} is approved. An email with a link to choose a password is on its way to the applicant.`,
        `${name} está aprobado. Se enviará al solicitante un correo con un enlace para elegir su contraseña.`)
      : tr(`${name} is goedgekeurd, maar er wordt geen e-mail verstuurd: Azure Email is niet ingesteld.`,
        `${name} is approved, but no email is sent: Azure Email is not configured.`,
        `${name} está aprobado, pero no se envía ningún correo: Azure Email no está configurado.`)
    : tr(`${name} is nu quizmaster.`, `${name} is now a quizmaster.`, `${name} ya es anfitrión.`);

export function AdminConsole() {
  const [auth, setAuth] = useState<HostAuth | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [accounts, setAccounts] = useState<HostAccount[]>([]);
  const [audit, setAudit] = useState<HostAudit[]>([]);
  const [shared, setShared] = useState<SupportItem[] | null>(null);
  const [invite, setInvite] = useState<{ details: HostInvite; reset: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const desk = useSupportSession();
  const requests = accounts.filter(account => account.state === 'requested');
  const waiting = shared?.filter(item => item.status === 'open').length ?? 0;

  async function load() {
    const identity = await hostApi.auth();
    setAuth(identity);
    if (!identity.administrator) return;
    const [summary, list, history, support] = await Promise.all([hostApi.adminOverview(), hostApi.accounts(), hostApi.accountAudit(), hostApi.supportQuizzes()]);
    setOverview(summary);
    setAccounts(list);
    setAudit(history);
    setShared(support);
  }

  const refreshSupport = async () => setShared(await hostApi.supportQuizzes());

  useEffect(() => { void load().catch(reason => setError(errorMessage(reason))); }, []);

  async function choose(next: Tab) {
    // The quiz being helped with lives in the support tab; leaving it ends the session like closing the editor.
    if (next !== tab && desk.session) {
      if (desk.dirty && !await confirmDialog(tr('Niet-opgeslagen wijzigingen weggooien?', 'Discard unsaved changes?', '¿Descartar los cambios sin guardar?'),
        tr('Weggooien', 'Discard', 'Descartar'))) return;
      desk.end();
    }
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

  async function openAssistantDraft(quiz: Quiz) {
    let opened = false;
    await act(async () => {
      const saved = await hostApi.importTemplate({ version: 1, quiz: { ...quiz, draft: true } });
      location.assign(`/?host=dashboard&quiz=${encodeURIComponent(saved.id)}`);
      opened = true;
    });
    return opened;
  }

  // The assistant only proposes; this runs after the administrator confirmed on the card, which shows any failure itself.
  async function decideFromAssistant(proposal: AdminProposal) {
    const approve = proposal.action === 'approve';
    const approval = approve ? await hostApi.approveAccount(proposal.name) : (await hostApi.declineAccount(proposal.name), undefined);
    await load().catch(() => undefined);
    setMessage(decisionMessage(proposal.name, approve, approval));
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
            <p className="muted">{tr('Keur quizmasters goed en zie hoe er gespeeld wordt. Quizinhoud blijft privé, tenzij een quizmaster een quiz bewust deelt om hulp te krijgen.',
              'Approve quizmasters and see how Roundmates is played. Quiz content stays private unless a quizmaster shares a quiz on purpose to get help.', 'Aprueba anfitriones y consulta cómo se juega a Roundmates. El contenido de los concursos sigue siendo privado, salvo que un anfitrión comparta un concurso a propósito para recibir ayuda.')}</p>
          </div>
          <div className="admin-head-actions">
            <a className="button" href="/?host=dashboard">{tr('Quizbibliotheek', 'Quiz library', 'Biblioteca de concursos')}</a>
            <button className="button" disabled={busy} onClick={() => void act(load)}>{tr('Ververs', 'Refresh', 'Actualizar')}</button>
            {auth.development
              ? <button className="button" disabled={busy} onClick={() => void act(async () => { await hostApi.logout(); clearBackups(); await load(); })}>
                {tr('Afmelden', 'Sign out', 'Cerrar sesión')}
              </button>
              : <a className="button" href="/.auth/logout?post_logout_redirect_uri=%2F" onClick={() => { clearAssistantHistory(); clearBackups(); }}>{tr('Afmelden', 'Sign out', 'Cerrar sesión')}</a>}
          </div>
        </div>
        <div className="admin-tabs" role="tablist" aria-label={tr('Beheeronderdelen', 'Admin sections', 'Secciones de administración')}>
          {tabs.map(id => <button key={id} role="tab" id={`admin-tab-${id}`} aria-selected={tab === id}
            aria-controls={`admin-panel-${id}`} className="admin-tab" onClick={() => choose(id)}>
            {tabLabels[id]}{id === 'requests' && requests.length > 0 && <>
              <span className="admin-count" aria-hidden="true">{requests.length}</span>
              <span className="sr-only">{tr(` (${requests.length} openstaand)`, ` (${requests.length} waiting)`, ` (${requests.length} pendientes)`)}</span>
            </>}{id === 'support' && waiting > 0 && <>
              <span className="admin-count" aria-hidden="true">{waiting}</span>
              <span className="sr-only">{tr(` (${waiting} te doen)`, ` (${waiting} to do)`, ` (${waiting} pendientes)`)}</span>
            </>}
          </button>)}
        </div>
      </section>
      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`} className="admin-body">
        {tab === 'overview' && (overview
          ? <Overview overview={overview} pending={requests.length} openRequests={() => choose('requests')} waiting={waiting} openSupport={() => choose('support')} />
          : <p role="status">{tr('Overzicht laden…', 'Loading overview…', 'Cargando resumen…')}</p>)}
        {tab === 'insights' && <Suspense fallback={<p role="status" className="muted">{tr('Inzichten laden…', 'Loading insights…', 'Cargando informes…')}</p>}><AdminInsights /></Suspense>}
        {tab === 'requests' && <Requests accounts={requests} open={auth.requestsOpen !== false} busy={busy}
          decide={(name, approve) => void act(async () => {
            const approval = approve ? await hostApi.approveAccount(name) : (await hostApi.declineAccount(name), undefined);
            setMessage(decisionMessage(name, approve, approval));
            await load();
          })}
          toggle={next => void act(async () => { await hostApi.setRequestsOpen(next); await load(); },
            next ? tr('Aanvragen zijn geopend.', 'Requests are open.', 'Las solicitudes están abiertas.') : tr('Aanvragen zijn gesloten.', 'Requests are closed.', 'Las solicitudes están cerradas.'))} />}
        {tab === 'support' && <SupportDesk items={shared} desk={desk} busy={busy} act={act} notify={setMessage} refresh={refreshSupport} />}
        {tab === 'quizmasters' && <section className="panel" id="quizmasters">
          <h2>{tr('Quizmasters beheren', 'Manage quizmasters', 'Gestionar anfitriones')}</h2>
          <p className="muted mt-2">{tr('Maak een account en deel de eenmalige code veilig. De ontvanger kiest zelf een wachtwoord. De code verloopt na zeven dagen.',
            'Create an account and share the single-use code securely. The recipient chooses their own password. The code expires after seven days.', 'Crea una cuenta y comparte el código de un solo uso de forma segura. El destinatario elige su propia contraseña. El código caduca a los siete días.')}</p>
          {!auth.accountEmail && <p className="muted">{tr('Accountmails worden niet verstuurd zolang Azure Email niet is ingesteld.',
            'Account emails are not sent while Azure Email is not configured.', 'Los correos de cuenta no se envían mientras Azure Email no esté configurado.')}</p>}
          <form className="admin-invite" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const name = String(data.get('name'));
            const displayName = String(data.get('displayName')).trim() || undefined;
            setInvite(null);
            void act(async () => { const created = await hostApi.createAccount(name, displayName); setInvite({ details: created, reset: false }); form.reset(); await load(); });
          }}>
            <label>{tr('Nieuwe gebruikersnaam', 'New username', 'Nuevo nombre de usuario')}
              <input name="name" maxLength={32} pattern={hostNamePattern} title={hostNameHint} autoCapitalize="none" spellCheck={false} aria-describedby="invite-name-hint" required />
            </label>
            <small className="muted font-normal" id="invite-name-hint">{hostNameHint}</small>
            <label>{tr('Weergavenaam (optioneel)', 'Display name (optional)', 'Nombre para mostrar (opcional)')}
              <input name="displayName" maxLength={60} aria-describedby="invite-display-hint" />
            </label>
            <small className="muted font-normal" id="invite-display-hint">{hostDisplayNameHint} {tr('Laat leeg om de gebruikersnaam te gebruiken.',
              'Leave empty to use the username.', 'Déjalo vacío para usar el nombre de usuario.')}</small>
            <button className="button primary" disabled={busy}>{tr('Uitnodiging maken', 'Create invitation', 'Crear invitación')}</button>
          </form>
          {invite && <InvitationDetails key={invite.details.code} invite={invite.details} reset={invite.reset}
            emailEnabled={auth.invitationEmail === true} close={() => setInvite(null)} />}
          {accounts.length === 0 && <Empty title={tr('Er zijn nog geen quizmasters.', 'There are no quizmasters yet.', 'Todavía no hay anfitriones.')}>
            {tr('Maak hierboven een uitnodiging, of keur een aanvraag goed.', 'Create an invitation above, or approve a request.', 'Crea una invitación arriba o aprueba una solicitud.')}
          </Empty>}
          <ul className="admin-list">{accounts.map(account => <li key={account.name} className="admin-row">
            <div className="admin-who"><strong>{account.displayName ?? account.name}</strong>
              {account.displayName && account.displayName !== account.name && <span className="muted">@{account.name}</span>}
              <Badge state={account.state} approved={Boolean(account.requestId)} />
              {account.email && <span className="muted">{account.email}</span>}
              {account.mailStatus && <span className="muted">{mailLabels[account.mailStatus]}</span>}
              {account.lockedUntilUtc ? <span className="muted">{tr(`Inloggen gepauzeerd tot ${when(account.lockedUntilUtc)}`,
                `Sign-in paused until ${when(account.lockedUntilUtc)}`, `Inicio de sesión en pausa hasta ${when(account.lockedUntilUtc)}`)}</span>
                : account.failedLogins ? <span className="muted">{tr(`${account.failedLogins} mislukte inlogpogingen`,
                  `${account.failedLogins} failed sign-ins`, `${account.failedLogins} inicios de sesión fallidos`)}</span> : null}
            </div>
            <div className="admin-row-actions">
              {(account.state === 'active' || account.state === 'pending' && account.requestId) && account.mailStatus === 'failed' && <button className="button" disabled={busy || !auth.accountEmail}
                onClick={() => void act(async () => { await hostApi.retryApprovalEmail(account.name); await load(); })}>
                {account.state === 'pending' ? tr('Wachtwoordlink opnieuw versturen', 'Resend password link', 'Reenviar enlace de contraseña')
                  : tr('Goedkeuringsmail opnieuw versturen', 'Retry approval email', 'Reintentar correo de aprobación')}
              </button>}
              {account.state === 'requested' && <button className="button" onClick={() => choose('requests')}>
                {tr('Bekijk aanvraag', 'View request', 'Ver solicitud')}
              </button>}
              {account.state === 'pending' && <button className="button" disabled={busy} onClick={async () => {
                if (!await confirmDialog(tr('De vorige code wordt ongeldig. Nieuwe code maken?', 'The previous code will stop working. Create a new code?', 'El código anterior dejará de funcionar. ¿Crear un código nuevo?'),
                  tr('Nieuwe code', 'New code', 'Nuevo código'))) return;
                setInvite(null);
                void act(async () => { setInvite({ details: await hostApi.reissueInvite(account.name), reset: false }); await load(); });
              }}>{tr('Nieuwe code', 'New code', 'Nuevo código')}</button>}
              {account.state === 'active' && <button className="button" disabled={busy} onClick={async () => {
                if (!await confirmDialog(tr(`Wachtwoord van ${account.name} herstellen? De huidige toegang stopt direct.`,
                  `Reset ${account.name}'s password? Current access stops immediately.`, `¿Restablecer la contraseña de ${account.name}? El acceso actual se revocará de inmediato.`),
                  tr('Wachtwoord herstellen', 'Reset password', 'Restablecer contraseña'))) return;
                setInvite(null);
                void act(async () => { const created = await hostApi.resetAccount(account.name); setInvite({ details: created, reset: true }); await load(); });
              }}>{tr('Wachtwoord herstellen', 'Reset password', 'Restablecer contraseña')}</button>}
              {(account.state === 'active' || account.state === 'pending') && <button className="button danger" disabled={busy} onClick={async () => {
                if (!await confirmDialog(tr(`Toegang van ${account.name} intrekken?`, `Revoke access for ${account.name}?`, `¿Revocar el acceso de ${account.name}?`),
                  tr('Toegang intrekken', 'Revoke access', 'Revocar acceso'))) return;
                void act(async () => { await hostApi.revokeAccount(account.name); setInvite(null); await load(); });
              }}>{tr('Toegang intrekken', 'Revoke access', 'Revocar acceso')}</button>}
              {(account.state === 'revoked' || account.state === 'declined') && <button className="button danger" disabled={busy} onClick={async () => {
                if (!await confirmDialog(tr(`${account.name} definitief verwijderen, met alle quizzen, avonden en spelersgegevens?`,
                  `Permanently delete ${account.name}, including their quizzes, sessions and player data?`, `¿Eliminar definitivamente a ${account.name}, incluidos sus concursos, sesiones y datos de participantes?`),
                  tr('Account en gegevens verwijderen', 'Delete account and data', 'Eliminar cuenta y datos'))) return;
                void act(async () => { await hostApi.deleteAccount(account.name); setInvite(null); await load(); });
              }}>{tr('Account en gegevens verwijderen', 'Delete account and data', 'Eliminar cuenta y datos')}</button>}
            </div>
            {(account.requestId || account.message) && <RequestHistory key={`${account.name}-${account.state}`} name={account.name} requestId={account.requestId} />}
          </li>)}</ul>
        </section>}
        {tab === 'appearance' && <AppearanceEditor confirm={confirmDialog} />}
        {tab === 'settings' && <AdminSettings />}
        {tab === 'notice' && <AdminNotice />}
        {tab === 'assistant' && <AssistantUsage />}
        {tab === 'contacts' && <Contacts />}
        {tab === 'feedback' && <AdminPilotFeedback />}
        {tab === 'system' && <AdminSystemTab />}
        {tab === 'activity' && <><section className="panel">
          <h2>{tr('Recente beheeracties', 'Recent admin activity', 'Actividad administrativa reciente')}</h2>
          <p className="muted mt-2">{tr('Wie wat deed, nieuwste bovenaan.', 'Who did what, newest first.', 'Quién hizo qué, empezando por lo más reciente.')}</p>
          {audit.length === 0 && <Empty title={tr('Nog geen beheeracties.', 'No admin activity yet.', 'Todavía no hay actividad administrativa.')}>
            {tr('Goedkeuren, uitnodigen en afwijzen verschijnt hier.', 'Approvals, invitations and declines show up here.', 'Las aprobaciones, invitaciones y solicitudes rechazadas aparecen aquí.')}
          </Empty>}
          <ul className="admin-list admin-log">{audit.map((entry, index) => <li key={index} className="admin-row">
            <strong className="admin-who">{entry.name.startsWith('#') ? `${tr('Verwijderd account', 'Deleted account', 'Cuenta eliminada')} ${entry.name}` : entry.name}</strong>
            <span className="admin-action">{auditActions[entry.action]}</span>
            <time dateTime={entry.occurredUtc}>{when(entry.occurredUtc)}</time>
          </li>)}</ul>
        </section><SiteAuditList /></>}
      </div>
    </>}
    {auth?.authenticated && auth.administrator && auth.assistant && auth.assistantSession &&
      <Assistant key={auth.assistantSession} account={auth.assistantSession} administrator onOpenDraft={openAssistantDraft}
        context={desk.session?.quiz ?? null} contextId={desk.session?.id}
        support={desk.session ? { owner: desk.session.owner, label: desk.session.ownerName } : null}
        baseOf={desk.baseOf} onApplyRevision={desk.apply} onRestoreQuiz={desk.restore} onAdminAction={decideFromAssistant} />}
  </div>;
}

function Kpi({ label, value, hint, tag }: { label: string; value: number | string; hint?: string; tag?: string }) {
  return <div className="admin-kpi" data-attention={tag ? '' : undefined}>
    <dt>{label}</dt>
    <dd>{value}</dd>
    {hint && <dd className="admin-kpi-note"><small className="muted">{hint}</small></dd>}
    {tag && <dd className="admin-kpi-note"><small className="admin-tag">{tag}</small></dd>}
  </div>;
}

function ownerLabel(owner: { kind: AdminHost['kind']; name: string | null; displayName?: string | null }) {
  return owner.kind === 'administrator' ? tr('Beheerder', 'Administrator', 'Administrador')
    : owner.kind === 'unknown' ? tr('Onbekend (verwijderd of oud account)', 'Unknown (deleted or old account)', 'Desconocido (cuenta eliminada o antigua)') : owner.displayName ?? owner.name ?? '';
}

const usageStatus: Record<AssistantAccount['status'], { glyph: string; label: string }> = {
  normal: { glyph: '✓', label: tr('Normaal', 'Normal', 'Normal') },
  high: { glyph: '▲', label: tr('Hoog gebruik', 'High use', 'Uso alto') },
  limited: { glyph: '✕', label: tr('Limiet bereikt', 'Limit reached', 'Límite alcanzado') },
};
const count = (value: number) => value.toLocaleString(locale);

const euro = (cents: number) => (cents / 100).toLocaleString(locale, { style: 'currency', currency: 'EUR' });
// A call costs a fraction of a cent, so a small non-zero amount is shown as such instead of as 0,00.
const estimate = (cents: number) => cents > 0 && cents < 1 ? `< ${euro(1)}` : euro(cents);
const budgetStatus: Record<AssistantBudget['state'], { glyph: string; label: string }> = {
  ok: { glyph: '✓', label: tr('Binnen budget', 'Within budget', 'Dentro del presupuesto') },
  warn50: { glyph: '▲', label: tr('50% bereikt', '50% reached', '50 % alcanzado') },
  warn80: { glyph: '▲', label: tr('80% bereikt', '80% reached', '80 % alcanzado') },
  stopped: { glyph: '✕', label: tr('Budget op: assistent gestopt', 'Budget used up: assistant stopped', 'Presupuesto agotado: asistente detenido') },
};

/** The monthly AI budget: an estimate, a hard cap the administrator can change, and a kill switch that works at once. */
function AssistantBudgetPanel({ budget, onChange }: { budget: AssistantBudget; onChange: (budget: AssistantBudget) => void }) {
  const [cap, setCap] = useState((budget.capCents / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => { setCap((budget.capCents / 100).toFixed(2)); }, [budget.capCents]);

  async function change(request: Parameters<typeof hostApi.setAssistantBudget>[0], done: string) {
    setBusy(true);
    setNotice('');
    setProblem('');
    try {
      onChange(await hostApi.setAssistantBudget(request));
      setNotice(done);
    } catch (reason) { setProblem(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  function saveCap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = Math.round(Number(cap.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents < 1 || cents > 10_000) {
      setNotice('');
      setProblem(tr('Kies een maandbudget van € 0,01 tot € 100.', 'Choose a monthly budget from € 0.01 to € 100.', 'Elige un presupuesto mensual de 0,01 € a 100 €.'));
      return;
    }
    void change({ capCents: cents }, tr('Maandbudget opgeslagen.', 'Monthly budget saved.', 'Presupuesto mensual guardado.'));
  }

  const status = budgetStatus[budget.state];
  const month = new Date(`${budget.month}-01T00:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const peak = Math.max(0.01, ...budget.days.map(day => day.costCents));
  const trend = budget.days.reduce((total, day) => total + day.costCents, 0);
  return <section className="panel" aria-labelledby="assistant-budget-title">
    <div className="admin-panel-head">
      <h2 id="assistant-budget-title">{tr('Maandbudget van Assistmate', 'Assistmate monthly budget', 'Presupuesto mensual de Assistmate')}</h2>
      <span className="admin-badge" data-budget={budget.state}><span aria-hidden="true">{status.glyph}</span>{status.label}</span>
    </div>
    <p className="muted mt-2">{tr(
      `Dit is een schatting, geen factuur. Ze is berekend uit het aantal tokens dat het model meldt, tegen ${euro(budget.inputEuroPerMillion * 100)} per miljoen invoertokens en ${euro(budget.outputEuroPerMillion * 100)} per miljoen uitvoertokens. De werkelijke kosten zie je in Azure Cost Management. De maand loopt van de 1e tot het einde van de maand (UTC).`,
      `This is an estimate, not an invoice. It is calculated from the tokens the model reports, at ${euro(budget.inputEuroPerMillion * 100)} per million input tokens and ${euro(budget.outputEuroPerMillion * 100)} per million output tokens. Real costs are in Azure Cost Management. A month runs from the 1st to the end of the month (UTC).`,
      `Esto es una estimación, no una factura. Se calcula con los tokens que informa el modelo, a ${euro(budget.inputEuroPerMillion * 100)} por millón de tokens de entrada y ${euro(budget.outputEuroPerMillion * 100)} por millón de tokens de salida. Los costes reales están en Azure Cost Management. El mes va del día 1 al final del mes (UTC).`)}</p>
    <dl className="admin-kpis">
      <Kpi label={tr(`Geschatte kosten (${month})`, `Estimated cost (${month})`, `Coste estimado (${month})`)} value={estimate(budget.spentCents)}
        hint={tr(`${budget.percent}% van het maandbudget`, `${budget.percent}% of the monthly budget`, `${budget.percent} % del presupuesto mensual`)} />
      <Kpi label={tr('Maandbudget', 'Monthly budget', 'Presupuesto mensual')} value={euro(budget.capCents)}
        hint={budget.capOverridden ? tr(`Aangepast; standaard ${euro(budget.defaultCapCents)}`, `Changed; default ${euro(budget.defaultCapCents)}`, `Cambiado; por defecto ${euro(budget.defaultCapCents)}`)
          : tr('Standaardinstelling', 'Default setting', 'Valor por defecto')} />
      <Kpi label={tr('Modelaanroepen', 'Model calls', 'Llamadas al modelo')} value={count(budget.calls)}
        hint={tr(`${count(budget.refusals)} geweigerd door het budget`, `${count(budget.refusals)} refused by the budget`, `${count(budget.refusals)} rechazadas por el presupuesto`)} />
    </dl>
    <div className="admin-meter" role="progressbar" aria-label={tr('Verbruik van het maandbudget', 'Use of the monthly budget', 'Uso del presupuesto mensual')}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, budget.percent)} data-budget={budget.state}>
      <span style={{ width: `${Math.min(100, budget.percent)}%` }} />
    </div>
    <p className="muted mt-2"><small>{tr(
      'Bij 50% en 80% wordt een waarschuwing gelogd. Bij 100% stopt de assistent met een vriendelijk bericht; quizzen en quizavonden werken gewoon door. Vóór elke vraag wordt het ongunstigste geval (een paar cent) gereserveerd, dus vlak onder het budget kan de assistent al stoppen.',
      'A warning is logged at 50% and 80%. At 100% the assistant stops with a friendly message; quizzes and quiz nights keep working. Before every question the worst case (a few cents) is reserved, so the assistant can stop slightly before the budget is reached.',
      'Se registra un aviso al 50 % y al 80 %. Al 100 % el asistente se detiene con un mensaje amable; los concursos y las noches de quiz siguen funcionando. Antes de cada pregunta se reserva el peor caso (unos céntimos), así que el asistente puede detenerse un poco antes de llegar al presupuesto.')}</small></p>

    <div className="admin-switch" data-open={!budget.paused}>
      <div>
        <p role="status"><strong>{budget.paused
          ? tr('Assistmate is uitgezet (noodstop).', 'Assistmate is switched off (kill switch).', 'Assistmate está desactivado (parada de emergencia).')
          : tr('Assistmate staat aan.', 'Assistmate is on.', 'Assistmate está activado.')}</strong></p>
        <small className="muted">{budget.paused
          ? tr('Er worden geen aanroepen van het model gedaan. Quizmasters zien een vriendelijk bericht.', 'No model calls are made. Quizmasters see a friendly message.', 'No se hacen llamadas al modelo. Los anfitriones ven un mensaje amable.')
          : tr('Uitzetten werkt direct, zonder nieuwe versie van de app.', 'Switching off works immediately, without a new release of the app.', 'Desactivarlo funciona al instante, sin una nueva versión de la app.')}</small>
      </div>
      <button type="button" className="button" disabled={busy}
        onClick={() => void change({ paused: !budget.paused }, budget.paused
          ? tr('Assistmate staat weer aan.', 'Assistmate is on again.', 'Assistmate vuelve a estar activado.')
          : tr('Assistmate is uitgezet.', 'Assistmate is switched off.', 'Assistmate se ha desactivado.'))}>
        {budget.paused ? tr('Assistmate weer aanzetten', 'Switch Assistmate back on', 'Volver a activar Assistmate') : tr('Assistmate uitzetten', 'Switch Assistmate off', 'Desactivar Assistmate')}
      </button>
    </div>

    <form className="admin-budget-form" onSubmit={saveCap}>
      <label>{tr('Maandbudget in euro', 'Monthly budget in euro', 'Presupuesto mensual en euros')}
        <input name="cap" type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={cap} onChange={event => setCap(event.target.value)} required />
      </label>
      <button type="submit" className="button" disabled={busy}>{tr('Budget opslaan', 'Save budget', 'Guardar presupuesto')}</button>
      {budget.capOverridden && <button type="button" className="button" disabled={busy}
        onClick={() => void change({ resetCap: true }, tr('Standaardbudget hersteld.', 'Default budget restored.', 'Presupuesto por defecto restaurado.'))}>
        {tr('Standaard herstellen', 'Restore default', 'Restaurar valor por defecto')}</button>}
    </form>
    {notice && <p className="mt-2" role="status">{notice}</p>}
    {problem && <p className="error mt-2" role="alert">{problem}</p>}

    {budget.days.length > 0 && <>
      <h3 className="mt-3">{tr(`Geschatte kosten per dag (laatste 7 dagen: ${estimate(trend)})`, `Estimated cost per day (last 7 days: ${estimate(trend)})`, `Coste estimado por día (últimos 7 días: ${estimate(trend)})`)}</h3>
      <ol className="admin-trend">{budget.days.map(day => {
        const date = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        const summary = `${date}: ${estimate(day.costCents)}`;
        return <li key={day.date} title={summary}>
          <span className="admin-bar-value">{day.costCents > 0 ? estimate(day.costCents).replace('< ', '<') : '–'}</span>
          <span className="admin-bar" style={{ height: `${Math.max(day.costCents > 0 ? 6 : 2, day.costCents / peak * 100)}%` }} />
          <span className="admin-bar-label">{date}</span>
          <span className="sr-only">{summary}</span>
        </li>;
      })}</ol>
    </>}
  </section>;
}

function AssistantUsage() {
  const [monitor, setMonitor] = useState<AssistantMonitor | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    setError('');
    try { setMonitor(await hostApi.adminAssistant()); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  if (!monitor) return error
    ? <p className="error" role="alert">{error}</p>
    : <p role="status">{tr('Gebruik van Assistmate laden…', 'Loading Assistmate usage…', 'Cargando el uso de Assistmate…')}</p>;

  const { limits, today, days, accounts } = monitor;
  const peak = Math.max(1, ...days.map(day => day.requests));
  const flagged = accounts.filter(account => account.status !== 'normal').length;
  const questions = (value: number) => tr(`${value} ${value === 1 ? 'vraag' : 'vragen'}`, `${value} ${value === 1 ? 'question' : 'questions'}`, `${value} ${value === 1 ? 'pregunta' : 'preguntas'}`);
  return <>
    <AssistantBudgetPanel budget={monitor.budget} onChange={budget => setMonitor(current => current && { ...current, budget: { ...budget, days: current.budget.days } })} />
    <section className="panel">
      <div className="admin-panel-head">
        <h2>{tr('Gebruik van Assistmate', 'Assistmate usage', 'Uso de Assistmate')}</h2>
        <button type="button" className="button" disabled={loading} onClick={() => void refresh()}>{tr('Vernieuwen', 'Refresh', 'Actualizar')}</button>
      </div>
      {error && <p className="error mt-2" role="alert">{error}</p>}
      {!monitor.enabled && <p className="admin-callout mt-3" role="status"><strong>{tr(
        'Assistmate is niet ingesteld op deze omgeving. Quizmasters zien de assistent niet.',
        'Assistmate is not configured in this environment. Quizmasters do not see the assistant.',
        'Assistmate no está configurado en este entorno. Los anfitriones no ven el asistente.')}</strong></p>}
      <p className="muted mt-2">{tr(
        `Elke quizmaster mag per dag ${count(limits.dailyRequests)} vragen stellen en ${count(limits.dailyTokens)} tokens gebruiken. Samen mogen alle quizmasters ${count(limits.globalRequests)} vragen en ${count(limits.globalTokens)} tokens per dag gebruiken. De dag loopt van middernacht tot middernacht (UTC).`,
        `Each quizmaster may ask ${count(limits.dailyRequests)} questions and use ${count(limits.dailyTokens)} tokens per day. Together all quizmasters may use ${count(limits.globalRequests)} questions and ${count(limits.globalTokens)} tokens per day. A day runs from midnight to midnight (UTC).`,
        `Cada anfitrión puede hacer ${count(limits.dailyRequests)} preguntas y usar ${count(limits.dailyTokens)} tokens al día. Entre todos pueden usar ${count(limits.globalRequests)} preguntas y ${count(limits.globalTokens)} tokens al día. El día va de medianoche a medianoche (UTC).`)}</p>
      <dl className="admin-kpis">
        <Kpi label={tr('Vragen vandaag', 'Questions today', 'Preguntas hoy')} value={count(today.requests)}
          hint={tr(`van ${count(limits.globalRequests)} voor iedereen`, `of ${count(limits.globalRequests)} for everyone`, `de ${count(limits.globalRequests)} para todos`)} />
        <Kpi label={tr('Tokens vandaag', 'Tokens today', 'Tokens hoy')} value={count(today.tokens)}
          hint={tr(`van ${count(limits.globalTokens)} voor iedereen`, `of ${count(limits.globalTokens)} for everyone`, `de ${count(limits.globalTokens)} para todos`)} />
        <Kpi label={tr('Quizmasters vandaag', 'Quizmasters today', 'Anfitriones hoy')} value={count(today.accounts)}
          hint={tr(`${count(today.drafts)} quizvoorstellen (nieuw of aangepast)`, `${count(today.drafts)} quiz proposals (new or revised)`, `${count(today.drafts)} propuestas de concurso (nuevas o revisadas)`)} />
        <Kpi label={tr('Limiet bereikt vandaag', 'Limit hits today', 'Límites alcanzados hoy')} value={count(today.limitHits)}
          tag={today.limitHits > 0 ? tr('Bekijk de tabel', 'See the table', 'Mira la tabla') : undefined} />
        <Kpi label={tr('Mislukte vragen', 'Failed questions', 'Preguntas fallidas')} value={count(today.failures)}
          hint={tr(`${count(today.modelCalls)} aanroepen van het model`, `${count(today.modelCalls)} model calls`, `${count(today.modelCalls)} llamadas al modelo`)} />
        <Kpi label={tr('Opvallende accounts', 'Accounts to watch', 'Cuentas a vigilar')} value={count(flagged)}
          hint={tr('Hoog gebruik of limiet bereikt', 'High use or limit reached', 'Uso alto o límite alcanzado')} tag={flagged > 0 ? tr('Controleer', 'Check', 'Revisar') : undefined} />
      </dl>
      <p className="muted mt-3">{tr('Hier staan alleen aantallen. De inhoud van gesprekken wordt nooit opgeslagen. De werkelijke kosten zie je in Azure Cost Management.',
        'Only counts are shown here. Conversation content is never stored. Real costs are in Azure Cost Management.',
        'Aquí solo se muestran cifras. El contenido de las conversaciones nunca se guarda. Los costes reales están en Azure Cost Management.')}</p>
    </section>
    <section className="panel">
      <h2>{tr('Vragen per dag (laatste 14 dagen)', 'Questions per day (14 days)', 'Preguntas por día (últimos 14 días)')}</h2>
      {days.every(day => day.requests === 0) && <p className="muted mt-2">{tr('Nog geen vragen in deze periode.', 'No questions in this period yet.', 'Todavía no hay preguntas en este periodo.')}</p>}
      <ol className="admin-bars" data-empty={days.every(day => day.requests === 0) || undefined}>{days.map(day => {
        const date = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        const summary = `${date}: ${questions(day.requests)}, ${count(day.tokens)} tokens`;
        return <li key={day.date} title={summary}>
          <span className="admin-bar-value">{day.requests}</span>
          <span className="admin-bar" style={{ height: `${Math.max(day.requests > 0 ? 6 : 2, day.requests / peak * 100)}%` }} />
          <span className="admin-bar-label">{date}</span>
          <span className="sr-only">{summary}</span>
        </li>;
      })}</ol>
    </section>
    <section className="panel">
      <h2>{tr('Gebruik per account', 'Usage per account', 'Uso por cuenta')}</h2>
      <p className="muted mt-2">{tr('Het meest actieve account van vandaag staat bovenaan. Hoog gebruik betekent minstens 80% van de daglimiet. Limiet bereikt betekent dat een vraag is geweigerd.',
        'The most active account today comes first. High use means at least 80% of the daily limit. Limit reached means a question was refused.',
        'La cuenta más activa de hoy aparece primero. Uso alto significa al menos el 80 % del límite diario. Límite alcanzado significa que se rechazó una pregunta.')}</p>
      {accounts.length === 0
        ? <Empty title={tr('Nog niemand heeft Assistmate gebruikt.', 'Nobody has used Assistmate yet.', 'Nadie ha usado Assistmate todavía.')}>
          {tr('Zodra quizmasters vragen stellen, verschijnen ze hier.', 'Accounts show up here as soon as quizmasters ask questions.', 'Las cuentas aparecen aquí en cuanto los anfitriones hacen preguntas.')}
        </Empty>
        : <div className="admin-table-wrap" role="region" tabIndex={0} aria-label={tr('Gebruik per account, scrolbaar', 'Usage per account, scrollable', 'Uso por cuenta, desplazable')}>
          <table className="admin-table" data-usage="">
            <caption className="sr-only">{tr('Gebruik van Assistmate per account', 'Assistmate usage per account', 'Uso de Assistmate por cuenta')}</caption>
            <thead><tr>
              <th scope="col">{tr('Account', 'Account', 'Cuenta')}</th><th scope="col">{tr('Status', 'Status', 'Estado')}</th>
              <th scope="col">{tr('Vragen vandaag', 'Questions today', 'Preguntas hoy')}</th><th scope="col">{tr('Tokens vandaag', 'Tokens today', 'Tokens hoy')}</th>
              <th scope="col">{tr('Vragen (14 d)', 'Questions (14 d)', 'Preguntas (14 d)')}</th><th scope="col">{tr('Tokens (14 d)', 'Tokens (14 d)', 'Tokens (14 d)')}</th>
              <th scope="col">{tr('Limiet bereikt (14 d)', 'Limit hits (14 d)', 'Límites (14 d)')}</th><th scope="col">{tr('Laatst gebruikt', 'Last used', 'Último uso')}</th>
            </tr></thead>
            <tbody>{accounts.map((account, index) => {
              const status = usageStatus[account.status];
              return <tr key={index}>
                <th scope="row">{ownerLabel(account)}{account.displayName && account.displayName !== account.name && <span className="muted"> · @{account.name}</span>}</th>
                <td><span className="admin-badge" data-usage={account.status}><span aria-hidden="true">{status.glyph}</span>{status.label}</span></td>
                <td>{count(account.todayRequests)} / {count(limits.dailyRequests)}</td>
                <td>{count(account.todayTokens)}</td>
                <td>{count(account.requests14)}</td>
                <td>{count(account.tokens14)}</td>
                <td>{account.limitHits14 === 0 ? '0'
                  : tr(`${count(account.limitHits14)} (${account.daysLimited} ${account.daysLimited === 1 ? 'dag' : 'dagen'})`,
                    `${count(account.limitHits14)} (${account.daysLimited} ${account.daysLimited === 1 ? 'day' : 'days'})`,
                    `${count(account.limitHits14)} (${account.daysLimited} ${account.daysLimited === 1 ? 'día' : 'días'})`)}</td>
                <td>{account.lastUsedUtc ? when(account.lastUsedUtc) : '—'}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
    </section>
  </>;
}

/** Contact opt-ins: counts only. Addresses leave the page solely through the two CSV exports. */
function Contacts() {
  const [summary, setSummary] = useState<ContactSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setLoading(true);
    setError('');
    try { setSummary(await hostApi.adminContacts()); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  async function download(audience: 'marketing' | 'accounts') {
    setNotice('');
    setProblem('');
    setBusy(true);
    try {
      const url = URL.createObjectURL(await hostApi.exportContacts(audience));
      const link = document.createElement('a');
      link.href = url;
      link.download = `roundmates-${audience}-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) { setProblem(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  async function erase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get('email')).trim();
    if (!await confirmDialog(tr('Dit adres en alle bijbehorende toestemmingen definitief verwijderen?',
      'Permanently delete this address and all its consents?', '¿Eliminar definitivamente esta dirección y todos sus consentimientos?'),
      tr('Verwijderen', 'Delete', 'Eliminar'))) return;
    setNotice('');
    setProblem('');
    setBusy(true);
    try {
      await hostApi.deleteContact(email);
      form.reset();
      setNotice(tr('Het adres is verwijderd.', 'The address was deleted.', 'La dirección se ha eliminado.'));
      await refresh();
    } catch (reason) { setProblem(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  if (!summary) return error
    ? <p className="error" role="alert">{error}</p>
    : <p role="status">{tr('Contacten laden…', 'Loading contacts…', 'Cargando contactos…')}</p>;

  const { totals, sources, languages, days } = summary;
  const peak = Math.max(1, ...days.map(day => day.contacts));
  const quiet = days.every(day => day.contacts === 0);
  return <>
    <section className="panel">
      <div className="admin-panel-head">
        <h2>{tr('Contacten en toestemmingen', 'Contacts and consent', 'Contactos y consentimientos')}</h2>
        <button type="button" className="button" disabled={loading} onClick={() => void refresh()}>{tr('Vernieuwen', 'Refresh', 'Actualizar')}</button>
      </div>
      {error && <p className="error mt-2" role="alert">{error}</p>}
      {!summary.emailEnabled && <p className="admin-callout mt-3" role="status"><strong>{tr(
        'E-mail is niet ingesteld op deze omgeving. Er worden geen bevestigingsmails verstuurd, dus niemand kan nu bevestigen.',
        'Email is not configured in this environment. No confirmation emails are sent, so nobody can confirm right now.',
        'El correo no está configurado en este entorno. No se envían correos de confirmación, así que nadie puede confirmar ahora mismo.')}</strong></p>}
      <p className="muted mt-2">{tr(
        'Mensen die hun e-mailadres hebben achtergelaten aan het einde van een quiz of op de website. Je ziet hier alleen aantallen; de adressen staan alleen in de export. Nieuws mag alleen naar wie via de bevestigingsmail heeft bevestigd.',
        'People who left their email address at the end of a quiz or on the website. Only counts are shown here; addresses appear only in the export. News may only go to people who confirmed through the confirmation email.',
        'Personas que dejaron su correo al final de un concurso o en la web. Aquí solo se muestran cifras; las direcciones solo aparecen en la exportación. Las novedades solo pueden enviarse a quienes confirmaron mediante el correo de confirmación.')}</p>
      <dl className="admin-kpis">
        <Kpi label={tr('Contacten', 'Contacts', 'Contactos')} value={count(totals.contacts)}
          hint={tr('met een bewaard e-mailadres', 'with a stored address', 'con una dirección guardada')} />
        <Kpi label={tr('Bevestigd voor nieuws', 'Confirmed for news', 'Confirmados para novedades')} value={count(totals.confirmed)}
          hint={tr('mogen nieuws ontvangen', 'may receive news', 'pueden recibir novedades')} />
        <Kpi label={tr('Wacht op bevestiging', 'Awaiting confirmation', 'Pendientes de confirmar')} value={count(totals.pending)}
          hint={tr('ontvangen nog niets', 'receive nothing yet', 'aún no reciben nada')} />
        <Kpi label={tr('Afgemeld', 'Unsubscribed', 'Dados de baja')} value={count(totals.unsubscribed)}
          hint={tr('ontvangen niets meer', 'receive nothing more', 'ya no reciben nada')} />
        <Kpi label={tr('Interesse in een account', 'Interested in an account', 'Interesados en una cuenta')} value={count(totals.accountInterest)}
          hint={tr('adressen niet geverifieerd', 'addresses not verified', 'direcciones sin verificar')} />
        <Kpi label={tr('Mails in de wachtrij', 'Emails queued', 'Correos en cola')} value={count(totals.queuedMails)}
          hint={tr(`maximaal ${count(summary.hourlyMail)} per uur`, `at most ${count(summary.hourlyMail)} per hour`, `como máximo ${count(summary.hourlyMail)} por hora`)} />
      </dl>
    </section>
    <section className="panel">
      <h2>{tr('Nieuwe contacten per dag (laatste 14 dagen)', 'New contacts per day (14 days)', 'Nuevos contactos por día (últimos 14 días)')}</h2>
      {quiet && <p className="muted mt-2">{tr('Nog geen contacten in deze periode.', 'No contacts in this period yet.', 'Todavía no hay contactos en este periodo.')}</p>}
      <ol className="admin-bars" data-empty={quiet || undefined}>{days.map(day => {
        const date = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        const summaryText = tr(`${date}: ${day.contacts} nieuw, ${day.confirmed} bevestigd`, `${date}: ${day.contacts} new, ${day.confirmed} confirmed`,
          `${date}: ${day.contacts} nuevos, ${day.confirmed} confirmados`);
        return <li key={day.date} title={summaryText}>
          <span className="admin-bar-value">{day.contacts}</span>
          <span className="admin-bar" style={{ height: `${Math.max(day.contacts > 0 ? 6 : 2, day.contacts / peak * 100)}%` }} />
          <span className="admin-bar-label">{date}</span>
          <span className="sr-only">{summaryText}</span>
        </li>;
      })}</ol>
    </section>
    <section className="panel">
      <h2>{tr('Herkomst en taal', 'Source and language', 'Origen e idioma')}</h2>
      <p className="muted mt-2">{tr('Herkomst telt alleen aanmeldingen voor nieuws, de taal telt alle contacten.',
        'Source counts news sign-ups only; language counts every contact.', 'El origen solo cuenta suscripciones a novedades; el idioma cuenta todos los contactos.')}</p>
      <dl className="admin-kpis">
        <Kpi label={tr('Via deelnemers', 'Via participants', 'Vía participantes')} value={count(sources.participant)} />
        <Kpi label={tr('Via de website', 'Via the website', 'Vía la web')} value={count(sources.website)} />
        <Kpi label="Nederlands" value={count(languages.nl)} />
        <Kpi label="English" value={count(languages.en)} />
        <Kpi label="Español" value={count(languages.es)} />
      </dl>
    </section>
    <section className="panel">
      <h2>{tr('Exporteren en verwijderen', 'Export and delete', 'Exportar y borrar')}</h2>
      <p className="muted mt-2">{tr(
        'Een export bevat e-mailadressen. Behandel het bestand als persoonsgegevens: bewaar het veilig en verwijder het als je het niet meer nodig hebt. De nieuwslijst bevat alleen bevestigde adressen. De accountlijst bevat iedereen die belangstelling voor een account heeft aangegeven; die adressen zijn niet geverifieerd, dus verifieer ze voordat je ze mailt.',
        'An export contains email addresses. Treat the file as personal data: store it securely and delete it when you no longer need it. The news list holds confirmed addresses only. The account list holds everyone who showed interest in an account; those addresses are not verified, so verify them before you email them.',
        'Una exportación contiene direcciones de correo. Trata el archivo como datos personales: guárdalo de forma segura y bórralo cuando ya no lo necesites. La lista de novedades solo incluye direcciones confirmadas. La lista de cuentas incluye a todas las personas interesadas en una cuenta; esas direcciones no están verificadas, así que verifícalas antes de escribirles.')}</p>
      <div className="admin-row-actions mt-3">
        <button type="button" className="button primary" disabled={busy} onClick={() => void download('marketing')}>
          {tr('Nieuwslijst downloaden (CSV)', 'Download news list (CSV)', 'Descargar lista de novedades (CSV)')}</button>
        <button type="button" className="button" disabled={busy} onClick={() => void download('accounts')}>
          {tr('Accountlijst downloaden (CSV)', 'Download account list (CSV)', 'Descargar lista de cuentas (CSV)')}</button>
      </div>
      <h3 className="mt-4">{tr('Een adres verwijderen', 'Delete an address', 'Borrar una dirección')}</h3>
      <p className="muted mt-2">{tr('Voor een verzoek om gegevens te wissen. Het adres en alle bijbehorende toestemmingen worden definitief verwijderd.',
        'For a request to erase data. The address and all its consents are permanently deleted.', 'Para una solicitud de borrado de datos. La dirección y todos sus consentimientos se eliminan definitivamente.')}</p>
      <form className="admin-erase" onSubmit={event => void erase(event)}>
        <label>{tr('E-mailadres', 'Email address', 'Correo electrónico')}
          <input name="email" type="email" inputMode="email" autoComplete="off" maxLength={254} required />
        </label>
        <button className="button danger" disabled={busy}>{tr('Adres verwijderen', 'Delete address', 'Borrar dirección')}</button>
      </form>
      <div role="status">{notice && <p className="notice">{notice}</p>}</div>
      {problem && <p className="error" role="alert">{problem}</p>}
    </section>
  </>;
}

function Overview({ overview, pending, openRequests, waiting, openSupport }: {
  overview: AdminOverview; pending: number; openRequests: () => void; waiting: number; openSupport: () => void;
}) {
  const { totals, quizmasters, days, hosts } = overview;
  const peak = Math.max(1, ...days.map(day => day.sessions));
  const label = ownerLabel;
  const nights = (count: number) => tr(`${count} ${count === 1 ? 'avond' : 'avonden'}`, `${count} ${count === 1 ? 'session' : 'sessions'}`, `${count} ${count === 1 ? 'sesión' : 'sesiones'}`);
  const players = (count: number) => tr(`${count} ${count === 1 ? 'speler' : 'spelers'}`, `${count} ${count === 1 ? 'player' : 'players'}`, `${count} ${count === 1 ? 'participante' : 'participantes'}`);
  return <>
    {pending > 0 && <section className="admin-callout" role="status">
      <strong>{pending === 1 ? tr('1 aanvraag wacht op je beslissing.', '1 request is waiting for your decision.', 'Hay 1 solicitud esperando tu decisión.')
        : tr(`${pending} aanvragen wachten op je beslissing.`, `${pending} requests are waiting for your decision.`, `Hay ${pending} solicitudes esperando tu decisión.`)}</strong>
      <button className="button primary" onClick={openRequests}>{tr('Aanvragen bekijken', 'Review requests', 'Revisar solicitudes')}</button>
    </section>}
    {waiting > 0 && <section className="admin-callout" role="status">
      <strong>{waiting === 1 ? tr('1 gedeelde quiz staat open voor hulp.', '1 shared quiz is open for help.', 'Hay 1 concurso compartido abierto a ayuda.')
        : tr(`${waiting} gedeelde quizzen staan open voor hulp.`, `${waiting} shared quizzes are open for help.`, `Hay ${waiting} concursos compartidos abiertos a ayuda.`)}</strong>
      <button className="button primary" onClick={openSupport}>{tr('Quizhulp bekijken', 'Open quiz support', 'Ver ayuda con concursos')}</button>
    </section>}
    <MailHealthCard />
    <NorthStarCard />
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
            <th scope="row">{label(host)}{host.displayName && host.displayName !== host.name && <span className="muted"> · @{host.name}</span>}</th>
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
    <p className="muted">{tr('Nieuwe aanvragers moeten eerst hun e-mailadres bevestigen. Bij goedkeuring krijgen ze automatisch een e-mail met een link om zelf een wachtwoord te kiezen.',
      'New applicants must confirm their email address first. When you approve, they automatically receive an email with a link to choose their own password.',
      'Los nuevos solicitantes deben confirmar primero su correo. Al aprobarlos reciben automáticamente un correo con un enlace para elegir su propia contraseña.')}</p>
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
    {accounts.length === 0 && <Empty art="empty-admin" title={tr('Geen openstaande aanvragen.', 'No open requests.', 'No hay solicitudes pendientes.')}>
      {tr('Zodra iemand toegang vraagt, staat de aanvraag hier.', 'When someone asks for access, the request shows up here.', 'Cuando alguien solicite acceso, su solicitud aparecerá aquí.')}
    </Empty>}
    <ul className="admin-queue">{accounts.map(account => <li key={account.name} className="admin-request">
      <div className="admin-request-head">
        <h3>{account.displayName ?? account.name}</h3>
        <Badge state="requested" />
      </div>
      {account.displayName && account.displayName !== account.name && <p className="muted">@{account.name}</p>}
      <p className="muted"><time dateTime={account.createdUtc}>{when(account.createdUtc)}</time>
        {account.contact && <> · {tr('Contact', 'Contact', 'Contacto')}: {account.contact}</>}</p>
      {account.email && <p className="muted">{account.email} · {account.emailConfirmedUtc
        ? tr('E-mailadres bevestigd', 'Email verified', 'Correo verificado')
        : tr('Wacht op e-mailbevestiging', 'Awaiting email verification', 'Pendiente de verificar el correo')}</p>}
      {account.mailStatus && <p className="muted">{mailLabels[account.mailStatus]}</p>}
      {account.message ? <blockquote className="admin-message">{account.message}</blockquote>
        : <p className="muted">{tr('Geen motivatie opgegeven.', 'No motivation given.', 'No se ha indicado motivación.')}</p>}
      <RequestHistory name={account.name} requestId={account.requestId} />
      <div className="admin-decision">
        <button className="button primary" disabled={busy || Boolean(account.email && !account.emailConfirmedUtc)} aria-label={tr(`Keur ${account.name} goed`, `Approve ${account.name}`, `Aprobar a ${account.name}`)} onClick={async () => {
          if (await confirmDialog(tr(`${account.name} goedkeuren als quizmaster?`, `Approve ${account.name} as a quizmaster?`, `¿Aprobar a ${account.name} como anfitrión?`), tr('Goedkeuren', 'Approve', 'Aprobar'), false)) decide(account.name, true);
        }}>{tr('Goedkeuren', 'Approve', 'Aprobar')}</button>
        <button className="button danger" disabled={busy} aria-label={tr(`Wijs ${account.name} af`, `Decline ${account.name}`, `Rechazar a ${account.name}`)} onClick={async () => {
          if (await confirmDialog(tr(`Aanvraag van ${account.name} afwijzen?`, `Decline the request from ${account.name}?`, `¿Rechazar la solicitud de ${account.name}?`), tr('Afwijzen', 'Decline', 'Rechazar'))) decide(account.name, false);
        }}>{tr('Afwijzen', 'Decline', 'Rechazar')}</button>
      </div>
    </li>)}</ul>
  </section>;
}
