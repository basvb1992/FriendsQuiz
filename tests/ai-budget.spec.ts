import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { AssistantBudget, AssistantMonitor, AssistantQuota, HostAccount } from '../client/src/api';
import { confirmSignup } from './support/account-signup';

// The monthly AI budget of Assistmate: an estimate in euro, a cap that stops the model, and a kill switch. The tests use the mock model
// and always put the cap and the kill switch back, because every spec of a shard shares one server and one ledger.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const mock = `http://127.0.0.1:${process.env.FRIENDSQUIZ_E2E_ASSISTANT_PORT}`;
const monitorUrl = '/api/host/admin/assistant';
const budgetUrl = '/api/host/admin/assistant/budget';
const askUrl = '/api/host/assistant';
const message = (content: string, language: 'nl' | 'en' | 'es' = 'nl') => ({ messages: [{ role: 'user', content }], language });

test.describe.configure({ mode: 'serial' });

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
});

test.afterAll(async () => { await admin.dispose(); });

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${mock}/__reset`)).status()).toBe(204);
});

test.afterEach(async () => {
  expect((await admin.put(budgetUrl, { headers: csrf, data: { paused: false, resetCap: true } })).status()).toBe(200);
});

const view = async () => (await (await admin.get(monitorUrl)).json() as AssistantMonitor).budget;
const quota = async () => await (await admin.get(`${askUrl}/usage`)).json() as AssistantQuota;
const calls = async (request: APIRequestContext) => (await (await request.get(`${mock}/__requests`)).json() as unknown[]).length;

async function change(data: { paused?: boolean; capCents?: number; resetCap?: boolean }) {
  const response = await admin.put(budgetUrl, { headers: csrf, data });
  expect(response.status()).toBe(200);
  return await response.json() as AssistantBudget;
}

// A cap that sits just above what was spent this month, so that the worst case of one more call no longer fits.
async function almostUsedUp() {
  const { spentCents } = await view();
  return change({ capCents: Math.ceil(spentCents) + 1 });
}

async function open(page: Page, language: 'nl' | 'en' | 'es' = 'nl', route = '/?host=admin&tab=assistant') {
  await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  await page.context().addCookies(adminSession.cookies);
  await page.goto(route);
}

const launcher = (page: Page) => page.getByRole('button', { name: /Assistmate/ });
const panel = (page: Page) => page.getByRole('dialog');

async function ask(page: Page, text: string, send: string) {
  await panel(page).getByRole('textbox').fill(text);
  await panel(page).getByRole('button', { name: send, exact: true }).click();
}

test('counts the estimated spend of a call in euro and shows it to the administrator', async ({ page }) => {
  const before = await view();
  expect((await admin.post(askUrl, { headers: csrf, data: message('Hallo budget') })).status()).toBe(200);
  const after = await view();
  expect(after).toMatchObject({ capCents: 1200, defaultCapCents: 1200, capOverridden: false, state: 'ok', paused: false,
    inputEuroPerMillion: 0.25, outputEuroPerMillion: 2 });
  expect(after.month).toMatch(/^\d{4}-\d{2}$/);
  expect(after.calls).toBe(before.calls + 1);
  expect(after.promptTokens).toBe(before.promptTokens + 120);
  expect(after.completionTokens).toBe(before.completionTokens + 40);
  expect(after.spentCents - before.spentCents).toBeCloseTo(0.011, 3);
  expect(after.days).toHaveLength(7);
  expect(after.days.at(-1)!.costCents).toBeGreaterThanOrEqual(0.011);

  await open(page);
  await expect(page.getByRole('heading', { name: 'Maandbudget van Assistmate' })).toBeVisible();
  await expect(page.getByText('Dit is een schatting, geen factuur.')).toBeVisible();
  await expect(page.getByText('Azure Cost Management').first()).toBeVisible();
  await expect(page.locator('.admin-kpi').filter({ hasText: 'Geschatte kosten' })).toContainText('€');
  await expect(page.locator('.admin-kpi').filter({ hasText: /^Maandbudget/ })).toContainText(/12,00/);
  await expect(page.locator('.admin-kpi').filter({ hasText: 'Modelaanroepen' })).toContainText(String(after.calls));
  await expect(page.locator('.admin-badge[data-budget]')).toHaveText(/Binnen budget/);
  await expect(page.getByRole('progressbar', { name: 'Verbruik van het maandbudget' })).toHaveAttribute('aria-valuenow', String(after.percent));
  await expect(page.locator('.admin-trend > li')).toHaveCount(7);
  await expect(page.locator('.admin-bars > li')).toHaveCount(14);
  const result = await new AxeBuilder({ page }).include('#admin-panel-assistant').analyze();
  expect(result.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.html).join(' | ')}`)).toEqual([]);
});

for (const [language, title, estimate, off] of [
  ['en', 'Assistmate monthly budget', 'This is an estimate, not an invoice.', 'Switch Assistmate off'],
  ['es', 'Presupuesto mensual de Assistmate', 'Esto es una estimación, no una factura.', 'Desactivar Assistmate'],
] as const) {
  test(`labels the budget in ${language}`, async ({ page }) => {
    await open(page, language);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText(estimate)).toBeVisible();
    await expect(page.getByRole('button', { name: off })).toBeVisible();
  });
}

for (const [state, percent, label] of [
  ['warn50', 55, '50% bereikt'], ['warn80', 85, '80% bereikt'], ['stopped', 100, 'Budget op: assistent gestopt'],
] as const) {
  test(`shows the ${state} state of the budget`, async ({ page }) => {
    await page.route(`**${monitorUrl}`, async route => {
      const response = await route.fetch();
      const snapshot = await response.json() as AssistantMonitor;
      await route.fulfill({ response, json: { ...snapshot, budget: { ...snapshot.budget, state, percent, spentCents: percent * 12 } } });
    });
    await open(page);
    await expect(page.locator('.admin-badge[data-budget]')).toHaveText(new RegExp(label));
    await expect(page.locator('.admin-badge[data-budget]')).toHaveAttribute('data-budget', state);
    await expect(page.getByRole('progressbar', { name: 'Verbruik van het maandbudget' })).toHaveAttribute('aria-valuenow', String(Math.min(100, percent)));
    const result = await new AxeBuilder({ page }).include('#admin-panel-assistant').analyze();
    expect(result.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.html).join(' | ')}`)).toEqual([]);
  });
}

test('the administrator lowers the monthly cap, which stops the model at once, and restores the default', async ({ page, request }) => {
  const start = await view();
  const cents = Math.ceil(start.spentCents) + 1;
  await open(page);
  await page.getByLabel('Maandbudget in euro').fill((cents / 100).toFixed(2));
  await page.getByRole('button', { name: 'Budget opslaan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Maandbudget opgeslagen.' })).toBeVisible();
  await expect(page.locator('.admin-kpi').filter({ hasText: 'Aangepast; standaard' })).toContainText('12,00');
  expect(await view()).toMatchObject({ capCents: cents, capOverridden: true, defaultCapCents: 1200 });

  const allowance = await quota();
  const refused = await admin.post(askUrl, { headers: csrf, data: message('Past dit nog?') });
  expect(refused.status()).toBe(503);
  const problem = await refused.json() as { code: string; title: string };
  expect(problem.code).toBe('budget');
  expect(problem.title).toContain('maandbudget');
  expect(await calls(request)).toBe(0);
  expect((await quota()).used).toBe(allowance.used);
  const english = await (await admin.post(askUrl, { headers: csrf, data: message('Does this still fit?', 'en') })).json() as { title: string };
  expect(english.title).toContain('monthly budget');
  const after = await view();
  expect(after).toMatchObject({ refusals: start.refusals + 2, calls: start.calls });
  expect(after.spentCents).toBe(start.spentCents);

  await page.getByRole('button', { name: 'Vernieuwen' }).click();
  await expect(page.locator('.admin-kpi').filter({ hasText: 'Modelaanroepen' })).toContainText(`${after.refusals} geweigerd`);
  await page.getByRole('button', { name: 'Standaard herstellen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Standaardbudget hersteld.' })).toBeVisible();
  expect(await view()).toMatchObject({ capCents: 1200, capOverridden: false });
  expect((await admin.post(askUrl, { headers: csrf, data: message('Nu wel') })).status()).toBe(200);
  expect(await calls(request)).toBe(1);
});

test('refuses a monthly budget that is not between one cent and 100 euro', async ({ page }) => {
  await open(page);
  const input = page.getByLabel('Maandbudget in euro');
  await input.fill('250');
  await page.getByRole('button', { name: 'Budget opslaan' }).click();
  expect(await view()).toMatchObject({ capCents: 1200, capOverridden: false });
  await input.fill('100');
  await page.getByRole('button', { name: 'Budget opslaan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Maandbudget opgeslagen.' })).toBeVisible();
  expect(await view()).toMatchObject({ capCents: 10_000, capOverridden: true });
});

test('the kill switch stops every model call at once, survives a reload and is switched on again without a redeploy', async ({ page, request }) => {
  await open(page);
  await expect(page.getByText('Assistmate staat aan.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Assistmate uitzetten' }).click();
  await expect(page.getByText('Assistmate is uitgezet (noodstop).', { exact: true })).toBeVisible();
  expect((await view()).paused).toBe(true);

  const allowance = await quota();
  const refused = await admin.post(askUrl, { headers: csrf, data: message('Nog iemand thuis?') });
  expect(refused.status()).toBe(503);
  expect(await refused.json()).toMatchObject({ code: 'paused', title: expect.stringContaining('staat tijdelijk uit') });
  expect(await calls(request)).toBe(0);
  expect((await quota()).used).toBe(allowance.used);

  await page.reload();
  await expect(page.getByText('Assistmate is uitgezet (noodstop).', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Assistmate weer aanzetten' }).click();
  await expect(page.getByText('Assistmate staat weer aan.', { exact: true })).toBeVisible();
  expect((await view()).paused).toBe(false);
  expect((await admin.post(askUrl, { headers: csrf, data: message('Weer wakker') })).status()).toBe(200);
  expect(await calls(request)).toBe(1);
});

for (const [language, send, budget, paused, answered] of [
  ['nl', 'Versturen', 'Het maandbudget van de assistent is op.', 'De assistent staat tijdelijk uit.', 'Je vroeg: Hallo'],
  ['en', 'Send', 'The assistant\'s monthly budget is used up.', 'The assistant is switched off for now.', 'Je vroeg: Hello'],
  ['es', 'Enviar', 'Se ha agotado el presupuesto mensual del asistente.', 'El asistente está desactivado por ahora.', 'Je vroeg: Hola'],
] as const) {
  test(`explains a used-up budget and the kill switch to the quizmaster in ${language} without calling the model`, async ({ page, request }) => {
    const text = answered.replace('Je vroeg: ', '');
    await open(page, language, '/?host=dashboard');
    await launcher(page).click();

    await almostUsedUp();
    await ask(page, text, send);
    await expect(panel(page).getByRole('alert')).toContainText(budget);

    await change({ resetCap: true, paused: true });
    await ask(page, text, send);
    await expect(panel(page).getByRole('alert')).toContainText(paused);
    expect(await calls(request)).toBe(0);

    await change({ paused: false });
    await ask(page, text, send);
    await expect(panel(page).getByRole('log')).toContainText(answered);
    expect(await calls(request)).toBe(1);
  });
}

test('only an administrator can change the budget, and only to sensible values', async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  try { expect((await anonymous.put(budgetUrl, { headers: csrf, data: { paused: true } })).status()).toBe(403); }
  finally { await anonymous.dispose(); }

  const name = `budget-${Math.random().toString(36).slice(2, 8)}`;
  const quizmaster = await playwright.request.newContext({ baseURL });
  try {
    const password = 'a sufficiently long test password';
    await confirmSignup(quizmaster, await quizmaster.post('/api/host/account/request', { headers: csrf, data: {
      name, displayName: 'Budget tester', password, email: `${name}@example.test`, message: 'Ik test het budget van de assistent.' } }));
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
    expect((await quizmaster.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
    expect((await quizmaster.put(budgetUrl, { headers: csrf, data: { paused: true } })).status()).toBe(403);
    expect((await quizmaster.get(monitorUrl)).status()).toBe(403);
  } finally {
    const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
    if (accounts.find(account => account.name === name)?.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
    await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
    await quizmaster.dispose();
  }
  expect(await view()).toMatchObject({ paused: false, capCents: 1200 });

  for (const data of [{}, { capCents: 0 }, { capCents: -3 }, { capCents: 10_001 }, { capCents: 100, resetCap: true }])
    expect((await admin.put(budgetUrl, { headers: csrf, data })).status(), JSON.stringify(data)).toBe(400);
  expect(await view()).toMatchObject({ paused: false, capCents: 1200, capOverridden: false });
});
