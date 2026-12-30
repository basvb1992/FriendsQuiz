import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { HostAccount, SavedQuiz } from '../client/src/api';
import { claims } from '../client/src/claims';
import { personalQuiz, quickPlayQuizzes, splitNames } from '../client/src/quickstartPlan';
import { confirmSignup } from './support/account-signup';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';

const copy = {
  nl: { heading: 'Hoe wil je beginnen?', quick: 'Snel spelen', personal: 'Persoonlijk maken', own: 'Alles zelf maken', publish: 'Publiceren', title: 'Quiztitel', language: 'nl' },
  en: { heading: 'How do you want to start?', quick: 'Quick play', personal: 'Make it personal', own: 'Build it all yourself', publish: 'Publish', title: 'Quiz title', language: 'en' },
  es: { heading: '¿Cómo quieres empezar?', quick: 'Jugar ya', personal: 'Hacerlo personal', own: 'Hacerlo todo tú', publish: 'Publicar', title: 'Título del concurso', language: 'es' },
} as const;

const clean = (value: string) => !/\b(gratis|free|€|euro)\b/i.test(value);

test.describe('quickstart choice data', () => {
  for (const language of ['nl', 'en', 'es'] as const) {
    test(`quick play only offers ready group quizzes of the claimed size (${language})`, () => {
      const list = quickPlayQuizzes(language);
      expect(list.length).toBeGreaterThanOrEqual(3);
      for (const { quiz, topic, description } of list) {
        const count = quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
        expect(count, quiz.title).toBeGreaterThanOrEqual(claims.quickPlayMinQuestions);
        expect(count, quiz.title).toBeLessThanOrEqual(claims.quickPlayMaxQuestions);
        expect(topic).not.toBe('social');
        expect(quiz.draft).toBe(true);
        expect(clean(`${quiz.title} ${description}`)).toBe(true);
      }
      expect(new Set(list.map(item => item.topic)).size).toBe(list.length);
    });
  }

  test('the personal quiz stays valid and bounded', () => {
    expect(splitNames(' Anna, Bram ;anna\nCas, Dirk, Eva, Fien, Gijs ')).toEqual(['Anna', 'Bram', 'Cas', 'Dirk', 'Eva', 'Fien']);
    const quiz = personalQuiz('birthday', ['Anna', 'Bram', 'Cas', 'Dirk'], ['Eén', 'Twee', '', 'Vier']);
    const questions = quiz.rounds.flatMap(round => round.questions);
    expect(quiz.draft).toBe(true);
    expect(quiz.title.length).toBeLessThanOrEqual(70);
    expect(quiz.rounds.every(round => round.name.trim() !== '')).toBe(true);
    expect(questions.filter(question => question.mode === 'majority' && question.text.includes('Anna'))).toHaveLength(1);
    expect(questions.some(question => question.text.includes('Dirk'))).toBe(false);
    expect(questions.filter(question => question.mode === 'open' && ['Eén', 'Twee', 'Vier'].includes(question.text))).toHaveLength(3);
    expect(questions.length).toBeLessThanOrEqual(claims.maxQuestions);
    expect(new Set(questions.map(question => question.text)).size).toBe(questions.length);
    const bare = personalQuiz('work', [], []);
    expect(bare.rounds.map(round => round.questions.length)).toEqual([2, 2]);
  });
});

test.describe('three ways to start for a new host', () => {
  test.describe.configure({ mode: 'serial' });
  let admin: APIRequestContext;
  let host: APIRequestContext;
  let name: string;

  async function emptyLibrary() {
    const quizzes = await (await host.get('/api/host/quizzes')).json() as SavedQuiz[];
    for (const saved of quizzes) expect((await host.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }

  async function saved() {
    return await (await host.get('/api/host/quizzes')).json() as SavedQuiz[];
  }

  test.beforeAll(async ({ playwright, baseURL }) => {
    name = `qplay-${Math.random().toString(36).slice(2, 8)}`;
    admin = await playwright.request.newContext({ baseURL });
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    host = await playwright.request.newContext({ baseURL });
    const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
    await confirmSignup(host, await host.post('/api/host/account/request', { headers: csrf, data: { name, password, message, email: `${name}@example.test` } }));
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  });

  test.afterAll(async () => {
    await emptyLibrary().catch(() => undefined);
    const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
    const listed = accounts.find(account => account.name === name);
    if (listed?.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf }).catch(() => undefined);
    if (listed) await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf }).catch(() => undefined);
    await host.dispose();
    await admin.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await emptyLibrary();
    await page.context().addCookies((await host.storageState()).cookies);
  });

  const choice = (page: Page) => page.locator('#host-start-choice');
  const editor = (page: Page) => page.locator('#quiz-editor');

  async function contrastIsFine(page: Page) {
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(async () => (await new AxeBuilder({ page }).include('#host-start-choice').withRules(['color-contrast']).analyze()).violations.length, { timeout: 15_000 }).toBe(0);
  }

  test('shows the three options with the claimed size and keeps the advanced editor reachable', async ({ page }) => {
    await page.goto('/?host=dashboard');
    await expect(choice(page).getByRole('heading', { name: copy.nl.heading })).toBeVisible();
    for (const option of [copy.nl.quick, copy.nl.personal, copy.nl.own]) await expect(choice(page).getByRole('heading', { name: option, level: 3 })).toBeVisible();
    await expect(choice(page)).toContainText(`${claims.quickPlayMinQuestions} tot ${claims.quickPlayMaxQuestions} vragen`);
    await expect(page.getByRole('button', { name: 'Nieuwe quiz', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kies een sjabloon', exact: true })).toBeVisible();
    await contrastIsFine(page);
    const results = await new AxeBuilder({ page }).include('#host-start-choice').analyze();
    expect(results.violations).toEqual([]);

    await choice(page).getByRole('button', { name: 'Open de editor' }).click();
    await expect(editor(page).getByRole('heading', { name: 'Nieuwe quiz' })).toBeFocused();
    await expect(page.getByLabel(copy.nl.title, { exact: true })).toHaveValue('');
  });

  test('quick play: one click to an editable draft, then publish and start', async ({ page }) => {
    await page.goto('/?host=dashboard');
    await choice(page).getByRole('button', { name: 'Kies een quiz' }).click();
    await expect(choice(page).getByRole('heading', { name: copy.nl.quick, level: 2 })).toBeFocused();
    const offered = quickPlayQuizzes('nl');
    await expect(choice(page).getByRole('listitem')).toHaveCount(offered.length);
    await contrastIsFine(page);
    await choice(page).getByRole('button', { name: `Start met ${offered[0].quiz.title}`, exact: true }).click();

    await expect(page.getByLabel(copy.nl.title, { exact: true })).toHaveValue(offered[0].quiz.title);
    await expect(page.getByRole('status').filter({ hasText: 'Je quiz staat klaar als concept' })).toBeVisible();
    await expect(page.getByRole('button', { name: copy.nl.publish, exact: true })).toBeEnabled();
    await page.getByRole('button', { name: copy.nl.publish, exact: true }).click();
    await expect.poll(async () => (await saved()).map(item => item.quiz.draft)).toEqual([false]);

    const start = page.locator('#host-quickstart').getByRole('button', { name: 'Eerste quiz starten' });
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page.getByRole('heading', { name: 'Voordat jullie beginnen' })).toBeVisible();
  });

  test('make it personal: occasion, names and own questions become an editable draft', async ({ page }) => {
    await page.goto('/?host=dashboard');
    await choice(page).getByRole('button', { name: 'Stel mijn quiz samen' }).click();
    await expect(choice(page).getByRole('heading', { name: copy.nl.personal, level: 2 })).toBeFocused();
    await choice(page).getByLabel('Verjaardag').check();
    await choice(page).getByLabel('Namen (optioneel)').fill('Anna, Bram');
    await choice(page).getByLabel('Eigen vraag 1').fill('Wie vergat vorig jaar de cadeaus?');
    await choice(page).getByLabel('Eigen vraag 2').fill('Wat was onze beste vakantie?');
    const assistantCalls: string[] = [];
    page.on('request', request => { if (request.method() === 'POST' && /assist/i.test(request.url())) assistantCalls.push(request.url()); });
    await expect(choice(page).getByText('Er wordt hier niets naar Assistmate gestuurd.')).toBeVisible();
    await contrastIsFine(page);
    await choice(page).getByRole('button', { name: 'Maak mijn quiz' }).click();

    await expect(page.getByLabel(copy.nl.title, { exact: true })).toHaveValue('Verjaardagsquiz · Anna, Bram');
    await expect.poll(() => editor(page).locator('textarea, input').evaluateAll(fields => fields.some(field => (field as HTMLInputElement).value === 'Wie kent Anna het best?'))).toBe(true);
    await page.getByRole('button', { name: copy.nl.publish, exact: true }).click();
    await expect.poll(async () => (await saved()).map(item => item.quiz.draft)).toEqual([false]);
    const quiz = (await saved())[0].quiz;
    expect(quiz.rounds.flatMap(round => round.questions).map(question => question.text)).toContain('Wat was onze beste vakantie?');
    expect(assistantCalls).toEqual([]);
  });

  test('works on a phone without overflow and can go back', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/?host=dashboard');
    await expect(choice(page)).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await choice(page).getByRole('button', { name: 'Stel mijn quiz samen' }).click();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await contrastIsFine(page);
    await choice(page).getByRole('button', { name: 'Terug naar de opties' }).click();
    await expect(choice(page).getByRole('heading', { name: copy.nl.heading })).toBeFocused();
    await choice(page).getByRole('button', { name: 'Kies een quiz' }).click();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await contrastIsFine(page);
  });

  test('a host with quizzes can reopen the choice with ?start=1', async ({ page }) => {
    expect((await host.post('/api/host/quizzes', { headers: csrf, data: { ...quickPlayQuizzes('nl')[0].quiz, draft: true } })).ok()).toBeTruthy();
    await page.goto('/?host=dashboard');
    await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toHaveCount(0);
    await expect(choice(page)).toHaveCount(0);
    await page.goto('/?host=dashboard&start=1');
    await expect(choice(page).getByRole('heading', { name: copy.nl.heading })).toBeVisible();
  });

  for (const language of ['en', 'es'] as const) {
    test(`is available in ${language}`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
      await page.goto('/?host=dashboard');
      await expect(choice(page).getByRole('heading', { name: copy[language].heading })).toBeVisible();
      for (const option of [copy[language].quick, copy[language].personal, copy[language].own]) await expect(choice(page).getByRole('heading', { name: option, level: 3 })).toBeVisible();
      await contrastIsFine(page);
      const offered = quickPlayQuizzes(language);
      await choice(page).getByRole('button').first().click();
      await choice(page).getByRole('button', { name: new RegExp(`${offered[0].quiz.title}$`) }).click();
      await expect(page.getByLabel(copy[language].title, { exact: true })).toHaveValue(offered[0].quiz.title);
      await expect(page.getByRole('button', { name: copy[language].publish, exact: true })).toBeEnabled();
    });
  }
});

test.describe('request section points to the start options', () => {
  test('links from the beta request to the three-way choice and mentions no price', async ({ page }) => {
    await page.goto('/?host=dashboard&request=1');
    const link = page.getByRole('link', { name: 'Bekijk de opties na het inloggen' });
    await expect(link).toHaveAttribute('href', '/?host=dashboard&start=1');
    await expect(link.locator('xpath=..')).toContainText('Snel spelen');
    await expect(link.locator('xpath=..')).toContainText('Alles zelf maken');
    expect(clean(await link.locator('xpath=..').innerText())).toBe(true);
    await expect.poll(async () => (await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations.length, { timeout: 15_000 }).toBe(0);
  });
});
