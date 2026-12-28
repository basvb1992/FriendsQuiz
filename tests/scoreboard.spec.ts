import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz, Theme } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;

for (const theme of ['party', 'neon', 'classic', 'contrast', 'lounge'] satisfies Theme[]) {
  for (const language of ['nl', 'en', 'es'] as const) {
    test(`scoreboard columns stay readable: ${theme}, ${language}`, async ({ page }, info) => {
      const individuals = [
        { name: 'Esmi', score: 32, rank: 1 },
        { name: 'Johan', score: 25, rank: 2 },
        { name: 'AlexandriaMontgomerySmith', score: 12345, rank: 100 },
      ];
      await page.route('**/api/rooms/ABCDEF/scoreboard', route => route.fulfill({ json: {
        theme, quizLanguage: language, individuals, teams: individuals, reviewResult: null, reviewPage: 0,
        lastResult: { number: 13, question: 'Bliksemrangschikking', mode: 'minigame', winners: [],
          distribution: [], correctOrder: null, correctCount: null,
          miniGame: { participants: 2, completed: 2, points: 3 } },
      } }));
      await page.goto('/?scoreboard=ABCDEF#' + 'x'.repeat(43));
      await expect(page.getByRole('table')).toHaveCount(2);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [1011, 1920, 320]) {
        await page.setViewportSize({ width, height: 768 });
        const headers = await page.locator('.scoreboard-panel thead th').evaluateAll(cells => cells.map(cell => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return { text: cell.textContent, lines: range.getClientRects().length };
        }));
        expect(headers, `single-line headers at ${width}px`).toEqual(headers.map(header => ({ ...header, lines: 1 })));
        expect(await page.locator('.scoreboard-panel table').evaluateAll(tables => tables.every(table => {
          const bounds = table.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= innerWidth && table.scrollWidth <= table.clientWidth + 1;
        })), `tables fit at ${width}px`).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `page fits at ${width}px`).toBe(true);
        for (const table of await page.getByRole('table').all()) {
          for (const individual of individuals)
            await expect(table.getByRole('row', { name: new RegExp(individual.name) })).toContainText(String(individual.score));
        }
      }
      const audit = new ContrastAudit(info);
      await audit.check(page, `${theme}/${language}/narrow-scoreboard`);
      await audit.finish();
      if (theme === 'party' && language === 'nl') {
        await page.setViewportSize({ width: 1011, height: 768 });
        await page.screenshot({ path: info.outputPath('scoreboard-columns.png'), fullPage: true });
      }
    });
  }
}

test('a revealed minigame shows its summary and scores without leaking private puzzles', async ({ request, page }) => {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const quiz: Quiz = { title: 'Minigame scorebord', theme: 'party', draft: false, anonymous: true, hostVotes: false,
    doubleFinale: false, rounds: [{ name: 'Spellen', description: '', multiplier: 1, questions: [
      { text: 'Bliksemrangschikking', mode: 'minigame', miniGame: 'blitz', seconds: 120,
        doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] },
    ] }] };
  const savedResponse = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(savedResponse.status()).toBe(200);
  const saved: SavedQuiz = await savedResponse.json();
  const roomResponse = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(roomResponse.status()).toBe(200);
  const room: RoomAccess = await roomResponse.json();
  const base = `/api/rooms/${room.code}`;
  const command = async (action: string, name?: string) => expect((await request.post(`${base}/control`, {
    headers: roomHeaders(room.hostToken), data: { action, name },
  })).status()).toBe(204);
  try {
    const joined = await request.post(`${base}/join`, { data: { name: 'Esmi' } });
    expect(joined.status()).toBe(200);
    const { token } = await joined.json();
    expect((await request.post(`${base}/join`, { data: { name: 'Johan' } })).status()).toBe(200);
    await page.goto(`/?scoreboard=${room.code}#${room.screenToken}`);
    await command('start'); await command('open'); await command('resume');
    expect((await request.post(`${base}/minigame`, {
      headers: roomHeaders(token), data: { questionNumber: 1, step: 0, action: 'start' },
    })).status()).toBe(204);
    const game: Game = await (await request.get(base, { headers: roomHeaders(token) })).json();
    const clues = game.miniGame!.clues!;
    expect(clues.length).toBeGreaterThan(0);
    expect((await request.post(`${base}/minigame`, {
      headers: roomHeaders(token), data: { questionNumber: 1, step: 1, action: 'order', order: clues.map((_, index) => index) },
    })).status()).toBe(204);
    const before = await (await request.get(`${base}/scoreboard`, { headers: roomHeaders(room.screenToken) })).json();
    expect(before).toMatchObject({ individuals: [], lastResult: null });
    await command('close'); await command('reveal');
    const result = await (await request.get(`${base}/scoreboard`, { headers: roomHeaders(room.screenToken) })).json();
    expect(result.lastResult).toMatchObject({ mode: 'minigame', miniGame: { participants: 1, completed: 1 } });
    expect(JSON.stringify(result)).not.toMatch(/playerId|token|tiles|target|estimate|individualVotes/);
    for (const clue of clues) expect(JSON.stringify(result)).not.toContain(clue.dutch);
    await expect(page.locator('.shared-answer-summary')).toContainText('1 van 1 spelers uitgespeeld');
    await expect(page.getByText('Geen winnend antwoord onthuld.', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('row', { name: /Esmi/ })).toBeVisible();
    await page.reload();
    await expect(page.locator('.shared-answer-summary')).toContainText('1 van 1 spelers uitgespeeld');
    await command('showAnswerReview', '1');
    await expect(page.locator('#scoreboard-result')).toContainText('Samen terugkijken');
    await expect(page.locator('.shared-answer-summary')).toContainText('1 van 1 spelers uitgespeeld');
  } finally {
    expect((await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('scoreboard requires room credentials and exposes only revealed scores across reconnects', async ({ request, page }) => {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const question = (text: string) => ({ text, mode: 'trivia' as const, answers: ['Correct', 'Wrong'],
    correctAnswer: 'Correct', seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [] });
  const quiz: Quiz = { title: 'Scoreboard', theme: 'neon', draft: false, anonymous: true, hostVotes: false,
    doubleFinale: false, jokers: false, bonusFinale: { prompt: 'Bonus', pointsCap: 3 },
    teams: ['Red', 'Blue'], rounds: [{ name: 'Round', description: '', multiplier: 1,
      questions: [question('First public question'), question('SECRET second question')] }] };
  const savedResponse = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(savedResponse.status()).toBe(200);
  const saved = await savedResponse.json();
  const created = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(created.status()).toBe(200);
  const room = await created.json();
  const base = `/api/rooms/${room.code}`;
  const endpoint = `${base}/scoreboard`;
  const join = async (name: string) => (await (await request.post(`${base}/join`, { data: { name } })).json()).token as string;
  const alice = await join('Alice');
  const bob = await join('Bob');
  for (const [token, name] of [[alice, 'Red'], [bob, 'Blue']])
    expect((await request.post(`${base}/team`, { headers: roomHeaders(token), data: { name } })).status()).toBe(204);
  const read = (token: string, context: APIRequestContext = request) => context.get(endpoint, { headers: roomHeaders(token) });
  const command = async (action: string) => expect((await request.post(`${base}/control`, {
    headers: roomHeaders(room.hostToken), data: { action },
  })).status()).toBe(204);
  expect((await request.get(endpoint)).status()).toBe(401);
  expect((await request.get(`${endpoint}?token=${room.screenToken}`)).status()).toBe(401);
  expect((await read('x'.repeat(43))).status()).toBe(401);
  const before = await read(room.screenToken);
  expect(before.headers()['cache-control']).toContain('no-store');
  expect(await before.json()).toMatchObject({ individuals: [], teams: [], lastResult: null });
  await page.goto(`/?scoreboard=${room.code}#${room.screenToken}`);
  await expect(page.getByRole('heading', { name: 'Nog geen scores' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await command('start');
  await command('open');
  const game = await (await request.get(base, { headers: roomHeaders(alice) })).json();
  const correct = game.answers.find((answer: { name: string }) => answer.name === 'Correct').id;
  expect((await request.post(`${base}/vote`, { headers: roomHeaders(alice), data: { answerId: correct } })).status()).toBe(204);
  expect(JSON.stringify(await (await read(room.screenToken)).json())).not.toContain('Correct');
  await command('close');
  expect((await (await read(room.screenToken)).json()).lastResult).toBeNull();
  await command('reveal');
  await expect(page.getByRole('heading', { name: 'Individuele stand' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Teamstand' })).toBeVisible();
  await expect(page.locator('.shared-chart')).toContainText('Correct');
  await expect(page.locator('.shared-chart')).toContainText('Wrong');
  await expect(page.locator('.shared-chart')).toContainText('100%');
  await expect(page.getByRole('row', { name: /Alice/ })).toContainText('1');
  await expect(page.locator('.scoreboard-page .sr-only')).toContainText('De stand is bijgewerkt.');
  await page.context().setOffline(true);
  try {
    await expect(page.locator('.scoreboard-status')).toContainText('Verbinding verbroken', { timeout: 10000 });
  } finally {
    await page.context().setOffline(false);
  }
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.scoreboard-status')).toContainText('Wordt automatisch bijgewerkt');
  const first = await (await read(room.screenToken)).json();
  expect(first).toMatchObject({ lastResult: { question: 'First public question', winners: ['Correct'] },
    individuals: expect.arrayContaining([expect.objectContaining({ name: 'Alice', score: 1 })]),
    teams: expect.arrayContaining([expect.objectContaining({ name: 'Red', score: 1 })]) });
  expect(JSON.stringify(first)).not.toMatch(/individualVotes|playerId|token|SECRET/);
  expect(first.lastResult.distribution).toEqual([
    { name: 'Correct', votes: 1, winner: true }, { name: 'Wrong', votes: 0, winner: false },
  ]);
  await command('next');
  await command('open');
  const during = await (await read(room.screenToken)).json();
  expect(during).toEqual(first);
  await page.reload();
  await expect(page.getByText('First public question')).toBeVisible();
  await expect(page.getByText('SECRET second question')).toHaveCount(0);
  await command('close');
  await command('reveal');
  await expect(page.getByText('SECRET second question')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await command('bonusFinale');
  const award = async (name: string, points: number) => {
    const playerId = game.players.find((player: { name: string }) => player.name === name).id;
    expect((await request.post(`${base}/bonus-award`, {
      headers: roomHeaders(room.hostToken), data: { playerId, points },
    })).status()).toBe(204);
  };
  await award('Alice', 3);
  const pending = await (await read(room.screenToken)).json();
  expect(pending.individuals.find((row: { name: string }) => row.name === 'Alice').score).toBe(1);
  expect(pending.teams.find((row: { name: string }) => row.name === 'Red').score).toBe(1);
  await award('Bob', 0);
  await command('finish');
  const final = await (await read(room.screenToken)).json();
  expect(final.individuals.find((row: { name: string }) => row.name === 'Alice').score).toBe(4);
  expect(final.teams.find((row: { name: string }) => row.name === 'Red').score).toBe(4);
  expect((await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.scoreboard-status')).toContainText('Geen toegang');
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('scoreboard reports missing access without controls and supports English on a narrow screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/?scoreboard=ABCDEF');
  await expect(page.getByRole('heading', { name: 'Scoreboard' })).toBeVisible();
  await expect(page.locator('.scoreboard-status')).toContainText('valid screen key');
  await expect(page.getByRole('button')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('a revealed ranking shows its correct order on the scoreboard and shared review', async ({ request, page }) => {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const quiz: Quiz = { title: 'Rangschikking', theme: 'party', draft: false, anonymous: true, hostVotes: false,
    doubleFinale: false, rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [
      { text: 'Zet op volgorde', mode: 'ranking', answers: ['Een', 'Twee', 'Drie'], seconds: 60,
        doublePoints: false, unanimityBonus: false, excludedNames: [] },
    ] }] };
  const saved = await (await request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const base = `/api/rooms/${room.code}`;
  const command = (action: string, name?: string) => request.post(`${base}/control`, {
    headers: roomHeaders(room.hostToken), data: { action, name },
  });
  try {
    const players = await Promise.all(['Anna', 'Bram'].map(async name =>
      (await (await request.post(`${base}/join`, { data: { name } })).json()).token as string));
    expect((await command('start')).status()).toBe(204);
    expect((await command('open')).status()).toBe(204);
    const state = await (await request.get(base, { headers: roomHeaders(players[0]) })).json();
    const order = ['Een', 'Twee', 'Drie'].map(name => state.answers.find((item: { name: string }) => item.name === name).id);
    expect((await request.post(`${base}/vote`, { headers: roomHeaders(players[0]), data: { order } })).status()).toBe(204);
    expect((await command('close')).status()).toBe(204);
    expect((await command('reveal')).status()).toBe(204);
    await page.goto(`/?scoreboard=${room.code}#${room.screenToken}`);
    await expect(page.locator('.shared-order li')).toHaveText(['Een', 'Twee', 'Drie']);
    await expect(page.locator('.shared-answer-summary')).toContainText('1 goed');
    expect((await command('showAnswerReview', '1')).status()).toBe(204);
    const review = await (await request.get(base, { headers: roomHeaders(room.screenToken) })).json();
    expect(review.reviewAnswer).toMatchObject({ correctOrder: ['Een', 'Twee', 'Drie'], correctCount: 1, individualVotes: null });
  } finally {
    await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});
