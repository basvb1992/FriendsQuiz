import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const headers = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const quiz: Quiz = {
  title: 'Hosting rehearsal', theme: 'party', draft: false, anonymous: true, hostVotes: false,
  doubleFinale: false, teams: ['Red', 'Blue'], rounds: [
    { name: 'First', description: '', multiplier: 1, questions: [
      { text: 'Which animal says quack?', mode: 'trivia', correctAnswer: 'Duck',
        answers: ['Duck', 'Robot'], excludedNames: [], seconds: 30, doublePoints: false, unanimityBonus: false },
    ] },
    { name: 'Second', description: '', multiplier: 1, questions: [
      { text: 'BACKSTAGE SECRET: invent a party snack', mode: 'open', answers: [],
        excludedNames: [], seconds: 45, doublePoints: false, unanimityBonus: false },
    ] },
  ],
};

async function setup(request: APIRequestContext) {
  expect((await request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const join = async (name: string) => {
    const response = await request.post(`${url}/join`, { data: { name } });
    expect(response.status()).toBe(200);
    return (await response.json()).token as string;
  };
  const read = async (token: string): Promise<Game> => (await request.get(url, { headers: headers(token) })).json();
  const control = (action: string, token = room.hostToken, name?: string) =>
    request.post(`${url}/control`, { headers: headers(token), data: { action, name } });
  return { room, url, join, read, control, cleanup: async () => {
    await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  } };
}

test('ready signals, locked joining and conversation starters are scoped and score-free', async ({ request, playwright, baseURL }) => {
  const game = await setup(request);
  const stranger = await playwright.request.newContext({ baseURL });
  try {
    const [a, b] = await Promise.all([game.join('Anna'), game.join('Bo')]);
    const first = await game.read(a);
    expect(first.readyPlayers).toEqual([]);
    expect(first.joiningLocked).toBe(false);
    const ready = (token: string, value: boolean) => request.post(`${game.url}/ready`, { headers: headers(token), data: { ready: value } });
    expect((await request.post(`${game.url}/ready`, { headers: csrf, data: { ready: true } })).status()).toBe(401);
    for (const data of [{}, { ready: null }, { ready: 'yes' }]) {
      expect((await request.post(`${game.url}/ready`, { headers: headers(a), data })).status()).toBe(400);
    }
    expect((await request.post(`${game.url}/ready`, { headers: { 'X-FriendsQuiz-Room': a }, data: { ready: true } })).status()).toBe(403);
    expect((await ready(game.room.screenToken, true)).status()).toBe(403);
    expect((await ready(game.room.hostToken, true)).status()).toBe(403);
    for (const response of await Promise.all([ready(a, true), ready(a, true), ready(b, true)])) expect(response.status()).toBe(204);
    expect((await game.read(game.room.hostToken)).readyPlayers.sort()).toEqual([
      first.myPlayerId!, (await game.read(b)).myPlayerId!,
    ].sort());
    expect((await ready(a, false)).status()).toBe(204);
    expect((await game.read(a)).readyPlayers).toHaveLength(1);
    expect((await game.control('lockJoining', a)).status()).toBe(403);
    expect((await game.control('lockJoining', game.room.screenToken)).status()).toBe(403);
    expect((await stranger.post(`${game.url}/control`, {
      headers: headers(game.room.hostToken), data: { action: 'lockJoining' },
    })).status()).toBe(401);
    expect((await game.control('lockJoining')).status()).toBe(204);
    expect((await request.post(`${game.url}/join`, { data: { name: 'New' } })).status()).toBe(409);
    expect((await game.read(a)).joiningLocked).toBe(true);
    expect((await game.control('conversation', game.room.hostToken, 'invalid')).status()).toBe(400);
    expect((await game.control('conversation', game.room.hostToken, 'social-toast')).status()).toBe(400);
    expect((await game.control('conversation', a, 'mascot')).status()).toBe(403);
    expect((await game.control('conversation', game.room.hostToken, 'mascot')).status()).toBe(204);
    for (const token of [a, b, game.room.screenToken]) {
      const publicView = await game.read(token);
      expect(publicView.conversation?.id).toBe('mascot');
      expect(publicView.hostOutline).toBeNull();
      expect(publicView.conversationPrompts).toBeNull();
      expect(JSON.stringify(publicView)).not.toContain('BACKSTAGE SECRET');
      expect(publicView.voteCount).toBe(0);
      expect(publicView.result).toBeNull();
    }
    const privateView = await game.read(game.room.hostToken);
    expect(privateView.hostOutline?.map(item => item.text)).toEqual(quiz.rounds.flatMap(round => round.questions.map(item => item.text)));
    expect(privateView.conversationPrompts).toHaveLength(8);
    expect((await game.control('clearConversation')).status()).toBe(204);
    expect((await game.read(a)).conversation).toBeNull();
    expect((await game.control('unlockJoining')).status()).toBe(204);
    const late = await game.join('Late');
    expect((await game.read(late)).readyPlayers).not.toContain((await game.read(late)).myPlayerId);
    expect((await game.control('conversation', game.room.hostToken, 'snack')).status()).toBe(204);
    expect((await game.control('start')).status()).toBe(204);
    expect((await ready(a, true)).status()).toBe(409);
    expect((await game.read(a)).readyPlayers).toEqual([]);
    expect((await game.control('open')).status()).toBe(204);
    expect((await game.read(a)).conversation).toBeNull();
    expect((await game.control('conversation', game.room.hostToken, 'snack')).status()).toBe(409);
    expect((await game.control('lockJoining')).status()).toBe(204);
    expect((await request.post(`${game.url}/join`, { data: { name: 'Too late' } })).status()).toBe(409);
    expect((await game.control('close')).status()).toBe(204);
    expect((await game.control('reveal')).status()).toBe(204);
    expect((await game.read(a)).myPoints).toBe(0);
    expect((await game.control('leaderboard')).status()).toBe(204);
    expect((await game.control('conversation', game.room.hostToken, 'film')).status()).toBe(204);
    expect((await game.control('finish')).status()).toBe(204);
    expect((await game.read(a)).conversation).toBeNull();
    expect((await game.read(a)).leaderboard?.every(row => row.score === 0)).toBe(true);
    expect((await game.control('unlockJoining')).status()).toBe(409);
  } finally {
    await stranger.dispose();
    await game.cleanup();
  }
});

for (const lang of ['nl', 'en'] as const) {
  test(`host setup and player practice work in ${lang} on phone and TV`, async ({ page, browser, baseURL }, testInfo) => {
    const game = await setup(page.request);
    const en = lang === 'en';
    const tokens = await Promise.all([game.join('Anna'), game.join('Bo')]);
    const playerContext = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
    const player = await playerContext.newPage();
    const tv = await tvContext.newPage();
    try {
      await page.addInitScript(({ code, host, lang }) => {
        localStorage.setItem(`friendsquiz:host:${code}`, host);
        localStorage.setItem('friendsquiz:language', lang);
      }, { code: game.room.code, host: game.room.hostToken, lang });
      await player.addInitScript(({ code, token, lang }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        localStorage.setItem('friendsquiz:language', lang);
      }, { code: game.room.code, token: tokens[0], lang });
      await tv.addInitScript(lang => localStorage.setItem('friendsquiz:language', lang), lang);
      await page.goto(`/?host=${game.room.code}`);
      await player.goto(`/?room=${game.room.code}`);
      await tv.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
      await expect(player.getByRole('heading', { name: en ? 'A practice round, no points' : 'Proefrondje, zonder punten' })).toBeVisible();
      await player.getByRole('button', { name: en ? 'Try practice round' : 'Proefrondje proberen' }).click();
      await player.getByRole('button', { name: en ? 'Robot' : 'Robot', exact: true }).click();
      await expect(player.locator('.practice-board [role="status"]')).toContainText(en ? 'does not count' : 'telt niet mee');
      await player.getByRole('button', { name: en ? 'Duck' : 'Eend', exact: true }).click();
      await expect(player.locator('.practice-board [role="status"]')).toContainText(en ? 'first answer is final' : 'eerste antwoord vast');
      const practiceShot = testInfo.outputPath(`practice-${lang}.png`);
      await player.screenshot({ path: practiceShot, fullPage: true });
      await testInfo.attach('practice-phone', { path: practiceShot, contentType: 'image/png' });
      expect((await game.read(tokens[0])).voteCount).toBe(0);
      expect((await game.read(tokens[0])).readyPlayers).toEqual([]);
      await player.getByRole('button', { name: en ? 'I’m ready' : 'Ik ben klaar', exact: true }).click();
      await expect(page.getByText(en ? '1 of 2 marked ready' : '1 van 2 klaar gemeld', { exact: true })).toBeVisible();
      await player.reload();
      await expect(player.getByRole('button', { name: en ? 'Not ready after all' : 'Toch nog niet klaar' })).toBeVisible();
      await player.getByRole('button', { name: en ? 'Not ready after all' : 'Toch nog niet klaar' }).click();
      await expect(page.getByText(en ? '0 of 2 marked ready' : '0 van 2 klaar gemeld', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: en ? 'More options' : 'Meer opties' }).click();
      await page.getByText(en ? 'Backstage: checklist and run sheet' : 'Backstage: checklist en draaiboek', { exact: true }).click();
      await expect(page.locator('.host-backstage')).toContainText('BACKSTAGE SECRET');
      await expect(page.locator('.host-backstage')).toContainText(en ? '2 minutes' : '2 minuten');
      await page.locator('.setup-checklist input').first().check();
      await expect(player.getByText('BACKSTAGE SECRET', { exact: false })).toHaveCount(0);
      await page.getByRole('button', { name: en ? 'Close' : 'Sluiten', exact: true }).click();
      await page.reload();
      await page.getByRole('button', { name: en ? 'More options' : 'Meer opties' }).click();
      await page.getByText(en ? 'Backstage: checklist and run sheet' : 'Backstage: checklist en draaiboek', { exact: true }).click();
      await expect(page.locator('.setup-checklist input').first()).toBeChecked();
      await page.getByRole('button', { name: en ? 'Block new participants' : 'Nieuwe deelnemers blokkeren' }).click();
      await expect(page.getByRole('button', { name: en ? 'Allow new participants' : 'Nieuwe deelnemers toelaten' })).toHaveAttribute('aria-pressed', 'true');
      await page.getByText(en ? 'A table conversation starter' : 'Gespreksstarter aan tafel', { exact: true }).click();
      await page.getByLabel(en ? 'Choose a conversation starter' : 'Kies een gespreksstarter').selectOption('soundtrack');
      await expect(tv.locator('.conversation-stage')).toContainText(en ? 'entrance song' : 'opkomstnummer');
      await expect(player.locator('.conversation-stage')).toBeVisible();
      await expect(tv.getByRole('heading', { level: 1 })).toHaveCount(1);
      for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        await tv.setViewportSize(viewport);
        expect(await tv.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1)).toBe(true);
      }
      expect(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const shot = testInfo.outputPath(`conversation-${lang}.png`);
      await tv.screenshot({ path: shot });
      await testInfo.attach('conversation-tv', { path: shot, contentType: 'image/png' });
      await page.getByRole('button', { name: en ? 'Close conversation' : 'Gesprek sluiten' }).click();
      await expect(tv.locator('.conversation-stage')).toHaveCount(0);
      await player.reload();
      await expect(player.getByRole('heading', { name: en ? 'You’re at the table.' : 'Je zit aan tafel.' })).toBeVisible();
      await page.getByRole('button', { name: en ? 'Close' : 'Sluiten', exact: true }).click();
      await page.getByRole('button', { name: 'Start quiz', exact: true }).click();
      await page.getByRole('button', { name: en ? 'Open the question' : 'Open de vraag', exact: true }).click();
      await expect(player.locator('.player-warmup')).toHaveCount(0);
      const active = await game.read(tokens[0]);
      expect((await page.request.post(`${game.url}/vote`, {
        headers: headers(tokens[0]), data: { answerId: active.answers.find(answer => answer.name === 'Duck')!.id },
      })).status()).toBe(204);
      for (const action of ['close', 'reveal']) expect((await game.control(action)).status()).toBe(204);
      expect((await game.read(tokens[0])).myPoints).toBe(1);
    } finally {
      await playerContext.close();
      await tvContext.close();
      await game.cleanup();
    }
  });
}

test('ten separate player windows mark ready without sharing identity or making votes', async ({ page, browser, baseURL }) => {
  const game = await setup(page.request);
  const contexts: BrowserContext[] = [];
  try {
    const tokens = await Promise.all(Array.from({ length: 10 }, (_, index) => game.join(`Player ${index + 1}`)));
    for (const token of tokens) {
      const context = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 } });
      contexts.push(context);
      await context.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: game.room.code, token });
    }
    const players = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all(players.map(async player => {
      await player.goto(`/?room=${game.room.code}`);
      const saved = player.waitForResponse(response =>
        response.url().endsWith(`${game.url}/ready`) && response.request().method() === 'POST');
      await player.getByRole('button', { name: 'Ik ben klaar', exact: true }).click();
      expect((await saved).status()).toBe(204);
      await expect(player.getByRole('button', { name: 'Toch nog niet klaar', exact: true })).toBeVisible();
    }));
    const snapshot = await game.read(game.room.hostToken);
    expect(snapshot.readyPlayers).toHaveLength(10);
    expect(new Set(snapshot.readyPlayers).size).toBe(10);
    expect(snapshot.voteCount).toBe(0);
    expect(snapshot.leaderboard).toBeNull();
    await players[0].getByRole('button', { name: 'Toch nog niet klaar' }).click();
    await expect.poll(async () => (await game.read(game.room.hostToken)).readyPlayers.length).toBe(9);
    await expect(players[1].getByRole('button', { name: 'Toch nog niet klaar' })).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await game.cleanup();
  }
});
