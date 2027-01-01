import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type { Game, Quiz, QuizQuestion, RoomAccess, SavedQuiz } from '../client/src/api';

// Player phone UX on small screens: answers and the primary action must be reachable without scrolling.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const live = { timeout: 15_000 };
test.use({ actionTimeout: 20_000 });

type Context = NonNullable<Parameters<Browser['newContext']>[0]>;
const phone = (width: number, height: number): Context =>
  ({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const question = (text: string, extra: Partial<QuizQuestion> = {}): QuizQuestion =>
  ({ text, seconds: 90, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [], ...extra });

let editorSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL });
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  editorSession = await request.storageState();
  await request.dispose();
});

const quiz = (title: string, questions: QuizQuestion[], jokers = false): Quiz => ({
  title, language: 'nl', theme: 'party', draft: false, anonymous: false, hostVotes: false, doubleFinale: false, jokers,
  rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions }],
});

async function openRoom(editor: APIRequestContext, anonymous: APIRequestContext, quizData: Quiz, people: string[]) {
  const save = await editor.post('/api/host/quizzes', { headers: csrf, data: quizData });
  expect(save.ok(), `saving the quiz: ${save.status()}`).toBe(true);
  const saved = await save.json() as SavedQuiz;
  const played = await editor.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(played.ok(), `opening the room: ${played.status()}`).toBe(true);
  const room = await played.json() as RoomAccess;
  const tokens: string[] = [];
  for (const name of people) {
    const joined = await anonymous.post(`/api/rooms/${room.code}/join`, { headers: csrf, data: { name, avatar: 'star' } });
    expect(joined.ok(), `${name} joins`).toBe(true);
    tokens.push((await joined.json() as { token: string }).token);
  }
  const control = async (action: string) =>
    expect((await editor.post(`/api/rooms/${room.code}/control`, { headers: roomHeader(room.hostToken), data: { action } })).ok(), action).toBe(true);
  const dispose = async () => {
    await editor.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  };
  return { ...room, tokens, control, dispose };
}

async function playerPhone(browser: Browser, baseURL: string | undefined, code: string, token: string, options: Context) {
  const context = await browser.newContext({ ...options, baseURL });
  await context.addInitScript(([room, secret]) => {
    localStorage.setItem(`friendsquiz:player:${room}`, secret);
    localStorage.setItem('friendsquiz:language', 'nl');
  }, [code, token]);
  const page = await context.newPage();
  await page.goto(`/?room=${code}`);
  return { context, page };
}

const fullyVisible = async (page: Page, target: Locator) => {
  const box = await target.boundingBox();
  const height = page.viewportSize()!.height;
  return box !== null && box.y >= 0 && box.y + box.height <= height;
};
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const sizes: [string, Context][] = [['320x568', phone(320, 568)], ['360x640', phone(360, 640)], ['375x667', phone(375, 667)]];
const names = Array.from({ length: 10 }, (_, index) => ['Anna', 'Bram', 'Chris', 'Daan', 'Eva', 'Fleur', 'Gijs', 'Hanna', 'Iris', 'Joep'][index]);

for (const [label, size] of sizes) {
  test(`small phone ${label}: ready button, answers and minigame start are reachable without scrolling`, async ({ browser, playwright, baseURL }) => {
    test.setTimeout(120_000);
    const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
    const anonymous = await playwright.request.newContext({ baseURL });
    const room = await openRoom(editor, anonymous, quiz(`Klein scherm ${label} ${Date.now()}`, [
      question('Wat eten we straks?', { mode: 'poll', answers: ['Pizza', 'Pasta', 'Patat', 'Sushi'] }),
      question('Zeven seconden zen', { mode: 'minigame', miniGame: 'clock', seconds: 60 }),
    ], true), names);
    const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], size);
    try {
      const ready = page.getByRole('button', { name: 'Ik ben klaar', exact: true });
      await expect(ready).toBeVisible(live);
      expect(await fullyVisible(page, ready), 'the ready button is on screen in a long lobby').toBe(true);

      await room.control('start');
      await room.control('open');
      const answers = page.locator('button.answer');
      await expect(answers.first()).toBeEnabled(live);
      expect(await page.getByLabel(/^Zet mijn joker in/).count(), 'the joker option is still offered').toBe(1);
      let visible = 0;
      for (let index = 0; index < await answers.count(); index++) if (await fullyVisible(page, answers.nth(index))) visible++;
      expect(visible, 'answers visible without scrolling').toBeGreaterThanOrEqual(2);
      expect(await noOverflow(page)).toBe(true);

      await room.control('close');
      await room.control('reveal');
      await room.control('next');
      await room.control('open');
      const start = page.locator('.mini-start');
      await expect(start).toBeVisible(live);
      expect(await fullyVisible(page, start), 'the minigame start button is on screen').toBe(true);
      expect(await noOverflow(page)).toBe(true);
    } finally {
      await context.close();
      await room.dispose();
      await editor.dispose();
      await anonymous.dispose();
    }
  });
}

test('a trivia reveal is on screen at 375x667 and says in words and icon who was right', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, quiz(`Reveal ${Date.now()}`, [
    question('Wat is de hoofdstad van Frankrijk?', { mode: 'trivia', answers: ['Parijs', 'Rome', 'Madrid'], correctAnswer: 'Parijs' }),
  ]), ['Anna', 'Bram']);
  const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], phone(375, 667));
  try {
    await room.control('start');
    await room.control('open');
    await page.getByRole('button', { name: /Rome/ }).click();
    await expect(page.getByText('Je koos Rome ✓')).toBeVisible(live);
    await room.control('close');
    await room.control('reveal');
    await expect(page.getByText('Helaas, het was Parijs')).toBeVisible(live);
    const heading = page.getByRole('heading', { name: 'De uitslag' });
    await expect(heading).toBeVisible(live);
    expect(await fullyVisible(page, heading), 'the reveal heading is on screen').toBe(true);
    const tiles = page.locator('button.answer');
    await expect(tiles.filter({ hasText: 'Parijs' })).toHaveClass(/is-correct/);
    await expect(tiles.filter({ hasText: 'Parijs' })).toContainText('Juist');
    await expect(tiles.filter({ hasText: 'Rome' })).toHaveClass(/is-wrong/);
    await expect(tiles.filter({ hasText: 'Rome' })).toContainText('Fout · Jouw keuze');
    const resultsY = (await heading.boundingBox())!.y;
    expect(resultsY, 'the reveal sits above the answer tiles').toBeLessThan((await tiles.first().boundingBox())!.y);
  } finally {
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('back keeps a joined player in the room, and a lost connection shows at once', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, quiz(`Terug ${Date.now()}`, [
    question('Wat eten we straks?', { mode: 'poll', answers: ['Pizza', 'Pasta'] }),
  ]), ['Anna']);
  const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], phone(375, 667));
  try {
    await page.goto('/?join=1');
    await page.goto(`/?room=${room.code}`);
    await page.getByRole('button', { name: 'Ik ben klaar', exact: true }).click();
    await context.setOffline(true);
    await expect(page.getByRole('img', { name: 'Opnieuw verbinden', exact: true })).toBeVisible();
    await expect(page.getByText(/Verbinding wordt hersteld/).first()).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole('img', { name: 'Live', exact: true })).toBeVisible(live);

    // Back closes the menu first, as with any sheet, then warns once before it leaves.
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('group', { name: 'Taal kiezen' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toBeHidden();
    const hint = page.getByText('Nog een keer terug om te verlaten. Je plek blijft bewaard.');
    await page.goBack();
    await expect(hint).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`room=${room.code}`));
    await page.goBack();
    await expect(page).toHaveURL(/join=1/);
  } finally {
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('the phone keeps showing the sent order and typed answer, also after a reload', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, quiz(`Echo ${Date.now()}`, [
    question('Wat is het lekkerst?', { mode: 'ranking', answers: ['Pizza', 'Pasta', 'Patat'] }),
    question('Waar gaan we heen?', { mode: 'open' }),
  ]), ['Anna', 'Bram']);
  const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], phone(375, 667));
  try {
    await room.control('start');
    await room.control('open');
    await page.getByRole('button', { name: /^Verplaats .+ omlaag$/ }).and(page.locator(':enabled')).first().click();
    const chosen = (await page.locator('.ranking-list li span').allInnerTexts()).map(text => text.replace(/^\d+\.\s*/, ''));
    await page.getByRole('button', { name: 'Volgorde insturen', exact: true }).click();
    const sent = page.getByRole('list', { name: 'Jouw volgorde' }).getByRole('listitem');
    await expect(sent).toHaveText(chosen);
    await page.reload();
    await expect(sent).toHaveText(chosen);

    await room.control('close');
    await room.control('reveal');
    await room.control('next');
    await room.control('open');
    await page.getByLabel('Jouw anonieme antwoord').fill('Naar het strand');
    await page.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
    await expect(page.getByText('Je antwoord: Naar het strand')).toBeVisible(live);
    await page.reload();
    await expect(page.getByText('Je antwoord: Naar het strand')).toBeVisible(live);
  } finally {
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('an unknown address says the page does not exist and offers the way in', async ({ page }) => {
  await page.goto('/bestaat-niet');
  await expect(page.getByRole('heading', { name: 'Deze pagina bestaat niet.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meedoen aan een quiz' })).toHaveAttribute('href', '/?join=1');
});

test('tapping an answer shows "sending" at once, ignores a second tap and restores the tile when the vote fails', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, quiz(`Pending ${Date.now()}`, [
    question('Wat eten we straks?', { mode: 'poll', answers: ['Pizza', 'Pasta', 'Patat'] }),
  ]), ['Anna', 'Bram']);
  const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], phone(375, 667));
  try {
    await room.control('start');
    await room.control('open');
    const pizza = page.getByRole('button', { name: /Pizza/ });
    await expect(pizza).toBeEnabled(live);
    await expect(page.getByText('Je kunt je keuze nog wijzigen tot het stemmen sluit.')).toBeVisible();

    await page.route('**/api/rooms/*/vote', route => route.abort('connectionfailed'));
    await pizza.click();
    await expect(page.getByRole('alert').first()).toContainText(/Verbinding wordt hersteld/);
    await expect(pizza).toBeEnabled();
    await expect(pizza).not.toHaveAttribute('aria-pressed', /.*/);
    await expect(pizza).not.toContainText('Versturen');
    await page.unroute('**/api/rooms/*/vote');

    let votes = 0;
    await page.route('**/api/rooms/*/vote', async route => {
      votes++;
      await new Promise(resolve => setTimeout(resolve, 2500));
      await route.continue();
    });
    await pizza.click();
    await expect(pizza).toContainText('Versturen…');
    await expect(pizza).toHaveAttribute('aria-pressed', 'true');
    await pizza.click({ force: true });
    await page.getByRole('button', { name: /Pasta/ }).click({ force: true });
    await expect(page.getByText('Je koos Pizza ✓')).toBeVisible({ timeout: 20_000 });
    expect(votes, 'extra taps while sending are ignored').toBe(1);
    await expect(pizza).toContainText('Jouw keuze');

    // While voting is open another tile replaces the choice; it still counts as one vote.
    await page.unroute('**/api/rooms/*/vote');
    await page.getByRole('button', { name: /Pasta/ }).click();
    await expect(page.getByText('Je koos Pasta ✓')).toBeVisible(live);
    await expect(page.getByRole('button', { name: /Pasta/ })).toContainText('Jouw keuze');
    await expect(pizza).not.toContainText('Jouw keuze');
    await expect(page.getByText('1 van 2 stemmen binnen')).toBeVisible();
  } finally {
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});
