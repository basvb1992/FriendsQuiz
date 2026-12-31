import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  administrator, approvedQuizmaster, clearLibrary, csrf, dialogOnce, password, question, quizOf, quizzesOf, removeAccount, saveQuiz, unique, type Session,
} from './builder-helpers';
import { answerConfirm } from './support/confirm';

const name = unique('uxb');
let admin: APIRequestContext;
let api: APIRequestContext;
let session: Session;

test.beforeAll(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: await administrator(playwright, baseURL) });
  session = await approvedQuizmaster(playwright, baseURL, admin, name);
  api = await playwright.request.newContext({ baseURL, storageState: session });
});

test.afterAll(async () => {
  await clearLibrary(api);
  await removeAccount(admin, name);
  await api.dispose();
  await admin.dispose();
});

test.beforeEach(async () => { await clearLibrary(api); });

async function signedIn(page: Page, path = '/?host=dashboard') {
  await page.context().addCookies(session.cookies);
  await page.goto(path);
}

test('deleting a question asks first and keeps it when cancelled', async ({ page }) => {
  const saved = await saveQuiz(api, quizOf(`Bevestig ${name}`, [question('Wie komt altijd te laat?'), question('Wie zingt het hardst?')]));
  await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
  const editor = page.locator('#quiz-editor');
  const count = editor.locator('.editor-count');
  await expect(count).toHaveText('1 ronde · 2 vragen');

  let asked = dialogOnce(page, false);
  await editor.getByRole('button', { name: 'Verwijder vraag 2', exact: true }).click();
  expect(await asked).toBe('Vraag 2 verwijderen?');
  await expect(count).toHaveText('1 ronde · 2 vragen');

  asked = dialogOnce(page, true);
  await editor.getByRole('button', { name: 'Verwijder vraag 2', exact: true }).click();
  await asked;
  await expect(count).toHaveText('1 ronde · 1 vraag');
});

test('the quickstart starts, and names, the most recently edited published quiz', async ({ page }) => {
  await saveQuiz(api, quizOf(`Aaa ${name}`));
  await saveQuiz(api, quizOf(`Zzz ${name}`));
  await signedIn(page);
  const start = page.locator('#host-quickstart').getByRole('button', { name: new RegExp(`^Start “Zzz ${name}”$`) });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.getByRole('heading', { name: 'Voordat jullie beginnen' })).toBeVisible();
  await expect(page.getByText(`Zzz ${name}`).first()).toBeVisible();
});

test('the live style preview names its round instead of printing null', async ({ page }) => {
  const saved = await saveQuiz(api, quizOf(`Stijl ${name}`));
  await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
  const editor = page.locator('#quiz-editor');
  await expect(editor).toBeVisible();
  await editor.locator('details').evaluateAll(all => all.forEach(item => { (item as HTMLDetailsElement).open = true; }));
  await editor.locator('.style-live-slot').first().scrollIntoViewIfNeeded();
  const preview = editor.locator('.style-live').first();
  await expect(preview).toBeVisible();
  const tv = page.frameLocator('iframe[title^="Voorbeeld van het tv"]').first();
  await expect(tv.getByText('Ronde 1').first()).toBeVisible();
  await expect(tv.locator('body')).not.toContainText('null');
});

test('the ranking answers box shows all six lines', async ({ page }) => {
  const saved = await saveQuiz(api, quizOf(`Rang ${name}`, [question('Zet op volgorde', { mode: 'ranking', answers: ['A', 'B', 'C'], correctAnswer: null })]));
  await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
  await expect(page.locator('#quiz-editor textarea[data-field="q-0-0-answers"]')).toHaveAttribute('rows', '6');
});

test('rarely used question settings sit in a closed Geavanceerd section that opens when customised', async ({ page }) => {
  await signedIn(page);
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  const editor = page.locator('#quiz-editor');
  const advanced = editor.locator('details.q-advanced').first();
  await expect(advanced).not.toHaveAttribute('open', '');
  await expect(editor.getByRole('checkbox', { name: 'Geen persoonlijke uitlichting bij deze vraag' })).toBeHidden();
  await editor.locator('details.q-advanced > summary').first().click();
  await editor.getByRole('checkbox', { name: 'Geen persoonlijke uitlichting bij deze vraag' }).check();
  await expect(editor.locator('details.q-advanced > summary .more-state').first()).toHaveText('Aangepast');
});

const backupCount = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('roundmates:backup:')).length);

test('a returning host sees their own quizzes, drafts first, above the quickstart', async ({ page }) => {
  await saveQuiz(api, quizOf(`Concept ${name}`, undefined, { draft: true }));
  await saveQuiz(api, quizOf(`Klaar ${name}`));
  await signedIn(page);
  await expect(page.locator('.quiz-grid .quiz-card h2')).toHaveText([`Concept ${name}`, `Klaar ${name}`]);
  const grid = await page.locator('.quiz-grid').boundingBox();
  const quickstart = await page.locator('#host-quickstart').boundingBox();
  expect(grid!.y).toBeLessThan(quickstart!.y);
});

test('unsaved editor work is offered after a reload, never over a newer save', async ({ page }) => {
  const saved = await saveQuiz(api, quizOf(`Herstel ${name}`));
  await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
  const editor = page.locator('#quiz-editor');
  await editor.getByLabel('Quiztitel').fill(`Mijn versie ${name}`);
  await expect.poll(() => backupCount(page)).toBe(1);
  const elsewhere = await api.put(`/api/host/quizzes/${saved.id}`,
    { headers: { ...csrf, 'If-Match': saved.version }, data: { ...saved.quiz, title: `Elders ${name}` } });
  expect(elsewhere.status(), await elsewhere.text()).toBe(200);

  page.on('dialog', dialog => void dialog.accept());
  await page.goto('/?host=dashboard');
  const offer = page.getByRole('region', { name: 'Niet-opgeslagen werk' });
  await expect(offer).toContainText(`Mijn versie ${name}`);
  await expect(offer).toContainText('nieuwere versie');
  await expect(editor).toHaveCount(0);
  await offer.getByRole('button', { name: 'Herstellen', exact: true }).click();
  await expect(editor.getByLabel('Quiztitel')).toHaveValue(`Mijn versie ${name}`);
  await editor.getByRole('button', { name: 'Bewaar mijn versie als concept', exact: true }).click();

  await expect.poll(() => backupCount(page)).toBe(0);
  await expect(offer).toHaveCount(0);
  const stored = (await quizzesOf(api)).map(item => [item.quiz.title, item.quiz.draft]).sort();
  expect(stored).toEqual([[`Elders ${name}`, false], [`Mijn versie ${name}`, true]]);
});

test('signing out removes the local backup of unsaved work', async ({ page, playwright, baseURL }) => {
  const client = await playwright.request.newContext({ baseURL });
  expect((await client.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  await page.context().addCookies((await client.storageState()).cookies);
  await client.dispose();
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  await page.locator('#quiz-editor').getByLabel('Quiztitel').fill(`Niet bewaren ${name}`);
  await expect.poll(() => backupCount(page)).toBe(1);
  await page.getByRole('button', { name: 'Afmelden', exact: true }).click();
  await answerConfirm(page, true);
  await expect.poll(() => backupCount(page)).toBe(0);
});

test('on a phone the dry run sits in the bottom bar and each question has one row of tools', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signedIn(page);
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  const editor = page.locator('#quiz-editor');
  const tops = await editor.locator('.q-head .editor-tools').first().getByRole('button')
    .evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().top)));
  expect(tops.length).toBeGreaterThan(2);
  expect(new Set(tops).size).toBe(1);
  await editor.getByRole('group', { name: 'Opslaan en publiceren' }).getByRole('button', { name: 'Proefrun', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Proefrun van je quiz' })).toBeVisible();
});
