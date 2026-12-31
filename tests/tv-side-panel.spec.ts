import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const headers = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const trivia = (text: string) => ({
  text, mode: 'trivia' as const, correctAnswer: 'Eend', answers: ['Eend', 'Robot'],
  excludedNames: [], seconds: 30, doublePoints: false, unanimityBonus: false,
});
const quiz = (language?: 'nl' | 'en' | 'es'): Quiz => ({
  title: 'Zijpaneel', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, language,
  rounds: [
    { name: 'Eerste', description: '', multiplier: 1, questions: [trivia('Welk dier zegt kwak?')] },
    { name: 'Tweede', description: '', multiplier: 1, questions: [trivia('Welk dier zegt ook kwak?')] },
  ],
});

async function setup(request: APIRequestContext, language?: 'nl' | 'en' | 'es') {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: quiz(language) })).json();
  const room: RoomAccess = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const join = async (name: string) => {
    const response = await request.post(`${url}/join`, { data: { name } });
    expect(response.status()).toBe(200);
    return (await response.json()).token as string;
  };
  const read = async (token: string): Promise<Game> => (await request.get(url, { headers: headers(token) })).json();
  const control = (action: string, token = room.hostToken) => request.post(`${url}/control`, { headers: headers(token), data: { action } });
  const step = async (action: string) => expect((await control(action)).status(), action).toBe(204);
  return {
    room, join, read, control, step, tvUrl: `/?screen=${room.code}#${room.screenToken}`,
    cleanup: async () => {
      await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
      await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    },
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function tv(browser: Browser, game: Setup) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  await page.goto(game.tvUrl);
  return { page, context };
}

async function host(browser: Browser, game: Setup, request: APIRequestContext, language?: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, storageState: await request.storageState(),
  });
  await context.addInitScript(({ code, token, language }) => {
    localStorage.setItem(`friendsquiz:host:${code}`, token);
    if (language) localStorage.setItem('friendsquiz:language', language);
  }, { code: game.room.code, token: game.room.hostToken, language });
  const page = await context.newPage();
  await page.goto(`/?host=${game.room.code}`);
  return { page, context };
}

const controls = 'button:visible, input:visible, select:visible, textarea:visible, summary:visible, a[href]:visible, [role=slider]:visible';

async function expectQuiet(page: Page, moment: string) {
  await expect(page.locator('.tv-corner'), moment).toBeHidden();
  await expect(page.locator('.tv-stage'), moment).toHaveAttribute('data-panel', 'off');
  await expect(page.locator('.tv-qr, .room-code, .tv-hint, .tv-effects, .connection'), moment).toHaveCount(0, { timeout: 1 });
  await expect(page.locator(controls), moment).toHaveCount(0);
  expect(await page.locator('.tv-main').evaluate(main => main.getBoundingClientRect().width), moment).toBeGreaterThanOrEqual(0.9 * 1920 - 1);
}

async function expectPanel(page: Page, code: string, caption: string, moment: string) {
  const corner = page.locator('.tv-corner');
  await expect(corner, moment).toBeVisible();
  await expect(corner.locator('.tv-caption'), moment).toHaveText(caption);
  await expect(corner.locator('.tv-qr svg'), moment).toBeVisible();
  await expect(corner.locator('.room-code'), moment).toHaveText(code);
  await expect(corner.locator('.tv-url'), moment).toBeVisible();
  await expect(corner.locator('.tv-hint, .tv-effects, .connection, .error'), moment).toHaveCount(0);
  await expect(page.locator(controls), moment).toHaveCount(0);
  const fit = await page.evaluate(() => {
    const box = document.querySelector('.tv-corner')!.getBoundingClientRect();
    return { inside: box.bottom <= innerHeight && box.right <= innerWidth, page: document.documentElement.scrollWidth <= innerWidth };
  });
  expect(fit, moment).toEqual({ inside: true, page: true });
}

const phase = (page: Page, value: string) => expect(page.locator('.tv-stage')).toHaveAttribute('data-phase', value);

test('the TV shows no side panel and no settings in any phase once the quiz has started', async ({ browser, request }) => {
  const game = await setup(request);
  const { page: screen, context } = await tv(browser, game);
  try {
    const [anna, bo] = [await game.join('Anna'), await game.join('Bo')];
    await expect(screen.getByText('2 spelers in de lobby')).toBeVisible();
    await expect(screen.locator('.tv-corner .tv-qr svg')).toBeVisible();
    await expect(screen.locator('.tv-corner .room-code')).toHaveText(game.room.code);
    await expect(screen.locator('.tv-corner .tv-hint')).toContainText('volledig scherm');
    await expect(screen.getByRole('button', { name: 'Geluidseffecten' })).toBeVisible();
    await expect(screen.getByRole('button', { name: 'Schermovergangen' })).toBeVisible();
    await expect(screen.locator('.tv-corner .tv-caption')).toHaveCount(0);

    await game.step('start');
    await phase(screen, 'RoundIntroduction');
    await expectQuiet(screen, 'round introduction');
    await game.step('open');
    await phase(screen, 'QuestionActive');
    await expectQuiet(screen, 'question');
    await game.step('pause');
    await phase(screen, 'Paused');
    await expectQuiet(screen, 'paused');
    await game.step('resume');
    await phase(screen, 'QuestionActive');
    const answers = (await game.read(anna)).answers;
    for (const token of [anna, bo])
      expect((await request.post(`/api/rooms/${game.room.code}/vote`, { headers: headers(token), data: { answerId: answers[0].id } })).status()).toBe(204);
    await game.step('close');
    await phase(screen, 'VotingClosed');
    await expectQuiet(screen, 'voting closed');
    await game.step('reveal');
    await phase(screen, 'ResultsRevealed');
    await expectQuiet(screen, 'results');
    await game.step('leaderboard');
    await phase(screen, 'Leaderboard');
    await expectQuiet(screen, 'leaderboard');
    await game.step('next');
    await phase(screen, 'RoundIntroduction');
    await expectQuiet(screen, 'second round');
    await game.step('open');
    await game.step('close');
    await game.step('reveal');
    await phase(screen, 'ResultsRevealed');
    await expectQuiet(screen, 'last results');
    await game.step('finish');
    await phase(screen, 'GameFinished');
    await expectQuiet(screen, 'finished');
    await game.step('highlights');
    await phase(screen, 'Highlights');
    await expectQuiet(screen, 'highlights');

    await screen.reload();
    await phase(screen, 'Highlights');
    await expectQuiet(screen, 'after reload');
  } finally {
    await context.close();
    await game.cleanup();
  }
});

test('the quizmaster shows the side panel on the TV, hides it again and it survives a reload', async ({ browser, request }, info) => {
  const game = await setup(request);
  const { page: screen, context: screenContext } = await tv(browser, game);
  const { page: quizmaster, context: hostContext } = await host(browser, game, request);
  const toggle = quizmaster.getByRole('button', { name: 'Zijpaneel op tv tonen', exact: true });
  const openMenu = () => quizmaster.getByRole('button', { name: 'Meer opties' }).click();
  const closeMenu = () => quizmaster.getByRole('button', { name: 'Sluiten', exact: true }).click();
  try {
    const anna = await game.join('Anna');
    await game.join('Bo');
    await expect(quizmaster.getByRole('button', { name: 'Meer opties' })).toBeVisible();
    await openMenu();
    await expect(quizmaster.getByRole('heading', { name: 'Menu' })).toBeVisible();
    await expect(toggle).toHaveCount(0);
    await closeMenu();

    await game.step('start');
    await game.step('open');
    await phase(screen, 'QuestionActive');
    await expectQuiet(screen, 'before toggling');
    expect((await game.read(game.room.screenToken)).tvPanel).toBe(false);

    await openMenu();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle).toContainText('uit');
    await expect(quizmaster.getByText('Het zijpaneel toont de QR-code en kamercode voor laatkomers.')).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toContainText('aan');
    await expectPanel(screen, game.room.code, 'Scan om mee te doen', 'panel on during the question');
    expect((await game.read(game.room.screenToken)).tvPanel).toBe(true);
    expect((await game.read(game.room.hostToken)).tvPanel).toBe(true);
    expect((await game.read(anna)).tvPanel ?? false).toBe(false);
    await closeMenu();

    await screen.reload();
    await phase(screen, 'QuestionActive');
    await expectPanel(screen, game.room.code, 'Scan om mee te doen', 'panel on after reload');

    for (const [action, value] of [['close', 'VotingClosed'], ['reveal', 'ResultsRevealed'], ['leaderboard', 'Leaderboard']] as const) {
      await game.step(action);
      await phase(screen, value);
      await expectPanel(screen, game.room.code, 'Scan om mee te doen', value);
    }

    // The running question timer keeps a finite animation alive, so the audits wait for the leaderboard.
    const audit = new ContrastAudit(info);
    await audit.check(screen, 'tv with side panel');
    await openMenu();
    await audit.check(quizmaster, 'quizmaster menu with side-panel toggle');
    await audit.finish();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expectQuiet(screen, 'panel off again');
    await closeMenu();
    await screen.reload();
    await phase(screen, 'Leaderboard');
    await expectQuiet(screen, 'panel off after reload');

    expect((await game.control('showTvPanel')).status()).toBe(204);
    const { page: late, context: lateContext } = await tv(browser, game);
    try {
      await phase(late, 'Leaderboard');
      await expectPanel(late, game.room.code, 'Scan om mee te doen', 'a TV that connects later');
    } finally {
      await lateContext.close();
    }

    await game.step('next');
    await game.step('open');
    await game.step('close');
    await game.step('reveal');
    await game.step('finish');
    await phase(screen, 'GameFinished');
    await expectQuiet(screen, 'finale ignores the setting');
    await openMenu();
    await expect(toggle).toHaveCount(0);
  } finally {
    await screenContext.close();
    await hostContext.close();
    await game.cleanup();
  }
});

test('only the quizmaster controls the side panel and players never receive the setting', async ({ request }) => {
  const game = await setup(request);
  try {
    const anna = await game.join('Anna');
    await game.join('Bo');
    await game.step('start');
    for (const action of ['showTvPanel', 'hideTvPanel']) {
      expect((await game.control(action, anna)).status(), action).toBe(403);
      expect((await game.control(action, game.room.screenToken)).status(), action).toBe(403);
    }
    expect((await game.read(game.room.hostToken)).tvPanel).toBe(false);
    expect((await game.control('showTvPanel')).status()).toBe(204);
    expect((await game.read(game.room.screenToken)).tvPanel).toBe(true);
    expect((await game.read(anna)).tvPanel ?? false).toBe(false);
    expect((await game.control('hideTvPanel')).status()).toBe(204);
    expect((await game.read(game.room.screenToken)).tvPanel).toBe(false);
  } finally {
    await game.cleanup();
  }
});

for (const [language, label, caption, more] of [
  ['en', 'Show side panel on TV', 'Scan to join', 'More options'],
  ['es', 'Mostrar panel lateral en la TV', 'Escanea para entrar', 'Más opciones'],
] as const) {
  test(`the side panel toggle and its content are translated (${language})`, async ({ browser, request }) => {
    const game = await setup(request, language);
    const { page: screen, context: screenContext } = await tv(browser, game);
    const { page: quizmaster, context: hostContext } = await host(browser, game, request, language);
    try {
      await game.join('Anna');
      await game.join('Bo');
      await game.step('start');
      await phase(screen, 'RoundIntroduction');
      await quizmaster.getByRole('button', { name: more }).click();
      const toggle = quizmaster.getByRole('button', { name: label, exact: true });
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expectPanel(screen, game.room.code, caption, language);
    } finally {
      await screenContext.close();
      await hostContext.close();
      await game.cleanup();
    }
  });
}

test('the cast receiver follows the same side panel setting', async ({ page, request }) => {
  const game = await setup(request);
  try {
    await game.join('Anna');
    await game.join('Bo');
    const pairing = await request.post(`/api/rooms/${game.room.code}/screen-code`, { headers: headers(game.room.hostToken) });
    expect(pairing.status()).toBe(200);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/cast-receiver/?test=1');
    expect(await page.evaluate(message => window.__roundmatesCastPair!(message), {
      room: game.room.code, code: (await pairing.json()).pairingCode as string,
    })).toBe(true);
    await expect(page.locator('.tv-corner .room-code')).toHaveText(game.room.code);
    // A Chromecast has no input, so the sound controls are left off the receiver.
    await expect(page.getByRole('button', { name: 'Geluidseffecten' })).toBeHidden();

    await game.step('start');
    await game.step('open');
    await phase(page, 'QuestionActive');
    await expectQuiet(page, 'cast receiver after start');
    expect((await game.control('showTvPanel')).status()).toBe(204);
    await expectPanel(page, game.room.code, 'Scan om mee te doen', 'cast receiver with panel');
    expect((await game.control('hideTvPanel')).status()).toBe(204);
    await expectQuiet(page, 'cast receiver panel hidden again');
  } finally {
    await game.cleanup();
  }
});
