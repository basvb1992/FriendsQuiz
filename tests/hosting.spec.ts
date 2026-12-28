import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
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

async function setup(request: APIRequestContext, content: Quiz = quiz) {
  expect((await request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: content })).json();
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
  return { room, saved, url, join, read, control, cleanup: async () => {
    await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  } };
}

test('background music is validated, persisted and controlled only by the host throughout the quiz', async ({ request }) => {
  const first = await setup(request);
  const second = await setup(request, { ...quiz, lobbyMusic: { mode: 'off' } });
  try {
    expect(first.saved.quiz.lobbyMusic).toEqual({ mode: 'default', url: null });
    expect((await second.read(second.room.screenToken)).lobbyMusic?.mode).toBe('off');
    const player = await first.join('Anna');
    await first.join('Bo');
    for (const music of [{ mode: 'unknown' }, { mode: 'custom' }, { mode: 'custom', url: 'http://audio.example.com/a.mp3' },
      { mode: 'custom', url: 'https://127.0.0.1/a.mp3' }, { mode: 'custom', url: 'https://localhost/a.mp3' },
      { mode: 'custom', url: 'https://user:password@audio.example.com/a.mp3' }, { mode: 'custom', url: 'javascript:alert(1)' }]) {
      expect((await request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, lobbyMusic: music } })).status()).toBe(400);
    }
    expect((await first.control('musicOff', player)).status()).toBe(403);
    expect((await first.control('musicOff', first.room.screenToken)).status()).toBe(403);
    expect((await first.control('musicCustom', first.room.hostToken, 'http://audio.example.com/a.mp3')).status()).toBe(400);
    expect((await first.control('musicCustom', first.room.hostToken, ' https://audio.example.com/a.mp3 ')).status()).toBe(204);
    expect((await first.read(first.room.screenToken)).lobbyMusic).toEqual({ mode: 'custom', url: 'https://audio.example.com/a.mp3' });
    expect((await first.read(player)).lobbyMusic).toBeNull();
    expect((await second.read(second.room.hostToken)).lobbyMusic?.mode).toBe('off');
    const copy: SavedQuiz = await (await request.post('/api/host/quizzes', {
      headers: csrf, data: { ...quiz, lobbyMusic: { mode: 'custom', url: ' https://audio.example.com/a.mp3 ' } },
    })).json();
    try {
      expect(copy.quiz.lobbyMusic).toEqual({ mode: 'custom', url: 'https://audio.example.com/a.mp3' });
      const saved: SavedQuiz[] = await (await request.get('/api/host/quizzes')).json();
      expect(saved.find(item => item.id === copy.id)?.quiz.lobbyMusic).toEqual(copy.quiz.lobbyMusic);
    } finally {
      await request.delete(`/api/host/quizzes/${copy.id}`, { headers: csrf });
    }
    expect((await first.control('musicDefault')).status()).toBe(204);
    expect((await first.read(first.room.screenToken)).lobbyMusic).toEqual({ mode: 'default', url: null });
    expect((await first.control('start')).status()).toBe(204);
    expect((await first.read(first.room.hostToken)).lobbyMusic?.mode).toBe('default');
    for (const action of ['musicOff', 'musicDefault', 'musicCustom'])
      expect((await first.control(action, first.room.hostToken, 'https://audio.example.com/a.mp3')).status()).toBe(204);
    expect((await first.read(first.room.screenToken)).lobbyMusic?.mode).toBe('custom');
    expect((await first.control('musicOff', player)).status()).toBe(403);
    expect((await first.read(player)).voteCount).toBe(0);
  } finally {
    await first.cleanup(); await second.cleanup();
  }
});

for (const lang of ['nl', 'en'] as const) {
  test(`background music plays, loops and continues on host and TV without player autoplay in ${lang}`, async ({ page, context, browser, baseURL }) => {
    const t = (nl: string, en: string) => lang === 'nl' ? nl : en;
    const game = await setup(page.request, { ...quiz, language: lang });
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
    const playerContext = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 } });
    const wav = readFileSync(path.join('client', 'public', 'music', 'at-the-table.wav'));
    let customRequests = 0;
    try {
      await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), lang);
      await context.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
        { code: game.room.code, token: game.room.hostToken });
      await tvContext.addInitScript(language => localStorage.setItem('friendsquiz:language', language), lang);
      await page.setViewportSize({ width: 390, height: 844 });
      const [token] = await Promise.all([game.join('Anna'), game.join('Bo')]);
      const screen = await tvContext.newPage();
      const phone = await playerContext.newPage();
      await phone.goto('/?join=1');
      await phone.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: game.room.code, token });
      await phone.goto(`/?room=${game.room.code}`);
      await page.goto(`/?host=${game.room.code}`);
      await screen.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
      await expect(phone.locator('.lobby-music')).toHaveCount(0);
      await expect(page.locator('.lobby-music')).toBeVisible();
      await expect(screen.locator('.lobby-music')).toBeVisible();
      for (const view of [page, screen])
        expect(await view.locator('.lobby-music audio').getAttribute('src')).toBeNull();
      const audio = page.locator('.lobby-music audio');
      await page.getByRole('button', { name: t('Speel wachtmuziek', 'Play lobby music'), exact: true }).click();
      await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(.25);
      expect(await audio.evaluate((element: HTMLAudioElement) => ({ paused: element.paused, volume: element.volume, loop: element.loop, duration: element.duration })))
        .toEqual({ paused: false, volume: .25, loop: true, duration: 16 });
      const power = Array.from({ length: Math.floor((wav.length - 44) / 256) }, (_, index) => (wav.readInt16LE(44 + index * 256) / 32768) ** 2);
      expect(Math.sqrt(power.reduce((sum, value) => sum + value, 0) / power.length)).toBeGreaterThan(.01);
      await audio.evaluate((element: HTMLAudioElement) => { element.currentTime = 15.8; });
      await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeLessThan(2);
      await page.getByLabel(t('Muziekvolume', 'Music volume'), { exact: false }).press('End');
      expect(await audio.evaluate((element: HTMLAudioElement) => element.volume)).toBe(1);
      await page.getByRole('button', { name: t('Pauzeer wachtmuziek', 'Pause lobby music'), exact: true }).click();
      const pausedAt = await audio.evaluate((element: HTMLAudioElement) => element.currentTime);
      await page.getByRole('button', { name: t('Speel wachtmuziek', 'Play lobby music'), exact: true }).click();
      await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(pausedAt + .1);
      expect(await screen.locator('.lobby-music audio').getAttribute('src')).toBeNull();
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(page.getByRole('button', { name: t('Speel wachtmuziek', 'Play lobby music'), exact: true })).toBeVisible();
      await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: false }));
      const custom = 'https://audio.example.test/lobby.wav';
      await context.route(custom, route => { customRequests++; return route.fulfill({ contentType: 'audio/wav', body: wav }); });
      await page.getByRole('button', { name: t('Meer opties', 'More options'), exact: true }).click();
      await page.getByText(t('Wachtmuziek instellen', 'Configure lobby music'), { exact: true }).click();
      await page.getByRole('combobox', { name: t('Wachtmuziek', 'Lobby music'), exact: true }).selectOption('custom', { timeout: 5_000 });
      await page.getByLabel(t('Audiolink voor de lobby', 'Lobby audio link'), { exact: true }).fill(custom);
      await page.getByRole('button', { name: t('Wachtmuziek toepassen', 'Apply lobby music'), exact: true }).click();
      await page.getByRole('button', { name: t('Sluiten', 'Close'), exact: true }).click();
      await expect(page.locator('.lobby-music')).toContainText(t('Eigen lobbymuziek', 'Custom lobby music'));
      await expect(screen.locator('.lobby-music')).toContainText(t('Eigen lobbymuziek', 'Custom lobby music'));
      expect(customRequests).toBe(0);
      await page.getByRole('button', { name: t('Speel wachtmuziek', 'Play lobby music'), exact: true }).click();
      await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(.25);
      expect(customRequests).toBeGreaterThan(0);
      await page.reload();
      await expect(page.locator('.lobby-music')).toContainText(t('Eigen lobbymuziek', 'Custom lobby music'));
      expect(await audio.getAttribute('src')).toBeNull();
      expect((await game.control('musicOff')).status()).toBe(204);
      await expect(page.locator('.lobby-music')).toHaveCount(0);
      await expect(screen.locator('.lobby-music')).toHaveCount(0);
      expect((await game.control('musicDefault')).status()).toBe(204);
      await screen.getByRole('button', { name: t('Speel wachtmuziek', 'Play lobby music'), exact: true }).click();
      await expect.poll(() => screen.locator('.lobby-music audio').evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(.25);
      expect(await screen.locator('.tv-main').evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
      const layout = await screen.locator('.tv-corner').evaluate(element => ({
        bottom: element.getBoundingClientRect().bottom, height: innerHeight,
        children: [...element.children].map(child => ({
          className: child.className, height: child.getBoundingClientRect().height,
        })),
      }));
      expect(layout.bottom, JSON.stringify(layout)).toBeLessThanOrEqual(layout.height);
      await screen.setViewportSize({ width: 1920, height: 1080 });
      expect((await screen.locator('.tv-qr svg').boundingBox())!.height).toBeGreaterThanOrEqual(432);
      expect(await screen.locator('.tv-corner').evaluate(element => element.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      const playingAudio = await screen.locator('.lobby-music audio').elementHandle();
      if (!playingAudio) throw new Error('The playing TV audio element is missing.');
      const beforeStart = await playingAudio.evaluate((element: HTMLAudioElement) => element.currentTime);
      expect((await game.control('start')).status()).toBe(204);
      await expect(screen.locator('.tv-stage')).toHaveAttribute('data-phase', 'RoundIntroduction');
      await expect(screen.locator('.lobby-music')).toHaveCount(1);
      expect(await playingAudio.evaluate((element: HTMLAudioElement) => ({ paused: element.paused, src: element.getAttribute('src') })))
        .toEqual({ paused: false, src: '/music/at-the-table.wav' });
      await expect.poll(() => playingAudio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(beforeStart + .1);
      expect((await game.control('musicOff')).status()).toBe(204);
      await expect(screen.locator('.lobby-music')).toHaveCount(0);
      expect(await playingAudio.evaluate((element: HTMLAudioElement) => ({ paused: element.paused, src: element.getAttribute('src') })))
        .toEqual({ paused: true, src: null });
      await playingAudio.dispose();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      await tvContext.close(); await playerContext.close(); await game.cleanup();
    }
  });
}

test('the quiz editor saves custom lobby music and a failed track can be replaced without blocking play', async ({ page, browser, baseURL }) => {
  const game = await setup(page.request, { ...quiz, lobbyMusic: { mode: 'custom', url: 'https://audio.example.test/missing.mp3' } });
  try {
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Wachtmuziek', exact: true })).toHaveValue('default');
    await page.getByLabel('Quiztitel', { exact: true }).fill('Music editor rehearsal');
    await page.getByRole('combobox', { name: 'Wachtmuziek', exact: true }).selectOption('custom', { timeout: 5_000 });
    await page.getByLabel('Audiolink voor de lobby', { exact: true }).fill('https://audio.example.test/song.mp3');
    await page.getByRole('button', { name: 'Concept opslaan', exact: true }).click();
    await expect(page.getByText('Concept opgeslagen.', { exact: true })).toBeVisible();
    const library: SavedQuiz[] = await (await page.request.get('/api/host/quizzes')).json();
    const saved = library.find(item => item.quiz.title === 'Music editor rehearsal')!;
    expect(saved.quiz.lobbyMusic).toEqual({ mode: 'custom', url: 'https://audio.example.test/song.mp3' });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    const screenContext = await browser.newContext({ baseURL });
    try {
      const screen = await screenContext.newPage();
      let failedRequests = 0;
      await screenContext.route('https://audio.example.test/missing.mp3', route => { failedRequests++; return route.abort(); });
      await screen.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
      expect(failedRequests).toBe(0);
      await screen.getByRole('button', { name: 'Speel wachtmuziek', exact: true }).click();
      await expect(screen.getByRole('alert')).toContainText('De wachtmuziek kon niet starten.');
      expect(failedRequests).toBeGreaterThan(0);
      expect(await screen.locator('.tv-corner').evaluate(element => element.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      await screen.setViewportSize({ width: 1920, height: 1080 });
      await expect(screen.getByRole('alert')).toBeVisible();
      expect(await screen.locator('.tv-corner').evaluate(element => element.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      expect((await game.control('musicDefault')).status()).toBe(204);
      await expect(screen.getByRole('alert')).toHaveCount(0);
      await screen.getByRole('button', { name: 'Speel wachtmuziek', exact: true }).click();
      await expect.poll(() => screen.locator('.lobby-music audio').evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(.25);
    } finally {
      await screenContext.close();
    }
  } finally {
    await game.cleanup();
  }
});

test('Spotify playlist links are canonical, private and never embedded or fetched automatically', async ({ page, context, browser, baseURL }) => {
  const id = '37i9dQZF1DXcBWIGoYBM5M';
  const canonical = `https://open.spotify.com/playlist/${id}`;
  const game = await setup(page.request, { ...quiz, lobbyMusic: { mode: 'spotify', url: `spotify:playlist:${id}` } });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  let spotifyRequests = 0;
  const block = async (target: BrowserContext) => target.route('https://*.spotify.com/**', route => {
    spotifyRequests++; return route.abort();
  });
  try {
    await block(context); await block(tvContext);
    expect(game.saved.quiz.lobbyMusic).toEqual({ mode: 'spotify', url: canonical });
    const token = await game.join('Anna'); await game.join('Bo');
    expect((await game.read(token)).lobbyMusic).toBeNull();
    for (const url of ['', 'javascript:alert(1)', `http://open.spotify.com/playlist/${id}`,
      `https://open.spotify.com.evil.test/playlist/${id}`, `https://user:password@open.spotify.com/playlist/${id}`,
      `https://open.spotify.com:444/playlist/${id}`, `https://open.spotify.com/track/${id}`,
      'https://open.spotify.com/playlist/not-a-playlist']) {
      expect((await game.control('musicSpotify', game.room.hostToken, url)).status()).toBe(400);
    }
    expect((await game.control('musicSpotify', token, canonical)).status()).toBe(403);
    expect((await game.control('musicSpotify', game.room.screenToken, canonical)).status()).toBe(403);
    expect((await game.control('musicSpotify', game.room.hostToken, `https://open.spotify.com/intl-nl/playlist/${id}?si=share`)).status()).toBe(204);
    expect((await game.read(game.room.screenToken)).lobbyMusic?.url).toBe(canonical);
    await context.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code: game.room.code, token: game.room.hostToken });
    await page.goto(`/?host=${game.room.code}`);
    const tv = await tvContext.newPage();
    await tv.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
    for (const view of [page, tv]) {
      const link = view.getByRole('link', { name: 'Open playlist in Spotify', exact: true });
      await expect(link).toHaveAttribute('href', canonical);
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(view.locator('.lobby-music audio, .lobby-music iframe')).toHaveCount(0);
    }
    expect(spotifyRequests).toBe(0);
    expect((await game.control('start')).status()).toBe(204);
    await expect(tv.getByRole('link', { name: 'Open playlist in Spotify', exact: true })).toBeVisible();
    expect((await game.control('musicDefault')).status()).toBe(204);
    await expect(tv.locator('.lobby-music audio')).toHaveCount(1);
    expect(await tv.locator('.lobby-music audio').getAttribute('src')).toBeNull();
    await tv.getByRole('button', { name: 'Speel wachtmuziek', exact: true }).click();
    await expect.poll(() => tv.locator('.lobby-music audio').evaluate((node: HTMLAudioElement) => node.currentTime)).toBeGreaterThan(.1);
    expect(spotifyRequests).toBe(0);
  } finally { await tvContext.close(); await game.cleanup(); }
});

test('the quiz editor saves Spotify links and reports invalid playlists', async ({ page }) => {
  const game = await setup(page.request);
  try {
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
    await page.getByLabel('Quiztitel', { exact: true }).fill('Spotify link rehearsal');
    await page.getByRole('combobox', { name: 'Wachtmuziek', exact: true }).selectOption('spotify');
    await page.getByLabel('Spotify-playlistlink', { exact: true }).fill('https://example.com/playlist/not-spotify');
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(page.getByText('Gebruik een geldige Spotify-playlistlink.', { exact: false }).first()).toBeVisible();
    const canonical = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
    await page.getByLabel('Spotify-playlistlink', { exact: true }).fill(`${canonical}?si=shared`);
    await page.getByRole('button', { name: 'Concept opslaan', exact: true }).click();
    await expect(page.getByText('Concept opgeslagen.', { exact: true })).toBeVisible();
    const saved: SavedQuiz[] = await (await page.request.get('/api/host/quizzes')).json();
    const created = saved.find(item => item.quiz.title === 'Spotify link rehearsal');
    expect(created?.quiz.lobbyMusic).toEqual({ mode: 'spotify', url: canonical });
    if (created) await page.request.delete(`/api/host/quizzes/${created.id}`, { headers: csrf });
  } finally { await game.cleanup(); }
});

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
    const game = await setup(page.request, { ...quiz, language: lang });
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
