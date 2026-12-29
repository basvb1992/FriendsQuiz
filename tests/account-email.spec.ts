import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { AccountRequestAnswer, HostAccount } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const password = 'a sufficiently long test password';
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
let admin: APIRequestContext;
let names: string[];

test.beforeEach(async ({ playwright, baseURL }) => {
  names = [];
  admin = await playwright.request.newContext({ baseURL });
  expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
});

test.afterEach(async () => {
  for (const name of names) {
    const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
    const account = accounts.find(item => item.name === name);
    if (account?.state === 'requested') await admin.post(`/api/host/accounts/${name}/decline`, { headers: csrf });
    if (account?.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
    await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
  }
  await admin.dispose();
});

function applicant() {
  const name = `email-${Math.random().toString(36).slice(2, 8)}`;
  names.push(name);
  return { name, password, email: `${name}@example.test`, language: 'en', message: 'I want to host quizzes for my friends.' };
}

async function listed(name: string) {
  return (await (await admin.get('/api/host/accounts')).json() as HostAccount[]).find(account => account.name === name)!;
}

test('email verification is required before approval and approval queues an account notification', async ({ request }) => {
  const data = applicant();
  const response = await request.post('/api/host/account/request', { headers: csrf, data });
  expect(response.status()).toBe(200);
  const answer = await response.json() as AccountRequestAnswer;
  expect(answer.confirmation).toBe('unavailable');
  expect(answer.devToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(await listed(data.name)).toMatchObject({ state: 'requested', email: data.email, emailConfirmedUtc: null, mailStatus: 'queued' });
  const tooEarly = await admin.post(`/api/host/accounts/${data.name}/approve`, { headers: csrf });
  expect(tooEarly.status()).toBe(409);
  expect(await tooEarly.json()).toMatchObject({ title: 'Het e-mailadres moet eerst bevestigd worden.' });
  const login = await request.post('/api/host/account/login', { headers: csrf, data });
  expect(login.status()).toBe(403);
  expect(await login.json()).toMatchObject({ title: 'Bevestig eerst je e-mailadres via de link in je e-mail.' });
  expect((await request.post('/api/host/account/confirm', { data: { token: answer.devToken } })).status()).toBe(403);
  for (const token of ['', 'invalid', `${answer.devToken!.slice(0, 42)}${answer.devToken!.endsWith('x') ? 'y' : 'x'}`]) {
    const invalid = await request.post('/api/host/account/confirm', { headers: csrf, data: { token } });
    expect(await invalid.json()).toEqual({ outcome: 'unavailable' });
  }
  const confirm = await request.post('/api/host/account/confirm', { headers: csrf, data: { token: answer.devToken } });
  expect(await confirm.json()).toEqual({ outcome: 'confirmed' });
  expect((await request.post(`/api/host/accounts/${data.name}/approve`, { headers: csrf })).status()).toBe(403);
  expect((await request.post('/api/host/account/login', { headers: csrf, data })).status()).toBe(403);
  expect((await admin.post(`/api/host/accounts/${data.name}/approve`, { headers: csrf })).status()).toBe(204);
  expect(await listed(data.name)).toMatchObject({ state: 'active', email: data.email, emailConfirmedUtc: expect.any(String), mailStatus: 'queued' });
  const again = await request.post('/api/host/account/confirm', { headers: csrf, data: { token: answer.devToken } });
  expect(await again.json()).toEqual({ outcome: 'already' });
  expect((await admin.post(`/api/host/accounts/${data.name}/approve`, { headers: csrf })).status()).toBe(409);
  expect((await request.post('/api/host/account/login', { headers: csrf, data })).status()).toBe(204);
  const text = await (await admin.get('/api/host/accounts')).text();
  expect(text).not.toContain(answer.devToken!);
  expect(text).not.toContain(password);
  expect(text).not.toContain('VerificationHash');
});

test('requires a valid email and rate-limits resends without letting others send to a different address', async ({ request }) => {
  const data = applicant();
  for (const email of [undefined, '', 'bad', 'a@example.test,b@example.test', 'Name <a@example.test>', 'a@example.test\r\nBcc:b@example.test']) {
    expect((await request.post('/api/host/account/request', { headers: csrf, data: { ...data, email } })).status()).toBe(400);
  }
  expect((await request.post('/api/host/account/request', { headers: csrf, data: { ...data, language: 'de' } })).status()).toBe(400);
  expect((await request.post('/api/host/account/request', { headers: csrf, data })).status()).toBe(200);
  expect((await request.post('/api/host/account/resend', { data })).status()).toBe(403);
  expect((await request.post('/api/host/account/resend', { headers: csrf, data: { ...data, password: 'wrong' } })).status()).toBe(401);
  expect((await request.post('/api/host/account/resend', { headers: csrf, data: { ...data, email: 'other@example.test' } })).status()).toBe(429);
  expect(await listed(data.name)).toMatchObject({ email: data.email, emailConfirmedUtc: null });
  expect((await request.post(`/api/host/accounts/${data.name}/retry-email`, { headers: csrf })).status()).toBe(403);
});

test('a declined request cannot be confirmed or emailed afterwards', async ({ request }) => {
  const data = applicant();
  const response = await request.post('/api/host/account/request', { headers: csrf, data });
  const answer = await response.json() as AccountRequestAnswer;
  expect((await admin.post(`/api/host/accounts/${data.name}/decline`, { headers: csrf })).status()).toBe(204);
  expect(await listed(data.name)).toMatchObject({ state: 'declined', email: null, mailStatus: null });
  const confirm = await request.post('/api/host/account/confirm', { headers: csrf, data: { token: answer.devToken } });
  expect(await confirm.json()).toEqual({ outcome: 'unavailable' });
  expect((await request.post('/api/host/account/resend', { headers: csrf, data })).status()).toBe(409);
});

for (const [language, title, button, done] of [
  ['nl', 'Bevestig je e-mailadres', 'Bevestig mijn e-mailadres', 'Je e-mailadres is bevestigd.'],
  ['en', 'Confirm your email address', 'Confirm my email address', 'Your email address is confirmed.'],
  ['es', 'Confirma tu correo', 'Confirmar mi correo', 'Tu correo está confirmado.'],
] as const) {
  test(`opening an email link changes nothing until an explicit confirmation (${language})`, async ({ page, request }) => {
    const data = applicant();
    const answer = await (await request.post('/api/host/account/request', { headers: csrf, data: { ...data, language } })).json() as AccountRequestAnswer;
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`/?account=confirm#${answer.devToken}`);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    expect((await listed(data.name)).emailConfirmedUtc).toBeNull();
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.getByRole('status')).toContainText(done);
    expect((await listed(data.name)).emailConfirmedUtc).toBeTruthy();
    expect(new URL(page.url()).hash).toBe('');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the admin cannot approve an unverified address and the homepage requires email', async ({ page, request }) => {
  const data = applicant();
  const answer = await (await request.post('/api/host/account/request', { headers: csrf, data })).json() as AccountRequestAnswer;
  await page.context().addCookies((await admin.storageState()).cookies);
  await page.goto('/?host=admin&tab=requests');
  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: data.name, exact: true }) });
  await expect(row).toContainText('Wacht op e-mailbevestiging');
  await expect(row.getByRole('button', { name: `Keur ${data.name} goed` })).toBeDisabled();
  await request.post('/api/host/account/confirm', { headers: csrf, data: { token: answer.devToken } });
  await page.reload();
  await expect(row).toContainText('E-mailadres bevestigd');
  await expect(row.getByRole('button', { name: `Keur ${data.name} goed` })).toBeEnabled();
  await page.goto('/');
  await expect(page.locator('#promo-contact')).toHaveAttribute('type', 'email');
  await expect(page.locator('#promo-contact')).toHaveAttribute('required', '');
});

test('quizmaster sign-up explains beta and manual approval on both entry points', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
  await page.goto('/');
  await expect(page.locator('.promo-request-intro')).toContainText('Roundmates is in bèta.');
  await expect(page.locator('.promo-request-intro')).toContainText('We keuren quizmasteraanvragen handmatig goed.');
  await page.goto('/?host=dashboard&request=1');
  await expect(page.locator('details[open] > p.muted')).toContainText('Roundmates is in bèta.');
  await expect(page.locator('details[open] > p.muted')).toContainText('We keuren quizmasteraanvragen handmatig goed.');
});

test('account mail storage handles expiry, leases, retries, stale jobs and existing accounts', () => {
  test.setTimeout(120_000);
  const offset = Number(process.env.FRIENDSQUIZ_E2E_PORT_OFFSET ?? 0);
  const output = execFileSync('dotnet', ['run', '--project', join('tests', 'accounts'), '--',
    `http://127.0.0.1:${10102 + offset}/quiztest`], { encoding: 'utf8', timeout: 100_000 });
  expect(output).toContain('Account email checks passed');
});
