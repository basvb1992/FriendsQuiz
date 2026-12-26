import { expect, test, type APIRequestContext } from '@playwright/test';
import type { HostAccount, SavedQuiz, Session } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';
const unique = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL });
  try {
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await admin.storageState();
  } finally { await admin.dispose(); }
});

async function removeAccount(admin: APIRequestContext, name: string) {
  const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
  const listed = accounts.find(account => account.name === name);
  if (!listed) return;
  if (listed.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
  await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
}

test.describe('a brand-new quizmaster', () => {
  test.describe.configure({ mode: 'serial' });
  let admin: APIRequestContext;
  let host: APIRequestContext;
  let name: string;

  test.beforeAll(async ({ playwright, baseURL }) => {
    name = unique('library');
    admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    host = await playwright.request.newContext({ baseURL });
    const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
    expect((await host.post('/api/host/account/request', { headers: csrf, data: { name, password, message } })).status()).toBe(204);
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  });

  test.afterAll(async () => {
    await removeAccount(admin, name).catch(() => undefined);
    await host.dispose();
    await admin.dispose();
  });

  test('starts with an empty state whose button opens the templates, and friend quizzes default to open voting', async ({ page }) => {
    await page.context().addCookies((await host.storageState()).cookies);
    await page.goto('/?host=dashboard');

    await expect(page.getByRole('heading', { name: 'Nog geen avonden gespeeld.' })).toBeVisible();
    await expect(page.getByText('Je eerste staat in één klik klaar.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Spelgeschiedenis' })).toHaveCount(0);
    const useFriends = page.getByRole('button', { name: 'Gebruik Vriendenavond', exact: true });
    await expect(useFriends).toBeHidden();
    await page.getByRole('button', { name: 'Kies een sjabloon', exact: true }).click();
    await expect(useFriends).toBeVisible();

    // Feedback is tucked away below the history until opened.
    await expect(page.locator('#feedback')).not.toHaveAttribute('open', '');
    await expect(page.locator('#feedback').getByLabel('Titel')).toBeHidden();

    const anonymous = page.getByLabel('Anoniem stemmen');
    const hint = (text: string) => page.getByText(text, { exact: true });
    const saveDraft = async () => {
      await page.getByRole('button', { name: 'Concept opslaan' }).click();
      await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
    };
    const savedQuizzes = async () => await (await host.get('/api/host/quizzes')).json() as SavedQuiz[];

    await useFriends.click();
    await expect(page.getByLabel('Quiztitel')).toHaveValue('Vriendenavond');
    await expect(anonymous).not.toBeChecked();
    await expect(hint('Stemmen zijn zichtbaar voor de groep na de uitslag.')).toBeVisible();
    await anonymous.check();
    await expect(hint('Stemmen blijven anoniem.')).toBeVisible();
    await anonymous.uncheck();
    await expect(page.getByLabel('Thema').locator('option')).toHaveText(['Feest', 'Nacht', 'Klassiek', 'Hoog contrast']);
    await saveDraft();
    await expect(page.getByRole('heading', { name: 'Nog geen avonden gespeeld.' })).toHaveCount(0);
    expect((await savedQuizzes()).find(saved => saved.quiz.title === 'Vriendenavond')?.quiz.anonymous).toBe(false);

    await page.getByRole('button', { name: 'Gebruik Wereldreis', exact: true }).click();
    await expect(page.getByLabel('Quiztitel')).toHaveValue('Wereldreis');
    await expect(anonymous).toBeChecked();
    await expect(hint('Stemmen blijven anoniem.')).toBeVisible();
    await saveDraft();
    expect((await savedQuizzes()).find(saved => saved.quiz.title === 'Wereldreis')?.quiz.anonymous).toBe(true);

    await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
    await expect(anonymous).not.toBeChecked();
  });
});

test.describe('the game history', () => {
  test.use({ locale: 'en-US', timezoneId: 'UTC' });

  const history: Session[] = [
    { code: 'DECQ', title: 'Zondagquiz', phase: 'GameFinished', createdUtc: '2026-12-26T18:30:00Z', finishedUtc: '2026-12-26T20:00:00Z', playerCount: 6 },
    { code: 'MARQ', title: 'Lentequiz', phase: 'GameFinished', createdUtc: '2026-03-14T09:05:00Z', finishedUtc: '2026-03-14T10:00:00Z', playerCount: 4 },
  ];
  let sessions: Session[];

  test.beforeEach(async ({ page }) => {
    sessions = [...history];
    await page.context().addCookies(adminSession.cookies);
    await page.route('**/api/host/sessions', route => route.request().method() === 'GET'
      ? route.fulfill({ json: sessions })
      : route.continue());
  });

  test('shows Dutch dates even when the browser prefers US formatting', async ({ page }) => {
    await page.goto('/?host=dashboard');
    const december = page.locator('time[datetime="2026-12-26T18:30:00Z"]');
    const march = page.locator('time[datetime="2026-03-14T09:05:00Z"]');
    await expect(december).toHaveText(/26 dec\.? 2026.*18:30/);
    await expect(march).toHaveText(/14 mrt\.? 2026.*09:05/);
    for (const date of [december, march]) expect(await date.innerText()).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  test('shows British dates in English', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
    await page.goto('/?host=dashboard');
    const december = page.locator('time[datetime="2026-12-26T18:30:00Z"]');
    await expect(december).toHaveText(/26 Dec 2026.*18:30/);
    expect(await december.innerText()).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  test('keeps "Verwijder sessie" in a per-row menu and still asks for confirmation', async ({ page }) => {
    await page.goto('/?host=dashboard');
    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Zondagquiz' }) });
    const menu = row.getByLabel('Meer acties voor Zondagquiz');
    const remove = row.getByRole('button', { name: 'Verwijder sessie' });
    await expect(menu).toBeVisible();
    expect((await menu.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await menu.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await expect(remove).toBeHidden();

    await menu.click();
    await expect(remove).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(remove).toBeHidden();
    await expect(menu).toBeFocused();

    const deleted: string[] = [];
    await page.route('**/api/host/sessions/DECQ', route => {
      deleted.push(route.request().method());
      sessions.splice(0, 1);
      return route.fulfill({ status: 204 });
    });
    await menu.click();
    page.once('dialog', dialog => void dialog.dismiss());
    await remove.click();
    await expect(remove).toBeHidden();
    expect(deleted).toEqual([]);

    await menu.click();
    page.once('dialog', dialog => void dialog.accept());
    await remove.click();
    await expect(page.getByRole('heading', { name: 'Zondagquiz' })).toHaveCount(0);
    expect(deleted).toEqual(['DELETE']);
  });
});

test('the sign-in screen invites visitors to organise an evening', async ({ page }) => {
  await page.goto('/?host=dashboard');
  await expect(page.getByText('Ik wil een avond organiseren', { exact: true })).toBeVisible();
  await expect(page.getByText('Quizmaster worden? Vraag toegang aan')).toHaveCount(0);
});
