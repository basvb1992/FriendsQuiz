import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { Quiz } from '../client/src/api';
import { administrator, approvedQuizmaster, clearLibrary, overflowOf, question, quizOf, quizzesOf, removeAccount, saveQuiz, unique, type Session } from './builder-helpers';
import { ContrastAudit } from './contrast-helper';

const name = unique('prv');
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

const button = (scope: Page | Locator, label: string) => scope.getByRole('button', { name: label, exact: true });
const editor = (page: Page) => page.locator('#quiz-editor');
const dialogOf = (page: Page) => page.locator('dialog.quiz-preview');
const tvOf = (scope: Page | Locator) => (scope as Page).frameLocator('iframe[title^="Voorbeeld van het tv"]');
const phoneOf = (scope: Page | Locator) => (scope as Page).frameLocator('iframe[title^="Voorbeeld van de telefoon"]');
const dryTv = (page: Page) => tvOf(dialogOf(page));
const dryPhone = (page: Page) => phoneOf(dialogOf(page));
const stepOf = (page: Page) => dialogOf(page).locator('.preview-step');

async function signedIn(page: Page, path = '/?host=dashboard') {
  await page.context().addCookies(session.cookies);
  await page.goto(path);
}

function writesOf(page: Page) {
  const writes: string[] = [];
  page.on('request', request => {
    if (request.method() !== 'GET' && request.url().includes('/api/')) writes.push(`${request.method()} ${request.url()}`);
  });
  page.on('websocket', socket => { if (new URL(socket.url()).pathname !== '/') writes.push(`websocket ${socket.url()}`); });
  return writes;
}

async function stepTo(page: Page, label: string) {
  const next = button(dialogOf(page), 'Volgende stap');
  for (let attempt = 0; attempt < 80; attempt++) {
    if ((await stepOf(page).innerText()).includes(label)) return;
    await next.click();
  }
  throw new Error(`step "${label}" not reached`);
}

async function liveOf(page: Page) {
  await editor(page).locator('.style-live-slot').first().scrollIntoViewIfNeeded();
  const live = editor(page).locator('.style-live').first();
  await expect(live).toBeVisible();
  return live;
}

const answers = ['Pizza', 'Pannenkoek', 'Sushi', 'Friet'];

const rich = (title: string): Quiz => quizOf(title, [], {
  theme: 'party', language: 'nl', mascot: true, jokers: true,
  rounds: [
    { name: 'Warming-up', description: 'Een rustig begin.', multiplier: 1, questions: [
      question('Wie komt altijd te laat? <b>vet</b>'),
      question('Welke snack?', { mode: 'poll', answers }),
      question('Welk antwoord is juist?', { mode: 'trivia', answers, correctAnswer: 'Sushi' }),
      question('Wat eten we?', { mode: 'open' }),
    ] },
    { name: 'Finale', description: '', multiplier: 2, questions: [
      question('Zet op volgorde', { mode: 'ranking', answers: ['Een', 'Twee', 'Drie'] }),
      question('Noem een kleur', { mode: 'herd' }),
      question('Welk nummer hoor je?', { mode: 'trivia', answers, correctAnswer: 'Pizza',
        media: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', description: 'Een fragment', fragmentStartSeconds: 12 } }),
      question('Zeven seconden zen', { mode: 'minigame', miniGame: 'clock', miniGameDifficulty: 'hard', seconds: 30 }),
    ] },
  ],
});

async function openSaved(page: Page, title: string, theme: Quiz['theme'] = 'party') {
  const saved = await saveQuiz(api, { ...rich(title), theme });
  await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
  await expect(editor(page)).toBeVisible();
  return saved;
}

test('an unsaved draft can be tried out as a dry run without a room or any write to the server', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(page);
  await button(page, 'Nieuwe quiz').click();
  const form = editor(page);
  await form.getByLabel('Quiztitel').fill(`Proefrun ${name}`);
  await form.getByLabel('Rondenaam').fill('Warming-up');
  await form.getByLabel('Vraag 1', { exact: true }).fill('Wie komt altijd te laat?');
  const state = await form.locator('.pb-state').innerText();
  const writes = writesOf(page);

  const opener = button(form, 'Voorbeeld bekijken');
  await opener.click();
  const dialog = dialogOf(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Proefrun van je quiz' })).toBeVisible();
  await expect(dialog.locator('.preview-badge')).toHaveText('Voorbeeld');
  await expect(dialog).toContainText('niets wordt opgeslagen of verstuurd');
  await expect(button(dialog, 'Voorbeeld sluiten')).toBeFocused();
  await expect(dryTv(page).getByText(`Proefrun ${name}`).first()).toBeVisible();
  await expect(stepOf(page)).toContainText('Lobby');

  await stepTo(page, 'Beantwoorden');
  await expect(dryTv(page).getByRole('heading', { name: 'Wie komt altijd te laat?' })).toBeVisible();
  const tvAnswers = dryTv(page).locator('ul.answer-static li.answer');
  await expect(tvAnswers).toHaveCount(8);
  await expect(dryTv(page).locator('.answer-name', { hasText: 'Noor' })).toBeVisible();
  await expect(dryPhone(page).locator('button.answer')).toHaveCount(8);
  await dryPhone(page).locator('button.answer', { hasText: 'Mila' }).click();
  await expect(dryPhone(page).locator('button.answer[aria-pressed=true] .answer-picked')).toContainText('Jouw keuze');
  await expect(dryPhone(page).locator('button.answer[aria-pressed=true]')).toContainText('Mila');

  await stepTo(page, 'Uitslag');
  await expect(dryTv(page).getByRole('heading', { name: 'De uitslag' })).toBeVisible();
  await expect(dryPhone(page).getByText(/^Je koos \S+ ✓$/)).toBeVisible();
  await stepTo(page, 'Scorebord');
  await expect(dryTv(page).getByText('Zo staat het ervoor')).toBeVisible();
  await stepTo(page, 'Finale');
  await expect(dryTv(page).getByText('Jullie podium')).toBeVisible();
  await expect(dryPhone(page).getByText('Jouw avond')).toBeVisible();

  await dialog.getByLabel('Ga naar').selectOption({ index: 0 });
  await expect(stepOf(page)).toContainText('Lobby');
  await button(dialog, 'Volgende vraag').click();
  await expect(stepOf(page)).toContainText('Ronde 1');
  await button(dialog, 'Opnieuw beginnen').click();
  await expect(stepOf(page)).toContainText('Stap 1 van');
  await dialog.press('ArrowRight');
  await expect(stepOf(page)).not.toContainText('Stap 1 van');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(form.locator('.pb-state')).toHaveText(state);
  await expect(form.getByLabel('Quiztitel')).toHaveValue(`Proefrun ${name}`);
  expect(writes, 'the dry run must not write to the server or open a room').toEqual([]);
  expect(await quizzesOf(api)).toHaveLength(0);
});

test('an empty draft opens a friendly preview instead of failing', async ({ page }) => {
  await signedIn(page);
  await button(page, 'Nieuwe quiz').click();
  const writes = writesOf(page);
  await button(editor(page), 'Voorbeeld bekijken').click();
  await expect(dialogOf(page)).toBeVisible();
  await expect(dialogOf(page).getByRole('status').first()).toBeVisible();
  await button(dialogOf(page), 'Voorbeeld sluiten').click();
  await expect(dialogOf(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('the dry run starts at a chosen question and covers every question type, escaped', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const writes = writesOf(page);
  const saved = await openSaved(page, `Alle soorten ${name}`);
  const second = editor(page).locator('fieldset.editor-round').nth(1).locator('div.editor-question');
  await button(second.nth(0), 'Bekijk deze vraag 1').click();
  await expect(stepOf(page)).toContainText('Ronde 2 · Vraag 1');
  await expect(dryTv(page).getByRole('heading', { name: 'Zet op volgorde' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialogOf(page)).toHaveCount(0);

  await button(editor(page), 'Voorbeeld bekijken').click();
  const dialog = dialogOf(page);
  const options = await dialog.getByLabel('Ga naar').locator('option').evaluateAll(all => all.map(option => (option as HTMLOptionElement).value));
  expect(options.length).toBe(10);
  await dialog.getByLabel('Ga naar').selectOption({ index: 1 });
  await stepTo(page, 'Beantwoorden');
  await expect(dryTv(page).getByText('<b>vet</b>')).toBeVisible();
  await expect(dryTv(page).locator('h1 b, h2 b')).toHaveCount(0);

  const seen: string[] = [];
  for (let index = 1; index < options.length - 1; index++) {
    await dialog.getByLabel('Ga naar').selectOption({ index });
    await stepTo(page, 'Uitslag').catch(async () => { await stepTo(page, 'Spelen'); });
    seen.push(await stepOf(page).innerText());
    await expect(dryTv(page).locator('body')).not.toContainText('undefined');
    await expect(dryPhone(page).locator('body')).not.toContainText('undefined');
  }
  expect(seen).toHaveLength(8);

  await dialog.getByLabel('Ga naar').selectOption({ index: 7 });
  await stepTo(page, 'Muziekfragment');
  await expect(dryTv(page).getByText('Muziekfragment').first()).toBeVisible();
  await dialog.getByLabel('Ga naar').selectOption({ index: 8 });
  await expect(dryTv(page).getByRole('heading', { name: 'Zeven seconden zen' })).toBeVisible();
  await expect(dryTv(page).getByText('Voorbeeld — niet het echte spel')).toBeVisible();
  await stepTo(page, 'Spelen');
  await expect(dryTv(page).getByText('spelers klaar')).toBeVisible();

  await dialog.getByLabel('Ga naar').selectOption({ index: options.length - 1 });
  await expect(dryTv(page).getByText('Jullie podium')).toBeVisible();
  await stepTo(page, 'Hoogtepunten 1');
  await expect(dryTv(page).getByText('Wat jullie onthouden')).toBeVisible();
  expect(writes).toEqual([]);
  expect(saved.id).toBeTruthy();
});

test('play auto-advances through the quiz and pause stops it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSaved(page, `Afspelen ${name}`);
  await button(editor(page), 'Voorbeeld bekijken').click();
  const dialog = dialogOf(page);
  await button(dialog, 'Afspelen').click();
  await expect(button(dialog, 'Pauzeer')).toBeVisible();
  await expect(stepOf(page)).not.toContainText('Stap 1 van', { timeout: 15_000 });
  await button(dialog, 'Pauzeer').click();
  const paused = await stepOf(page).innerText();
  await page.waitForTimeout(1500);
  expect(await stepOf(page).innerText()).toBe(paused);
});

test('the style preview follows the chosen answer style and reveal style and can replay the reveal', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signedIn(page);
  await button(page, 'Nieuwe quiz').click();
  const form = editor(page);
  await form.getByLabel('Quiztitel').fill(`Stijl ${name}`);
  const live = await liveOf(page);
  await expect(live.getByRole('heading', { name: /Live stijlvoorbeeld/ })).toBeVisible();
  await expect(live.locator('.preview-badge')).toHaveText('Voorbeeld');
  const tv = tvOf(live);
  const writes = writesOf(page);

  await form.getByLabel('Antwoordweergave').first().selectOption('gameshow');
  await expect(button(live, 'Toon vraag')).toHaveAttribute('aria-pressed', 'true');
  await expect(tv.locator('ul.answer-static.answer-gameshow li.answer')).toHaveCount(4);
  await form.getByLabel('Antwoordweergave').first().selectOption('arcade');
  await expect(tv.locator('ul.answer-static.answer-arcade li.answer')).toHaveCount(4);

  await form.getByLabel('Onthulanimatie').first().selectOption('podium');
  await expect(button(live, 'Toon uitslag')).toHaveAttribute('aria-pressed', 'true');
  await expect(tv.locator('.reveal-stage.reveal-podium')).toBeVisible();
  await button(live, 'Speel onthulling af').click();
  await expect(tv.locator('.reveal-stage.reveal-podium')).toBeVisible();
  await expect(button(live, 'Opnieuw afspelen')).toBeVisible();
  await form.getByLabel('Onthulanimatie').first().selectOption('drumroll');
  await expect(tv.locator('.reveal-stage.reveal-drumroll')).toBeVisible();
  await form.getByLabel('Onthulanimatie').first().selectOption('bars');
  await expect(tv.locator('.reveal-stage')).toHaveCount(0);
  await expect(tv.getByRole('heading', { name: 'De uitslag' })).toBeVisible();

  await form.getByLabel(/^Thema/).selectOption('neon');
  await expect(tv.locator('html, body, .app-shell, [data-theme]').first()).toBeAttached();
  await expect.poll(() => tv.locator('[data-theme=neon]').count()).toBeGreaterThan(0);
  expect(writes).toEqual([]);
});

test('reduced motion shows the result at once and says so', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signedIn(page);
  await button(page, 'Nieuwe quiz').click();
  const form = editor(page);
  const live = await liveOf(page);
  await form.getByLabel('Onthulanimatie').first().selectOption('podium');
  await expect(live).toContainText('minder beweging');
  await expect(tvOf(live).getByRole('heading', { name: 'De uitslag' })).toBeVisible();
  await expect(tvOf(live).locator('.reveal-stage')).toHaveCount(0);
});

test('a question can show its own live style preview', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signedIn(page);
  await button(page, 'Nieuwe quiz').click();
  const form = editor(page);
  await form.getByLabel('Vraag 1', { exact: true }).fill('Wat eten we?');
  await form.locator('details.q-advanced > summary').first().click();
  await form.getByText('Weergave en onthulling van deze vraag').click();
  await form.getByLabel('Antwoordweergave').nth(1).selectOption('bubbles');
  const toggle = button(form, 'Toon live voorbeeld');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(button(form, 'Verberg live voorbeeld')).toHaveAttribute('aria-expanded', 'true');
  await expect(form.locator('.style-live')).toHaveCount(2);
  const own = form.locator('.style-live').last();
  await expect(tvOf(own).locator('ul.answer-static.answer-bubbles li.answer').first()).toBeVisible();
  await expect(tvOf(own).getByRole('heading', { name: 'Wat eten we?' })).toBeVisible();
});

for (const [width, height] of [[320, 640], [390, 844]]) {
  test(`the dry run and the style preview fit a ${width}x${height} phone without sideways scrolling`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await openSaved(page, `Telefoon ${width} ${name}`);
    expect(await overflowOf(page), 'editor before the preview').toBeLessThanOrEqual(0);
    await button(editor(page), 'Voorbeeld bekijken').click();
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box && box.x >= -1 && box.x + box.width <= width + 1).toBe(true);
    const phoneButton = button(dialog, 'Telefoon');
    const tvButton = button(dialog, 'Tv-scherm');
    const phoneFrame = dialog.locator('iframe[title^="Voorbeeld van de telefoon"]');
    const tvFrame = dialog.locator('iframe[title^="Voorbeeld van het tv"]');
    await expect(tvButton).toHaveAttribute('aria-pressed', 'true');
    await expect(dryTv(page).locator('body')).toBeVisible();
    await expect(phoneFrame).toBeHidden();
    await phoneButton.click();
    await expect(phoneButton).toHaveAttribute('aria-pressed', 'true');
    await expect(phoneFrame).toBeVisible();
    await expect(tvFrame).toBeHidden();
    for (const label of ['Vorige stap', 'Volgende stap', 'Afspelen', 'Opnieuw beginnen']) {
      const target = await button(dialog, label).boundingBox();
      expect(target && target.x >= -1 && target.x + target.width <= width + 1, label).toBe(true);
    }
    const sideways = await dialog.evaluate(element => element.scrollWidth - element.clientWidth);
    expect(sideways, 'dialog scrolls sideways').toBeLessThanOrEqual(0);
    expect(await overflowOf(page), 'preview open').toBeLessThanOrEqual(0);
    await button(dialog, 'Voorbeeld sluiten').click();
    await expect(dialogOf(page)).toHaveCount(0);

    await editor(page).locator('details').evaluateAll(all => all.forEach(item => { (item as HTMLDetailsElement).open = true; }));
    const live = await liveOf(page);
    await expect(live.locator('iframe').first()).toBeVisible();
    expect(await overflowOf(page), 'style preview open').toBeLessThanOrEqual(0);
  });
}

for (const theme of ['party', 'neon'] as const) {
  test(`the dry run and the style preview are accessible in the ${theme} theme`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openSaved(page, `Toegankelijk ${theme} ${name}`, theme);
    const audit = new ContrastAudit(testInfo);
    await button(editor(page), 'Voorbeeld bekijken').click();
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    for (const label of ['Lobby', 'Beantwoorden', 'Uitslag', 'Scorebord', 'Finale']) {
      await stepTo(page, label);
      await expect(dryTv(page).locator('body')).toBeVisible();
      await page.waitForTimeout(400);
      await audit.check(page, `${theme} dry run ${label}`);
      const result = await new AxeBuilder({ page }).include('dialog.quiz-preview').disableRules(['color-contrast']).analyze();
      expect(result.violations.map(item => `${item.id}: ${item.nodes.map(node => node.target.join(' ')).join(', ')}`), `${theme} ${label}`).toEqual([]);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    const live = await liveOf(page);
    await expect(live.locator('iframe').first()).toBeVisible();
    await button(live, 'Toon uitslag').click();
    await audit.check(page, `${theme} style preview result`);
    const result = await new AxeBuilder({ page }).include('.style-live').disableRules(['color-contrast']).analyze();
    expect(result.violations.map(item => `${item.id}: ${item.nodes.map(node => node.target.join(' ')).join(', ')}`), `${theme} style preview`).toEqual([]);
    await audit.finish();
  });
}

for (const [language, opener, heading, badge, close] of [
  ['en', 'Preview the quiz', 'Dry run of your quiz', 'Preview', 'Close preview'],
  ['es', 'Ver vista previa del concurso', 'Ensayo de tu concurso', 'Vista previa', 'Cerrar vista previa'],
]) {
  test(`the preview texts follow the interface language (${language})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openSaved(page, `Taal ${language} ${name}`);
    await button(editor(page), opener).click();
    await expect(dialogOf(page).getByRole('heading', { name: heading })).toBeVisible();
    await expect(dialogOf(page).locator('.preview-badge')).toHaveText(badge);
    await expect(button(dialogOf(page), close)).toBeVisible();
    await expect(page.locator('iframe[title]').first()).toBeVisible();
    await expect(dialogOf(page)).not.toContainText('Proefrun');
  });
}
