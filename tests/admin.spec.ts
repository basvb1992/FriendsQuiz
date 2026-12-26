import { expect, test, type APIRequestContext } from '@playwright/test';
import type { AdminOverview, HostAccount, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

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

const askAccess = (client: APIRequestContext, name: string, extra: object = {}) =>
  client.post('/api/host/account/request', { headers: csrf, data: { name, password, message, ...extra } });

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

test('applicants wait for approval, approved ones sign in and declined ones never do', async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const applicant = await playwright.request.newContext({ baseURL });
  const approved = unique('approved'), declined = unique('declined'), robot = unique('robot');
  try {
    expect((await applicant.post('/api/host/account/request', { data: { name: approved, password, message } })).status()).toBe(403);
    for (const data of [
      { name: 'not valid@', password, message },
      { name: unique('short'), password: 'too short', message },
      { name: unique('mute'), password, message: 'kort' },
      { name: unique('long'), password, message: 'x'.repeat(301) },
      { name: unique('call'), password, message, contact: 'x' },
    ]) expect((await applicant.post('/api/host/account/request', { headers: csrf, data })).status(), JSON.stringify(data.name)).toBe(400);

    expect((await askAccess(applicant, robot, { leaveEmpty: 'https://spam.example' })).status()).toBe(204);
    expect((await accountsOf(admin)).some(account => account.name === robot)).toBe(false);

    expect((await askAccess(applicant, approved, { contact: 'quiz@example.test' })).status()).toBe(204);
    expect((await askAccess(applicant, approved)).status()).toBe(409);
    expect((await askAccess(applicant, declined)).status()).toBe(204);
    expect((await admin.post('/api/host/accounts', { headers: csrf, data: { name: approved } })).status()).toBe(409);

    const login = (name: string, secret = password) =>
      applicant.post('/api/host/account/login', { headers: csrf, data: { name, password: secret } });
    const pending = await login(approved);
    expect(pending.status()).toBe(403);
    expect(await pending.json()).toMatchObject({ title: 'Je aanvraag wacht nog op goedkeuring van de beheerder.' });
    const wrong = await login(approved, 'not the right password');
    const unknown = await login(unique('nobody'));
    expect(wrong.status()).toBe(401);
    expect(unknown.status()).toBe(401);
    expect(await wrong.json()).toMatchObject({ status: 401, title: (await unknown.json()).title });
    expect(await (await applicant.get('/api/host/auth')).json()).toMatchObject({ authenticated: false });

    const listing = await (await admin.get('/api/host/accounts')).text();
    expect(listing).not.toContain(password);
    expect(listing.toLowerCase()).not.toContain('passwordhash');
    expect(JSON.parse(listing)).toContainEqual(expect.objectContaining({
      name: approved, state: 'requested', message, contact: 'quiz@example.test' }));
    expect(await (await admin.get('/api/host/auth')).json()).toMatchObject({ administrator: true, pendingRequests: expect.any(Number) });

    for (const route of ['approve', 'decline'])
      expect((await applicant.post(`/api/host/accounts/${approved}/${route}`, { headers: csrf })).status()).toBe(403);
    expect((await admin.post(`/api/host/accounts/${approved}/approve`)).status()).toBe(403);
    expect((await admin.post(`/api/host/accounts/${approved}/approve`, { headers: csrf })).status()).toBe(204);
    expect((await admin.post(`/api/host/accounts/${approved}/approve`, { headers: csrf })).status()).toBe(409);
    expect((await admin.post(`/api/host/accounts/${approved}/decline`, { headers: csrf })).status()).toBe(409);
    expect((await admin.post(`/api/host/accounts/${unique('ghost')}/approve`, { headers: csrf })).status()).toBe(404);
    expect((await login(approved)).status()).toBe(204);
    expect(await (await applicant.get('/api/host/auth')).json())
      .toMatchObject({ authenticated: true, administrator: false, pendingRequests: null });
    expect((await accountsOf(admin)).find(account => account.name === approved)).toMatchObject({ state: 'active' });
    expect((await accountsOf(admin)).find(account => account.name === approved)?.contact ?? null).toBeNull();

    // An approved quizmaster is a normal guest host and gets no administrator access.
    for (const path of ['/api/host/admin/overview', '/api/host/accounts', '/api/host/accounts/audit'])
      expect((await applicant.get(path)).status()).toBe(403);
    expect((await applicant.put('/api/host/access', { headers: csrf, data: { requestsOpen: false } })).status()).toBe(403);
    expect((await applicant.post(`/api/host/accounts/${declined}/approve`, { headers: csrf })).status()).toBe(403);
    expect((await applicant.get('/api/host/quizzes')).status()).toBe(200);

    expect((await admin.post(`/api/host/accounts/${declined}/decline`, { headers: csrf })).status()).toBe(204);
    const refused = await login(declined);
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({ title: 'Je aanvraag is niet goedgekeurd.' });
    expect((await admin.delete(`/api/host/accounts/${declined}`, { headers: csrf })).status()).toBe(409);
    expect((await askAccess(applicant, declined)).status()).toBe(409);

    expect((await admin.delete(`/api/host/accounts/${approved}/data`, { headers: csrf })).status()).toBe(409);
    expect((await admin.delete(`/api/host/accounts/${approved}`, { headers: csrf })).status()).toBe(204);
    expect((await login(approved)).status()).toBe(401);
    expect((await admin.delete(`/api/host/accounts/${approved}/data`, { headers: csrf })).status()).toBe(204);
    expect((await admin.delete(`/api/host/accounts/${declined}/data`, { headers: csrf })).status()).toBe(204);
    expect(await accountsOf(admin)).not.toContainEqual(expect.objectContaining({ name: declined }));

    const audit = await (await admin.get('/api/host/accounts/audit')).json() as { name: string; action: string }[];
    expect(audit.filter(entry => entry.name === approved).map(entry => entry.action))
      .toEqual(['deleted', 'revoked', 'approved', 'requested']);
    expect(audit.filter(entry => entry.name === declined).map(entry => entry.action)).toEqual(['deleted', 'declined', 'requested']);
  } finally {
    for (const name of [approved, declined, robot]) await remove(admin, name).catch(() => undefined);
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
      if (response.status() === 204) names.push(name);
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

    expect((await askAccess(host, name)).status()).toBe(204);
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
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
    expect((await askAccess(applicant, yes, { contact: 'yes@example.test' })).status()).toBe(204);
    expect((await askAccess(applicant, no, { message: 'Ik wil graag een eigen quiz maken voor het team.' })).status()).toBe(204);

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
    const yesRow = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: yes }) });
    await expect(yesRow).toContainText(message);
    await expect(yesRow).toContainText('yes@example.test');
    await expect(page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: no }) })).toContainText('Ik wil graag een eigen quiz');

    page.once('dialog', dialog => void dialog.dismiss());
    await yesRow.getByRole('button', { name: `Keur ${yes} goed` }).click();
    await expect(yesRow).toBeVisible();
    expect((await accountsOf(admin)).find(account => account.name === yes)).toMatchObject({ state: 'requested' });

    page.once('dialog', dialog => void dialog.accept());
    await yesRow.getByRole('button', { name: `Keur ${yes} goed` }).click();
    await expect(page.getByRole('status').filter({ hasText: `${yes} is nu quizmaster.` })).toBeVisible();
    await expect(yesRow).toHaveCount(0);
    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: `Wijs ${no} af` }).click();
    await expect(page.getByRole('status').filter({ hasText: `De aanvraag van ${no} is afgewezen.` })).toBeVisible();
    await expect(page.getByText('Geen openstaande aanvragen.')).toBeVisible();
    const state = (name: string) => accountsOf(admin).then(list => list.find(account => account.name === name)?.state);
    expect(await state(yes)).toBe('active');
    expect(await state(no)).toBe('declined');

    await page.getByRole('tab', { name: 'Quizmasters' }).click();
    const noRow = page.getByRole('listitem').filter({ hasText: no });
    await expect(noRow).toContainText('Afgewezen');
    await expect(page.getByRole('listitem').filter({ hasText: yes })).toContainText('Actief');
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
    await expect(page.getByText('Quizmaster worden? Vraag toegang aan')).toHaveCount(0);
  } finally {
    await admin.put('/api/host/access', { headers: csrf, data: { requestsOpen: true } });
    for (const name of [yes, no]) await remove(admin, name).catch(() => undefined);
    await applicant.dispose();
    await admin.dispose();
  }
});

test('visitors can request quizmaster access in English and the honeypot stays hidden', async ({ page, playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const name = unique('visitor');
  try {
    await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
    await page.goto('/?host=dashboard');
    await page.getByText('Want to host quizzes? Request access').click();
    expect(await page.locator('.hp-field input').evaluate(input => {
      const box = input.getBoundingClientRect();
      return box.right <= 0 || box.width <= 1;
    })).toBe(true);
    await page.getByLabel('Preferred quizmaster name').fill(name);
    await page.getByLabel('Choose a password').fill(password);
    await page.getByLabel('Repeat your password').fill(`${password} different`);
    await page.getByLabel('Why do you want to host quizzes?').fill(message);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect((await accountsOf(admin)).some(account => account.name === name)).toBe(false);

    await page.getByLabel('Repeat your password').fill(password);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByRole('status').filter({ hasText: /request/i })).toBeVisible();
    expect((await accountsOf(admin)).find(account => account.name === name)).toMatchObject({ state: 'requested', message });

    await page.getByText('Sign in with a quizmaster account').click();
    await page.getByLabel('Quizmaster name', { exact: true }).fill(name);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in to account' }).click();
    await expect(page.getByRole('alert')).toContainText('Your request is still waiting');
  } finally {
    await remove(admin, name).catch(() => undefined);
    await admin.dispose();
  }
});
