import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  administrator, approvedQuizmaster, clearLibrary, dialogOnce, question, quizOf, removeAccount, saveQuiz, unique, type Session,
} from './builder-helpers';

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
