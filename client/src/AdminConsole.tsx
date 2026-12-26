import { type FormEvent, useEffect, useState } from 'react';
import { type AdminHost, type AdminOverview, errorMessage, type HostAccount, type HostAudit, type HostAuth, hostApi,
  type HostInvite } from './api';
import { AppearanceEditor } from './Appearance';
import { hostNameHint, hostNamePattern } from './hostNames';
import { InvitationDetails } from './InvitationDetails';
import { tr } from './language';

const tabs = ['overview', 'requests', 'quizmasters', 'appearance', 'activity'] as const;
type Tab = typeof tabs[number];
const tabLabels: Record<Tab, string> = {
  overview: tr('Overzicht', 'Overview'),
  requests: tr('Aanvragen', 'Requests'),
  quizmasters: tr('Quizmasters', 'Quizmasters'),
  appearance: tr('Weergave', 'Appearance'),
  activity: tr('Activiteit', 'Activity'),
};
const auditActions: Record<HostAudit['action'], string> = {
  created: tr('Uitgenodigd', 'Invited'),
  reissued: tr('Code vernieuwd', 'Code renewed'),
  reset: tr('Wachtwoordherstel gestart', 'Password reset started'),
  revoked: tr('Toegang ingetrokken', 'Access revoked'),
  deleted: tr('Account verwijderd', 'Account deleted'),
  requested: tr('Toegang aangevraagd', 'Access requested'),
  approved: tr('Aanvraag goedgekeurd', 'Request approved'),
  declined: tr('Aanvraag afgewezen', 'Request declined'),
};
const stateLabels: Record<HostAccount['state'], string> = {
  active: tr('Actief', 'Active'),
  pending: tr('Uitgenodigd', 'Invited'),
  revoked: tr('Ingetrokken', 'Revoked'),
  requested: tr('Aanvraag', 'Requested'),
  declined: tr('Afgewezen', 'Declined'),
};

function initialTab(): Tab {
  const requested = new URLSearchParams(location.search).get('tab');
  return tabs.find(tab => tab === requested) ?? 'overview';
}

const when = (value: string) => new Date(value).toLocaleString();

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

  return <>
    <div>{error && <p className="error mb-4" role="alert">{error}</p>}
      {message && <p className="notice mb-4" role="status">{message}</p>}</div>
    {!auth && !error && <p role="status">{tr('Beheerpaneel laden…', 'Loading admin console…')}</p>}
    {auth && !auth.authenticated && <section className="panel intro">
      <p className="eyebrow">{tr('Beheerder', 'Administrator')}</p>
      <h1>{tr('Beheerpaneel', 'Admin console')}</h1>
      <p className="muted mt-2">{tr('Beheer wie quizzen mag organiseren en bekijk hoe Roundmates wordt gebruikt.',
        'Control who may host quizzes and see how Roundmates is used.')}</p>
      {auth.development
        ? <form className="grid gap-4 mt-4" onSubmit={login}>
          <label>{tr('Beheerderssleutel', 'Administrator key')}<input name="key" type="password" autoComplete="off" maxLength={256} required /></label>
          <button className="button primary" disabled={busy}>{tr('Aanmelden', 'Sign in')}</button>
        </form>
        : <a className="button primary mt-4" href={`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent('/?host=admin')}`}>
          {tr('Aanmelden met Microsoft', 'Sign in with Microsoft')}
        </a>}
      <p className="mt-4"><a className="text-link" href="/?host=dashboard">{tr('Naar de quizbibliotheek', 'Go to the quiz library')}</a></p>
    </section>}
    {auth?.authenticated && !auth.administrator && <section className="panel intro">
      <p className="eyebrow">{tr('Beheerder', 'Administrator')}</p>
      <h1>{tr('Beheerpaneel', 'Admin console')}</h1>
      <p className="notice">{tr('Alleen de beheerder heeft toegang tot het beheerpaneel.',
        'Only the administrator can open the admin console.')}</p>
      <p className="mt-4"><a className="button primary" href="/?host=dashboard">{tr('Naar de quizbibliotheek', 'Go to the quiz library')}</a></p>
    </section>}
    {auth?.administrator && <>
      <section className="panel mb-5">
        <p className="eyebrow">{tr('Beheerder', 'Administrator')}</p>
        <h1>{tr('Beheerpaneel', 'Admin console')}</h1>
        <p className="muted mt-2">{tr('Keur quizmasters goed en volg het gebruik zonder in quizinhoud te kijken.',
          'Approve quizmasters and follow usage without looking into quiz content.')}</p>
        <div className="actions">
          <a className="button" href="/?host=dashboard">{tr('Quizbibliotheek', 'Quiz library')}</a>
          <button className="button" disabled={busy} onClick={() => void act(load)}>{tr('Ververs', 'Refresh')}</button>
          {auth.development
            ? <button className="button" disabled={busy} onClick={() => void act(async () => { await hostApi.logout(); await load(); })}>
              {tr('Afmelden', 'Sign out')}
            </button>
            : <a className="button" href="/.auth/logout?post_logout_redirect_uri=%2F">{tr('Afmelden', 'Sign out')}</a>}
        </div>
        <div className="admin-tabs" role="tablist" aria-label={tr('Beheeronderdelen', 'Admin sections')}>
          {tabs.map(id => <button key={id} role="tab" id={`admin-tab-${id}`} aria-selected={tab === id}
            aria-controls={`admin-panel-${id}`} className="admin-tab" onClick={() => choose(id)}>
            {tabLabels[id]}{id === 'requests' && requests.length > 0 && <span className="admin-count">{requests.length}</span>}
          </button>)}
        </div>
      </section>
      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`}>
        {tab === 'overview' && (overview
          ? <Overview overview={overview} pending={requests.length} openRequests={() => choose('requests')} />
          : <p role="status">{tr('Overzicht laden…', 'Loading overview…')}</p>)}
        {tab === 'requests' && <Requests accounts={requests} open={auth.requestsOpen !== false} busy={busy}
          decide={(name, approve) => void act(async () => {
            if (approve) await hostApi.approveAccount(name); else await hostApi.declineAccount(name);
            await load();
          }, approve ? tr(`${name} is nu quizmaster.`, `${name} is now a quizmaster.`)
            : tr(`De aanvraag van ${name} is afgewezen.`, `The request from ${name} was declined.`))}
          toggle={next => void act(async () => { await hostApi.setRequestsOpen(next); await load(); },
            next ? tr('Aanvragen zijn geopend.', 'Requests are open.') : tr('Aanvragen zijn gesloten.', 'Requests are closed.'))} />}
        {tab === 'quizmasters' && <section className="panel" id="quizmasters">
          <h2>{tr('Quizmasters beheren', 'Manage quizmasters')}</h2>
          <p className="muted mt-2">{tr('Maak een account en deel de eenmalige code veilig. De ontvanger kiest zelf een wachtwoord; de code verloopt na zeven dagen.',
            'Create an account and share the single-use code securely. The recipient chooses their own password; the code expires after seven days.')}</p>
          <form className="actions" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const name = String(new FormData(form).get('name'));
            setInvite(null);
            void act(async () => { const created = await hostApi.createAccount(name); setInvite({ details: created, reset: false }); form.reset(); await load(); });
          }}>
            <div>
              <label>{tr('Nieuwe quizmasternaam', 'New quizmaster name')}
                <input name="name" maxLength={32} pattern={hostNamePattern} aria-describedby="invite-name-hint" required />
              </label>
              <small className="muted font-normal" id="invite-name-hint">{hostNameHint}</small>
            </div>
            <button className="button" disabled={busy}>{tr('Uitnodiging maken', 'Create invitation')}</button>
          </form>
          {invite && <InvitationDetails key={invite.details.code} invite={invite.details} reset={invite.reset}
            emailEnabled={auth.invitationEmail === true} close={() => setInvite(null)} />}
          {accounts.length === 0 && <p className="muted mt-4">{tr('Er zijn nog geen quizmasters.', 'There are no quizmasters yet.')}</p>}
          <ul className="library-list">{accounts.map(account => <li key={account.name}>
            <div><strong>{account.name}</strong> · {stateLabels[account.state]}</div>
            {account.state === 'requested' && <button className="button" onClick={() => choose('requests')}>
              {tr('Bekijk aanvraag', 'View request')}
            </button>}
            {account.state === 'pending' && <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr('De vorige code wordt ongeldig. Nieuwe code maken?', 'The previous code will stop working. Create a new code?'))) return;
              setInvite(null);
              void act(async () => { setInvite({ details: await hostApi.reissueInvite(account.name), reset: false }); await load(); });
            }}>{tr('Nieuwe code', 'New code')}</button>}
            {account.state === 'active' && <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr(`Wachtwoord van ${account.name} herstellen? De huidige toegang stopt direct.`,
                `Reset ${account.name}'s password? Current access stops immediately.`))) return;
              setInvite(null);
              void act(async () => { const created = await hostApi.resetAccount(account.name); setInvite({ details: created, reset: true }); await load(); });
            }}>{tr('Wachtwoord herstellen', 'Reset password')}</button>}
            {(account.state === 'active' || account.state === 'pending') && <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr(`Toegang van ${account.name} intrekken?`, `Revoke access for ${account.name}?`))) return;
              void act(async () => { await hostApi.revokeAccount(account.name); setInvite(null); await load(); });
            }}>{tr('Toegang intrekken', 'Revoke access')}</button>}
            {(account.state === 'revoked' || account.state === 'declined') && <button className="button" disabled={busy} onClick={() => {
              if (!window.confirm(tr(`Verwijder ${account.name} definitief, inclusief quizzen, sessies en spelersgegevens?`,
                `Permanently delete ${account.name}, including their quizzes, sessions and player data?`))) return;
              void act(async () => { await hostApi.deleteAccount(account.name); setInvite(null); await load(); });
            }}>{tr('Account en gegevens verwijderen', 'Delete account and data')}</button>}
          </li>)}</ul>
        </section>}
        {tab === 'appearance' && <AppearanceEditor />}
        {tab === 'activity' && <section className="panel">
          <h2>{tr('Recente beheeracties', 'Recent admin activity')}</h2>
          {audit.length === 0 && <p className="muted mt-2">{tr('Nog geen beheeracties.', 'No admin activity yet.')}</p>}
          <ul className="library-list">{audit.map((entry, index) => <li key={index}>
            <strong>{entry.name}</strong> · {auditActions[entry.action]} · <time dateTime={entry.occurredUtc}>{when(entry.occurredUtc)}</time>
          </li>)}</ul>
        </section>}
      </div>
    </>}
  </>;
}

function Kpi({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return <div className="admin-kpi">
    <dt>{label}</dt>
    <dd>{value}</dd>
    {hint && <small className="muted">{hint}</small>}
  </div>;
}

function Overview({ overview, pending, openRequests }: { overview: AdminOverview; pending: number; openRequests: () => void }) {
  const { totals, quizmasters, days, hosts } = overview;
  const peak = Math.max(1, ...days.map(day => day.sessions));
  const label = (host: AdminHost) => host.kind === 'administrator' ? tr('Beheerder', 'Administrator')
    : host.kind === 'unknown' ? tr('Onbekend (verwijderd of oud account)', 'Unknown (deleted or old account)') : host.name ?? '';
  return <>
    {pending > 0 && <section className="notice mb-4" role="status">
      <strong>{pending === 1 ? tr('1 aanvraag wacht op je beslissing.', '1 request is waiting for your decision.')
        : tr(`${pending} aanvragen wachten op je beslissing.`, `${pending} requests are waiting for your decision.`)}</strong>{' '}
      <button className="button" onClick={openRequests}>{tr('Aanvragen bekijken', 'Review requests')}</button>
    </section>}
    <section className="panel">
      <h2>{tr('Gebruik in één oogopslag', 'Usage at a glance')}</h2>
      <dl className="admin-kpis">
        <Kpi label={tr('Actieve quizmasters', 'Active quizmasters')} value={quizmasters.active}
          hint={tr(`${quizmasters.invited} uitgenodigd · ${quizmasters.revoked} ingetrokken`,
            `${quizmasters.invited} invited · ${quizmasters.revoked} revoked`)} />
        <Kpi label={tr('Open aanvragen', 'Open requests')} value={quizmasters.requested}
          hint={overview.requestsOpen ? tr('Aanvragen staan open', 'Requests are open') : tr('Aanvragen zijn gesloten', 'Requests are closed')} />
        <Kpi label={tr('Quizzen', 'Quizzes')} value={totals.quizzes} />
        <Kpi label={tr('Sessies', 'Sessions')} value={totals.sessions}
          hint={tr(`${totals.liveSessions} live · ${totals.finishedSessions} afgerond`, `${totals.liveSessions} live · ${totals.finishedSessions} finished`)} />
        <Kpi label={tr('Spelers', 'Players')} value={totals.players} />
        <Kpi label={tr('Nieuwe feedback', 'New feedback')} value={totals.newFeedback} />
      </dl>
      <p className="muted mt-3">{tr('Sessies en spelers tellen bewaarde kamers (maximaal 90 dagen). Quizinhoud en spelersnamen zijn hier niet zichtbaar.',
        'Sessions and players count retained rooms (up to 90 days). Quiz content and player names are not shown here.')}</p>
    </section>
    <section className="panel mt-5">
      <h2>{tr('Sessies per dag (14 dagen)', 'Sessions per day (14 days)')}</h2>
      <ol className="admin-bars">{days.map(day => {
        const date = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        return <li key={day.date} title={tr(`${date}: ${day.sessions} sessies, ${day.players} spelers`,
          `${date}: ${day.sessions} sessions, ${day.players} players`)}>
          <span className="admin-bar-value">{day.sessions}</span>
          <span className="admin-bar" style={{ height: `${Math.max(day.sessions > 0 ? 6 : 2, day.sessions / peak * 100)}%` }} />
          <span className="admin-bar-label">{date}</span>
          <span className="sr-only">{tr(`${day.sessions} sessies en ${day.players} spelers`, `${day.sessions} sessions and ${day.players} players`)}</span>
        </li>;
      })}</ol>
    </section>
    <section className="panel mt-5">
      <h2>{tr('Activiteit per quizmaster', 'Activity per quizmaster')}</h2>
      <p className="muted mt-2">{tr(`${overview.activeHosts} quizmaster(s) actief in de afgelopen 7 dagen.`,
        `${overview.activeHosts} quizmaster(s) active in the last 7 days.`)}</p>
      <div className="admin-table-wrap"><table className="admin-table">
        <caption className="sr-only">{tr('Activiteit per quizmaster', 'Activity per quizmaster')}</caption>
        <thead><tr>
          <th scope="col">{tr('Quizmaster', 'Quizmaster')}</th><th scope="col">{tr('Status', 'Status')}</th>
          <th scope="col">{tr('Quizzen', 'Quizzes')}</th><th scope="col">{tr('Sessies', 'Sessions')}</th>
          <th scope="col">{tr('Spelers', 'Players')}</th><th scope="col">{tr('Laatst actief', 'Last active')}</th>
        </tr></thead>
        <tbody>{hosts.map(host => <tr key={`${host.kind}-${host.name ?? ''}`}>
          <th scope="row">{label(host)}</th>
          <td>{host.state ? stateLabels[host.state] : '—'}</td>
          <td>{host.quizzes}</td><td>{host.sessions}</td><td>{host.players}</td>
          <td>{host.lastActiveUtc ? when(host.lastActiveUtc) : tr('Nog niet', 'Not yet')}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
  </>;
}

function Requests({ accounts, open, busy, decide, toggle }: {
  accounts: HostAccount[]; open: boolean; busy: boolean; decide: (name: string, approve: boolean) => void;
  toggle: (open: boolean) => void;
}) {
  return <section className="panel" id="requests">
    <h2>{tr('Aanvragen voor quizmasterrechten', 'Quizmaster access requests')}</h2>
    <p className="muted mt-2">{tr('Mensen kunnen via de quizbibliotheek toegang vragen. Pas als jij goedkeurt kunnen ze quizzen maken en organiseren.',
      'People can ask for access from the quiz library. They can only create and host quizzes after you approve.')}</p>
    <div className="actions">
      <p role="status"><strong>{open ? tr('Aanvragen staan open.', 'Requests are open.') : tr('Aanvragen zijn gesloten.', 'Requests are closed.')}</strong></p>
      <button className="button" disabled={busy} onClick={() => toggle(!open)}>
        {open ? tr('Aanvragen sluiten', 'Close requests') : tr('Aanvragen openen', 'Open requests')}
      </button>
    </div>
    {accounts.length === 0 && <p className="muted mt-4">{tr('Geen openstaande aanvragen.', 'No open requests.')}</p>}
    <ul className="library-list">{accounts.map(account => <li key={account.name}>
      <div className="min-w-0">
        <h3 className="font-bold">{account.name}</h3>
        <p className="muted"><time dateTime={account.createdUtc}>{when(account.createdUtc)}</time>
          {account.contact && <> · {tr('Contact', 'Contact')}: {account.contact}</>}</p>
        {account.message && <blockquote className="admin-message">{account.message}</blockquote>}
      </div>
      <div className="actions">
        <button className="button primary" disabled={busy} aria-label={tr(`Keur ${account.name} goed`, `Approve ${account.name}`)} onClick={() => {
          if (window.confirm(tr(`${account.name} goedkeuren als quizmaster?`, `Approve ${account.name} as a quizmaster?`))) decide(account.name, true);
        }}>{tr('Goedkeuren', 'Approve')}</button>
        <button className="button" disabled={busy} aria-label={tr(`Wijs ${account.name} af`, `Decline ${account.name}`)} onClick={() => {
          if (window.confirm(tr(`Aanvraag van ${account.name} afwijzen?`, `Decline the request from ${account.name}?`))) decide(account.name, false);
        }}>{tr('Afwijzen', 'Decline')}</button>
      </div>
    </li>)}</ul>
  </section>;
}
