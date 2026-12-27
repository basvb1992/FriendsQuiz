import { expect, test, type APIRequestContext } from '@playwright/test';
import type { HostAccount, SavedQuiz, Session } from '../client/src/api';
import { quizTemplates, quizTemplateTopics } from '../client/src/quizTemplates';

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

test('all 25 examples have distinct questions, five per topic, independent copies and publishable content', async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const ids: string[] = [];
  try {
    expect(quizTemplates).toHaveLength(25);
    for (const topic of quizTemplateTopics) expect(quizTemplates.filter(template => template.topic === topic.id)).toHaveLength(5);
    const quizzes = quizTemplates.map(template => template.create());
    expect(new Set(quizzes.map(quiz => quiz.title)).size).toBe(25);
    const questions = quizzes.flatMap(quiz => quiz.rounds.flatMap(round => round.questions));
    expect(questions).toHaveLength(240);
    expect(new Set(questions.map(question => question.text)).size).toBe(240);
    for (const [index, template] of quizTemplates.entries()) {
      const quiz = quizzes[index];
      expect(quiz.rounds).toHaveLength(3);
      expect(quiz.rounds.every(round => round.questions.length === (template.topic === 'social' ? 4 : 3))).toBe(true);
      expect(Boolean(quiz.socialMode)).toBe(template.topic === 'social');
      const original = structuredClone(quiz);
      quiz.rounds[0].questions[0].text = 'Een wijziging voor mijn eigen avond';
      quiz.rounds[0].questions[0].answers.push('Een eigen antwoord');
      expect(template.create()).toEqual(original);
      const response = await request.post('/api/host/quizzes', { headers: csrf, data: { ...original, draft: false } });
      expect(response.status(), original.title).toBe(200);
      const saved: SavedQuiz = await response.json();
      ids.push(saved.id);
      expect(saved.quiz.title).toBe(original.title);
      expect(saved.quiz.draft).toBe(false);
    }
  } finally {
    for (const id of ids) expect((await request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
    await request.dispose();
  }
});

for (const language of ['nl', 'en'] as const) {
  test(`the mobile ${language} library filters five examples per topic and opens an editable copy`, async ({ page, context }, testInfo) => {
    await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), language);
    await context.addCookies(adminSession.cookies);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?host=dashboard');
    const en = language === 'en';
    await page.getByText(en ? 'Choose a quiz template' : 'Kies een quizsjabloon', { exact: true }).click();
    const chooser = page.locator('#quiz-templates');
    const useButtons = chooser.getByRole('button', { name: en ? /^Use / : /^Gebruik / });
    await expect(useButtons).toHaveCount(25);
    const filter = chooser.getByLabel(en ? 'Topic' : 'Onderwerp');
    for (const topic of quizTemplateTopics) {
      await filter.selectOption(topic.id);
      await expect(chooser.getByRole('region')).toHaveCount(1);
      const group = chooser.getByRole('region', { name: en ? topic.labelEn : topic.label, exact: true });
      await expect(group.getByRole('button')).toHaveCount(5);
      await expect(useButtons).toHaveCount(5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const screenshot = testInfo.outputPath(`example-library-${language}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach('example-library', { path: screenshot, contentType: 'image/png' });
    const template = quizTemplates.filter(template => template.topic === 'social').at(-1)!.create();
    const use = chooser.getByRole('button', { name: `${en ? 'Use' : 'Gebruik'} ${template.title}`, exact: true });
    await use.click();
    await expect(page.getByLabel(en ? 'Quiz title' : 'Quiztitel', { exact: true })).toHaveValue(template.title);
    await expect(page.getByLabel(en ? 'Question type' : 'Vraagtype')).toHaveCount(12);
    await expect(page.getByLabel(en ? 'Social edition (18+)' : 'Borrelspel (18+)', { exact: true })).toBeChecked();
    await expect(page.getByRole('button', { name: en ? 'Publish' : 'Publiceren', exact: true })).toBeEnabled();
    await filter.selectOption('all');
    await expect(useButtons).toHaveCount(25);
  });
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

    await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toBeVisible();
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
    await expect(page.getByLabel('Thema').locator('option')).toHaveText(['Feest', 'Nacht', 'Klassiek', 'Hoog contrast', 'Lounge']);
    await saveDraft();
    await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toHaveCount(0);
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

test('the editor offers an optional bonus finale that must be complete before publishing and is saved with the quiz', async ({ page }) => {
  await page.context().addCookies(adminSession.cookies);
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
  const title = unique('Bonusavond');
  await page.getByLabel('Quiztitel').fill(title);
  const task = page.getByLabel('Opdracht', { exact: true });
  await expect(task).toBeHidden();

  await page.getByLabel('Bonusfinale inschakelen').check();
  await expect(task).toBeVisible();
  await expect(page.locator('#publish-reason')).toContainText('Schrijf een bonusopdracht van 1 tot 160 tekens.');
  await task.fill('Teken de eend van het jaar');
  await page.getByLabel('Maximum punten per speler (1–10)').fill('5');
  await expect(page.locator('#publish-reason')).not.toContainText('bonus');

  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  const saved = (await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[]).find(item => item.quiz.title === title);
  try {
    expect(saved?.quiz.bonusFinale).toEqual({ prompt: 'Teken de eend van het jaar', pointsCap: 5 });
  } finally {
    if (saved) expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});
