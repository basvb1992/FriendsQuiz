import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess } from '../client/src/api';
import type { InsightKpi, InsightsSnapshot } from '../client/src/insightsTypes';
import { administrator, approvedQuizmaster, csrf, overflowOf, question, quizOf, removeAccount, saveQuiz, unique, type Session } from './builder-helpers';

test.describe.configure({ mode: 'serial' });

const endpoint = '/api/host/admin/insights';
const header = 'block,metric,detail,value,previous,delta';
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const stamp = Math.random().toString(36).slice(2, 8);
const playerNames = [1, 2, 3].map(index => `Gast${stamp}${index}`);
const quizmasterName = unique('insq');
const title = `Inzicht ${stamp}`;
let adminSession: Session;
let admin: APIRequestContext;
let guests: APIRequestContext;
let quizmaster: APIRequestContext;
let quizId = '';
let before: InsightsSnapshot;
const codes: string[] = [];

const snapshotOf = async (days = 30) => {
  const response = await admin.get(`${endpoint}?days=${days}`);
  expect(response.status(), await response.text()).toBe(200);
  return await response.json() as InsightsSnapshot;
};
const kpiOf = (snapshot: InsightsSnapshot, block: 'quality' | 'quizmasters' | 'assistmate', key: string): InsightKpi =>
  snapshot[block].kpis.find(kpi => kpi.key === key)!;
const stepOf = (snapshot: InsightsSnapshot, key: string) => snapshot.funnel.steps.find(step => step.key === key)!;

async function control(code: string, hostToken: string, ...actions: string[]) {
  for (const action of actions)
    expect((await quizmaster.post(`/api/rooms/${code}/control`, { headers: roomHeaders(hostToken), data: { action } })).status(), action).toBe(204);
}

async function playEvening(finish: boolean) {
  const access: RoomAccess = await (await quizmaster.post(`/api/host/quizzes/${quizId}/play`, { headers: csrf })).json();
  codes.push(access.code);
  const tokens: string[] = [];
  for (const [index, name] of playerNames.entries()) {
    const joined = await guests.post(`/api/rooms/${access.code}/join`, { headers: csrf, data: { name, avatar: `mate-0${index + 1}` } });
    expect(joined.status(), await joined.text()).toBe(200);
    tokens.push((await joined.json()).token);
  }
  await control(access.code, access.hostToken, 'start', 'open');
  for (const token of tokens) {
    const view: Game = await (await guests.get(`/api/rooms/${access.code}`, { headers: { Authorization: `Bearer ${token}` } })).json();
    const choice = view.answers.find(option => option.id !== view.myPlayerId)!;
    expect((await guests.post(`/api/rooms/${access.code}/vote`, { headers: roomHeaders(token), data: { answerId: choice.id } })).status()).toBe(204);
  }
  await control(access.code, access.hostToken, 'close', 'reveal');
  if (finish) await control(access.code, access.hostToken, 'finish');
}

test.beforeAll(async ({ playwright, baseURL }) => {
  test.setTimeout(120_000);
  adminSession = await administrator(playwright, baseURL);
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  guests = await playwright.request.newContext({ baseURL });
  before = await snapshotOf();
  quizmaster = await playwright.request.newContext({ baseURL, storageState: await approvedQuizmaster(playwright, baseURL, admin, quizmasterName) });
  const quiz: Quiz = quizOf(title, [question('Wie komt altijd te laat?')]);
  quizId = (await saveQuiz(quizmaster, quiz)).id;
  // Three finished evenings and one that was started but not finished: enough for every group to pass the privacy threshold.
  for (const finish of [true, true, true, false]) await playEvening(finish);
});

test.afterAll(async () => {
  for (const code of codes) await quizmaster.delete(`/api/host/sessions/${code}`, { headers: csrf });
  await quizmaster.delete(`/api/host/quizzes/${quizId}`, { headers: csrf });
  await quizmaster.dispose();
  await removeAccount(admin, quizmasterName);
  await admin.dispose();
  await guests.dispose();
});

async function openInsights(page: Page, language?: 'en' | 'es') {
  await page.context().addCookies(adminSession.cookies);
  if (language) await page.addInitScript(code => localStorage.setItem('friendsquiz:language', code), language);
  await page.goto('/?host=admin&tab=insights');
  await expect(page.locator('#admin-panel-insights')).toBeVisible();
  await expect(page.locator('.insight-body')).toBeVisible({ timeout: 20_000 });
}

test('only the administrator can read the figures', async ({ playwright, baseURL }) => {
  const visitor = await playwright.request.newContext({ baseURL });
  try {
    for (const path of [endpoint, `${endpoint}?days=7`, `${endpoint}/export`, `${endpoint}/export?days=7`]) {
      expect([401, 403, 404], `a visitor reading ${path}`).toContain((await visitor.get(path)).status());
      expect([401, 403, 404], `a quizmaster reading ${path}`).toContain((await quizmaster.get(path)).status());
      expect((await admin.get(path)).status(), `the administrator reading ${path}`).toBe(200);
    }
    for (const days of ['0', '5', '31', '365', 'abc'])
      expect((await admin.get(`${endpoint}?days=${days}`)).status(), `a period of ${days} days`).toBeGreaterThanOrEqual(400);
    expect((await admin.get(`${endpoint}/export?days=5`)).status()).toBe(400);
  } finally { await visitor.dispose(); }
});

test('the figures follow the evenings that were played', async () => {
  const after = await snapshotOf();
  expect(after.period).toMatchObject({ days: 30, timeZone: 'Europe/Amsterdam' });
  expect(after.limits).toMatchObject({ minGroup: 3, truncated: false });

  const change = (key: string) => kpiOf(after, 'quality', key).value! - (kpiOf(before, 'quality', key).value ?? 0);
  expect(change('opened')).toBe(4);
  expect(change('evenings')).toBe(4);
  expect(change('finished')).toBe(3);
  expect(kpiOf(after, 'quality', 'peakConcurrent').value).toBeGreaterThanOrEqual(3);
  expect(kpiOf(after, 'quality', 'avgPlayers').value).toBeGreaterThan(0);
  expect(kpiOf(after, 'quality', 'abandoned').value).toBe(kpiOf(before, 'quality', 'abandoned').value);
  expect(kpiOf(after, 'quizmasters', 'active').value! - (kpiOf(before, 'quizmasters', 'active').value ?? 0)).toBe(1);

  for (const [key, count] of [['requested', 1], ['confirmed', 1], ['approved', 1], ['quiz', 1], ['evening', 1], ['finished', 1]] as const)
    expect(stepOf(after, key).count - stepOf(before, key).count, `funnel step ${key}`).toBe(count);

  const evenings = after.quality.daily.reduce((sum, day) => sum + day.evenings, 0);
  expect(evenings - before.quality.daily.reduce((sum, day) => sum + day.evenings, 0)).toBe(4);
  // The period runs up to now, so it touches one calendar day more than its length.
  expect(after.quality.daily.length).toBeGreaterThanOrEqual(30);
  expect(after.quality.daily.length).toBeLessThanOrEqual(31);

  // The hour an evening started in can differ by one, so only the totals are fixed: every evening is shown or counted as hidden.
  expect(after.heatMap.cells).toHaveLength(7);
  for (const row of after.heatMap.cells) expect(row).toHaveLength(24);
  const shown = after.heatMap.cells.flat().reduce<number>((sum, value) => sum + (value ?? 0), 0);
  expect(shown + after.heatMap.hidden).toBe(after.heatMap.total);
  expect(after.heatMap.total - before.heatMap.total).toBe(4);
  expect(after.heatMap.cells.flat().filter(value => value !== null && value > 0 && value < 3)).toEqual([]);

  expect(after.content.titles.find(item => item.title === title)).toEqual({ title, evenings: 4, finished: 3 });
  expect(after.content.languages.items.find(item => item.key === 'nl')?.count).toBeGreaterThanOrEqual(4);
  expect(after.content.themes.items.find(item => item.key === 'party')?.count).toBeGreaterThanOrEqual(4);
  expect(after.content.averageQuestions).toBeGreaterThan(0);

  const host = after.quizmasters.hosts.find(item => item.name === quizmasterName)!;
  expect(host).toMatchObject({ evenings: 4, finished: 3, opened: 4, quizzes: 1, newInPeriod: true });
  expect(host.daily.reduce((sum, count) => sum + count, 0)).toBe(4);
});

test('every period compares with the one before it, or says why not', async () => {
  for (const days of [7, 14, 30, 90]) {
    const snapshot = await snapshotOf(days);
    expect(snapshot.period.days).toBe(days);
    expect(snapshot.quality.daily.length).toBeGreaterThanOrEqual(days);
    expect(snapshot.quality.daily.length).toBeLessThanOrEqual(days + 1);
    const finished = kpiOf(snapshot, 'quality', 'finished');
    expect(finished.value).toBeGreaterThanOrEqual(3);
    if (days === 90) {
      expect(snapshot.limits.previousComplete).toBe(false);
      expect(finished).toMatchObject({ previous: null, delta: null, direction: 'none' });
    } else {
      expect(snapshot.limits.previousComplete).toBe(true);
      expect(finished.previous).not.toBeNull();
      expect(finished.delta).toBe(finished.value! - finished.previous!);
      expect(finished.direction).toBe(finished.delta! > 0 ? 'up' : finished.delta! < 0 ? 'down' : 'flat');
    }
    for (const kpi of [...snapshot.quality.kpis, ...snapshot.quizmasters.kpis, ...snapshot.assistmate.kpis])
      if (kpi.direction === 'none') expect(kpi.delta, kpi.key).toBeNull();
      else expect(kpi.delta, kpi.key).not.toBeNull();
  }
});

test('the response and the CSV file hold no player names, answers or addresses', async () => {
  for (const days of [7, 30, 90]) {
    const json = await (await admin.get(`${endpoint}?days=${days}`)).text();
    const csv = await (await admin.get(`${endpoint}/export?days=${days}`)).text();
    for (const [what, body] of [['response', json], ['CSV', csv]])
      for (const secret of [...playerNames, 'Wie komt altijd te laat', `${quizmasterName}@`])
        expect(body, `${what} for ${days} days must not hold ${secret}`).not.toContain(secret);
  }
});

test('the CSV export holds what the tab shows', async () => {
  const response = await admin.get(`${endpoint}/export?days=30`);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/csv');
  expect(response.headers()['content-disposition']).toMatch(/attachment; filename=roundmates-insights-30d-\d{4}-\d{2}-\d{2}\.csv/);
  const bytes = await response.body();
  expect([...bytes.subarray(0, 3)], 'a byte order mark so a spreadsheet reads UTF-8').toEqual([0xEF, 0xBB, 0xBF]);
  const lines = bytes.toString('utf8').replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
  expect(lines[0]).toBe(header);
  expect(lines.slice(1).every(line => line.split('","').length === 6), 'six quoted cells on every row').toBe(true);
  expect(lines).toContain(`"content","title","${title}","4","",""`);
  expect(lines).toContain(`"content","title_finished","${title}","3","",""`);
  expect(lines.some(line => line.startsWith('"quality","finished","count"'))).toBe(true);
  expect(lines.some(line => line.startsWith('"funnel","requested","accounts"'))).toBe(true);
  expect(lines.some(line => line.startsWith('"heatmap","evenings"'))).toBe(true);
  expect(lines.some(line => line.startsWith(`"host","${quizmasterName}","evenings","4"`))).toBe(true);
  expect(lines.some(line => line.startsWith('"assistmate","adoption"'))).toBe(true);
});

test('the tab shows every block with a table next to each chart', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInsights(page);
  const body = page.locator('.insight-body');
  await expect(body).toHaveAttribute('data-days', '30');
  for (const name of ['Van aanvraag tot terugkerende quizmaster', 'Kwaliteit van avonden', 'Wanneer wordt er gespeeld?', 'Inhoud', 'Quizmasters', 'Assistmate'])
    await expect(page.locator('#admin-panel-insights').getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Inzichten/ })).toHaveAttribute('aria-selected', 'true');

  const after = await snapshotOf();
  for (const key of ['opened', 'evenings', 'finished', 'completion', 'abandoned', 'avgPlayers', 'avgDuration', 'peakConcurrent'])
    await expect(body.locator(`[data-kpi="${key}"]`).first(), key).toBeVisible();
  const finished = kpiOf(after, 'quality', 'finished');
  await expect(body.locator('[data-kpi="finished"]').first()).toHaveAttribute('data-direction', finished.direction);
  await expect(body.locator('[data-kpi="finished"] .insight-kpi-value')).toHaveText(String(finished.value));
  await expect(body.locator('[data-kpi="finished"] .insight-delta')).toContainText(finished.direction === 'up' ? 'Hoger' : finished.direction === 'down' ? 'Lager' : 'Gelijk');

  await expect(body.locator('[data-step="requested"]')).toBeVisible();
  await expect(body.locator('[data-step="repeat"]')).toBeVisible();
  await expect(body.locator('[data-step="evening"] strong')).toHaveText(String(stepOf(after, 'evening').count));

  const heat = body.locator('[data-chart="heat"]');
  await expect(heat).toHaveAttribute('role', 'img');
  await expect(heat).toHaveAttribute('aria-label', /Heatmap van avonden per weekdag en uur/);
  expect(await heat.locator('.insight-heat-cell').count()).toBe(7 * 24);
  const heatTable = body.locator('[data-table="heat"]');
  await expect(heatTable).toBeHidden();
  await body.locator('.insight-details').filter({ has: page.locator('[data-table="heat"]') }).locator('summary').click();
  await expect(heatTable.locator('tbody tr')).toHaveCount(24);
  await expect(heatTable.locator('thead th')).toHaveCount(8);

  await body.locator('.insight-details').filter({ has: page.locator('[data-table="daily"]') }).locator('summary').click();
  await expect(body.locator('[data-table="daily"] tbody tr')).toHaveCount(after.quality.daily.length);

  const titles = body.locator('[data-table="titles"] tbody tr').filter({ hasText: title });
  await expect(titles).toHaveCount(1);
  await expect(titles.locator('td')).toHaveText(['4', '3']);

  const row = body.locator(`[data-table="hosts"] [data-host="${quizmasterName}"]`);
  await expect(row).toBeVisible();
  await expect(body.locator('[data-detail]')).toHaveCount(0);
  await row.getByRole('button', { name: /^Details/ }).click();
  const detail = body.locator(`[data-detail="${quizmasterName}"]`);
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('Alleen totalen');
  await expect(detail.getByText('Begonnen avonden').locator('xpath=following-sibling::dd')).toHaveText('4');
  for (const name of playerNames) await expect(page.locator('body')).not.toContainText(name);
  await expect(page.locator('body')).not.toContainText('Wie komt altijd te laat');
  await row.getByRole('button', { name: /^Details/ }).click();
  await expect(body.locator('[data-detail]')).toHaveCount(0);
});

test('switching the period reloads the figures and explains what cannot be compared', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInsights(page);
  const periods = page.getByRole('group', { name: 'Periode' });
  const body = page.locator('.insight-body');
  await expect(periods.getByRole('button', { name: '30 dagen' })).toHaveAttribute('aria-pressed', 'true');

  for (const days of [7, 14, 90, 30]) {
    const loaded = page.waitForResponse(response => response.url().includes(`${endpoint}?days=${days}`) && response.status() === 200);
    await periods.getByRole('button', { name: `${days} dagen` }).click();
    await loaded;
    await expect(body).toHaveAttribute('data-days', String(days));
    await expect(body).not.toHaveAttribute('data-stale', /.*/);
    await expect(periods.getByRole('button', { name: `${days} dagen` })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.insight-window')).toContainText(`Laatste ${days} dagen`);
    await expect(body.locator('[data-table="daily"]')).toHaveCount(1);
    const expected = await snapshotOf(days);
    await expect(body.locator('[data-kpi="finished"] .insight-kpi-value').first()).toHaveText(String(kpiOf(expected, 'quality', 'finished').value));
    await expect(body.locator('[data-kpi="finished"]').first()).toHaveAttribute('data-direction', days === 90 ? 'none' : /up|down|flat/);
    if (days === 90) {
      await expect(page.locator('.insight-notes')).toContainText('geen vergelijking met de periode ervoor');
      await expect(body.locator('[data-kpi="finished"] .insight-delta')).toHaveText('Geen vergelijking');
    }
  }
});

test('the CSV button downloads the file for the chosen period', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInsights(page);
  await page.getByRole('group', { name: 'Periode' }).getByRole('button', { name: '14 dagen' }).click();
  await expect(page.locator('.insight-body')).toHaveAttribute('data-days', '14');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporteer als CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^roundmates-insights-14d-\d{4}-\d{2}-\d{2}\.csv$/);
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(header);
  expect(text).toContain(`"content","title","${title}","4"`);
  expect(text).toContain('"period","days","');
  for (const name of playerNames) expect(text).not.toContain(name);
  await expect(page.locator('.insight-error')).toHaveCount(0);
});

for (const [language, heading, periodLabel] of [['en', 'Insights', '30 days'], ['es', 'Informes', '30 días']] as const)
  test(`the tab is available in ${language}`, async ({ page }) => {
    await openInsights(page, language);
    await expect(page.locator('#insight-title')).toHaveText(heading);
    await expect(page.getByRole('button', { name: periodLabel })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.insight-kpi[data-kpi="finished"]')).toBeVisible();
    await expect(page.locator('.insight-body')).not.toContainText('Hoger');
  });

for (const [width, height] of [[320, 640], [390, 844], [1440, 900]]) {
  test(`the tab fits a ${width}px window without sideways scrolling`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await openInsights(page);
    const body = page.locator('.insight-body');
    // Tables and the tab strip scroll inside their own region; everything else has to stay inside the window.
    const clipped = () => page.locator('.admin').evaluate(root => {
      const limit = window.innerWidth + 1;
      return [...root.querySelectorAll('*')]
        .filter(node => !node.closest('.insight-scroll, .admin-tabs'))
        .filter(node => {
          const box = node.getBoundingClientRect();
          return box.width > 1 && box.height > 1 && (box.left < -1 || box.right > limit);
        })
        .slice(0, 8)
        .map(node => `${node.tagName}.${node.className} ${Math.round(node.getBoundingClientRect().right)} ${node.textContent?.slice(0, 40) ?? ''}`);
    });
    const check = async (where: string) => {
      expect(await clipped(), `clipped ${where}`).toEqual([]);
      await expect.poll(() => overflowOf(page), `overflow ${where}`).toBeLessThanOrEqual(0);
    };
    await check('on first load');
    for (const summary of await body.locator('.insight-details > summary').all()) await summary.click();
    await expect(body.locator('[data-table="heat"]')).toBeVisible();
    await check('with every table open');
    await body.locator(`[data-host="${quizmasterName}"]`).getByRole('button', { name: /^Details/ }).click();
    await expect(body.locator(`[data-detail="${quizmasterName}"]`)).toBeVisible();
    await check('with the quizmaster detail open');
    for (const days of [7, 90]) {
      await page.getByRole('group', { name: 'Periode' }).getByRole('button', { name: `${days} dagen` }).click();
      await expect(body).toHaveAttribute('data-days', String(days));
      await expect(body).not.toHaveAttribute('data-stale', /.*/);
      await check(`at ${days} days`);
    }
    for (const control of [page.getByRole('button', { name: 'Exporteer als CSV' }), page.getByRole('button', { name: '7 dagen' })])
      expect((await control.boundingBox())!.height, 'a comfortable touch target').toBeGreaterThanOrEqual(36);
    // A small heat map cell is only decoration; the table next to it holds the numbers.
    const heat = await body.locator('[data-chart="heat"]').boundingBox();
    expect(heat!.x).toBeGreaterThanOrEqual(0);
    expect(heat!.x + heat!.width).toBeLessThanOrEqual(width + 1);
  });
}
