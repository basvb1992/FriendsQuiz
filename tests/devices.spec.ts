import { devices, expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { layoutProblems } from './layout-helpers';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const live = { timeout: 15_000 };
test.use({ actionTimeout: 20_000 });
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });

type Context = NonNullable<Parameters<Browser['newContext']>[0]>;
const mobile = (width: number, height: number): Context => ({ viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const screens: [string, Context][] = [
  ['Galaxy Fold folded 280x653', mobile(280, 653)],
  ['iPhone SE 320x568', devices['iPhone SE']],
  ['Galaxy S5 360x640', devices['Galaxy S5']],
  ['iPhone 13 390x664', devices['iPhone 13']],
  ['Pixel 7 412x839', devices['Pixel 7']],
  ['iPhone 14 Pro Max 430x740', devices['iPhone 14 Pro Max']],
  ['iPhone 13 landscape 750x342', devices['iPhone 13 landscape']],
  ['Pixel 7 landscape 863x360', devices['Pixel 7 landscape']],
  ['Galaxy Tab S4 712x1138', devices['Galaxy Tab S4']],
  ['iPad Mini 768x1024', devices['iPad Mini']],
  ['iPad Mini landscape 1024x768', devices['iPad Mini landscape']],
  ['laptop 1366x768', { viewport: { width: 1366, height: 768 } }],
  ['desktop 1920x1080', { viewport: { width: 1920, height: 1080 } }],
];

const question = (text: string, mode: 'majority' | 'ranking' | 'herd', answers: string[]) =>
  ({ text, mode, answers, seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [] });
const quizOf = (title: string): Quiz => ({ title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, jokers: false, rounds: [
  { name: 'Eerste ronde', description: '', multiplier: 1, questions: [
    question('Kies A of B', 'majority', ['A', 'B']),
    question('Een twee drie', 'ranking', ['Een', 'Twee', 'Drie']),
    question('Noem een kleur', 'herd', []),
  ] },
] });

let editorSession: Awaited<ReturnType<APIRequestContext['storageState']>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL });
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  editorSession = await request.storageState();
  await request.dispose();
});

for (const [label, options] of screens) {
  test(`every screen fits on ${label}`, async ({ browser, playwright, baseURL }, testInfo) => {
    test.setTimeout(240_000);
    const slug = label.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const shot = (page: Page, name: string) => page.screenshot({ path: testInfo.outputPath(`${slug}--${name}.png`), scale: 'css' });
    const fits = async (pages: Record<string, Page>, moment: string, layout?: Parameters<typeof layoutProblems>[1]) => {
      for (const [who, page] of Object.entries(pages)) {
        const found = await layoutProblems(page, layout);
        if (found.length) {
          await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
          await shot(page, `problem-${moment.replace(/\W+/g, '-')}-${who}`);
        }
        expect.soft(found, `${moment}: ${who}`).toEqual([]);
      }
    };
    const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
    const hostContext = await browser.newContext({ ...options, baseURL, storageState: editorSession });
    const playerContext = await browser.newContext({ ...options, baseURL });
    const problems: string[] = [];
    let saved: SavedQuiz | undefined;
    let code = '';
    try {
      const host = await hostContext.newPage();
      const player = await playerContext.newPage();
      for (const [who, page] of [['quizmaster', host], ['player', player]] as const) {
        page.on('pageerror', error => problems.push(`${who}: ${error.message}`));
        page.on('response', response => { if (response.status() >= 500) problems.push(`${who}: ${response.status()} ${response.url()}`); });
      }
      host.on('dialog', dialog => void dialog.accept());
      const title = `Schermen ${slug} ${Date.now()}`;
      saved = await (await editor.post('/api/host/quizzes', { headers: csrf, data: quizOf(title) })).json();

      // Public pages and the join and TV set-up screens.
      for (const path of ['/', '/ontdek/', '/borrel/', '/?join=1', '/?tv=1', '/?tv=check']) {
        const response = await player.goto(path);
        expect(response?.status(), path).toBe(200);
        await player.waitForLoadState('networkidle');
        await fits({ [path]: player }, path, { taps: false, sticky: false });
        const height = await player.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < height; y += Math.max(200, (await player.evaluate(() => innerHeight)) - 80)) {
          await player.evaluate(offset => scrollTo(0, offset), y);
          expect(await layoutProblems(player, { taps: false, sticky: false }), `${path} at ${y}px`).toEqual([]);
        }
        if (path === '/') await shot(player, 'promo');
      }

      // The library, the editor and every administrator tab.
      await host.goto('/?host=dashboard');
      const row = host.getByRole('listitem').filter({ has: host.getByRole('heading', { name: title, exact: true }) });
      await expect(row).toBeVisible(live);
      await fits({ quizmaster: host }, 'library', { scroll: true });
      await shot(host, 'library');
      await button(host, 'Nieuwe quiz').click();
      await expect(host.getByLabel('Quiztitel')).toBeVisible(live);
      await fits({ quizmaster: host }, 'quiz editor', { scroll: true });
      await shot(host, 'editor');
      await host.goto('/?host=admin');
      const tabs = host.getByRole('tab');
      await expect(tabs.first()).toBeVisible(live);
      for (const [index, name] of (await tabs.allInnerTexts()).entries()) {
        await tabs.nth(index).click();
        await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
        await host.waitForTimeout(150);
        await fits({ quizmaster: host }, `administrator tab ${name.trim()}`, { taps: false, scroll: true });
        if (index === 0) await shot(host, 'admin');
      }

      // The start-up guide and the cockpit.
      await host.goto('/?host=dashboard');
      await button(row, 'Spelen').click();
      const guide = host.getByRole('region', { name: 'Voordat jullie beginnen', exact: true });
      await expect(guide).toBeVisible(live);
      code = new URL(host.url()).searchParams.get('host')!;
      await fits({ quizmaster: host }, 'guide step 1', { scroll: true });
      await shot(host, 'guide-1');
      await guide.getByRole('radio', { name: 'Chrome-tabblad casten', exact: true }).check();
      await expect(guide.getByRole('heading', { level: 3 })).toContainText('Stap 1 van 5');
      for (let step = 2; step <= 5; step++) {
        await button(host, 'Volgende stap').click();
        await expect(guide.getByRole('heading', { level: 3 })).toContainText(`Stap ${step} van 5`);
        await fits({ quizmaster: host }, `guide step ${step}`, { scroll: true });
        if (step === 3) await shot(host, 'guide-3');
      }
      await button(host, 'Klaar, naar de lobby').click();
      await expect(guide).toHaveCount(0);

      const hostToken = await host.evaluate(c => localStorage.getItem(`friendsquiz:host:${c}`)!, code);
      const room = { code, hostToken } as RoomAccess;
      const read = async (token: string): Promise<Game> => (await editor.get(`/api/rooms/${code}`, { headers: roomHeader(token) })).json();
      const advance = async (name: string, next: string | RegExp) => {
        await button(host, name).click();
        const phase = async () => (await read(room.hostToken)).phase;
        if (typeof next === 'string') await expect.poll(phase, live).toBe(next); else await expect.poll(phase, live).toMatch(next);
      };
      const rivals = await Promise.all(['Anna', 'Bram', 'Cato'].map(async name =>
        (await (await editor.post(`/api/rooms/${code}/join`, { headers: csrf, data: { name, avatar: 'star' } })).json()).token as string));

      await player.goto(`/?room=${code}`);
      await fits({ player }, 'join form', { scroll: true });
      await shot(player, 'join');
      await player.getByLabel('Je naam').fill('Telefoon');
      await button(player, 'Meedoen').click();
      await expect(player.getByRole('heading', { name: 'Je zit aan tafel.' })).toBeVisible(live);
      await expect.poll(async () => (await read(room.hostToken)).players.length, live).toBe(4);
      await fits({ quizmaster: host, player }, 'lobby', { scroll: true });
      await shot(host, 'cockpit-lobby');
      await shot(player, 'player-lobby');

      await advance('Start quiz', /^(RoundIntroduction|QuestionReady)$/);
      await fits({ quizmaster: host, player }, 'round introduction', { scroll: true });
      const answerOf = async (token: string, name: string) => (await read(token)).answers.find(answer => answer.name === name)!.id;
      const vote = async (token: string, answerId: string) =>
        expect((await editor.post(`/api/rooms/${code}/vote`, { headers: roomHeader(token), data: { answerId } })).status()).toBe(204);

      // Question 1: majority vote.
      await advance('Open de vraag', 'QuestionActive');
      await expect(player.getByRole('heading', { level: 1 })).toContainText('Kies A of B', live);
      await fits({ quizmaster: host, player }, 'majority question', { scroll: true });
      await shot(player, 'player-majority');
      await shot(host, 'cockpit-question');
      await Promise.all(rivals.map(async token => vote(token, await answerOf(token, 'B'))));
      await button(player, 'A').click();
      await expect.poll(async () => (await read(room.hostToken)).voteCount, live).toBe(4);
      await advance('Stemmen sluiten', 'VotingClosed');
      await advance('Onthul de uitslag', 'ResultsRevealed');
      await expect(player.getByLabel('Stemverdeling')).toBeVisible(live);
      await fits({ quizmaster: host, player }, 'majority result', { scroll: true });
      await shot(player, 'player-result');
      await advance('Toon scorebord', 'Leaderboard');
      await fits({ quizmaster: host, player }, 'scoreboard', { scroll: true });
      await shot(player, 'player-scoreboard');

      // Question 2: ranking.
      await advance('Volgende vraag', /^(RoundIntroduction|QuestionReady)$/);
      await advance('Open de vraag', 'QuestionActive');
      await expect(button(player, 'Volgorde insturen')).toBeVisible(live);
      await fits({ quizmaster: host, player }, 'ranking question', { scroll: true });
      await shot(player, 'player-ranking');
      await player.getByRole('button', { name: /^Verplaats .+ omhoog$/ }).and(player.locator(':enabled')).first().click();
      await button(player, 'Volgorde insturen').click();
      await expect(player.getByText('Je volgorde is ingestuurd.')).toBeVisible(live);
      await advance('Stemmen sluiten', 'VotingClosed');
      await advance('Onthul de uitslag', 'ResultsRevealed');
      await fits({ quizmaster: host, player }, 'ranking result', { scroll: true });
      await advance('Toon scorebord', 'Leaderboard');

      // Question 3: everyone types an answer.
      await advance('Volgende vraag', /^(RoundIntroduction|QuestionReady)$/);
      await advance('Open de vraag', 'QuestionActive');
      await player.getByLabel('Jouw antwoord', { exact: true }).fill('Rood');
      await fits({ quizmaster: host, player }, 'typed question', { scroll: true });
      await shot(player, 'player-herd');
      await button(player, 'Antwoord insturen').click();
      await expect(player.getByText('Je antwoord: Rood ✓')).toBeVisible(live);
      await advance('Antwoorden sluiten', 'VotingClosed');
      await advance('Onthul de uitslag', 'ResultsRevealed');
      await fits({ quizmaster: host, player }, 'typed result', { scroll: true });
      await shot(player, 'player-herd-result');
      await advance('Toon scorebord', 'Leaderboard');
      await advance('Naar de finale', 'GameFinished');
      await expect(player.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible(live);
      await player.waitForTimeout(2500);
      await fits({ quizmaster: host, player }, 'podium', { scroll: true });
      await shot(player, 'player-podium');
      await shot(host, 'cockpit-podium');
      await advance('Toon hoogtepunten', 'Highlights');
      await fits({ quizmaster: host, player }, 'highlights', { scroll: true });
      await shot(host, 'cockpit-highlights');
      expect(problems).toEqual([]);
    } finally {
      await Promise.all([hostContext.close(), playerContext.close()]);
      if (code) await editor.delete(`/api/host/sessions/${code}`, { headers: csrf });
      if (saved) await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
      await editor.dispose();
    }
  });
}

const tvSizes: [string, number, number][] = [['HD 1280x720', 1280, 720], ['laptop on HDMI 1366x768', 1366, 768], ['Full HD 1920x1080', 1920, 1080],
  ['ultrawide 2560x1080', 2560, 1080], ['16:10 laptop 1440x900', 1440, 900], ['3:2 tablet 1368x912', 1368, 912],
  ['old 4:3 projector 1024x768', 1024, 768], ['5:4 monitor 1280x1024', 1280, 1024], ['4K at 200% 1920x1080', 1920, 1080]];

test('the TV screen never needs scrolling on common TV and projector sizes', async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(240_000);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const contexts = await Promise.all(tvSizes.map(([, width, height], index) =>
    browser.newContext({ baseURL, viewport: { width, height }, deviceScaleFactor: index === tvSizes.length - 1 ? 2 : 1 })));
  const problems: string[] = [];
  let saved: SavedQuiz | undefined;
  let code = '';
  try {
    const quiz = quizOf(`Tv-maten ${Date.now()}`);
    quiz.rounds[0].questions[0].answers = ['Een flink lang antwoord dat leesbaar moet blijven', 'Kort', 'Een derde mogelijkheid', 'Vierde'];
    const created = await editor.post('/api/host/quizzes', { headers: csrf, data: quiz });
    expect(created.status(), await created.text()).toBe(200);
    saved = await created.json();
    const opened = await editor.post(`/api/host/quizzes/${saved!.id}/play`, { headers: csrf });
    expect(opened.status(), await opened.text()).toBe(200);
    const room: RoomAccess = await opened.json();
    code = room.code;
    const read = async (token: string): Promise<Game> => (await editor.get(`/api/rooms/${code}`, { headers: roomHeader(token) })).json();
    const control = async (action: string) =>
      expect((await editor.post(`/api/rooms/${code}/control`, { headers: roomHeader(room.hostToken), data: { action } })).status()).toBe(204);
    const join = (from: number, to: number) => Promise.all(Array.from({ length: to - from }, async (_, index) => {
      const data = { name: `Een lange spelersnaam ${from + index + 1}`, avatar: 'star' };
      const joined = await editor.post(`/api/rooms/${code}/join`, { headers: csrf, data });
      expect(joined.status(), await joined.text()).toBe(200);
      return (await joined.json()).token as string;
    }));
    const tokens = await join(0, 24);
    const tvs = await Promise.all(contexts.map(async (context, index) => {
      const page = await context.newPage();
      page.on('pageerror', error => problems.push(`${tvSizes[index][0]}: ${error.message}`));
      await page.goto(`/?screen=${code}#${room.screenToken}`);
      return page;
    }));
    const slug = (index: number) => tvSizes[index][0].replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const noScroll = async (moment: string) => {
      for (const [index, page] of tvs.entries()) {
        const sizes = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, ih: innerHeight, iw: innerWidth }));
        expect.soft(sizes.w, `${moment}: ${tvSizes[index][0]} is wider than the screen`).toBeLessThanOrEqual(sizes.iw);
        expect.soft(sizes.h, `${moment}: ${tvSizes[index][0]} needs vertical scrolling`).toBeLessThanOrEqual(sizes.ih + 1);
        const cut = await page.evaluate(() => {
          const found: string[] = [];
          const main = document.querySelector<HTMLElement>('.tv-stage .tv-main');
          if (main && main.scrollHeight > main.clientHeight + 1) found.push(`main content is cut off (${main.scrollHeight}px in ${main.clientHeight}px)`);
          for (const el of document.querySelectorAll<HTMLElement>('.tv-stage .answer, .tv-stage .leaderboard li, .tv-stage .podium-step, .tv-stage .winner-line'))
            if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
              found.push(`"${(el.textContent ?? '').trim().slice(0, 40)}" is cut off`);
          for (const el of document.querySelectorAll<HTMLElement>('.tv-stage .tv-corner, .tv-stage .tv-qr')) {
            const box = el.getBoundingClientRect();
            if (box.bottom > innerHeight + 1 || box.right > innerWidth + 1) found.push(`${el.className} leaves the screen`);
          }
          return found;
        });
        expect.soft(cut.join(' | '), `${moment}: ${tvSizes[index][0]} clips content`).toBe('');
        await page.screenshot({ path: testInfo.outputPath(`tv-${slug(index)}-${moment.replace(/\W+/g, '-')}.png`) });
      }
    };
    await Promise.all(tvs.map(page => expect(page.getByText('24 spelers in de lobby')).toBeVisible(live)));
    await noScroll('lobby');
    await join(24, 50);
    await Promise.all(tvs.map(page => expect(page.getByText('50 spelers in de lobby')).toBeVisible(live)));
    await noScroll('full room');
    await control('start');
    await control('open');
    await Promise.all(tvs.map(page => expect(page.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionActive', live)));
    await noScroll('question');
    const answers = (await read(tokens[0])).answers;
    await Promise.all(tokens.map((token, index) =>
      editor.post(`/api/rooms/${code}/vote`, { headers: roomHeader(token), data: { answerId: answers[index % answers.length].id } })));
    await expect.poll(async () => (await read(room.hostToken)).voteCount, live).toBe(24);
    await control('close');
    await control('reveal');
    await Promise.all(tvs.map(page => expect(page.locator('.tv-stage')).toHaveAttribute('data-phase', 'ResultsRevealed', live)));
    await noScroll('result');
    await control('leaderboard');
    await Promise.all(tvs.map(page => expect(page.locator('.tv-stage')).toHaveAttribute('data-phase', 'Leaderboard', live)));
    await noScroll('scoreboard');
    await control('finish');
    await Promise.all(tvs.map(page => expect(page.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible(live)));
    await tvs[0].waitForTimeout(3000);
    await noScroll('podium');
    expect(problems).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    if (code) await editor.delete(`/api/host/sessions/${code}`, { headers: csrf });
    if (saved) await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    await editor.dispose();
  }
});
