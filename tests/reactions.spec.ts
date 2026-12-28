import { expect, test } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });

test('opt-in reactions stay between questions, reach the TV and are limited per player', async ({ page, browser, baseURL }) => {
  await page.request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } });
  const quiz: Quiz = {
    title: 'Reacties', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, reactions: true,
    rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{
      text: 'Welk antwoord?', mode: 'trivia', correctAnswer: 'Ja', seconds: 120, doublePoints: false,
      unanimityBonus: false, answers: ['Ja', 'Nee'], excludedNames: [],
    }] }],
  };
  const savedResponse = await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(savedResponse.status()).toBe(200);
  const saved: SavedQuiz = await savedResponse.json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const join = async (name: string) => (await (await page.request.post(`${url}/join`, { data: { name } })).json()).token as string;
  const a = await join('Anna');
  const b = await join('Bas');
  const playerContext = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  const player = await playerContext.newPage();
  const tv = await tvContext.newPage();
  const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
    headers: roomHeaders(room.hostToken), data: { action },
  })).status()).toBe(204);
  const reaction = (token: string, kind: string) => page.request.post(`${url}/reaction`, { headers: roomHeaders(token), data: { kind } });
  try {
    await player.goto('/?join=1');
    await player.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token: a });
    await player.goto(`/?room=${room.code}`);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await expect(player.getByRole('heading', { name: /Je zit aan tafel/ })).toBeVisible();
    await expect(tv.locator('.tv-corner .connection.live')).toBeVisible();
    await expect(player.getByRole('button', { name: 'Applaus' })).toHaveCount(0);
    expect((await reaction(a, 'clap')).status()).toBe(409);
    expect((await reaction(a, 'invalid')).status()).toBe(400);
    expect((await reaction(room.screenToken, 'clap')).status()).toBe(403);
    expect((await page.request.post(`${url}/reaction`, { headers: csrf, data: { kind: 'clap' } })).status()).toBe(401);
    await control('start');
    // The TV drops reactions that arrive before it shows the round introduction.
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'RoundIntroduction');
    await expect(player.getByRole('button', { name: 'Applaus' })).toBeEnabled();
    await player.getByRole('button', { name: 'Applaus' }).click();
    await expect(tv.locator('.reaction-display')).toHaveText('👏');
    expect((await (await page.request.get(url, { headers: roomHeaders(a) })).json() as Game).leaderboard).toBeNull();
    for (let i = 0; i < 6; i++) expect((await reaction(b, 'heart')).status()).toBe(204);
    expect((await reaction(b, 'heart')).status()).toBe(429);
    expect((await reaction(a, 'wow')).status()).toBe(204);
    await control('open');
    await expect(player.getByRole('button', { name: 'Applaus' })).toHaveCount(0);
    await expect(tv.locator('.reaction-display')).toHaveCount(0);
    expect((await reaction(a, 'clap')).status()).toBe(409);
  } finally {
    await playerContext.close();
    await tvContext.close();
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('older quizzes do not enable audience reactions by default', async ({ page }) => {
  expect((await page.request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const quiz: Quiz = {
    title: 'Zonder reacties', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{
      text: 'Wie?', seconds: 30, doublePoints: false, unanimityBonus: false, answers: ['Ja', 'Nee'], excludedNames: [],
    }] }],
  };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  try {
    const url = `/api/rooms/${room.code}`;
    const token = (await (await page.request.post(`${url}/join`, { data: { name: 'Anna' } })).json()).token as string;
    await page.request.post(`${url}/join`, { data: { name: 'Bas' } });
    expect((await page.request.post(`${url}/control`, { headers: roomHeaders(room.hostToken), data: { action: 'start' } })).status()).toBe(204);
    const state: Game = await (await page.request.get(url, { headers: roomHeaders(token) })).json();
    expect(state.reactions).toBe(false);
    expect((await page.request.post(`${url}/reaction`, { headers: roomHeaders(token), data: { kind: 'clap' } })).status()).toBe(409);
  } finally {
    await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});
