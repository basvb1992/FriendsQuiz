import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import type { SystemSnapshot } from '../client/src/api';
import { administrator, approvedQuizmaster, csrf, key, overflowOf, removeAccount, unique, type Session } from './builder-helpers';

const endpoint = '/api/host/admin/system';
const checkEndpoint = `${endpoint}/check`;
let adminSession: Session;

const test = base.extend<{ admin: APIRequestContext }>({
  admin: async ({ playwright, baseURL }, use) => {
    const admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    try { await use(admin); } finally { await admin.dispose(); }
  },
});

test.beforeAll(async ({ playwright, baseURL }) => { adminSession = await administrator(playwright, baseURL); });

const pause = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

async function snapshotOf(admin: APIRequestContext) {
  const response = await admin.get(endpoint);
  expect(response.status()).toBe(200);
  return await response.json() as SystemSnapshot;
}

// A new probe is refused for a few seconds after the previous one, whoever ran it.
async function freshCheck(admin: APIRequestContext) {
  let response = await admin.post(checkEndpoint, { headers: csrf });
  if (response.status() === 429) {
    await pause(5300);
    response = await admin.post(checkEndpoint, { headers: csrf });
  }
  return response;
}

const dependency = (snapshot: SystemSnapshot, name: string) => snapshot.dependencies.find(item => item.key === name)!;
const config = (snapshot: SystemSnapshot, name: string) => snapshot.config.find(item => item.key === name)!;

test.describe('the system snapshot', () => {
  test('shows release, configuration status, dependencies and counters without a single secret', async ({ admin }) => {
    const response = await admin.get(endpoint);
    expect(response.status()).toBe(200);
    const text = await response.text();
    const snapshot = JSON.parse(text) as SystemSnapshot;

    expect(['ok', 'warn', 'bad', 'unknown']).toContain(snapshot.overall);
    expect(snapshot.instance).toMatchObject({ environment: 'Development', platform: 'local' });
    expect(Date.parse(snapshot.instance.startedUtc)).toBeLessThanOrEqual(Date.parse(snapshot.generatedUtc));
    expect(snapshot.instance.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(snapshot.instance.release === null || /^[0-9a-f]{7,40}$/.test(snapshot.instance.release)).toBe(true);
    expect(snapshot.config.map(line => line.key)).toEqual(['mail', 'assistant', 'cast', 'canonicalHost', 'forwardedHeaders', 'storageMode']);
    expect(config(snapshot, 'mail')).toMatchObject({ status: 'warn', code: 'off' });
    expect(config(snapshot, 'assistant')).toMatchObject({ status: 'ok', code: 'on', detail: 'mock' });
    expect(config(snapshot, 'cast')).toMatchObject({ status: 'ok', code: 'on' });
    expect(config(snapshot, 'storageMode')).toMatchObject({ status: 'ok', code: 'development' });
    expect(snapshot.dependencies.map(item => item.key)).toEqual(['storage', 'mail', 'ai']);
    expect(['ok', 'warn']).toContain(dependency(snapshot, 'storage').status);
    expect(dependency(snapshot, 'storage').latencyMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.counters.requests).toBeGreaterThan(0);
    expect(snapshot.mail).not.toBeNull();
    expect(snapshot.errors.length).toBeLessThanOrEqual(20);

    for (const secret of [key, process.env.FRIENDSQUIZ_E2E_STORAGE_KEY!, 'devstoreaccount', 'AccountKey', '127.0.0.1', 'ABCD1234'])
      expect(text, `the snapshot leaks ${secret.slice(0, 6)}…`).not.toContain(secret);
    expect(text).not.toMatch(/@|:\/\//);
  });

  test('is refused to everyone but the administrator', async ({ playwright, baseURL, admin }) => {
    const name = unique('sys');
    const anonymous = await playwright.request.newContext({ baseURL });
    let member: APIRequestContext | undefined;
    try {
      member = await playwright.request.newContext({ baseURL, storageState: await approvedQuizmaster(playwright, baseURL, admin, name) });
      for (const client of [anonymous, member]) {
        const read = await client.get(endpoint);
        expect([401, 403, 404], 'GET').toContain(read.status());
        expect(await read.text()).not.toContain('"instance"');
        const probe = await client.post(checkEndpoint, { headers: csrf });
        expect([401, 403, 404], 'POST').toContain(probe.status());
        expect(await probe.text()).not.toContain('"instance"');
      }
    } finally {
      await anonymous.dispose();
      await member?.dispose();
      await removeAccount(admin, name);
    }
  });

  test('"check now" runs one bounded storage probe and cools down for a few seconds', async ({ admin }) => {
    const checked = await freshCheck(admin);
    expect(checked.status()).toBe(200);
    const probe = dependency(await checked.json() as SystemSnapshot, 'storage');
    expect(['ok', 'warn']).toContain(probe.status);
    expect(probe.checkedUtc).not.toBeNull();

    const again = await admin.post(checkEndpoint, { headers: csrf });
    expect(again.status()).toBe(429);
    expect(await again.json()).toMatchObject({ code: 'cooldown' });
    expect(dependency(await snapshotOf(admin), 'storage').checkedUtc, 'reading the page reuses the recent probe').toBe(probe.checkedUtc);
  });

  test('counts a rejected request under the rate limit group that refused it', async ({ playwright, baseURL, admin }) => {
    const visitor = await playwright.request.newContext({ baseURL });
    try {
      const before = await snapshotOf(admin);
      const room = { ...csrf, 'X-FriendsQuiz-Room': unique('counter') };
      let rejected = 0;
      for (let attempt = 0; attempt < 9; attempt++)
        if ((await visitor.post('/api/rooms/ABCDEF/reaction', { headers: room, data: { kind: 'clap' } })).status() === 429) rejected++;
      expect(rejected, 'the reaction limit is 6 per 10 seconds').toBeGreaterThanOrEqual(1);

      const after = await snapshotOf(admin);
      const group = (snapshot: SystemSnapshot) => snapshot.counters.rateGroups.find(item => item.group === 'reactions')?.count ?? 0;
      expect(group(after) - group(before)).toBeGreaterThanOrEqual(rejected);
      expect(after.counters.rateLimited - before.counters.rateLimited).toBeGreaterThanOrEqual(rejected);
      expect(after.counters.requests - before.counters.requests).toBeGreaterThanOrEqual(9);
    } finally { await visitor.dispose(); }
  });

  test('lists a failed request by type, time and route template, without the data that was sent', async ({ admin }) => {
    const name = unique('sys');
    const recipient = `leak-${unique('addr')}@example.test`;
    try {
      const created = await admin.post('/api/host/accounts', { headers: csrf, data: { name } });
      expect(created.status()).toBe(200);
      const { code } = await created.json() as { code: string };
      const before = await snapshotOf(admin);
      const refused = await admin.post('/api/host/accounts/email?secret=1', { headers: csrf, data: { code, recipient, english: false } });
      expect(refused.status(), 'mail is not configured in the test environment').toBe(503);

      const after = await snapshotOf(admin);
      expect(after.counters.serverErrors - before.counters.serverErrors).toBeGreaterThanOrEqual(1);
      const latest = after.errors[0];
      expect(latest).toMatchObject({ type: 'HttpStatus', status: 503, route: '/api/host/accounts/email' });
      expect(Date.now() - Date.parse(latest.atUtc)).toBeLessThan(60_000);
      const text = JSON.stringify(after);
      for (const leak of [recipient, 'leak-', code, 'secret=1', '?']) expect(text, `the snapshot leaks ${leak}`).not.toContain(leak);
    } finally { await removeAccount(admin, name); }
  });
});

async function openSystem(page: Page, language?: 'en' | 'es') {
  await page.context().addCookies(adminSession.cookies);
  if (language) await page.addInitScript(code => localStorage.setItem('friendsquiz:language', code), language);
  await page.goto('/?host=admin&tab=system');
  const panel = page.locator('section[aria-labelledby="admin-sys-title"]');
  await expect(panel).toBeVisible();
  return panel;
}

const stamp = '2030-01-15T12:00:00Z';
const degraded: SystemSnapshot = {
  generatedUtc: stamp, overall: 'bad',
  instance: { release: 'a'.repeat(40), releaseShort: 'aaaaaaa', deployedUtc: '2030-01-15T10:00:00Z', environment: 'Production', platform: 'app-service',
    runtime: '.NET 10.0.0', startedUtc: '2030-01-14T09:56:56Z', uptimeSeconds: 93784, instanceId: 'abcdef12' },
  config: [
    { key: 'mail', status: 'bad', code: 'off', detail: null },
    { key: 'assistant', status: 'warn', code: 'off', detail: null },
    { key: 'cast', status: 'bad', code: 'invalid', detail: null },
    { key: 'canonicalHost', status: 'warn', code: 'missing', detail: null },
    { key: 'forwardedHeaders', status: 'bad', code: 'off', detail: null },
    { key: 'storageMode', status: 'ok', code: 'managed-identity', detail: null },
    { key: 'mystery', status: 'warn', code: 'weird', detail: null },
  ],
  dependencies: [
    { key: 'storage', status: 'bad', code: 'timeout', checkedUtc: stamp, latencyMs: 3001, okUtc: '2030-01-15T11:00:00Z', errorUtc: stamp, failure: 'timeout' },
    { key: 'mail', status: 'unknown', code: 'unavailable', checkedUtc: stamp, latencyMs: null, okUtc: null, errorUtc: null, failure: null },
    { key: 'ai', status: 'bad', code: 'error', checkedUtc: null, latencyMs: null, okUtc: null, errorUtc: stamp, failure: 'busy' },
  ],
  counters: { requests: 123456, serverErrors: 20, rateLimited: 7, rateGroups: [{ group: 'hostauth', count: 4 }, { group: 'reactions', count: 3 }], connections: 12, rooms: 3, players: 9 },
  mail: null,
  errors: Array.from({ length: 20 }, (_, index) => ({
    atUtc: stamp, type: 'System.InvalidOperationException', status: 500,
    route: `/api/rooms/{code}/very/long/route/template/segment-${index}/{identifier}/and/more/segments/to/test/the/wrapping`,
  })),
};

test.describe('the System tab', () => {
  test('shows the status lights, the instance and the per-instance counters in Dutch', async ({ page }) => {
    const panel = await openSystem(page);
    await expect(page.getByRole('tab', { name: 'Systeem' })).toHaveAttribute('aria-selected', 'true');
    await expect(panel.getByRole('heading', { name: 'Systeem', level: 2 })).toBeVisible();
    await expect(panel).toHaveAttribute('data-system-overall', /^(ok|warn|bad|unknown)$/);
    await expect(panel.getByText('Alleen lezen.')).toBeVisible();

    await expect(panel.locator('[data-system-fact=environment]')).toContainText('Development');
    await expect(panel.locator('[data-system-fact=uptime] dd')).toHaveText(/\d/);
    const mail = panel.locator('[data-system-config=mail]');
    await expect(mail).toHaveAttribute('data-level', 'warn');
    await expect(mail).toContainText('Let op');
    await expect(mail).toContainText('E-mail is niet ingesteld');
    const assistant = panel.locator('[data-system-config=assistant]');
    await expect(assistant).toHaveAttribute('data-level', 'ok');
    await expect(assistant).toContainText('mock');
    await expect(panel.locator('[data-system-config=cast]')).toHaveAttribute('data-level', 'ok');
    await expect(panel.locator('[data-system-config=forwardedHeaders]')).toHaveAttribute('data-level', 'ok');
    await expect(panel.locator('[data-system-dependency=storage]')).toContainText(/\d+ ms/);
    await expect(panel.locator('[data-system-dependency=storage]')).toHaveAttribute('data-level', /^(ok|warn)$/);
    await expect(panel.locator('[data-system-dependency=ai]')).toBeVisible();
    await expect(panel.locator('[data-system-counter=requests] dd').first()).toHaveText(/\d/);
    await expect(panel.locator('[data-system-note=per-instance]')).toContainText('herstart');
    await expect(panel.locator('[data-system-note=per-instance]')).toContainText('alleen voor de server-instance');
    expect(await panel.textContent()).not.toMatch(/@|:\/\//);
  });

  for (const [language, text] of [
    ['en', { tab: 'System', check: 'Check now', counters: 'Counters since start', note: 'restart', mail: 'Email is not set up' }],
    ['es', { tab: 'Sistema', check: 'Comprobar ahora', counters: 'Contadores desde el arranque', note: 'reinicio', mail: 'El correo no está configurado' }],
  ] as const) {
    test(`speaks ${language === 'en' ? 'English' : 'Spanish'}`, async ({ page }) => {
      const panel = await openSystem(page, language);
      await expect(page.getByRole('tab', { name: text.tab })).toHaveAttribute('aria-selected', 'true');
      await expect(panel.getByRole('heading', { name: text.tab, level: 2 })).toBeVisible();
      await expect(panel.getByRole('button', { name: text.check })).toBeVisible();
      await expect(panel.getByRole('heading', { name: text.counters })).toBeVisible();
      await expect(panel.locator('[data-system-note=per-instance]')).toContainText(text.note);
      await expect(panel.locator('[data-system-config=mail]')).toContainText(text.mail);
    });
  }

  test('"check now" probes storage again and then waits a few seconds', async ({ page }) => {
    const panel = await openSystem(page);
    const storage = panel.locator('[data-system-dependency=storage]');
    await expect(storage).toHaveAttribute('data-system-checked', /^\d{4}-/);
    const before = await storage.getAttribute('data-system-checked');
    await pause(5300);
    const button = panel.locator('[data-system-check]');
    await expect(button).toHaveText('Nu controleren');
    await button.click();
    await expect(storage).not.toHaveAttribute('data-system-checked', before!);
    await expect(button).toBeDisabled();
    await expect(button).toBeEnabled({ timeout: 10_000 });
  });

  test('explains a refused check as a fresh result instead of an error', async ({ page }) => {
    await page.route(`**${checkEndpoint}`, route => route.fulfill({
      status: 429, contentType: 'application/problem+json', body: JSON.stringify({ title: 'Wacht even met opnieuw controleren.', status: 429, code: 'cooldown' }),
    }));
    const panel = await openSystem(page);
    await expect(panel.locator('[data-system-check]')).toBeEnabled();
    await panel.locator('[data-system-check]').click();
    await expect(panel.getByRole('status').filter({ hasText: 'zojuist gecontroleerd' })).toBeVisible();
    await expect(panel.getByRole('alert')).toHaveCount(0);
  });

  test('shows problems, unknown codes, an unreadable mail queue and the error list', async ({ page }) => {
    await page.route(`**${endpoint}`, route => route.fulfill({ json: degraded }));
    const panel = await openSystem(page);
    await expect(panel).toHaveAttribute('data-system-overall', 'bad');
    await expect(panel.locator('.admin-sys-actions .admin-sys-light')).toHaveText('✕Probleem');
    await expect(panel.locator('[data-system-fact=release] code')).toHaveText('aaaaaaa');
    await expect(panel.locator('[data-system-fact=uptime] dd')).toHaveText('1 d 2 u');
    await expect(panel.locator('[data-system-config=mail]')).toHaveAttribute('data-level', 'bad');
    await expect(panel.locator('[data-system-config=cast]')).toContainText('Het Chromecast-ID');
    await expect(panel.locator('[data-system-config=forwardedHeaders]')).toContainText('limieten werken niet goed');
    await expect(panel.locator('[data-system-config=mystery]')).toContainText('Onbekende status.');
    await expect(panel.locator('[data-system-dependency=storage]')).toContainText('niet binnen 3 seconden');
    await expect(panel.locator('[data-system-dependency=mail]')).toContainText('niet te lezen');
    await expect(panel.locator('[data-system-dependency=ai]')).toContainText('eindpunt is te druk');
    await expect(panel.locator('[data-system-counter=requests] dd').first()).toHaveText('123.456');
    await expect(panel.locator('[data-system-group=hostauth]')).toContainText('4');
    await expect(panel.locator('[data-system-group]')).toHaveCount(2);
    await expect(panel.locator('[data-system-mail=unavailable]')).toBeVisible();
    await expect(panel.locator('.admin-sys-errors li')).toHaveCount(20);
    await expect(panel.locator('.admin-sys-errors li').first()).toContainText('System.InvalidOperationException');
  });

  for (const [width, height] of [[320, 640], [390, 844], [1440, 900]]) {
    test(`fits a ${width}px window without sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.route(`**${endpoint}`, route => route.fulfill({ json: degraded }));
      const panel = await openSystem(page);
      await expect(panel.locator('.admin-sys-errors li')).toHaveCount(20);
      const clipped = await page.locator('.admin').evaluate(root => {
        const limit = window.innerWidth + 1;
        return [...root.querySelectorAll('*')]
          .filter(node => !node.closest('.admin-tabs'))
          .filter(node => { const box = node.getBoundingClientRect(); return box.width > 1 && box.height > 1 && (box.left < -1 || box.right > limit); })
          .slice(0, 8)
          .map(node => `${node.tagName}.${node.className} ${Math.round(node.getBoundingClientRect().right)}`);
      });
      expect(clipped).toEqual([]);
      await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);
    });
  }
});
