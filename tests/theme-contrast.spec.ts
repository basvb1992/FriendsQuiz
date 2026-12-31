import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { ConcreteAnswerStyle, Control, Game, MiniGameDefinition, Quiz, QuizQuestion, RoomAccess, SavedQuiz, Theme } from '../client/src/api';
import { defaultAppearance, type Appearance, type SavedAppearance } from '../client/src/Appearance';
import { ContrastAudit } from './contrast-helper';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const access = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const themes: Theme[] = ['party', 'neon', 'classic', 'contrast', 'lounge'];
const styles: ConcreteAnswerStyle[] = ['classic', 'gameshow', 'bubbles', 'wanted', 'arcade'];
const night: Appearance = {
  ...defaultAppearance, background: '#242424', surface: '#292929', text: '#f7f4ef',
  muted: '#b0b0b0', accent: '#fd8ea1', accentText: '#1a1a1a', border: '#5f5f5f',
};
const question = (text: string, extra: Partial<QuizQuestion> = {}): QuizQuestion => ({
  text, seconds: 180, doublePoints: true, unanimityBonus: true,
  answers: ['Pizza Margherita', 'Sushi met zalm', 'Verse soep', 'Chocoladetaart'], excludedNames: [],
  ...extra,
});
const quizOf = (theme: Theme, questions: QuizQuestion[], extra: Partial<Quiz> = {}): Quiz => ({
  title: `Contrast rehearsal ${theme}`, theme, draft: false, anonymous: true, hostVotes: false,
  doubleFinale: true, jokers: true, teams: ['Team rood', 'Team blauw'], reactions: true,
  comebackSpotlight: true, lobbyMusic: { mode: 'off' },
  rounds: [{ name: 'Vrienden aan tafel', description: 'Samen kiezen, lachen en punten verdienen.', multiplier: 2, questions }],
  ...extra,
});

test.use({ contextOptions: { reducedMotion: 'reduce' }, trace: 'off', actionTimeout: 20_000, navigationTimeout: 20_000 });
test.describe.configure({ timeout: 600_000 });

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
}

async function saveAppearance(request: APIRequestContext, settings: Appearance) {
  const current: SavedAppearance = await (await request.get('/api/appearance')).json();
  const response = await request.put('/api/host/appearance', {
    headers: { ...csrf, 'If-Match': current.version }, data: settings,
  });
  expect(response.status()).toBe(200);
}

/** The saved appearance is applied after the page renders; audit only once it is in place. */
async function openWithAppearance(page: Page, path: string, custom: boolean) {
  const appearance = page.waitForResponse(response => new URL(response.url()).pathname === '/api/appearance', { timeout: 10_000 });
  await page.goto(path);
  await appearance;
  await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-custom'))).toBe(custom);
}

async function rehearsal(request: APIRequestContext, browser: Browser, baseURL: string | undefined, quiz: Quiz) {
  await login(request);
  const created = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(created.status(), await created.text()).toBe(200);
  const saved: SavedQuiz = await created.json();
  let room: RoomAccess | undefined;
  const contexts: BrowserContext[] = [];
  try {
    const opened = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
    expect(opened.status()).toBe(200);
    room = await opened.json();
    const url = `/api/rooms/${room!.code}`;
    const tokens: string[] = [];
    for (const [index, name] of ['Anna', 'Bram', 'Cato', 'Daan', 'Eva'].entries()) {
      const joined = await request.post(`${url}/join`, { headers: csrf, data: { name, avatar: `mate-${String(index + 1).padStart(2, '0')}` } });
      expect(joined.status()).toBe(200);
      tokens.push((await joined.json()).token);
    }
    const read = async (token = room!.hostToken): Promise<Game> => {
      const response = await request.get(url, { headers: access(token) });
      expect(response.status()).toBe(200);
      return response.json();
    };
    for (const [index, token] of tokens.entries()) expect((await request.post(`${url}/team`, {
      headers: access(token), data: { name: index % 2 ? 'Team blauw' : 'Team rood' },
    })).status()).toBe(204);
    const specs = [
      { role: 'host', token: room!.hostToken, viewport: { width: 1440, height: 1000 }, path: `/?host=${room!.code}` },
      { role: 'player', token: tokens[0], viewport: { width: 390, height: 844 }, path: `/?room=${room!.code}` },
      { role: 'tv', token: room!.screenToken, viewport: { width: 1920, height: 1080 }, path: `/?screen=${room!.code}#${room!.screenToken}` },
    ];
    const views: Array<{ role: string; page: Page }> = [];
    for (const spec of specs) {
      const context = await browser.newContext({
        baseURL, viewport: spec.viewport, reducedMotion: 'reduce',
        isMobile: spec.role === 'player', hasTouch: spec.role === 'player',
      });
      contexts.push(context);
      if (spec.role === 'host') await context.addCookies((await request.storageState()).cookies);
      await context.addInitScript(({ code, role, token, display }) => {
        localStorage.setItem('friendsquiz:language', 'nl');
        localStorage.setItem(`friendsquiz:${role}:${code}`, token);
        if (role === 'host') localStorage.setItem(`friendsquiz:display:${code}`, display);
      }, { code: room!.code, role: spec.role, token: spec.token, display: room!.screenToken });
      const page = await context.newPage();
      await page.goto(spec.path);
      await expect(page.locator('main')).toHaveAttribute('data-theme', quiz.theme);
      await expect(page.locator('.room-phase h1')).toBeVisible();
      views.push({ role: spec.role, page });
    }
    const command = async (action: Control, name?: string) => {
      const response = await request.post(`${url}/control`, { headers: access(room!.hostToken), data: { action, name } });
      expect(response.status(), `${action}: ${await response.text()}`).toBe(204);
    };
    const vote = async (token: string, answerId: string) => expect((await request.post(`${url}/vote`, {
      headers: access(token), data: { answerId, joker: token === tokens[0] },
    })).status()).toBe(204);
    const cleanup = async () => {
      for (const context of contexts) await context.close();
      expect((await request.delete(`/api/host/sessions/${room!.code}`, { headers: csrf })).status()).toBe(204);
      expect((await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
    };
    return { room: room!, url, tokens, read, command, vote, cleanup, views, host: views[0].page, player: views[1].page, tv: views[2].page };
  } catch (error) {
    for (const context of contexts) await context.close();
    if (room) await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    throw error;
  }
}

type Rehearsal = Awaited<ReturnType<typeof rehearsal>>;

test('pixel sampler checks wrapped bubble glyphs and rejects unreadable text', async ({ request, browser, baseURL }, info) => {
  test.setTimeout(120_000);
  const run = await rehearsal(request, browser, baseURL, quizOf('contrast', [
    question('Welke snack wint met bubbles?', { answerStyle: 'bubbles', mode: 'trivia', correctAnswer: 'Pizza Margherita' }),
  ]));
  const audit = new ContrastAudit(info);
  try {
    await run.command('start');
    await run.command('open');
    await expect(run.player.locator('.answer-bubbles')).toBeVisible();
    await run.player.locator('.answer-bubbles button.answer').first().click();
    await expect(run.player.locator('.answer-picked')).toBeVisible();
    await audit.check(run.player, 'pixel-sampler/readable-wrapped-labels');
    expect(audit.pixelChecks).toHaveLength(5);
    expect(audit.pixelChecks.every(finding => finding.ratio !== undefined)).toBe(true);
    await expect(run.tv.locator('.answer-bubbles')).toBeVisible();
    await audit.check(run.tv, 'pixel-sampler/TV-wrapped-labels');
    expect(audit.pixelChecks).toHaveLength(9);
    expect(audit.pixelChecks.every(finding => finding.ratio !== undefined)).toBe(true);
    await audit.finish();

    const label = run.player.locator('.answer-name').filter({ hasText: 'Chocoladetaart' });
    const inline = await label.getAttribute('style');
    // Text painted in the bubble's own colour is unreadable on any palette, light phone or dark TV.
    const sampled = audit.pixelChecks.find(finding => finding.state === 'pixel-sampler/readable-wrapped-labels' && finding.text === 'Chocoladetaart');
    expect(sampled?.background).toMatch(/^#[\da-f]{6}$/);
    try {
      await label.evaluate((node, color) => (node as HTMLElement).style.setProperty('color', color, 'important'), sampled!.background!);
      const negative = new ContrastAudit(info);
      await negative.check(run.player, 'pixel-sampler/unreadable-negative-control');
      expect(negative.failures.some(finding => finding.source === 'pixels' && finding.text === 'Chocoladetaart')).toBe(true);
    } finally {
      await label.evaluate((node, style) => {
        if (style === null) node.removeAttribute('style'); else node.setAttribute('style', style);
      }, inline);
    }
  } finally { await run.cleanup(); }
});

async function scanViews(run: Rehearsal, audit: ContrastAudit, state: string, ready?: string, roles?: string[]) {
  const snapshot = await run.read();
  await expect(run.tv.locator('.tv-stage')).toHaveAttribute('data-phase', snapshot.phase);
  for (const { role, page } of run.views) {
    if (roles && !roles.includes(role)) continue;
    await expect(page.locator('.room-phase h1')).toBeVisible();
    if (ready) await expect(page.locator(ready).first()).toBeVisible();
    if (snapshot.phase === 'Paused' && snapshot.questionMode !== 'minigame')
      await expect(page.getByText('De vraag is gepauzeerd.', { exact: true })).toBeVisible();
    if (snapshot.phase === 'VotingClosed' && snapshot.questionMode !== 'minigame')
      await expect(page.getByText('Stemmen gesloten. Wacht op de uitslag.', { exact: true })).toBeVisible();
    await audit.check(page, `${snapshot.theme}/${state}/${role}`);
  }
}

for (const theme of themes) {
  test(`${theme}: host/mobile player/TV lifecycle, five answer styles and selection states`, async ({ request, browser, baseURL }, info) => {
    test.setTimeout(600_000);
    const audit = new ContrastAudit(info);
    const questions = styles.map((style, index) => question(`Welke snack wint met ${style}?`, {
      answerStyle: style, revealStyle: index === 0 ? 'drumroll' : 'bars', mode: 'trivia', correctAnswer: 'Pizza Margherita',
    }));
    questions.push(question('Wat doen we morgen?', { mode: 'open', answers: [], doublePoints: false }));
    const run = await rehearsal(request, browser, baseURL, quizOf(theme, questions, { bonusFinale: { prompt: 'Bedenk samen de beste overwinningsdans.', pointsCap: 3 } }));
    try {
      await scanViews(run, audit, 'lobby', '.lobby-grid');
      await run.host.getByRole('button', { name: 'Meer opties', exact: true }).click();
      await expect(run.host.getByRole('dialog')).toBeVisible();
      await audit.check(run.host, `${theme}/host-menu-and-backstage`);
      await run.host.keyboard.press('Escape');
      await expect(run.host.getByRole('dialog')).toHaveCount(0);
      await run.tv.keyboard.press('l');
      await expect(run.tv.locator('main')).toHaveAttribute('data-stage', 'light');
      await audit.check(run.tv, `${theme}/TV-light-stage`);
      await run.tv.keyboard.press('l');
      await expect(run.tv.locator('main')).not.toHaveAttribute('data-stage', 'light');
      await run.command('start');
      await scanViews(run, audit, 'round-introduction', '.panel.stage');
      for (const [index, style] of styles.entries()) {
        await run.command('open');
        await scanViews(run, audit, `${style}/unselected`, `.answer-${style}`);
        if (index === 0) {
          await run.player.getByRole('button', { name: /Menu/, exact: true }).click();
          await expect(run.player.getByRole('dialog')).toBeVisible();
          await audit.check(run.player, `${theme}/player-menu`);
          await run.player.keyboard.press('Escape');
          await expect(run.player.getByRole('dialog')).toHaveCount(0);
        }
        const choices = await run.read(run.tokens[0]);
        const pick = run.player.locator(`.answer-${style} button.answer`).first();
        await pick.hover();
        await audit.check(run.player, `${theme}/${style}/hover`);
        await pick.click();
        await expect(pick).toHaveAttribute('aria-pressed', 'true');
        await expect(run.player.locator('.answer-picked')).toBeVisible();
        await audit.check(run.player, `${theme}/${style}/selected-and-disabled-alternatives`);
        for (const [playerIndex, token] of run.tokens.slice(1).entries()) await run.vote(token, choices.answers[playerIndex % 2].id);
        if (index === 0) {
          await run.command('pause');
          await expect(run.player.getByText('De vraag is gepauzeerd.', { exact: true })).toBeVisible();
          await scanViews(run, audit, 'paused', '.notice');
          await run.command('resume');
          await expect(run.player.getByText('De vraag is gepauzeerd.', { exact: true })).toHaveCount(0);
        }
        await run.command('close');
        await expect(run.player.getByText('Stemmen gesloten. Wacht op de uitslag.', { exact: true })).toBeVisible();
        if (index === 0) await scanViews(run, audit, 'voting-closed', '.notice');
        // Mount the real reveal once; audits run reduced-motion only after its
        // spotlight exists, since the app intentionally omits it when mounted reduced.
        if (index === 0) for (const { page } of run.views) await page.emulateMedia({ reducedMotion: 'no-preference' });
        await run.command('reveal');
        if (index === 0) for (const { page } of run.views) {
          await expect(page.locator('.spotlight p')).toBeVisible({ timeout: 10_000 });
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await expect(page.locator('.results')).not.toHaveAttribute('data-playing', 'true');
        }
        await scanViews(run, audit, `${style}/results`, '.results');
        await run.command('leaderboard');
        await scanViews(run, audit, `${style}/leaderboard`, '.leaderboard');
        if (index === 0) {
          await run.command('showAnswerReview', '1');
          await scanViews(run, audit, 'answer-review', '.shared-review', ['host', 'tv']);
          await run.command('closeAnswerReview');
          await expect(run.tv.locator('.shared-review')).toHaveCount(0);
        }
        await run.command('next');
        await expect(run.tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionReady');
        if (index === 0) await scanViews(run, audit, 'question-ready', '.panel.stage');
      }
      await run.command('open');
      await scanViews(run, audit, 'collecting-open-answers', '.panel');
      await run.player.getByLabel('Jouw anonieme antwoord').fill('Naar het strand');
      await run.player.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
      await expect(run.player.getByText('Je antwoord is ingestuurd.', { exact: true })).toBeVisible();
      await audit.check(run.player, `${theme}/open-answer-submitted`);
      for (const [index, token] of run.tokens.slice(1).entries()) expect((await request.post(`${run.url}/suggestion`, {
        headers: access(token), data: { text: ['Naar het bos', 'Naar de film', 'Samen koken', 'Een wandeling'][index] },
      })).status()).toBe(204);
      await run.command('review');
      await expect(run.host.getByRole('button', { name: 'Open de stemronde', exact: true })).toBeVisible();
      await scanViews(run, audit, 'reviewing-open-answers', '.panel');
      await run.host.getByRole('button', { name: 'Bewerken: Naar het strand', exact: true }).click();
      await expect(run.host.getByLabel('Antwoord wijzigen')).toBeVisible();
      await audit.check(run.host, `${theme}/editing-open-answer`);
      await run.host.getByRole('button', { name: 'Annuleren', exact: true }).click();
      await run.command('open');
      await scanViews(run, audit, 'open-answer-voting', '.answer-grid');
      const openChoices = await run.read(run.tokens[0]);
      for (const token of run.tokens) {
        // The joker has already been spent; this is a separate ordinary vote.
        expect((await request.post(`${run.url}/vote`, { headers: access(token), data: { answerId: openChoices.answers[0].id, joker: false } })).status()).toBe(204);
      }
      await run.command('close'); await run.command('reveal');
      await scanViews(run, audit, 'open-answer-results', '.results');
      await run.command('leaderboard'); await run.command('bonusFinale');
      await scanViews(run, audit, 'bonus-finale', '.bonus-finale');
      const bonus = await run.read();
      for (const [index, player] of bonus.players.entries()) expect((await request.post(`${run.url}/bonus-award`, {
        headers: access(run.room.hostToken), data: { playerId: player.id, points: index % 4 },
      })).status()).toBe(204);
      await scanViews(run, audit, 'bonus-awards', '.bonus-finale');
      await run.command('finish');
      await scanViews(run, audit, 'final-podium-and-evening', '.final-stage');
      const scoreboard = await run.tv.context().newPage();
      try {
        await scoreboard.goto(`/?scoreboard=${run.room.code}#${run.room.screenToken}`);
        await expect(scoreboard.locator('main')).toHaveAttribute('data-theme', theme);
        await expect(scoreboard.locator('.scoreboard-grid')).toBeVisible();
        await audit.check(scoreboard, `${theme}/private-scoreboard`);
      } finally { await scoreboard.close(); }
      for (const { role, page } of run.views.filter(view => view.role !== 'tv')) {
        const card = page.getByText('Anonieme avondkaart', { exact: true });
        if (await card.count()) {
          await card.click();
          await audit.check(page, `${theme}/anonymous-night-card/${role}`);
        }
        const history = page.getByText('Alle antwoorden terugkijken', { exact: true });
        await expect(history).toBeVisible();
        await history.click();
        await page.locator('.history-q summary').first().click();
        await expect(page.locator('.history-body').first()).toBeVisible();
        await audit.check(page, `${theme}/answer-history/${role}`);
      }
      await run.command('highlights');
      await scanViews(run, audit, 'highlights', '.recap-slide');
      const highlights = (await run.read()).highlights ?? [];
      for (let index = 1; index < Math.min(highlights.length, 3); index++) {
        await run.command('nextHighlight');
        await scanViews(run, audit, `highlight-${index + 1}`, '.recap-slide');
      }
      await run.command('podium');
      await expect(run.tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'GameFinished');
    } finally {
      await run.cleanup();
      await audit.finish();
    }
  });

  test(`${theme}: all twelve minigame briefings, active watch screens and mobile boards`, async ({ request, browser, baseURL }, info) => {
    test.setTimeout(600_000);
    await login(request);
    const catalog: MiniGameDefinition[] = await (await request.get('/api/host/minigames')).json();
    expect(catalog).toHaveLength(12);
    const audit = new ContrastAudit(info);
    const run = await rehearsal(request, browser, baseURL, quizOf(theme, catalog.map(game =>
      question(game.name, { mode: 'minigame', miniGame: game.id, answers: [], seconds: 120, unanimityBonus: false })
    )));
    try {
      await run.command('start');
      for (const [index, definition] of catalog.entries()) {
        await run.command('open');
        expect(await run.read()).toMatchObject({ phase: 'Paused', miniGameBriefing: true, deadlineUtc: null });
        for (const { page } of run.views) {
          await expect(page.locator('.mini-round')).toHaveAttribute('data-game', definition.id);
          await expect(page.locator('.mini-round')).toHaveAttribute('data-briefing', 'true');
        }
        await expect(run.player.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeDisabled();
        await scanViews(run, audit, `${definition.id}/briefing`, '.mini-round');
        await run.command('resume');
        for (const { page } of run.views) await expect(page.locator('.mini-round')).not.toHaveAttribute('data-briefing', 'true');
        await scanViews(run, audit, `${definition.id}/active-watch-and-player-ready`, '.mini-round');
        await run.player.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
        await expect(run.player.locator('.mini-round')).not.toHaveAttribute('data-stage', 'ready');
        await expect(run.player.locator('.mini-hint')).toBeVisible();
        if (definition.id === 'clock') for (const { page } of run.views)
          await expect(page.locator('.mini-round .countdown, .mini-round .timer-bar')).toHaveCount(0);
        await audit.check(run.player, `${theme}/${definition.id}/mobile-board`);
        if (definition.id === 'socks') {
          // Matching actual server-issued cards exercises the green matched tile labels.
          const known = new Map<number, number[]>();
          for (let tile = 0; tile < 12; tile++) {
            const current = await run.read(run.tokens[0]);
            if (current.miniGame!.stage === 'cover') {
              await expect.poll(async () => (await run.read(run.tokens[0])).miniGame!.stage, { timeout: 5_000 }).not.toBe('cover');
            }
            const turn = await run.read(run.tokens[0]);
            if (turn.miniGame!.matched!.includes(tile)) continue;
            expect((await request.post(`${run.url}/minigame`, {
              headers: access(run.tokens[0]), data: { questionNumber: index + 1, step: turn.miniGame!.step, action: 'choose', choice: tile },
            })).status()).toBe(204);
            const exposed = await run.read(run.tokens[0]);
            const value = exposed.miniGame!.tiles![tile];
            expect(value).toBeGreaterThanOrEqual(0);
            known.set(value, [...known.get(value) ?? [], tile]);
          }
          for (const pair of known.values()) {
            if (pair.length !== 2) continue;
            let current = await run.read(run.tokens[0]);
            if (current.miniGame!.matched!.length) break;
            if (current.miniGame!.stage === 'cover') await expect.poll(async () =>
              (await run.read(run.tokens[0])).miniGame!.stage, { timeout: 5_000 }).not.toBe('cover');
            for (const choice of pair) {
              current = await run.read(run.tokens[0]);
              expect((await request.post(`${run.url}/minigame`, {
                headers: access(run.tokens[0]), data: { questionNumber: index + 1, step: current.miniGame!.step, action: 'choose', choice },
              })).status()).toBe(204);
            }
            break;
          }
          expect((await run.read(run.tokens[0])).miniGame!.matched!.length).toBeGreaterThan(0);
          await run.player.reload();
          await expect(run.player.locator('.mini-tile[data-matched="true"]').first()).toBeVisible();
          await audit.check(run.player, `${theme}/socks/matched-tiles`);
        }
        if (definition.id === 'parade') {
          await expect.poll(async () => (await run.read(run.tokens[0])).miniGame!.stage, { timeout: 10_000 }).toBe('playing');
          await expect(run.player.locator('.mini-grid')).toBeVisible();
          await audit.check(run.player, `${theme}/parade/recall-board`);
        }
        const current = await run.read(run.tokens[0]);
        if (current.miniGame!.stage !== 'done') expect((await request.post(`${run.url}/minigame`, {
          headers: access(run.tokens[0]), data: {
            questionNumber: index + 1, step: current.miniGame!.step,
            action: ['banana', 'clock'].includes(definition.id) ? 'tap' : 'finish',
          },
        })).status()).toBe(204);
        await expect(run.player.locator('.mini-round')).toHaveAttribute('data-stage', 'done');
        await audit.check(run.player, `${theme}/${definition.id}/attempt-finished`);
        await run.command('close'); await run.command('reveal');
        for (const { page } of run.views) await expect(page.locator('.mini-round')).toHaveAttribute('data-stage', 'results');
        // Results share a component; extra price/timeline rows are distinct and also covered.
        if (index === 0 || ['price', 'blitz'].includes(definition.id))
          await scanViews(run, audit, `${definition.id}/results`, '.mini-round');
        await run.command('leaderboard');
        if (index < catalog.length - 1) {
          await run.command('next');
          await expect(run.tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionReady');
        }
      }
      await run.command('finish');
      await scanViews(run, audit, 'minigame-final', '.final-stage');
    } finally {
      await run.cleanup();
      await audit.finish();
    }
  });
}

for (const theme of themes) {
  test(`${theme}: ranking question and dedicated scoreboard`, async ({ request, browser, baseURL }, info) => {
    test.setTimeout(180_000);
    const audit = new ContrastAudit(info);
    const answers = ['Een', 'Twee', 'Drie'];
    const run = await rehearsal(request, browser, baseURL, quizOf(theme, [
      question('Zet de getallen op volgorde.', { mode: 'ranking', answers, doublePoints: false, unanimityBonus: false }),
    ]));
    const scoreboardContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    try {
      const scoreboard = await scoreboardContext.newPage();
      await scoreboard.goto(`/?scoreboard=${run.room.code}#${run.room.screenToken}`);
      await expect(scoreboard.getByRole('heading', { name: 'Nog geen scores', exact: true })).toBeVisible();
      await expect(scoreboard.locator('main')).toHaveAttribute('data-theme', theme);
      await audit.check(scoreboard, `${theme}/scoreboard/lobby`);
      await run.command('start');
      await run.command('open');
      await expect(run.player.locator('.ranking-list')).toBeVisible();
      await scanViews(run, audit, 'ranking/voting', '.panel');
      await run.player.locator('.ranking-list li').last().getByRole('button').first().click();
      await audit.check(run.player, `${theme}/ranking/reordered`);
      await run.player.getByRole('button', { name: 'Volgorde insturen', exact: true }).click();
      await expect(run.player.locator('.ranking-list')).toHaveCount(0);
      await audit.check(run.player, `${theme}/ranking/submitted`);
      const state = await run.read(run.tokens[1]);
      const order = answers.map(name => {
        const answer = state.answers.find(answer => answer.name === name);
        expect(answer).toBeDefined();
        return answer!.id;
      });
      for (const token of run.tokens.slice(1)) expect((await request.post(`${run.url}/vote`, {
        headers: access(token), data: { order },
      })).status()).toBe(204);
      await run.command('close');
      await run.command('reveal');
      await scanViews(run, audit, 'ranking/results', '.results');
      await expect(scoreboard.locator('.shared-order li')).toHaveText(answers);
      await audit.check(scoreboard, `${theme}/scoreboard/ranking-results`);
      await run.command('leaderboard');
      await scanViews(run, audit, 'ranking/leaderboard', '.leaderboard');
      await run.command('showAnswerReview', '1');
      await expect(scoreboard.locator('#scoreboard-result')).toContainText('Samen terugkijken');
      await audit.check(scoreboard, `${theme}/scoreboard/shared-review`);
      await run.command('closeAnswerReview');
      await run.command('finish');
      await scanViews(run, audit, 'ranking/finale', '.final-stage');
      await expect(scoreboard.locator('#scoreboard-result')).toContainText('Laatst onthuld');
      await audit.check(scoreboard, `${theme}/scoreboard/finale`);
    } finally {
      await scoreboardContext.close();
      await run.cleanup();
      await audit.finish();
    }
  });
}

test('global house/night appearance: public pages, guides, join/TV, host library/editor and all admin tabs', async ({ page, request, browser, baseURL }, info) => {
  test.setTimeout(600_000);
  await login(request);
  const original: SavedAppearance = await (await request.get('/api/appearance')).json();
  const audit = new ContrastAudit(info);
  const anonymous = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const guest = await anonymous.newPage();
  page.on('dialog', dialog => void dialog.accept());
  await page.context().addCookies((await request.storageState()).cookies);
  await page.setViewportSize({ width: 1440, height: 1000 });
  try {
    for (const [preset, settings] of [
      ['house', defaultAppearance], ['night', night],
      ['accepted-mid-contrast-accent', { ...defaultAppearance, accent: '#c06080', accentText: '#000000' }],
    ] as const) {
      await saveAppearance(request, settings);
      for (const path of ['/', '/ontdek/', '/borrel/', '/#deelnemers', '/#quizmastergids', '/?join=1', '/?tv=1', '/?tv=check', '/?host=new', '/?host=dashboard', '/?host=admin']) {
        const target = new URL(path, baseURL);
        const current = new URL(guest.url());
        const sameDocument = current.origin === target.origin && current.pathname === target.pathname && current.search === target.search;
        const appearance = guest.waitForResponse(response => new URL(response.url()).pathname === '/api/appearance', { timeout: 10_000 });
        await guest.goto(path);
        if (sameDocument) await guest.reload();
        await appearance;
        await expect(guest.locator('main h1')).toBeVisible();
        await expect.poll(() => guest.evaluate(() => document.documentElement.hasAttribute('data-custom'))).toBe(preset !== 'house');
        if (path === '/ontdek/') {
          const summary = guest.getByText('Wie ziet mijn stem?', { exact: true });
          await summary.click();
          await expect(guest.getByText('Bij anoniem stemmen blijven stemmen anoniem', { exact: false })).toBeVisible();
        }
        if (path === '/borrel/') {
          await guest.getByText('Is alcohol nodig?', { exact: true }).click();
          await expect(guest.getByText('Alcoholvrij werkt precies hetzelfde', { exact: false })).toBeVisible();
        }
        await audit.check(guest, `${preset}/mobile/public${path}`);
        if (path === '/' || path === '/ontdek/' || path === '/borrel/') {
          await openWithAppearance(page, path, preset !== 'house');
          await expect(page.locator('main h1')).toBeVisible();
          await audit.check(page, `${preset}/desktop/public${path}`);
        }
      }
      await openWithAppearance(page, '/?host=dashboard', preset !== 'house');
      await expect(page.getByRole('button', { name: 'Nieuwe quiz', exact: true })).toBeVisible();
      await audit.check(page, `${preset}/host/library`);
      await page.getByText('Kies een quizsjabloon', { exact: true }).click();
      await page.getByRole('button', { name: 'Alle sjablonen tonen', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Gebruik Vriendenavond', exact: true })).toBeVisible();
      await audit.check(page, `${preset}/host/template-library`);
      await page.getByRole('button', { name: 'Gebruik Vriendenavond', exact: true }).click();
      await expect(page.getByLabel('Quiztitel', { exact: true })).toBeVisible();
      await audit.check(page, `${preset}/host/editor`);
      await page.getByLabel('Quiztitel', { exact: true }).fill('');
      await expect(page.locator('.pb-reason')).toHaveAttribute('data-state', 'blocked');
      await audit.check(page, `${preset}/host/editor-blocked-publish`);
      await page.getByLabel('Quiztitel', { exact: true }).fill('Contrast preview');
      await expect(page.locator('.pb-reason')).toHaveAttribute('data-state', 'ready');
      await audit.check(page, `${preset}/host/editor-ready-publish`);
      for (const label of ['Late night', 'Huisfeest', 'Retro TV']) {
        await page.getByRole('button', { name: new RegExp(`^${label}`) }).click();
        await expect(page.locator('.preset-preview h3')).toContainText(label);
        await expect(page.locator('.preset-device')).toHaveCount(2);
        await audit.check(page, `${preset}/host/actual-phone-and-TV-preview/${label}`);
      }
      for (const theme of themes) {
        await page.getByLabel(/^Thema/).selectOption(theme);
        await expect(page.getByLabel(/^Thema/)).toHaveValue(theme);
        for (const style of styles) {
          await page.getByLabel('Antwoordweergave').first().selectOption(style);
          await audit.check(page, `${preset}/host/editor-theme-${theme}/answer-${style}`);
        }
      }
      await page.getByText('Feedback & ideeën', { exact: true }).click();
      await audit.check(page, `${preset}/host/feedback-form`);
      for (const tab of ['overview', 'requests', 'quizmasters', 'support', 'assistant', 'appearance', 'activity', 'contacts']) {
        await openWithAppearance(page, `/?host=admin&tab=${tab}`, preset !== 'house');
        await expect(page.locator(`#admin-panel-${tab}`)).toBeVisible();
        await expect(page.locator('.admin-tabs')).toBeVisible();
        if (tab === 'appearance') {
          await page.getByText('Huisstijl aanpassen', { exact: true }).click();
          await expect(page.getByLabel('Huisstijlvoorbeeld')).toBeVisible();
          for (const preview of ['paper', 'night', 'mono']) {
            await page.getByLabel('Start met een stijl').selectOption(preview);
            await audit.check(page, `${preset}/admin/appearance/local-preview-${preview}`);
          }
          await page.getByRole('button', { name: 'Standaard herstellen', exact: true }).click();
        }
        await audit.check(page, `${preset}/admin/${tab}`);
      }
    }
  } finally {
    await saveAppearance(request, original.settings);
    await anonymous.close();
    await audit.finish();
  }
});
