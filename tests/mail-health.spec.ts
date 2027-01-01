import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MailHealth } from '../client/src/api';
import { administrator, askAccess, csrf, removeAccount, unique, type Session } from './builder-helpers';
import { approveRequest } from './support/account-signup';

const endpoint = '/api/host/admin/mail-health';
let adminSession: Session;

test.beforeAll(async ({ playwright, baseURL }) => { adminSession = await administrator(playwright, baseURL); });

const health = (over: Partial<MailHealth> = {}): MailHealth => ({
  generatedUtc: '2030-01-15T12:00:00Z', state: 'ok', reasons: [], configured: true,
  counts: { pending: 0, retrying: 0, sending: 0, sent: 12, failed: 0 }, oldestPendingSeconds: null,
  lastSentUtc: '2030-01-15T11:30:00Z', lastFailedUtc: null, lastFailureReason: null, usedThisHour: 2, hourlyCap: 6, transport: 'acs', ...over,
});

async function openOverview(page: Page, answer: MailHealth, language?: 'en' | 'es') {
  await page.context().addCookies(adminSession.cookies);
  if (language) await page.addInitScript(code => localStorage.setItem('friendsquiz:language', code), language);
  await page.route(`**${endpoint}`, route => route.fulfill({ json: answer }));
  await page.goto('/?host=admin&tab=overview');
  const card = page.locator('section[aria-labelledby="mail-health-title"]');
  await expect(card).toBeVisible();
  return card;
}

const kpi = (card: Locator, label: string) => card.locator('.admin-kpi').filter({ has: card.page().locator('dt').getByText(label, { exact: true }) });

test('an all-clear mail queue is shown as in order with the last send', async ({ page }) => {
  const card = await openOverview(page, health());
  await expect(card).toHaveAttribute('data-mail-health', 'ok');
  await expect(card.getByRole('heading', { name: 'Mailstatus' })).toBeVisible();
  await expect(card.locator('.admin-badge')).toHaveText('✓In orde');
  await expect(card.locator('.admin-mail-notes')).toHaveCount(0);
  await expect(kpi(card, 'In de wachtrij').locator('dd').first()).toHaveText('0');
  await expect(kpi(card, 'Aangenomen').locator('dd').first()).toHaveText('12');
  await expect(kpi(card, 'Mislukt').locator('dd').first()).toHaveText('0');
  await expect(kpi(card, 'Oudste wachtende mail')).toContainText('er wacht niets');
  await expect(kpi(card, 'Uurlimiet').locator('dd').first()).toHaveText('2 / 6');
  await expect(card.getByText(/Laatst verzonden:.*2030/)).toBeVisible();
  await expect(card.getByText('Laatste fout: geen vastgelegd')).toBeVisible();
  await expect(card.getByText(/Aangenomen is nog niet bezorgd/)).toBeVisible();
});

test('late and retried mail asks for attention and names the last failure without any address (English)', async ({ page }) => {
  const card = await openOverview(page, health({
    state: 'attention', reasons: ['delayed', 'retrying', 'recent-failure'],
    counts: { pending: 3, retrying: 1, sending: 1, sent: 12, failed: 0 }, oldestPendingSeconds: 14 * 60,
    lastFailedUtc: '2030-01-15T11:50:00Z', lastFailureReason: 'throttled',
  }), 'en');
  await expect(card).toHaveAttribute('data-mail-health', 'attention');
  await expect(card.getByRole('heading', { name: 'Mail health' })).toBeVisible();
  await expect(card.locator('.admin-badge')).toHaveText('▲Attention');
  await expect(card.locator('.admin-mail-notes li')).toHaveCount(3);
  await expect(card.locator('.admin-mail-notes li[data-health=problem]')).toHaveCount(0);
  await expect(kpi(card, 'Waiting')).toContainText('1 retrying');
  await expect(kpi(card, 'Oldest waiting email').locator('dd').first()).toHaveText('14 min');
  await expect(card.getByText(/Last failure:.*2030.*Azure is limiting the number of emails/)).toBeVisible();
  expect(await card.textContent()).not.toContain('@');
});

test('failed mail and a missing mail setup are problems (Spanish)', async ({ page }) => {
  const card = await openOverview(page, health({
    state: 'problem', reasons: ['not-configured', 'failed'], configured: false,
    counts: { pending: 2, retrying: 0, sending: 0, sent: 0, failed: 1 }, oldestPendingSeconds: 45 * 60, lastSentUtc: null,
    lastFailedUtc: '2030-01-15T11:00:00Z', lastFailureReason: 'not-configured', usedThisHour: 6, hourlyCap: 6,
  }), 'es');
  await expect(card).toHaveAttribute('data-mail-health', 'problem');
  await expect(card.getByRole('heading', { name: 'Estado del correo' })).toBeVisible();
  await expect(card.locator('.admin-badge')).toHaveText('✕Problema');
  await expect(card.locator('.admin-mail-notes li[data-health=problem]')).toHaveCount(2);
  await expect(card.getByText(/no está configurado/)).toBeVisible();
  await expect(kpi(card, 'Fallidos')).toContainText('Revisar');
  await expect(kpi(card, 'Correo en espera más antiguo').locator('dd').first()).toHaveText('45 min');
  await expect(card.getByText('Último envío: aún sin registrar')).toBeVisible();
  await expect(card.getByText(/Último fallo:.*correo no configurado/)).toBeVisible();
});

test('refresh reads the summary again and an unavailable summary shows an alert instead of a stale card', async ({ page }) => {
  let phase: 'ok' | 'attention' | 'down' = 'ok';
  await page.context().addCookies(adminSession.cookies);
  await page.route(`**${endpoint}`, route => phase === 'ok' ? route.fulfill({ json: health() })
    : phase === 'attention' ? route.fulfill({ json: health({ state: 'attention', reasons: ['retrying'], counts: { pending: 1, retrying: 1, sending: 0, sent: 12, failed: 0 } }) })
      : route.fulfill({ status: 500, body: 'down' }));
  await page.goto('/?host=admin&tab=overview');
  const card = page.locator('section[aria-labelledby="mail-health-title"]');
  await expect(card).toHaveAttribute('data-mail-health', 'ok');
  phase = 'attention';
  await card.getByRole('button', { name: 'Opnieuw controleren' }).click();
  await expect(card).toHaveAttribute('data-mail-health', 'attention');
  await expect(card.locator('.admin-badge')).toHaveText('▲Let op');
  phase = 'down';
  await card.getByRole('button', { name: 'Opnieuw controleren' }).click();
  await expect(card.getByRole('alert')).toContainText('(500)');
  await expect(card.locator('.admin-badge')).toHaveCount(0);
});

test('the real summary is administrator-only, carries no addresses and counts a queued account mail', async ({ playwright, baseURL, page }) => {
  const visitor = await playwright.request.newContext({ baseURL });
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const name = unique('mailh');
  try {
    expect((await visitor.get(endpoint)).status()).toBe(403);

    const before = await admin.get(endpoint);
    expect(before.status()).toBe(200);
    const start = await before.json() as MailHealth;
    expect(Object.keys(start).sort()).toEqual(['configured', 'counts', 'generatedUtc', 'hourlyCap', 'lastFailedUtc', 'lastFailureReason',
      'lastSentUtc', 'oldestPendingSeconds', 'reasons', 'state', 'transport', 'usedThisHour']);
    expect(start.transport).toBe('acs');
    expect(start.hourlyCap).toBeGreaterThan(0);
    // The end-to-end server runs without an email sender.
    expect(start).toMatchObject({ configured: false, state: 'problem' });
    expect(start.reasons).toContain('not-configured');

    expect((await askAccess(visitor, name)).status()).toBe(200);
    // Approval queues the mail with the password link; with no sender it stays waiting.
    await approveRequest(admin, name);
    const after = await (await admin.get(endpoint)).text();
    expect((JSON.parse(after) as MailHealth).counts.pending).toBe(start.counts.pending + 1);
    expect(after).not.toMatch(/@|example\.test/);
    expect(after).not.toContain(name);

    await page.context().addCookies(adminSession.cookies);
    await page.goto('/?host=admin&tab=overview');
    const card = page.locator('section[aria-labelledby="mail-health-title"]');
    await expect(card).toHaveAttribute('data-mail-health', 'problem');
    await expect(card.getByText(/E-mail is niet ingesteld/)).toBeVisible();
  } finally {
    await removeAccount(admin, name);
    await visitor.dispose();
    await admin.dispose();
  }
});

test('the anonymous uptime check answers with a status and nothing else', async ({ request }) => {
  const response = await request.get('/health/mail');
  // Mail that earlier tests queued on this server without a sender only turns stale after half an hour; the rules are in the engine checks.
  expect([200, 503]).toContain(response.status());
  expect(await response.text()).toBe('');
  expect(response.headers()['cache-control']).toBe('no-store');
});

test('the summary is read-only', async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  try {
    for (const method of ['post', 'put', 'delete'] as const) {
      const response = await admin[method](endpoint, { headers: csrf });
      expect([404, 405], method).toContain(response.status());
    }
  } finally { await admin.dispose(); }
});
