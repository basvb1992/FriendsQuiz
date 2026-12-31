import { expect, test, type APIRequestContext } from '@playwright/test';
import type { AdminOverview, HostAccount, HostAuth, HostInvite, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { approveAndSetPassword, approveRequest, confirmSignup, setPassword } from './support/account-signup';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';
const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
const unique = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL });
  try {
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await admin.storageState();
  } finally { await admin.dispose(); }
});

async function askAccess(client: APIRequestContext, name: string, extra: object = {}) {
  const response = await client.post('/api/host/account/request', { headers: csrf, data: {
    name, message, email: `${name}@example.test`, ...extra } });
  if (response.status() === 200) await confirmSignup(client, response);
  return response;
}

async function accountsOf(admin: APIRequestContext) {
  return await (await admin.get('/api/host/accounts')).json() as HostAccount[];
}

async function remove(admin: APIRequestContext, name: string) {
  const listed = (await accountsOf(admin)).find(account => account.name === name);
  if (!listed) return;
  if (listed.state === 'requested') await admin.post(`/api/host/accounts/${name}/decline`, { headers: csrf });
  if (listed.state === 'active' || listed.state === 'pending') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
  await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
}

test('applicants wait for approval, approved ones choose a password and declined ones never sign in', async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const applicant = await playwright.request.newContext({ baseURL });
  const approved = unique('approved'), declined = unique('declined'), robot = unique('robot'), plain = unique('plain');
  const email = (name: string) => `${name}@example.test`;
  try {
    expect((await applicant.post('/api/host/account/request', { data: { name: approved, message, email: email(approved) } })).status()).toBe(403);
    for (const data of [
      { name: 'not valid@', message, email: email(unique('a')) },
      { name: unique('long'), message: 'x'.repeat(301), email: email(unique('b')) },
      { name: unique('control'), message: 'bad\u0007text', email: email(unique('c')) },
      { name: unique('mail'), message },
      { name: unique('mail'), message, email: 'not-an-address' },
    ]) expect((await applicant.post('/api/host/account/request', { headers: csrf, data })).status(), JSON.stringify(data.name)).toBe(400);

    // The motivation is optional and the form never asks for a password: a stray password field is ignored, not stored.
    expect((await askAccess(applicant, plain, { message: undefined, password: 'ignored but long enough' })).status()).toBe(200);
    expect((await accountsOf(admin)).find(account => account.name === plain)).toMatchObject({ state: 'requested' });
    expect((await accountsOf(admin)).find(account => account.name === plain)?.message ?? '').toBe('');
    expect((await applicant.post('/api/host/account/login', { headers: csrf, data: { name: plain, password: 'ignored but long enough' } })).status()).toBe(401);

    expect((await askAccess(applicant, robot, { leaveEmpty: 'https://spam.example' })).status()).toBe(204);
    expect((await accountsOf(admin)).some(account => account.name === robot)).toBe(false);

    expect((await askAccess(applicant, approved)).status()).toBe(200);
    expect((await askAccess(applicant, approved)).status()).toBe(409);
    expect((await askAccess(applicant, declined)).status()).toBe(200);
    expect((await admin.post('/api/host/accounts', { headers: csrf, data: { name: approved } })).status()).toBe(409);

    const login = (name: string, secret = password) =>
      applicant.post('/api/host/account/login', { headers: csrf, data: { name, password: secret } });
    // Nobody has a password before approval, so a request looks exactly like a wrong password or an unknown name.
    const pending = await login(approved);
    const wrong = await login(approved, 'not the right password');
    const unknown = await login(unique('nobody'));
    expect([pending.status(), wrong.status(), unknown.status()]).toEqual([401, 401, 401]);
    expect(await pending.json()).toMatchObject({ status: 401, title: (await unknown.json()).title });
    expect(await wrong.json()).toMatchObject({ status: 401 });
    expect(await (await applicant.get('/api/host/auth')).json()).toMatchObject({ authenticated: false });

    const listing = await (await admin.get('/api/host/accounts')).text();
    expect(listing).not.toContain(password);
    expect(listing.toLowerCase()).not.toContain('passwordhash');
    expect(JSON.parse(listing)).toContainEqual(expect.objectContaining({
      name: approved, state: 'requested', message, email: email(approved), emailConfirmedUtc: expect.any(String), requestId: expect.stringMatching(/^[0-9a-f]{12}$/) }));
    expect(await (await admin.get('/api/host/auth')).json()).toMatchObject({ administrator: true, pendingRequests: expect.any(Number) });

    for (const route of ['approve', 'decline'])
      expect((await applicant.post(`/api/host/accounts/${approved}/${route}`, { headers: csrf })).status()).toBe(403);
    expect((await admin.post(`/api/host/accounts/${approved}/approve`)).status()).toBe(403);
    const approval = await approveRequest(admin, approved);
    expect(approval).toMatchObject({ mode: 'password-link', mail: 'unavailable' });
    expect((await admin.post(`/api/host/accounts/${approved}/approve`, { headers: csrf })).status()).toBe(409);
    expect((await admin.post(`/api/host/accounts/${approved}/decline`, { headers: csrf })).status()).toBe(409);
    expect((await admin.post(`/api/host/accounts/${unique('ghost')}/approve`, { headers: csrf })).status()).toBe(404);
    // Approved is not active: until the link is used there is still nothing to sign in with.
    expect((await login(approved)).status()).toBe(401);
    expect((await accountsOf(admin)).find(account => account.name === approved)).toMatchObject({ state: 'pending', email: email(approved), mailStatus: 'queued' });
    expect((await applicant.post('/api/host/account/redeem', { headers: csrf, data: { code: approval.devToken, password: 'too short' } })).status()).toBe(400);
    await setPassword(applicant, approval.devToken, password);
    expect((await applicant.post('/api/host/account/redeem', { headers: csrf, data: { code: approval.devToken, password: `${password} again` } })).status()).toBe(400);
    expect((await login(approved, `${password} again`)).status()).toBe(401);
    expect((await login(approved)).status()).toBe(204);
    expect(await (await applicant.get('/api/host/auth')).json())
      .toMatchObject({ authenticated: true, administrator: false, pendingRequests: null });
    expect((await accountsOf(admin)).find(account => account.name === approved)).toMatchObject({ state: 'active' });

    // An approved quizmaster is a normal guest host and gets no administrator access.
    for (const path of ['/api/host/admin/overview', '/api/host/accounts', '/api/host/accounts/audit', `/api/host/accounts/${approved}/audit`])
      expect((await applicant.get(path)).status()).toBe(403);
    expect((await applicant.put('/api/host/access', { headers: csrf, data: { requestsOpen: false } })).status()).toBe(403);
    expect((await applicant.post(`/api/host/accounts/${declined}/approve`, { headers: csrf })).status()).toBe(403);
    expect((await applicant.get('/api/host/quizzes')).status()).toBe(200);

    expect((await admin.post(`/api/host/accounts/${declined}/decline`, { headers: csrf })).status()).toBe(204);
    expect((await login(declined)).status()).toBe(401);
    expect((await admin.delete(`/api/host/accounts/${declined}`, { headers: csrf })).status()).toBe(409);
    expect((await askAccess(applicant, declined)).status()).toBe(409);

    expect((await admin.delete(`/api/host/accounts/${approved}/data`, { headers: csrf })).status()).toBe(409);
    expect((await admin.delete(`/api/host/accounts/${approved}`, { headers: csrf })).status()).toBe(204);
    expect((await login(approved)).status()).toBe(401);
    const before = await (await admin.get('/api/host/accounts/audit')).json() as { name: string; requestId: string }[];
    const requestIdOf = (name: string) => before.find(entry => entry.name === name)!.requestId;
    const approvedId = requestIdOf(approved), declinedId = requestIdOf(declined);
    expect((await admin.delete(`/api/host/accounts/${approved}/data`, { headers: csrf })).status()).toBe(204);
    expect((await admin.delete(`/api/host/accounts/${declined}/data`, { headers: csrf })).status()).toBe(204);
    expect(await accountsOf(admin)).not.toContainEqual(expect.objectContaining({ name: declined }));

    // The trail keeps what happened and when, but the name of a removed account is gone from every entry.
    const audit = await (await admin.get('/api/host/accounts/audit')).json() as { name: string; action: string; requestId: string }[];
    expect(audit.filter(entry => [approved, declined].includes(entry.name))).toEqual([]);
    expect(audit.filter(entry => entry.requestId === approvedId).map(entry => [entry.name, entry.action]))
      .toEqual(['deleted', 'revoked', 'password-set', 'approved', 'email-confirmed', 'requested'].map(action => [`#${approvedId}`, action]));
    expect(audit.filter(entry => entry.requestId === declinedId).map(entry => [entry.name, entry.action]))
      .toEqual(['deleted', 'declined', 'email-confirmed', 'requested'].map(action => [`#${declinedId}`, action]));
  } finally {
    for (const name of [approved, declined, robot, plain]) await remove(admin, name).catch(() => undefined);
    await applicant.dispose();
    await admin.dispose();
  }
});

test('the administrator can close requests and the cap on open requests holds', async ({ playwright, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const names: string[] = [];
  try {
    expect((await anonymous.put('/api/host/access', { headers: csrf, data: { requestsOpen: false } })).status()).toBe(403);
    expect((await admin.put('/api/host/access', { data: { requestsOpen: false } })).status()).toBe(403);
    expect((await admin.put('/api/host/access', { headers: csrf, data: { requestsOpen: false } })).status()).toBe(200);
    expect(await (await anonymous.get('/api/host/auth')).json()).toMatchObject({ requestsOpen: false, pendingRequests: null });
    const closed = await askAccess(anonymous, unique('late'));
    expect(closed.status()).toBe(403);
    expect(await closed.json()).toMatchObject({ title: 'Aanvragen zijn momenteel gesloten.' });
    expect((await admin.put('/api/host/access', { headers: csrf, data: { requestsOpen: true } })).status()).toBe(200);
    expect(await (await anonymous.get('/api/host/auth')).json()).toMatchObject({ requestsOpen: true });

    let capped = 0;
    for (let attempt = 0; attempt < 60 && !capped; attempt++) {
      const name = unique('cap');
      const response = await askAccess(anonymous, name);
      if (response.status() === 200) names.push(name);
      else capped = response.status();
    }
    expect(capped).toBe(429);
    expect(names.length).toBeLessThanOrEqual(50);
    expect((await admin.get('/api/host/admin/overview')).ok()).toBe(true);
    const overview = await (await admin.get('/api/host/admin/overview')).json() as AdminOverview;
    expect(overview.quizmasters.requested).toBeGreaterThanOrEqual(names.length);
  } finally {
    await admin.put('/api/host/access', { headers: csrf, data: { requestsOpen: true } });
    for (const name of names) await remove(admin, name).catch(() => undefined);
    await anonymous.dispose();
    await admin.dispose();
  }
});

test('the overview aggregates usage per quizmaster without exposing quiz content or internal ids', async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const host = await playwright.request.newContext({ baseURL });
  const player = await playwright.request.newContext({ baseURL });
  const anonymous = await playwright.request.newContext({ baseURL });
  const name = unique('stats');
  const title = unique('Geheime-quiztitel');
  let quizId: string | undefined;
  try {
    expect((await anonymous.get('/api/host/admin/overview')).status()).toBe(403);
    expect((await admin.get('/api/host/admin/overview', { headers: csrf })).status()).toBe(200);
    const before = await (await admin.get('/api/host/admin/overview')).json() as AdminOverview;
    expect(before.days).toHaveLength(14);

    expect((await askAccess(host, name)).status()).toBe(200);
    await approveAndSetPassword(admin, host, name, password);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
    expect((await host.get('/api/host/admin/overview')).status()).toBe(403);

    const quiz: Quiz = { title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [
        { text: 'Geheime vraag over de buurman?', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] },
      ] }] };
    const saved: SavedQuiz = await (await host.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    quizId = saved.id;
    const room: RoomAccess = await (await host.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    for (const playerName of ['Geheime Speler 1', 'Geheime Speler 2'])
      expect((await player.post(`/api/rooms/${room.code}/join`, { data: { name: playerName, avatar: 'star' } })).status()).toBe(200);

    const text = await (await admin.get('/api/host/admin/overview')).text();
    const after = JSON.parse(text) as AdminOverview;
    expect(after.totals.quizzes).toBe(before.totals.quizzes + 1);
    expect(after.totals.sessions).toBe(before.totals.sessions + 1);
    expect(after.totals.players).toBe(before.totals.players + 2);
    expect(after.totals.liveSessions).toBe(before.totals.liveSessions + 1);
    expect(after.quizmasters.active).toBe(before.quizmasters.active + 1);
    expect(after.activeHosts).toBeGreaterThanOrEqual(1);
    const today = after.days.at(-1)!;
    expect(today.sessions).toBe(before.days.at(-1)!.sessions + 1);
    expect(today.players).toBe(before.days.at(-1)!.players + 2);
    expect(after.hosts.find(row => row.name === name)).toMatchObject({
      kind: 'quizmaster', state: 'active', quizzes: 1, sessions: 1, players: 2 });
    expect(after.hosts.filter(row => row.kind === 'administrator')).toHaveLength(1);

    for (const secret of [title, 'Geheime vraag', 'Geheime Speler', room.hostToken, room.screenToken, 'host:', 'local-host', saved.id])
      expect(text, secret).not.toContain(secret);
    expect(text).not.toMatch(/"owner"/i);
  } finally {
    if (quizId) await host.delete(`/api/host/quizzes/${quizId}`, { headers: csrf }).catch(() => undefined);
    await remove(admin, name).catch(() => undefined);
    for (const client of [admin, host, player, anonymous]) await client.dispose();
  }
});

test('the admin console shows usage and lets the administrator approve and decline requests', async ({ page, playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const applicant = await playwright.request.newContext({ baseURL });
  const yes = unique('yes'), no = unique('no');
  try {
    expect((await askAccess(applicant, yes, { displayName: 'Quizmaster van Breda' })).status()).toBe(200);
    expect((await askAccess(applicant, no, { message: 'Ik wil graag een eigen quiz maken voor het team.' })).status()).toBe(200);

    await page.goto('/?host=admin');
    await expect(page.getByRole('heading', { name: 'Beheerpaneel' })).toBeVisible();
    await expect(page.getByLabel('Beheerderssleutel')).toBeVisible();
    await page.getByLabel('Beheerderssleutel').fill(key);
    await page.getByRole('button', { name: 'Aanmelden', exact: true }).click();

    await expect(page.getByRole('tab', { name: 'Overzicht', selected: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Gebruik in één oogopslag' })).toBeVisible();
    await expect(page.getByText('2 aanvragen wachten op je beslissing.')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Activiteit per quizmaster' })).toBeVisible();
    expect(await page.locator('.admin-bars > li').count()).toBe(14);

    await page.getByRole('button', { name: 'Aanvragen bekijken' }).click();
    await expect(page).toHaveURL(/host=admin&tab=requests/);
    await expect(page.getByRole('tab', { name: /Aanvragen/, selected: true })).toBeVisible();
    const yesRow = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Quizmaster van Breda' }) });
    await expect(yesRow).toContainText(`@${yes}`);
    await expect(yesRow).toContainText(message);
    await expect(yesRow).toContainText(`${yes}@example.test`);
    await expect(page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: no }) })).toContainText('Ik wil graag een eigen quiz');

    page.once('dialog', dialog => void dialog.dismiss());
    await yesRow.getByRole('button', { name: `Keur ${yes} goed` }).click();
    await expect(yesRow).toBeVisible();
    expect((await accountsOf(admin)).find(account => account.name === yes)).toMatchObject({ state: 'requested' });

    page.once('dialog', dialog => void dialog.accept());
    await yesRow.getByRole('button', { name: `Keur ${yes} goed` }).click();
    await expect(page.getByRole('status').filter({ hasText: `${yes} is goedgekeurd` })).toBeVisible();
    await expect(yesRow).toHaveCount(0);
    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: `Wijs ${no} af` }).click();
    await expect(page.getByRole('status').filter({ hasText: `De aanvraag van ${no} is afgewezen.` })).toBeVisible();
    await expect(page.getByText('Geen openstaande aanvragen.')).toBeVisible();
    const state = (name: string) => accountsOf(admin).then(list => list.find(account => account.name === name)?.state);
    expect(await state(yes)).toBe('pending');
    expect(await state(no)).toBe('declined');

    await page.getByRole('tab', { name: 'Quizmasters' }).click();
    const noRow = page.getByRole('listitem').filter({ hasText: no });
    await expect(noRow).toContainText('Afgewezen');
    const activeRow = page.getByRole('listitem').filter({ hasText: yes });
    await expect(activeRow).toContainText('Goedgekeurd, kiest wachtwoord');
    await expect(activeRow).toContainText('Quizmaster van Breda');
    page.once('dialog', dialog => void dialog.accept());
    await noRow.getByRole('button', { name: 'Account en gegevens verwijderen' }).click();
    await expect(noRow).toHaveCount(0);

    await page.getByRole('tab', { name: 'Activiteit' }).click();
    await expect(page.getByText('Aanvraag goedgekeurd').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Weergave' }).click();
    await expect(page.getByText('Huisstijl aanpassen', { exact: true })).toBeVisible();

    await page.getByRole('tab', { name: 'Aanvragen' }).click();
    await page.getByRole('button', { name: 'Aanvragen sluiten' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Aanvragen zijn gesloten.' }).first()).toBeVisible();
    await page.goto('/?host=dashboard');
    await page.context().clearCookies();
    await page.reload();
    await expect(page.getByText('Ik wil een avond organiseren')).toHaveCount(0);
  } finally {
    await admin.put('/api/host/access', { headers: csrf, data: { requestsOpen: true } });
    for (const name of [yes, no]) await remove(admin, name).catch(() => undefined);
    await applicant.dispose();
    await admin.dispose();
  }
});

for (const [language, labels] of [
  ['nl', { request: 'Ik wil een avond organiseren', display: 'Weergavenaam', username: 'Gewenste gebruikersnaam',
    choose: 'Kies een wachtwoord', reason: 'Waarom wil je quizzen organiseren? (optioneel)', send: 'Aanvraag versturen',
    loginName: 'Gebruikersnaam', password: 'Wachtwoord', login: 'Aanmelden', newPassword: 'Nieuw wachtwoord', repeatPassword: 'Herhaal wachtwoord',
    setPassword: 'Wachtwoord instellen', passwordSet: 'Je wachtwoord is ingesteld', toSignIn: 'Naar aanmelden',
    noSpaces: 'Spaties zijn niet toegestaan', profile: 'Mijn profiel', save: 'Weergavenaam opslaan', saved: 'Weergavenaam opgeslagen.' }],
  ['en', { request: 'I want to host a quiz night', display: 'Display name', username: 'Preferred username',
    choose: 'Choose a password', reason: 'Why do you want to host quizzes? (optional)', send: 'Send request',
    loginName: 'Username', password: 'Password', login: 'Sign in', newPassword: 'New password', repeatPassword: 'Confirm password',
    setPassword: 'Set password', passwordSet: 'Your password is set', toSignIn: 'Go to sign in',
    noSpaces: 'Spaces are not allowed', profile: 'My profile', save: 'Save display name', saved: 'Display name saved.' }],
  ['es', { request: 'Quiero organizar una noche de concursos', display: 'Nombre para mostrar', username: 'Nombre de usuario deseado',
    choose: 'Elige una contraseña', reason: '¿Por qué quieres organizar concursos? (opcional)', send: 'Enviar solicitud',
    loginName: 'Nombre de usuario', password: 'Contraseña', login: 'Iniciar sesión', newPassword: 'Nueva contraseña', repeatPassword: 'Confirmar contraseña',
    setPassword: 'Establecer contraseña', passwordSet: 'Tu contraseña está establecida', toSignIn: 'Ir a iniciar sesión',
    noSpaces: 'No se permiten espacios', profile: 'Mi perfil', save: 'Guardar nombre para mostrar', saved: 'Nombre para mostrar guardado.' }],
] as const) {
test(`visitors request and edit a spaced display name with a separate username (${language})`, async ({ page, playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const name = unique('visitor');
  const displayName = 'José van Breda';
  try {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?host=dashboard');
    await page.getByText(labels.request, { exact: true }).click();
    expect(await page.locator('.hp-field input').evaluate(input => {
      const box = input.getBoundingClientRect();
      return box.right <= 0 || box.width <= 1;
    })).toBe(true);
    await page.getByLabel(labels.display, { exact: true }).fill(displayName);
    const username = page.getByLabel(labels.username, { exact: true });
    await expect(username).toHaveAccessibleDescription(new RegExp(labels.noSpaces));
    await username.fill('José van Breda');
    await page.getByLabel(labels.reason, { exact: true }).fill(message);
    await page.getByLabel(language === 'nl' ? 'E-mailadres' : language === 'en' ? 'Email address' : 'Correo electrónico', { exact: true })
      .fill(`${name}@example.test`);
    await expect(page.getByLabel(labels.choose, { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: labels.send }).click();
    expect(await username.evaluate(input => (input as HTMLInputElement).validity.patternMismatch)).toBe(true);
    expect((await accountsOf(admin)).some(account => account.displayName === displayName)).toBe(false);

    await username.fill(name);
    const signupResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/host/account/request');
    await page.getByRole('button', { name: labels.send }).click();
    await confirmSignup(page.request, await signupResponse);
    await expect(page.getByRole('status')).toBeVisible();
    expect((await accountsOf(admin)).find(account => account.name === name)).toMatchObject({ state: 'requested', message, displayName });

    // Approval does not activate the account: the applicant chooses a password through the mailed link.
    const approval = await approveRequest(admin, name);
    await page.goto(`/?account=setup#${approval.devToken}`);
    await page.getByLabel(labels.newPassword, { exact: true }).fill(password);
    await page.getByLabel(labels.repeatPassword, { exact: true }).fill(password);
    await page.getByRole('button', { name: labels.setPassword }).click();
    await expect(page.getByRole('status')).toContainText(labels.passwordSet);
    expect(new URL(page.url()).hash).toBe('');
    await page.getByRole('link', { name: labels.toSignIn }).click();

    const loginName = page.getByLabel(labels.loginName, { exact: true });
    await expect(loginName).toHaveAccessibleDescription(new RegExp(labels.noSpaces));
    await loginName.fill(name);
    await page.getByLabel(labels.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: labels.login, exact: true }).click();
    await expect(page.getByText(displayName, { exact: true })).toBeVisible();
    await page.getByText(labels.profile, { exact: true }).click();
    const profile = page.locator('#host-profile');
    await expect(profile.getByLabel(labels.loginName, { exact: true })).toHaveAttribute('readonly', '');
    await profile.getByLabel(labels.display, { exact: true }).fill('Quizmaster José');
    await profile.getByRole('button', { name: labels.save }).click();
    await expect(page.getByRole('status').filter({ hasText: labels.saved })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Quizmaster José', { exact: true })).toBeVisible();
    expect((await accountsOf(admin)).find(account => account.name === name)).toMatchObject({ displayName: 'Quizmaster José' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await remove(admin, name).catch(() => undefined);
    await admin.dispose();
  }
});
}

test('usernames reject whitespace and display names are validated independently', async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const applicant = await playwright.request.newContext({ baseURL });
  const first = unique('names'), second = unique('names');
  try {
    for (const name of ['name with spaces', ' name', 'name ', 'name\ttab', 'name\u00a0space']) {
      const requested = await askAccess(applicant, name, { displayName: 'Valid Name' });
      expect(requested.status(), name).toBe(400);
      expect(await requested.json()).toMatchObject({ title: expect.stringContaining('Spaties zijn niet toegestaan') });
      expect((await admin.post('/api/host/accounts', { headers: csrf, data: { name, displayName: 'Valid Name' } })).status()).toBe(400);
    }
    for (const displayName of ['', '   ', 'x'.repeat(61), 'Name\nBreak']) {
      expect((await askAccess(applicant, first, { displayName })).status(), JSON.stringify(displayName)).toBe(400);
      expect((await admin.post('/api/host/accounts', { headers: csrf, data: { name: first, displayName } })).status()).toBe(400);
    }
    for (const name of [first, second]) {
      expect((await askAccess(applicant, name.toUpperCase(), { displayName: '  José van Breda  ' })).status()).toBe(200);
      expect((await accountsOf(admin)).find(account => account.name === name)).toMatchObject({ displayName: 'José van Breda' });
    }
    expect((await askAccess(applicant, first, { displayName: 'A different display name' })).status()).toBe(409);
  } finally {
    for (const name of [first, second]) await remove(admin, name);
    await applicant.dispose();
    await admin.dispose();
  }
});

test('invited and existing accounts retain ownership when their display name changes', async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const host = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  const anonymous = await playwright.request.newContext({ baseURL });
  const name = unique('profile'), otherName = unique('profile');
  try {
    const invite = await (await admin.post('/api/host/accounts', { headers: csrf, data: { name } })).json() as HostInvite;
    expect(invite).toMatchObject({ name, displayName: name });
    for (const displayName of ['  ', 'x'.repeat(61)]) {
      expect((await host.post('/api/host/account/redeem', { headers: csrf, data: { code: invite.code, password, displayName } })).status()).toBe(400);
    }
    expect((await host.post('/api/host/account/redeem', { headers: csrf, data: { code: invite.code, password } })).status()).toBe(204);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name: name.toUpperCase(), password } })).status()).toBe(204);
    expect(await (await host.get('/api/host/auth')).json()).toMatchObject({ profile: { username: name, displayName: name } });

    const otherInvite = await (await admin.post('/api/host/accounts', { headers: csrf,
      data: { name: otherName, displayName: 'Other Quizmaster' } })).json() as HostInvite;
    expect((await other.post('/api/host/account/redeem', { headers: csrf,
      data: { code: otherInvite.code, password, displayName: 'José van Breda' } })).status()).toBe(204);
    expect((await other.post('/api/host/account/login', { headers: csrf, data: { name: otherName, password } })).status()).toBe(204);

    const quiz = await (await host.post('/api/host/quizzes', { headers: csrf, data: { title: 'Profile-owned quiz',
      theme: 'party', draft: true, rounds: [{ name: 'Round', description: '', multiplier: 1,
        questions: [{ text: 'Question?', seconds: 30, answers: [], excludedNames: [] }] }] } })).json() as SavedQuiz;
    expect((await anonymous.put('/api/host/account/profile', { headers: csrf, data: { displayName: 'Anonymous' } })).status()).toBe(401);
    expect((await host.put('/api/host/account/profile', { data: { displayName: 'No header' } })).status()).toBe(403);
    expect((await admin.put('/api/host/account/profile', { headers: csrf, data: { displayName: 'Admin' } })).status()).toBe(403);
    for (const displayName of [null, '', ' ', 'x'.repeat(61), 'Name\nBreak']) {
      expect((await host.put('/api/host/account/profile', { headers: csrf, data: { displayName } })).status()).toBe(400);
    }
    expect((await host.put('/api/host/account/profile', { headers: csrf,
      data: { displayName: 'Quizmaster José', username: otherName, name: otherName } })).status()).toBe(200);
    const auth = await (await host.get('/api/host/auth')).json() as HostAuth;
    expect(auth).toMatchObject({ authenticated: true, profile: { username: name, displayName: 'Quizmaster José' } });
    expect(await (await other.get('/api/host/auth')).json()).toMatchObject({ profile: { username: otherName, displayName: 'José van Breda' } });
    expect((await (await host.get('/api/host/quizzes')).json() as SavedQuiz[]).map(item => item.id)).toContain(quiz.id);
    expect((await (await other.get('/api/host/quizzes')).json() as SavedQuiz[]).map(item => item.id)).not.toContain(quiz.id);
    const reset = await (await admin.post(`/api/host/accounts/${name}/reset`, { headers: csrf })).json() as HostInvite;
    expect(reset).toMatchObject({ name, displayName: 'Quizmaster José' });
    expect((await host.post('/api/host/account/redeem', { headers: csrf, data: { code: reset.code, password } })).status()).toBe(204);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
    expect(await (await host.get('/api/host/auth')).json()).toMatchObject({ profile: { username: name, displayName: 'Quizmaster José' } });
  } finally {
    for (const username of [name, otherName]) await remove(admin, username);
    for (const client of [admin, host, other, anonymous]) await client.dispose();
  }
});
