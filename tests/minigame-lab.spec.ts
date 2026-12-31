import { expect, test, type Page } from '@playwright/test';
import type { MiniGameDefinition } from '../client/src/api';
import { miniGameCatalog } from '../client/src/miniGameCatalog';
import { ContrastAudit } from './contrast-helper';
import { layoutProblems } from './layout-helpers';
import { answerConfirm } from './support/confirm';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const backend = `http://127.0.0.1:${15075 + Number(process.env.FRIENDSQUIZ_E2E_PORT_OFFSET ?? 0)}`;
const phone = { width: 320, height: 568 };

async function signIn(page: Page) {
  expect((await page.request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
}

async function finishAndReveal(page: Page, started = false) {
  if (!started) await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
  await page.getByRole('button', { name: 'Poging afronden', exact: true }).click();
  await answerConfirm(page, true);
  const reveal = page.getByRole('button', { name: 'Bekijk uitslag', exact: true });
  await expect(reveal).toBeFocused();
  await reveal.click();
  await expect(page.locator('.mini-round')).toHaveAttribute('data-stage', 'results');
  await expect(page.getByRole('heading', { name: 'Speluitslag', exact: true })).toBeFocused();
  await expect(page.locator('.mini-award')).toContainText('punten voor jou');
}

test('the bundled mini-game catalog matches the server library', async ({ page }) => {
  await signIn(page);
  const library: MiniGameDefinition[] = await (await page.request.get('/api/host/minigames')).json();
  expect(miniGameCatalog).toEqual(library);
});

test('the lab lists every mini-game with art, description, levels and a QR code', async ({ page }) => {
  await signIn(page);
  await page.goto('/?host=minigames');
  await expect(page.getByRole('heading', { level: 1, name: 'Minigames uitproberen', exact: true })).toBeVisible();
  const cards = page.locator('.lab-card');
  await expect(cards).toHaveCount(miniGameCatalog.length);
  await expect(cards).toHaveCount(12);
  for (const game of miniGameCatalog) {
    const card = page.locator(`.lab-card[data-game="${game.id}"]`);
    await expect(card.getByRole('heading', { level: 2, name: game.name, exact: true })).toBeVisible();
    await expect(card.locator('.lab-description')).toHaveText(game.description);
    await expect(card.locator('img.lab-art, .lab-art').first()).toBeVisible();
    await expect(card.getByRole('radio')).toHaveCount(3);
    await expect(card.getByRole('radio', { checked: true })).toHaveAttribute('value', game.difficulty);
    await expect(card.getByRole('button', { name: /^Probeer hier/ })).toBeVisible();
    await expect(card.getByRole('button', { name: /^QR voor je telefoon/ })).toHaveAttribute('aria-expanded', 'false');
  }
  await expect(page.getByRole('link', { name: /Terug naar de quizbibliotheek/ })).toHaveAttribute('href', '/?host=dashboard');
});

test('quizmasters reach the lab from the library and from the mini-game picker', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/?host=dashboard');
  await page.getByRole('link', { name: 'Minigames uitproberen', exact: true }).click();
  await expect(page).toHaveURL(/\?host=minigames$/);
  await expect(page.locator('.lab-card')).toHaveCount(12);

  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
  await page.getByText('Minigame toevoegen · 12', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Spel uit de bibliotheek', exact: true }).selectOption('maze');
  const popup = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Probeer dit spel uit (nieuw tabblad)', exact: true }).click();
  const lab = await popup;
  await expect(lab).toHaveURL(/\?host=minigames&game=maze$/);
  await expect(lab.locator('.mini-round')).toHaveAttribute('data-game', 'maze');
  await expect(lab.getByRole('radio', { checked: true })).toHaveAttribute('value', 'hard');
});

test('the lab asks signed-out visitors to sign in and shows no games', async ({ page }) => {
  await page.goto('/?host=minigames');
  await expect(page.getByRole('heading', { level: 1, name: 'Minigames uitproberen', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Naar de quizbibliotheek', exact: true })).toBeVisible();
  await expect(page.locator('.lab-card, .mini-round')).toHaveCount(0);
});

for (const game of miniGameCatalog) {
  test(`${game.id} can be started and played to its result in the lab sandbox`, async ({ page }) => {
    await signIn(page);
    await page.goto('/?host=minigames');
    const card = page.locator(`.lab-card[data-game="${game.id}"]`);
    await card.getByRole('radio', { name: 'Uitdagend', exact: true }).check();
    await card.getByRole('button', { name: /^Probeer hier/ }).click();
    await expect(page.locator('.lab-card')).toHaveCount(0);
    const round = page.locator('.mini-round');
    await expect(round).toHaveAttribute('data-game', game.id);
    await expect(round).toHaveAttribute('data-difficulty', 'hard');
    await expect(page.locator('.practice-notice')).toContainText('er wordt niets opgeslagen');
    await finishAndReveal(page);
    await expect(page.locator('.mini-standings, .mini-summary')).toHaveCount(0);
    await page.getByRole('button', { name: 'Nog een keer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeFocused();
    await page.getByRole('button', { name: /Alle minigames/ }).click();
    await expect(card.getByRole('button', { name: /^Probeer hier/ })).toBeFocused();
    await expect(card.getByRole('radio', { name: 'Uitdagend', exact: true })).toBeChecked();
  });
}

test('the price game scores an exact answer and luggage scores a sorted belt', async ({ page }) => {
  await page.goto('/?minigame=price&level=easy');
  await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
  const amounts = (await page.locator('.mini-price-clues > div:not(.mini-price-total) dd').allTextContents()).map(text => Number(text.replace('€', '')));
  expect(amounts).toHaveLength(3);
  await page.getByLabel('Jouw schatting in euro’s', { exact: true }).fill(String(amounts[0] + amounts[1] - amounts[2]));
  await page.getByRole('button', { name: 'Prijs insturen', exact: true }).click();
  await page.getByRole('button', { name: 'Bekijk uitslag', exact: true }).click();
  await expect(page.locator('.mini-price-result')).toContainText('Precies goed!');
  await expect(page.locator('.mini-award strong')).not.toHaveText('+0');

  await page.goto('/?minigame=luggage&level=easy');
  await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
  const belt = page.locator('.mini-conveyor > li');
  const weights = async () => (await belt.locator('.mini-weight b').allTextContents()).map(Number);
  for (let guard = 0; guard < 40; guard++) {
    const order = await weights();
    const unsorted = order.findIndex((weight, index) => index > 0 && weight < order[index - 1]);
    if (unsorted < 0) break;
    await page.getByRole('button', { name: `Koffer ${order[unsorted]} omhoog`, exact: true }).click();
  }
  const sorted = await weights();
  expect(sorted).toEqual([...sorted].sort((a, b) => a - b));
  await page.getByRole('button', { name: 'Koffers insturen', exact: true }).click();
  await page.getByRole('button', { name: 'Bekijk uitslag', exact: true }).click();
  await expect(page.locator('.mini-award strong')).not.toHaveText('+0');
});

test('the banana reflex and the timeline can be played with their own controls', async ({ page }) => {
  await page.goto('/?minigame=banana&level=hard');
  await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
  const tap = page.locator('.mini-reaction.go');
  await expect(tap).toBeVisible({ timeout: 10_000 });
  await tap.click();
  await page.getByRole('button', { name: 'Bekijk uitslag', exact: true }).click();
  await expect(page.locator('.mini-round')).toHaveAttribute('data-stage', 'results');

  await page.goto('/?minigame=blitz&level=easy');
  await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
  await page.getByRole('button', { name: 'Tijdlijn insturen', exact: true }).click();
  await page.getByRole('button', { name: 'Bekijk uitslag', exact: true }).click();
  await expect(page.getByText('Juiste tijdlijn', { exact: true })).toBeVisible();
});

test('the time limit ends an attempt and shows the result', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?minigame=clock&level=easy');
  await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Opnieuw beginnen', exact: true })).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.locator('.mini-round')).toHaveAttribute('data-stage', 'results');
  await expect(page.getByRole('status').filter({ hasText: 'Tijd is om' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Nog een keer', exact: true })).toBeVisible();
});

test('the QR code encodes an absolute sandbox link that works logged out and exposes no host data', async ({ page, browser, baseURL }, info) => {
  await signIn(page);
  await page.goto('/?host=minigames');
  const card = page.locator('.lab-card[data-game="odd"]');
  await card.getByRole('radio', { name: 'Basis', exact: true }).check();
  const toggle = card.getByRole('button', { name: /^QR voor je telefoon/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const qr = card.locator('.lab-qr');
  await expect(qr.locator('svg')).toBeVisible();
  await expect(qr.locator('svg title')).toHaveText('Scan om De vreemde eend op je telefoon te proberen');
  const origin = new URL(page.url()).origin;
  await expect(qr.locator('code')).toHaveText(`${origin}/?minigame=odd&level=easy`);
  await card.getByRole('radio', { name: 'Uitdagend', exact: true }).check();
  const link = `${origin}/?minigame=odd&level=hard`;
  await expect(qr.locator('code')).toHaveText(link);
  await expect(qr.getByRole('link', { name: 'Open in nieuw tabblad' })).toHaveAttribute('href', link);

  const visitor = await browser.newContext({ baseURL, viewport: phone, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const audit = new ContrastAudit(info);
  try {
    const guest = await visitor.newPage();
    const requests: string[] = [];
    guest.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(`${request.method()} ${new URL(request.url()).pathname}`); });
    await guest.goto(link);
    await expect(guest.locator('.mini-round')).toHaveAttribute('data-game', 'odd');
    await expect(guest.locator('.mini-round')).toHaveAttribute('data-difficulty', 'hard');
    await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(guest).toHaveTitle(/De vreemde eend/);
    await expect(guest.locator('.lab-card, .dashboard, .host-invite')).toHaveCount(0);
    await expect(guest.getByRole('link', { name: 'Minigames uitproberen' })).toHaveCount(0);
    const stored = () => guest.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
    const before = await stored();
    await audit.check(guest, 'logged-out sandbox start, 320px');
    await finishAndReveal(guest);
    await audit.check(guest, 'logged-out sandbox result, 320px');
    expect(await stored()).toBe(before);
    expect(requests.filter(request => /\/api\/(host|rooms)/.test(request))).toEqual([]);
    expect(requests.filter(request => !request.startsWith('GET '))).toEqual([]);
    expect(await layoutProblems(guest)).toEqual([]);
  } finally {
    await visitor.close();
    await audit.finish();
  }
});

test('the server marks sandbox links as noindex and leaves the home page alone', async ({ request }) => {
  expect((await request.get(`${backend}/?minigame=banana`)).headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect((await request.get(`${backend}/`)).headers()['x-robots-tag']).toBeUndefined();
});

test('invalid sandbox parameters are handled safely', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });

  await page.goto('/?minigame=banana&level=<script>alert(1)</script>');
  await expect(page.getByRole('radio', { checked: true })).toHaveAttribute('value', 'easy');
  await expect(page.locator('.mini-round')).toHaveAttribute('data-difficulty', 'easy');
  await expect(page).toHaveURL(/\/\?minigame=banana&level=easy$/);

  await page.goto('/?minigame=price&level=expert');
  await expect(page.locator('.mini-round')).toHaveAttribute('data-game', 'price');
  await expect(page).toHaveURL(/\/\?minigame=price&level=easy$/);

  for (const bad of ['nope', '', '__proto__', '../admin', '<img src=x onerror=alert(1)>', 'banana%00']) {
    await page.goto(`/?minigame=${bad}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Deze minigame bestaat niet', exact: true })).toBeVisible();
    await expect(page.locator('.mini-round')).toHaveCount(0);
    await expect(page.locator('.practice-others li')).toHaveCount(12);
    await expect(page.locator('body')).not.toContainText('onerror');
  }
  await page.getByRole('link', { name: 'De vreemde eend', exact: true }).click();
  await expect(page.locator('.mini-round')).toHaveAttribute('data-game', 'odd');
  expect(dialogs).toEqual([]);

  await page.goto('/?host=minigames&game=nope&level=nope');
  await expect(page.locator('.mini-round')).toHaveCount(0);
});

test('the sandbox follows the language and works for English and Spanish', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  await page.goto('/?minigame=clock&level=medium');
  await expect(page.getByRole('radio', { name: 'Standard', exact: true })).toBeChecked();
  await expect(page.getByText('Practice mode: nothing is saved and no points are counted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start my game', exact: true })).toBeVisible();
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'es'));
  await page.goto('/?minigame=clock&level=hard');
  await expect(page.getByText('Modo de práctica: no se guarda nada y no se cuentan puntos.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Difícil', exact: true })).toBeChecked();
  await expect(page.getByRole('heading', { name: 'Siete segundos de calma' })).toBeVisible();
});

test('the lab and the sandbox fit a 320 px phone without sideways scrolling', async ({ browser, baseURL }) => {
  const mobile = await browser.newContext({ baseURL, viewport: phone, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  try {
    const page = await mobile.newPage();
    await signIn(page);
    await page.goto('/?host=minigames');
    await expect(page.locator('.lab-card')).toHaveCount(12);
    expect(await layoutProblems(page)).toEqual([]);
    const card = page.locator('.lab-card[data-game="maze"]');
    await card.getByRole('button', { name: /^QR voor je telefoon/ }).click();
    await expect(card.locator('.lab-qr svg')).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    for (const id of ['luggage', 'price', 'blitz', 'maze', 'odd', 'mole']) {
      await page.goto(`/?host=minigames&game=${id}&level=hard`);
      await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
      await expect(page.locator('.mini-round')).toHaveAttribute('data-game', id);
      expect(await layoutProblems(page), id).toEqual([]);
    }
    await page.goto('/?minigame=sandwich&level=hard');
    await expect(page.locator('.practice-others')).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    await page.goto('/?minigame=nope');
    expect(await layoutProblems(page)).toEqual([]);
  } finally {
    await mobile.close();
  }
});

test('the lab scales up on a television and stays keyboard operable', async ({ browser, baseURL }) => {
  const tv = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  try {
    const page = await tv.newPage();
    await signIn(page);
    await page.goto('/?host=minigames');
    await expect(page.locator('.lab-card')).toHaveCount(12);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const play = page.locator('.lab-card[data-game="banana"] .lab-play');
    await play.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.mini-round h1')).toBeFocused();
    await page.getByRole('button', { name: 'Start mijn spel', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Opnieuw beginnen', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeFocused();
    await page.getByRole('button', { name: /Alle minigames/ }).focus();
    await page.keyboard.press('Space');
    await expect(play).toBeFocused();
  } finally {
    await tv.close();
  }
});

for (const mode of ['light', 'dark'] as const) {
  test(`the lab, the QR panel and the sandbox are axe and contrast clean in ${mode} mode`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.addInitScript(color => localStorage.setItem('roundmates:color-mode', color), mode);
    const audit = new ContrastAudit(info);
    try {
      await page.goto('/?host=minigames');
      await audit.check(page, `${mode}/lab sign-in`);
      await signIn(page);
      await page.goto('/?host=minigames');
      await expect(page.locator('.lab-card')).toHaveCount(12);
      await page.locator('.lab-card[data-game="odd"]').getByRole('button', { name: /^QR voor je telefoon/ }).click();
      await audit.check(page, `${mode}/lab with QR`);
      await page.locator('.lab-card[data-game="color"]').getByRole('button', { name: /^Probeer hier/ }).click();
      await audit.check(page, `${mode}/lab sandbox start`);
      await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
      await audit.check(page, `${mode}/lab sandbox playing`);
      await finishAndReveal(page, true);
      await page.goto('/?minigame=price&level=medium');
      await audit.check(page, `${mode}/public sandbox`);
      await page.goto('/?minigame=nope');
      await audit.check(page, `${mode}/public sandbox missing`);
    } finally {
      await audit.finish();
    }
  });
}
