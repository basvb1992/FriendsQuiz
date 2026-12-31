import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from '@playwright/test';
import type { AdminOverview, FeedbackItem, HostAccount, HostAudit } from '../client/src/api';
import {
  accountsOf, administrator, approvedQuizmaster, askAccess, csrf, dialogOnce, overflowOf, password, question, quizOf, removeAccount, saveQuiz, unique,
  type Factory, type Session,
} from './builder-helpers';

const adminOnly = 'Alleen de beheerder kan quizmasters beheren.';
let adminSession: Session;

test.beforeAll(async ({ playwright, baseURL }) => { adminSession = await administrator(playwright, baseURL); });

const scenario = test.extend<{ admin: APIRequestContext; visitor: APIRequestContext }>({
  admin: async ({ playwright, baseURL }, use) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    await use(admin);
    await admin.dispose();
  },
  visitor: async ({ playwright, baseURL }, use) => {
    const visitor = await playwright.request.newContext({ baseURL });
    await use(visitor);
    await visitor.dispose();
  },
});

const button = (scope: Page | Locator, label: string) => scope.getByRole('button', { name: label, exact: true });
const tabOf = (page: Page, label: string) => page.getByRole('tab', { name: new RegExp(`^${label}`) });
const notices = (page: Page) => page.locator('.admin-feedback');
const rowOf = (page: Page, name: string) => page.locator('ul.admin-list li.admin-row').filter({ hasText: name });
const shareOf = (page: Page, label = 'Uitnodiging delen') => page.locator(`section[aria-label="${label}"]`);
const overviewOf = async (admin: APIRequestContext) => await (await admin.get('/api/host/admin/overview')).json() as AdminOverview;
const trailOf = async (admin: APIRequestContext, name: string) =>
  (await (await admin.get('/api/host/accounts/audit')).json() as HostAudit[]).filter(entry => entry.name === name).map(entry => entry.action);
// Removing account data replaces the name in the trail by "#" and the request id.
const aliasOf = async (admin: APIRequestContext, name: string) =>
  `#${(await (await admin.get('/api/host/accounts/audit')).json() as HostAudit[]).find(entry => entry.name === name)!.requestId}`;
const stateOf = async (admin: APIRequestContext, name: string) => (await accountsOf(admin)).find(account => account.name === name)?.state;
const createInvite = (admin: APIRequestContext, name: string, displayName?: string) =>
  admin.post('/api/host/accounts', { headers: csrf, data: { name, displayName } });

async function memberOf(playwright: Factory, baseURL: string | undefined, admin: APIRequestContext, name: string) {
  return playwright.request.newContext({ baseURL, storageState: await approvedQuizmaster(playwright, baseURL, admin, name) });
}

async function openConsole(page: Page, tab = 'overview', language?: 'en' | 'es') {
  await page.context().addCookies(adminSession.cookies);
  if (language) await page.addInitScript(code => localStorage.setItem('friendsquiz:language', code), language);
  await page.goto(`/?host=admin&tab=${tab}`);
  await expect(page.locator(`#admin-panel-${tab}`)).toBeVisible();
}

type Action = 'approve' | 'decline' | 'invite' | 'reset' | 'revoke' | 'data';
const actOn = (admin: APIRequestContext, action: Action, who: string): Promise<APIResponse> =>
  action === 'revoke' ? admin.delete(`/api/host/accounts/${who}`, { headers: csrf })
    : action === 'data' ? admin.delete(`/api/host/accounts/${who}/data`, { headers: csrf })
      : admin.post(`/api/host/accounts/${who}/${action}`, { headers: csrf });

scenario('every administrator account route refuses visitors and quizmasters, and every write needs the same-origin header', async ({ admin, visitor, playwright, baseURL }) => {
  const [pending, requested, active] = [unique('adm'), unique('adm'), unique('adm')];
  let quizmaster: APIRequestContext | undefined;
  try {
    expect((await createInvite(admin, pending)).status()).toBe(200);
    expect((await askAccess(visitor, requested)).status()).toBe(200);
    quizmaster = await memberOf(playwright, baseURL, admin, active);
    const feedback = await (await quizmaster.post('/api/host/feedback', { headers: csrf, data: {
      category: 'idea', title: 'Refusal matrix', details: 'Only the administrator may change a status.' } })).json() as FeedbackItem;

    const routes: [string, string, object?][] = [
      ['GET', '/api/host/accounts'], ['GET', '/api/host/accounts/audit'], ['GET', `/api/host/accounts/${requested}/audit`], ['GET', '/api/host/admin/overview'],
      ['POST', '/api/host/accounts', { name: unique('new') }],
      ['POST', '/api/host/accounts/email', { code: 'nope', recipient: 'someone@example.test' }],
      ['POST', `/api/host/accounts/${requested}/approve`], ['POST', `/api/host/accounts/${requested}/decline`],
      ['POST', `/api/host/accounts/${pending}/invite`], ['POST', `/api/host/accounts/${active}/reset`],
      ['POST', `/api/host/accounts/${active}/retry-email`],
      ['DELETE', `/api/host/accounts/${pending}`], ['DELETE', `/api/host/accounts/${active}/data`],
      ['PUT', '/api/host/access', { requestsOpen: false }],
      ['PUT', `/api/host/feedback/${feedback.owner}/${feedback.id}`, { status: 'done' }],
    ];
    for (const [who, client] of [['visitor', visitor], ['quizmaster', quizmaster]] as const)
      for (const [method, path, data] of routes) {
        const response = await client.fetch(path, { method, headers: csrf, data });
        expect(response.status(), `${who} ${method} ${path}`).toBe(403);
        expect(await response.json(), `${who} ${method} ${path}`).toMatchObject({ title: adminOnly });
      }
    for (const [method, path, data] of routes.filter(([method]) => method !== 'GET')) {
      const response = await admin.fetch(path, { method, data });
      expect(response.status(), `no header ${method} ${path}`).toBe(403);
      expect(await response.json()).toMatchObject({ title: 'Dit verzoek is niet toegestaan.' });
    }

    expect(await stateOf(admin, pending)).toBe('pending');
    expect(await stateOf(admin, requested)).toBe('requested');
    expect(await stateOf(admin, active)).toBe('active');
    expect(await trailOf(admin, pending)).toEqual(['created']);
    expect(await trailOf(admin, requested)).toEqual(['email-confirmed', 'requested']);
    expect(await trailOf(admin, active)).toEqual(['password-set', 'approved', 'email-confirmed', 'requested']);
    expect((await overviewOf(admin)).requestsOpen).toBe(true);
    expect(await (await admin.get('/api/host/feedback')).json()).toContainEqual(expect.objectContaining({ id: feedback.id, status: 'new' }));
  } finally {
    await quizmaster?.dispose();
    for (const name of [pending, requested, active]) await removeAccount(admin, name);
  }
});

scenario('the account state machine refuses impossible transitions in every state, unknown names and malformed names', async ({ admin, visitor, playwright, baseURL }) => {
  const id = unique('sm');
  const name = (state: HostAccount['state']) => `${id}-${state}`;
  const states: HostAccount['state'][] = ['requested', 'pending', 'active', 'revoked', 'declined'];
  try {
    expect((await askAccess(visitor, name('requested'))).status()).toBe(200);
    expect((await createInvite(admin, name('pending'))).status()).toBe(200);
    await (await memberOf(playwright, baseURL, admin, name('active'))).dispose();
    expect((await createInvite(admin, name('revoked'))).status()).toBe(200);
    expect((await actOn(admin, 'revoke', name('revoked'))).status()).toBe(204);
    expect((await askAccess(visitor, name('declined'))).status()).toBe(200);
    expect((await actOn(admin, 'decline', name('declined'))).status()).toBe(204);
    for (const state of states) expect(await stateOf(admin, name(state)), state).toBe(state);

    const refusals: Record<Action, HostAccount['state'][]> = {
      approve: ['pending', 'active', 'revoked', 'declined'],
      decline: ['pending', 'active', 'revoked', 'declined'],
      invite: ['requested', 'active', 'revoked', 'declined'],
      reset: ['requested', 'pending', 'revoked', 'declined'],
      revoke: ['requested', 'declined'],
      data: ['requested', 'pending', 'active'],
    };
    const trails = new Map<string, string[]>();
    for (const state of states) trails.set(state, await trailOf(admin, name(state)));
    for (const [action, blocked] of Object.entries(refusals) as [Action, HostAccount['state'][]][])
      for (const state of blocked) {
        const response = await actOn(admin, action, name(state));
        expect(response.status(), `${action} on ${state}`).toBe(409);
        expect((await response.json() as { title: string }).title, `${action} on ${state}`).not.toBe('');
      }
    for (const state of states) {
      expect(await stateOf(admin, name(state)), `${state} unchanged`).toBe(state);
      expect(await trailOf(admin, name(state)), `${state} trail unchanged`).toEqual(trails.get(state));
    }

    const revokedAgain = await actOn(admin, 'revoke', name('revoked'));
    expect(revokedAgain.status()).toBe(204);
    expect(await trailOf(admin, name('revoked')), 'a repeated revoke is not logged twice').toEqual(trails.get('revoked'));

    for (const action of Object.keys(refusals) as Action[]) {
      expect((await actOn(admin, action, unique('ghost'))).status(), `${action} on an unknown name`).toBe(404);
      for (const bad of ['ab', 'x'.repeat(33), 'bad.name'])
        expect((await actOn(admin, action, bad)).status(), `${action} on ${bad}`).toBe(400);
    }
    expect((await createInvite(admin, 'ab')).status()).toBe(400);
    for (const state of states) {
      const duplicate = await createInvite(admin, name(state));
      expect(duplicate.status(), `invite over ${state}`).toBe(409);
      expect(await duplicate.json()).toMatchObject({ title: 'Deze quizmasternaam is al in gebruik.' });
    }
    expect((await admin.post(`/api/host/accounts/${name('active')}/retry-email`, { headers: csrf })).status()).toBe(503);

    const login = async (state: HostAccount['state']) =>
      (await visitor.post('/api/host/account/login', { headers: csrf, data: { name: name(state), password } })).status();
    const logins: number[] = [];
    for (const state of states) logins.push(await login(state));
    // Nobody chooses a password at request time, so requested and declined accounts answer like any wrong password.
    expect(logins).toEqual([401, 401, 204, 401, 401]);

    expect((await actOn(admin, 'data', name('declined'))).status()).toBe(204);
    expect(await stateOf(admin, name('declined'))).toBeUndefined();
    const revokedAlias = await aliasOf(admin, name('revoked'));
    expect((await actOn(admin, 'data', name('revoked'))).status()).toBe(204);
    expect(await trailOf(admin, name('revoked'))).toEqual([]);
    expect(await trailOf(admin, revokedAlias)).toEqual(['deleted', 'revoked', 'created']);
    expect((await actOn(admin, 'data', name('revoked'))).status(), 'a deleted account is gone').toBe(404);
    expect(await login('revoked')).toBe(401);
  } finally {
    for (const state of states) await removeAccount(admin, name(state));
  }
});

scenario('a revoked quizmaster keeps quizzes and sessions until the account data is deleted, and the overview follows each step', async ({ page, admin, visitor, playwright, baseURL }) => {
  const name = unique('own');
  let member: APIRequestContext | undefined;
  try {
    const before = await overviewOf(admin);
    member = await memberOf(playwright, baseURL, admin, name);
    const saved = await saveQuiz(member, quizOf(unique('Eigen quiz'), [question('Wie komt altijd te laat?')]));
    const room = await (await member.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json() as { code: string; screenToken: string };
    const screen = async () => (await visitor.get(`/api/rooms/${room.code}`, { headers: { 'X-FriendsQuiz-Room': room.screenToken } })).status();
    const feedback = await (await member.post('/api/host/feedback', { headers: csrf, data: {
      category: 'bug', title: 'Overview counter', details: 'This item is counted as new feedback.' } })).json() as FeedbackItem;

    const active = await overviewOf(admin);
    expect(active.quizmasters).toEqual({ ...before.quizmasters, active: before.quizmasters.active + 1 });
    expect(active.totals).toMatchObject({ quizzes: before.totals.quizzes + 1, sessions: before.totals.sessions + 1, newFeedback: before.totals.newFeedback + 1 });
    expect(active.hosts.find(row => row.name === name)).toMatchObject({ kind: 'quizmaster', state: 'active', quizzes: 1, sessions: 1, players: 0 });

    const status = (value: string, owner = feedback.owner, target = feedback.id) =>
      admin.put(`/api/host/feedback/${owner}/${target}`, { headers: csrf, data: { status: value } });
    expect((await status('bogus')).status()).toBe(400);
    expect((await status('done', feedback.owner, '5f6d3c0e-0000-4000-8000-000000000000')).status()).toBe(404);
    expect((await status('done')).status()).toBe(200);
    expect((await overviewOf(admin)).totals.newFeedback).toBe(before.totals.newFeedback);
    expect((await status('new')).status()).toBe(200);
    expect((await overviewOf(admin)).totals.newFeedback).toBe(before.totals.newFeedback + 1);

    expect((await actOn(admin, 'revoke', name)).status()).toBe(204);
    const revoked = await overviewOf(admin);
    expect(revoked.quizmasters).toEqual({ ...before.quizmasters, revoked: before.quizmasters.revoked + 1 });
    expect(revoked.totals).toMatchObject({ quizzes: before.totals.quizzes + 1, sessions: before.totals.sessions + 1 });
    expect(revoked.hosts.find(row => row.name === name)).toMatchObject({ state: 'revoked', quizzes: 1, sessions: 1 });
    expect((await member.get('/api/host/quizzes')).status()).toBe(401);
    expect(await screen()).toBe(200);
    expect(await (await admin.get('/api/host/feedback')).json()).toContainEqual(expect.objectContaining({ id: feedback.id }));

    await openConsole(page);
    const cells = page.getByRole('row').filter({ hasText: name }).getByRole('cell');
    await expect(cells.nth(0)).toContainText('Ingetrokken');
    await expect(cells.nth(1)).toHaveText('1');
    await expect(cells.nth(2)).toHaveText('1');

    const alias = await aliasOf(admin, name);
    expect((await actOn(admin, 'data', name)).status()).toBe(204);
    const gone = await overviewOf(admin);
    expect(gone.quizmasters).toEqual(before.quizmasters);
    expect(gone.totals).toMatchObject({ quizzes: before.totals.quizzes, sessions: before.totals.sessions, newFeedback: before.totals.newFeedback });
    expect(gone.hosts.some(row => row.name === name)).toBe(false);
    expect(await screen()).toBe(404);
    expect(await (await admin.get('/api/host/feedback')).json()).not.toContainEqual(expect.objectContaining({ id: feedback.id }));

    const reused = await createInvite(admin, name);
    expect(reused.status()).toBe(200);
    expect((await overviewOf(admin)).quizmasters).toEqual({ ...before.quizmasters, invited: before.quizmasters.invited + 1 });
    expect((await overviewOf(admin)).hosts.some(row => row.name === name)).toBe(false);
    expect(await trailOf(admin, name)).toEqual(['created']);
    expect(await trailOf(admin, alias)).toEqual(['deleted', 'revoked', 'password-set', 'approved', 'email-confirmed', 'requested']);
  } finally {
    await member?.dispose();
    await removeAccount(admin, name);
  }
});

scenario('the console takes an invitation through renewal, redemption, reset, revocation and deletion', async ({ page, admin, visitor }) => {
  const name = unique('life');
  const row = rowOf(page, `@${name}`);
  const code = shareOf(page).locator('code');
  const redeem = (value: string) => visitor.post('/api/host/account/redeem', { headers: csrf, data: { code: value, password } });
  const login = async () => (await visitor.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status();
  const confirm = async (label: string, message: string) => {
    const refused = dialogOnce(page, false);
    await button(row, label).click();
    expect(await refused).toBe(message);
    const accepted = dialogOnce(page, true);
    await button(row, label).click();
    expect(await accepted).toBe(message);
  };
  const expectKpis = async () => {
    const { quizmasters } = await overviewOf(admin);
    await tabOf(page, 'Overzicht').click();
    const kpi = page.locator('.admin-kpi').filter({ hasText: 'Actieve quizmasters' });
    await expect(kpi).toContainText(`${quizmasters.invited} uitgenodigd · ${quizmasters.revoked} ingetrokken`);
    await expect(kpi.locator('dd').first()).toHaveText(String(quizmasters.active));
    await tabOf(page, 'Quizmasters').click();
  };
  try {
    await openConsole(page, 'quizmasters');
    await expect(page.getByRole('heading', { name: 'Quizmasters beheren' })).toBeVisible();
    const username = page.getByLabel('Nieuwe gebruikersnaam');
    await username.fill('a b');
    expect(await username.evaluate((input: HTMLInputElement) => input.validity.patternMismatch)).toBe(true);
    await button(page, 'Uitnodiging maken').click();
    await expect(shareOf(page)).toBeHidden();
    expect(await stateOf(admin, 'a b')).toBeUndefined();

    await username.fill(name);
    await page.getByLabel('Weergavenaam (optioneel)').fill('Levenscyclus Quizmaster');
    await button(page, 'Uitnodiging maken').click();
    await expect(shareOf(page)).toBeVisible();
    const first = await code.innerText();
    await expect(row).toHaveCount(1);
    await expect(row.locator('.admin-badge')).toContainText('Uitgenodigd');
    await expect(row.getByRole('button')).toHaveText(['Nieuwe code', 'Toegang intrekken']);

    const renewal = dialogOnce(page, false);
    await button(row, 'Nieuwe code').click();
    expect(await renewal).toBe('De vorige code wordt ongeldig. Nieuwe code maken?');
    await expect(code).toHaveText(first);
    const accepted = dialogOnce(page, true);
    await button(row, 'Nieuwe code').click();
    await accepted;
    await expect(code).not.toHaveText(first);
    const second = await code.innerText();
    expect((await redeem(first)).status()).toBe(400);

    await username.fill(name);
    await button(page, 'Uitnodiging maken').click();
    await expect(notices(page)).toContainText('Deze quizmasternaam is al in gebruik.');
    expect(await stateOf(admin, name)).toBe('pending');

    expect((await redeem(second)).ok()).toBe(true);
    await button(page, 'Ververs').click();
    await expect(row.locator('.admin-badge')).toContainText('Actief');
    await expect(row.getByRole('button')).toHaveText(['Wachtwoord herstellen', 'Toegang intrekken']);
    expect(await login()).toBe(204);

    await confirm('Wachtwoord herstellen', `Wachtwoord van ${name} herstellen? De huidige toegang stopt direct.`);
    await expect(row.locator('.admin-badge')).toContainText('Uitgenodigd');
    await expect(shareOf(page)).toBeVisible();
    await expect(code).not.toHaveText(second);
    expect(await login()).toBe(401);
    await expectKpis();

    await confirm('Toegang intrekken', `Toegang van ${name} intrekken?`);
    await expect(row.locator('.admin-badge')).toContainText('Ingetrokken');
    await expect(shareOf(page)).toBeHidden();
    await expect(row.getByRole('button')).toHaveText(['Account en gegevens verwijderen']);
    expect(await login()).toBe(401);
    await expectKpis();

    const alias = await aliasOf(admin, name);
    await confirm('Account en gegevens verwijderen', `${name} definitief verwijderen, met alle quizzen, avonden en spelersgegevens?`);
    await expect(row).toHaveCount(0);
    expect(await stateOf(admin, name)).toBeUndefined();

    await tabOf(page, 'Activiteit').click();
    const log = page.locator('ul.admin-log li').filter({ hasText: `Verwijderd account ${alias}` });
    await expect(log.locator('.admin-action')).toHaveText([
      'Account verwijderd', 'Toegang ingetrokken', 'Wachtwoordherstel gestart', 'Wachtwoord gekozen', 'Code vernieuwd', 'Uitgenodigd']);
    await expect(page.locator('ul.admin-log li').filter({ hasText: name })).toHaveCount(0);
  } finally {
    await removeAccount(admin, name);
  }
});

scenario('waiting requests show in the overview callout and the requests tab, and Ververs picks up new ones', async ({ page, admin, visitor }) => {
  const [first, second] = [unique('wait'), unique('wait')];
  const message = (count: number) => count === 1 ? '1 aanvraag wacht op je beslissing.' : `${count} aanvragen wachten op je beslissing.`;
  const waiting = async () => (await overviewOf(admin)).quizmasters.requested;
  try {
    expect((await askAccess(visitor, first)).status()).toBe(200);
    await openConsole(page);
    const count = await waiting();
    await expect(page.locator('.admin-callout', { hasText: message(count) })).toBeVisible();
    await expect(tabOf(page, 'Aanvragen')).toContainText(`(${count} openstaand)`);

    expect((await askAccess(visitor, second)).status()).toBe(200);
    await button(page, 'Ververs').click();
    await expect(page.locator('.admin-callout', { hasText: message(count + 1) })).toBeVisible();
    await expect(page.locator('.admin-kpi').filter({ hasText: 'Open aanvragen' })).toContainText(String(count + 1));

    await button(page, 'Aanvragen bekijken').click();
    await expect(tabOf(page, 'Aanvragen')).toHaveAttribute('aria-selected', 'true');
    await expect(button(page, `Keur ${first} goed`)).toBeVisible();
    await expect(button(page, `Keur ${second} goed`)).toBeVisible();

    expect((await actOn(admin, 'decline', second)).status()).toBe(204);
    await button(page, 'Ververs').click();
    await expect(button(page, `Keur ${second} goed`)).toHaveCount(0);
    await expect(tabOf(page, 'Aanvragen')).toContainText(`(${count} openstaand)`);

    await tabOf(page, 'Quizmasters').click();
    await expect(rowOf(page, first).locator('.admin-badge')).toContainText('Aanvraag');
    await expect(rowOf(page, second).locator('.admin-badge')).toContainText('Afgewezen');
    await button(rowOf(page, first), 'Bekijk aanvraag').click();
    await expect(tabOf(page, 'Aanvragen')).toHaveAttribute('aria-selected', 'true');
    await expect(button(page, `Keur ${first} goed`)).toBeVisible();
  } finally {
    for (const name of [first, second]) await removeAccount(admin, name);
  }
});

scenario('the console asks for the administrator key, rejects a wrong one and signs the administrator out again', async ({ page }) => {
  await page.goto('/?host=admin');
  await expect(page.getByRole('heading', { name: 'Beheerpaneel' })).toBeVisible();
  const field = page.getByLabel('Beheerderssleutel');
  await expect(field).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);

  await field.fill('not-the-administrator-key');
  await button(page, 'Aanmelden').click();
  await expect(notices(page)).toContainText('Die toegangscode klopt niet.');
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect((await (await page.request.get('/api/host/auth')).json()).administrator).toBe(false);

  await field.fill(process.env.FRIENDSQUIZ_E2E_HOST_KEY!);
  await button(page, 'Aanmelden').click();
  await expect(page.getByRole('tablist', { name: 'Beheeronderdelen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quizbibliotheek', exact: true })).toHaveAttribute('href', '/?host=dashboard');
  expect((await (await page.request.get('/api/host/auth')).json()).administrator).toBe(true);

  await button(page, 'Afmelden').click();
  await expect(field).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect((await (await page.request.get('/api/host/auth')).json()).administrator).toBe(false);
});

const chrome = {
  en: {
    heading: 'Admin console', tablist: 'Admin sections', library: 'Quiz library', refresh: 'Refresh', signOut: 'Sign out',
    tabs: ['Overview', 'Requests', 'Support', 'Quizmasters', 'Assistmate', 'Contacts', 'Feedback', 'Appearance', 'Activity'],
    heads: ['Usage at a glance', 'Quizmaster access requests', 'Quiz support', 'Manage quizmasters', 'Assistmate usage', 'Contacts and consent',
      'Feedback after an evening', 'Your look, throughout the app', 'Recent admin activity'],
    close: 'Close requests', open: 'Open requests', closed: 'Requests are closed.', opened: 'Requests are open.', kpi: 'Active quizmasters',
    username: 'New username', create: 'Create invitation', share: 'Share invitation', invited: 'Invited', actions: ['New code', 'Revoke access'],
    customize: 'Customize appearance',
  },
  es: {
    heading: 'Panel de administración', tablist: 'Secciones de administración', library: 'Biblioteca de concursos', refresh: 'Actualizar', signOut: 'Cerrar sesión',
    tabs: ['Resumen', 'Solicitudes', 'Ayuda', 'Anfitriones', 'Assistmate', 'Contactos', 'Opiniones', 'Apariencia', 'Actividad'],
    heads: ['Uso de un vistazo', 'Solicitudes de acceso para organizar concursos', 'Ayuda con concursos', 'Gestionar anfitriones', 'Uso de Assistmate',
      'Contactos y consentimientos', 'Opiniones tras una velada', 'Tu estilo en toda la aplicación', 'Actividad administrativa reciente'],
    close: 'Cerrar solicitudes', open: 'Abrir solicitudes', closed: 'Las solicitudes están cerradas.', opened: 'Las solicitudes están abiertas.',
    kpi: 'Anfitriones activos', username: 'Nuevo nombre de usuario', create: 'Crear invitación', share: 'Compartir invitación', invited: 'Invitado',
    actions: ['Nuevo código', 'Revocar acceso'], customize: 'Personalizar apariencia',
  },
} as const;
const tabIds = ['overview', 'requests', 'support', 'quizmasters', 'assistant', 'contacts', 'feedback', 'appearance', 'activity'] as const;

for (const language of ['en', 'es'] as const) {
  scenario(`the admin console speaks ${language === 'en' ? 'English' : 'Spanish'}: tabs, headings, requests switch and invitations`, async ({ page, admin }) => {
    const t = chrome[language];
    const name = unique('lang');
    try {
      await openConsole(page, 'overview', language);
      await expect(page.getByRole('heading', { name: t.heading, level: 1 })).toBeVisible();
      await expect(page.getByRole('tablist', { name: t.tablist })).toBeVisible();
      await expect(page.getByRole('link', { name: t.library, exact: true })).toBeVisible();
      await expect(button(page, t.refresh)).toBeVisible();
      await expect(button(page, t.signOut)).toBeVisible();
      await expect(page.locator('.admin-kpi').filter({ hasText: t.kpi })).toBeVisible();
      for (const [index, id] of tabIds.entries()) {
        await tabOf(page, t.tabs[index]).click();
        await expect(tabOf(page, t.tabs[index])).toHaveAttribute('aria-selected', 'true');
        const panel = page.locator(`#admin-panel-${id}`);
        if (id === 'appearance') await panel.getByText(t.customize, { exact: true }).click();
        await expect(panel.getByRole('heading', { name: t.heads[index], exact: true })).toBeVisible({ timeout: 15_000 });
      }

      await tabOf(page, t.tabs[1]).click();
      await button(page, t.close).click();
      await expect(notices(page)).toContainText(t.closed);
      expect((await overviewOf(admin)).requestsOpen).toBe(false);
      await button(page, t.open).click();
      await expect(notices(page)).toContainText(t.opened);
      expect((await overviewOf(admin)).requestsOpen).toBe(true);

      await tabOf(page, t.tabs[3]).click();
      await page.getByLabel(t.username).fill(name);
      await button(page, t.create).click();
      await expect(shareOf(page, t.share)).toBeVisible();
      const row = rowOf(page, name);
      await expect(row.locator('.admin-badge')).toContainText(t.invited);
      await expect(row.getByRole('button')).toHaveText([...t.actions]);
    } finally {
      await admin.put('/api/host/access', { headers: csrf, data: { requestsOpen: true } });
      await removeAccount(admin, name);
    }
  });
}

test.describe('admin console layout', () => {
  const stamp = unique('lay');
  const names = ['q', 'i', 'v', 'a'].map(kind => `${stamp}-${kind.repeat(19)}`);
  const [requested, invited, revoked, active] = names;
  const labels = ['Overzicht', 'Aanvragen', 'Hulp', 'Quizmasters', 'Inzichten', 'Assistmate', 'Contacten', 'Feedback', 'Weergave', 'Activiteit', 'Instellingen', 'Aankondiging', 'Systeem'];
  // The layout checks cover every tab, in the order of the strip; the language check above keeps its own list.
  const tabIds = ['overview', 'requests', 'support', 'quizmasters', 'insights', 'assistant', 'contacts', 'feedback', 'appearance', 'activity', 'settings', 'notice', 'system'] as const;

  test.beforeAll(async ({ playwright, baseURL }) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    const visitor = await playwright.request.newContext({ baseURL });
    try {
      expect((await askAccess(visitor, requested, { displayName: 'W'.repeat(60), email: `${'q'.repeat(40)}.${stamp}@example.test` })).status()).toBe(200);
      expect((await createInvite(admin, invited, 'N'.repeat(60))).status()).toBe(200);
      expect((await createInvite(admin, revoked, 'V'.repeat(60))).status()).toBe(200);
      expect((await actOn(admin, 'revoke', revoked)).status()).toBe(204);
      const member = await memberOf(playwright, baseURL, admin, active);
      try {
        const saved = await saveQuiz(member, quizOf(unique('Layout'), [question('Wie komt altijd te laat?')]));
        expect((await member.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).status()).toBe(200);
      } finally { await member.dispose(); }
    } finally {
      await admin.dispose();
      await visitor.dispose();
    }
  });

  test.afterAll(async ({ playwright, baseURL }) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    try { for (const name of names) await removeAccount(admin, name); } finally { await admin.dispose(); }
  });

  const clipped = (page: Page) => page.locator('.admin').evaluate(root => {
    const limit = window.innerWidth + 1;
    return [...root.querySelectorAll('*')]
      .filter(node => !node.closest('.admin-table-wrap, .admin-tabs, .insight-scroll'))
      .filter(node => {
        const box = node.getBoundingClientRect();
        return box.width > 1 && box.height > 1 && (box.left < -1 || box.right > limit);
      })
      .slice(0, 8)
      .map(node => `${node.tagName}.${node.className} ${Math.round(node.getBoundingClientRect().right)} ${node.textContent?.slice(0, 40) ?? ''}`);
  });

  for (const [width, height] of [[320, 640], [390, 844], [1440, 900]]) {
    scenario(`every admin tab fits a ${width}px window without sideways scrolling`, async ({ page, admin }) => {
      test.setTimeout(120_000);
      const phone = width < 640;
      const mine = `${stamp}-${width}`;
      try {
        await page.setViewportSize({ width, height });
        await openConsole(page);
        const check = async (where: string) => {
          expect(await clipped(page), `clipped on ${where}`).toEqual([]);
          await expect.poll(() => overflowOf(page), `overflow on ${where}`).toBeLessThanOrEqual(0);
        };
        const strip = page.locator('.admin-tabs');
        expect(await strip.evaluate(node => node.scrollWidth > node.clientWidth), 'the tab strip scrolls only on a phone').toBe(phone);
        if (!phone) for (const label of labels) await expect(tabOf(page, label)).toBeInViewport();

        for (const [index, label] of labels.entries()) {
          await tabOf(page, label).click();
          const panel = page.locator(`#admin-panel-${tabIds[index]}`);
          if (tabIds[index] === 'appearance') await panel.getByText('Huisstijl aanpassen', { exact: true }).click();
          await expect(panel.getByRole('heading').first()).toBeVisible({ timeout: 15_000 });
          if (tabIds[index] === 'overview') {
            const columns = await page.locator('.admin-kpis').first().evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
            expect(columns, 'KPI columns').toBe(phone ? 2 : 3);
            const table = panel.locator('.admin-table-wrap').first();
            await expect(table).toBeVisible();
            expect(await table.evaluate(node => node.scrollWidth > node.clientWidth), 'the usage table scrolls inside its own region').toBe(phone);
            await expect(panel.getByRole('row').filter({ hasText: active })).toHaveCount(1);
          }
          if (tabIds[index] === 'requests') await expect(panel.getByRole('heading', { name: 'W'.repeat(60) })).toBeVisible();
          if (tabIds[index] === 'quizmasters') {
            await expect(rowOf(page, 'N'.repeat(60))).toBeVisible();
            await expect(rowOf(page, 'V'.repeat(60))).toBeVisible();
            await page.getByLabel('Nieuwe gebruikersnaam').fill(mine);
            await button(page, 'Uitnodiging maken').click();
            await expect(shareOf(page)).toBeVisible();
            await expect(shareOf(page).locator('code')).toBeVisible();
          }
          if (tabIds[index] === 'activity') await expect(page.locator('ul.admin-log li').first()).toBeVisible();
          await check(`${label} at ${width}px`);
        }
      } finally {
        await removeAccount(admin, mine);
      }
    });
  }
});
