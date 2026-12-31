import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import type { Game, QuestionMedia, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { youtubeVideo } from '../client/src/musicFragments';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const headers = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const audioUrl = 'https://music.example.test/quiz-tone.wav';
const media: QuestionMedia = { kind: 'audio', url: audioUrl, description: 'Een muziekfragment', fragmentStartSeconds: 2 };
const quiz = (source = media, mode: 'trivia' | 'open' = 'trivia'): Quiz => ({
  title: 'Muziekavond', language: 'nl', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
  rounds: [{ name: 'Luisteren', description: '', multiplier: 1, questions: [
    { text: 'Welk geluid hoor je?', mode, seconds: 30, doublePoints: false, unanimityBonus: false,
      answers: mode === 'open' ? [] : ['Toon', 'Stilte'], correctAnswer: mode === 'open' ? null : 'Toon', excludedNames: [], media: source },
    { text: 'Wie is de beste dj?', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] },
  ] }],
});

test.beforeEach(async ({ request }) => {
  expect((await request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
});

async function setup(request: APIRequestContext, source = media, mode: 'trivia' | 'open' = 'trivia') {
  const response = await request.post('/api/host/quizzes', { headers: csrf, data: quiz(source, mode) });
  expect(response.status()).toBe(200);
  const saved: SavedQuiz = await response.json();
  const play = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(play.status()).toBe(200);
  const room: RoomAccess = await play.json();
  const url = `/api/rooms/${room.code}`;
  const tokens: string[] = [];
  for (const name of ['Anna', 'Bram']) {
    const joined = await request.post(`${url}/join`, { data: { name } });
    expect(joined.status()).toBe(200);
    tokens.push((await joined.json()).token);
  }
  const control = (action: string, name?: string, token = room.hostToken, questionNumber = 1) =>
    request.post(`${url}/control`, { headers: headers(token), data: { action, name, questionNumber } });
  const command = async (action: string, name?: string) => expect((await control(action, name)).status()).toBe(204);
  const read = async (token = room.hostToken): Promise<Game> => (await request.get(url, { headers: headers(token) })).json();
  return { room, saved, tokens, url, control, command, read, cleanup: async () => {
    expect((await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  } };
}

async function openHost(page: Page, request: APIRequestContext, room: RoomAccess) {
  await page.context().addCookies((await request.storageState()).cookies);
  await page.context().addInitScript(room => {
    localStorage.setItem(`friendsquiz:host:${room.code}`, room.hostToken);
    localStorage.setItem(`friendsquiz:display:${room.code}`, room.screenToken);
  }, room);
  await page.goto(`/?host=${room.code}`);
}

function tone(seconds = 24) {
  const samples = seconds * 8000;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(Math.round(Math.sin(i * Math.PI * 2 * 440 / 8000) * 1000), 44 + i * 2);
  return bytes;
}

async function serveTone(context: BrowserContext, seconds = 24) {
  const body = tone(seconds);
  await context.route(audioUrl, route => {
    const range = route.request().headers().range;
    if (!range) return route.fulfill({ contentType: 'audio/wav', headers: { 'Accept-Ranges': 'bytes' }, body });
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    const start = match ? Number(match[1]) : body.length;
    const end = match?.[2] ? Math.min(Number(match[2]), body.length - 1) : body.length - 1;
    if (start > end) return route.fulfill({ status: 416, headers: { 'Content-Range': `bytes */${body.length}` } });
    return route.fulfill({ status: 206, contentType: 'audio/wav',
      headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${body.length}` },
      body: body.subarray(start, end + 1) });
  });
}

test('music timestamps accept official YouTube link forms without accepting lookalike domains', () => {
  for (const [url, start] of [
    ['https://youtu.be/QuizDemo_01?t=42', 42],
    ['https://www.youtube.com/watch?v=QuizDemo_01&t=1m30s', 90],
    ['https://m.youtube.com/watch?v=QuizDemo_01#t=2m', 120],
    ['https://www.youtube-nocookie.com/embed/QuizDemo_01?start=23', 23],
  ] as const) expect(youtubeVideo(url)).toEqual({ id: 'QuizDemo_01', startSeconds: start });
  for (const url of ['http://youtu.be/QuizDemo_01', 'https://www.youtube.com.evil.test/watch?v=QuizDemo_01',
    'https://youtube.com/watch?v=QuizDemo_01&v=Another__01', 'https://open.spotify.com/track/123',
    'https://youtube.com/playlist?list=QuizDemo_01', 'https://youtube.com/embed/QuizDemo_01/extra'])
    expect(youtubeVideo(url), url).toBeUndefined();
});

test('fragment validation and independent copies retain the bounds and block unsupported providers', async ({ request }) => {
  const state = await setup(request, { ...media, kind: 'youtube', url: 'https://youtu.be/QuizDemo_01?t=23', fragmentStartSeconds: 23 });
  try {
    expect(state.saved.quiz.rounds[0].questions[0].media).toMatchObject({
      url: 'https://www.youtube.com/watch?v=QuizDemo_01', fragmentStartSeconds: 23,
    });
    const duplicate: SavedQuiz = await (await request.post(`/api/host/quizzes/${state.saved.id}/duplicate`, { headers: csrf })).json();
    try { expect(duplicate.quiz.rounds[0].questions[0].media).toEqual(state.saved.quiz.rounds[0].questions[0].media); }
    finally { await request.delete(`/api/host/quizzes/${duplicate.id}`, { headers: csrf }); }
    for (const source of [
      { ...media, fragmentStartSeconds: -1 }, { ...media, fragmentStartSeconds: 7201 }, { ...media, fragmentStartSeconds: .5 },
      { ...media, kind: 'image' }, { ...media, kind: 'video' }, { ...media, kind: 'memory' },
      { ...media, url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' },
      { ...media, url: 'https://www.youtube.com/watch?v=QuizDemo_01' },
      { ...media, url: 'http://music.example.test/audio.mp3' }, { ...media, url: 'https://user:password@music.example.test/audio.mp3' },
    ]) expect((await request.post('/api/host/quizzes', { headers: csrf, data: quiz(source as QuestionMedia) })).status()).toBe(400);
    const old = await request.post('/api/host/quizzes', { headers: csrf, data: quiz({ ...media, fragmentStartSeconds: null }) });
    expect(old.status()).toBe(200);
    await request.delete(`/api/host/quizzes/${(await old.json() as SavedQuiz).id}`, { headers: csrf });
  } finally { await state.cleanup(); }
});

test('only the room owner can request fragments and music questions start paused without leaking source links or scores', async ({ request }) => {
  const state = await setup(request);
  const other = await setup(request);
  try {
    expect((await state.control('playFragment', 'screen')).status()).toBe(409);
    await state.command('start');
    expect((await state.read(state.room.screenToken)).media).toBeNull();
    await state.command('open');
    expect(await state.read()).toMatchObject({ phase: 'Paused', pausedMilliseconds: 30000, deadlineUtc: null, musicFragment: true });
    expect((await state.control('playFragment', 'screen', state.tokens[0])).status()).toBe(403);
    expect((await state.control('playFragment', 'screen', state.room.screenToken)).status()).toBe(403);
    expect((await state.control('playFragment', 'screen', other.room.hostToken)).status()).toBe(401);
    expect((await state.control('playFragment', 'screen', state.room.hostToken, 2)).status()).toBe(409);
    expect((await state.control('playFragment', 'player')).status()).toBe(400);
    await state.command('playFragment', 'screen');
    expect((await state.read(state.room.screenToken)).fragmentPlayback).toMatchObject({ revision: 1, target: 'screen' });
    const phone = await state.read(state.tokens[0]);
    expect(phone.media).toBeNull();
    expect(phone.fragmentPlayback).toBeNull();
    expect(JSON.stringify(phone)).not.toContain(audioUrl);
    expect(phone.result).toBeNull();
    expect(phone.musicFragment).toBe(true);
    expect((await other.read()).fragmentPlayback).toBeNull();
    await state.command('stopFragment');
    expect((await state.read()).fragmentPlayback?.requestedUtc).toBeNull();
    await state.command('resume');
    await state.command('playFragment', 'screen');
    await state.command('pause');
    expect((await state.read()).fragmentPlayback?.requestedUtc).toBeNull();
    await state.command('resume');
    const active = await state.read();
    const vote = await request.post(`${state.url}/vote`, {
      headers: headers(state.tokens[0]), data: { answerId: active.answers.find(answer => answer.name === 'Toon')!.id },
    });
    expect(vote.status()).toBe(204);
    await state.command('close');
    await state.command('reveal');
    expect((await state.read(state.tokens[0])).myPoints).toBe(1);
    await state.command('playFragment', 'screen');
    await state.command('next');
    expect(await state.read()).toMatchObject({ phase: 'QuestionReady', musicFragment: false, fragmentPlayback: null });
    expect((await state.control('playFragment', 'screen')).status()).toBe(409);
  } finally { await state.cleanup(); await other.cleanup(); }
});

test('open music questions preserve the full submission timer and keep the collection and voting stages separate', async ({ request }) => {
  const state = await setup(request, media, 'open');
  const suggest = (index: number, text: string) => request.post(`${state.url}/suggestion`, {
    headers: headers(state.tokens[index]), data: { text },
  });
  try {
    await state.command('start'); await state.command('open');
    expect(await state.read()).toMatchObject({ phase: 'Paused', pausedMilliseconds: 30000, deadlineUtc: null });
    expect((await state.control('close')).status()).toBe(409);
    expect((await suggest(0, 'Toon')).status()).toBe(409);
    await state.command('playFragment', 'screen');
    await state.command('resume');
    const collecting = await state.read();
    expect(collecting.phase).toBe('CollectingAnswers');
    expect(Date.parse(collecting.deadlineUtc!) - Date.parse(collecting.serverNow)).toBeGreaterThan(29000);
    expect((await suggest(0, 'Toon')).status()).toBe(204);
    expect((await suggest(1, 'Stilte')).status()).toBe(204);
    await state.command('review');
    expect((await state.read()).fragmentPlayback?.requestedUtc).toBeNull();
    await state.command('open');
    await state.command('pause');
    await state.command('resume');
    expect((await state.read()).phase).toBe('QuestionActive');
  } finally { await state.cleanup(); }
});

test('the TV plays actual audio for 15 seconds, stops at the selected boundary and never starts phones or the host', async ({ page, browser, request, baseURL }) => {
  const state = await setup(request);
  const screen = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  const phones = await browser.newContext({ baseURL });
  const tv = await screen.newPage();
  const phone = await phones.newPage();
  try {
    await serveTone(screen);
    await serveTone(page.context());
    await openHost(page, request, state.room);
    await tv.goto(`/?screen=${state.room.code}#${state.room.screenToken}`);
    await phones.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token),
      { code: state.room.code, token: state.tokens[0] });
    await phone.goto(`/?room=${state.room.code}`);
    await tv.getByRole('button', { name: 'Speel wachtmuziek', exact: true }).click();
    const background = tv.locator('.lobby-music audio');
    await expect.poll(() => background.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    await state.command('start');
    await state.command('open');
    await expect.poll(() => background.evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
    await expect(tv.locator('.music-fragment audio')).toHaveCount(0);
    await expect(phone.locator('audio, iframe')).toHaveCount(0);
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    const clip = tv.locator('.music-fragment audio');
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
    const begin = Date.now();
    await page.getByRole('button', { name: 'Speel 15 seconden', exact: true }).click();
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    const position = await clip.evaluate((node: HTMLAudioElement) => node.currentTime);
    expect(position).toBeGreaterThanOrEqual(2);
    expect(position).toBeLessThan(3);
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused), { timeout: 18000 }).toBe(true);
    const finish = await clip.evaluate((node: HTMLAudioElement) => node.currentTime);
    expect(finish).toBeGreaterThanOrEqual(16.9);
    expect(finish).toBeLessThanOrEqual(17.3);
    expect(Date.now() - begin).toBeGreaterThan(14000);
    expect((await state.read()).phase).toBe('Paused');
    expect((await state.read()).voteCount).toBe(0);
    await expect(page.locator('.music-fragment audio')).toHaveCount(0);
    await expect(phone.locator('audio, iframe')).toHaveCount(0);
    await page.getByRole('button', { name: 'Speel 15 seconden', exact: true }).click();
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    const replay = await clip.evaluate((node: HTMLAudioElement) => node.currentTime);
    expect(replay).toBeGreaterThanOrEqual(2);
    expect(replay).toBeLessThan(3);
    await page.getByRole('button', { name: 'Muziek op dit apparaat voorbereiden' }).click();
    await expect(page.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Fragment afspelen op' }).selectOption('host');
    await page.getByRole('button', { name: 'Speel 15 seconden', exact: true }).click();
    const hostAudio = page.locator('.music-fragment audio');
    await expect.poll(() => hostAudio.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    expect(await clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
    await page.getByRole('button', { name: 'Stop fragment', exact: true }).click();
    await expect.poll(() => hostAudio.evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
    await tv.reload();
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    expect(await tv.locator('.music-fragment audio').evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
  } finally { await screen.close(); await phones.close(); await state.cleanup(); }
});

const youtubeMock = `
window.__musicMock = { calls: [], position: 0 };
window.YT = { Player: class {
  constructor(frame, options) {
    this.events = options.events;
    this.frame = frame;
    window.__musicMock.player = this;
    setTimeout(() => this.events.onReady({ target: this }), 0);
  }
  cueVideoById(range) { window.__musicMock.calls.push({ action: 'cue', ...range }); }
  loadVideoById(range) {
    window.__musicMock.calls.push({ action: 'play', ...range });
    window.__musicMock.position = range.startSeconds;
    if (window.__musicMock.blocked) this.events.onAutoplayBlocked();
    else this.events.onStateChange({ data: 1, target: this });
  }
  pauseVideo() { window.__musicMock.calls.push({ action: 'pause' }); this.events.onStateChange({ data: 2, target: this }); }
  getCurrentTime() { return window.__musicMock.position; }
  destroy() { this.frame.remove(); }
} };
window.onYouTubeIframeAPIReady();
`;

declare global {
  interface Window {
    __musicMock: { calls: { action: string; startSeconds?: number; endSeconds?: number }[];
      position: number; blocked?: boolean; player: { events: { onError: (event: { data: number }) => void } } };
  }
}

test('YouTube uses a visible official player range, handles blocked playback and stops on host transitions', async ({ page, browser, request, baseURL }) => {
  const state = await setup(request, { kind: 'youtube', url: 'https://youtu.be/QuizDemo_01', description: 'Quizvideo', fragmentStartSeconds: 23 });
  const screen = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  const tv = await screen.newPage();
  const referers: (string | null)[] = [];
  try {
    await screen.route('https://www.youtube.com/iframe_api', route => route.fulfill({ contentType: 'application/javascript', body: youtubeMock }));
    await screen.route('https://www.youtube-nocookie.com/**', async route => {
      referers.push(await route.request().headerValue('referer'));
      await route.fulfill({ contentType: 'text/html', body: '<p>YouTube player test double</p>' });
    });
    await openHost(page, request, state.room);
    await tv.goto(`/?screen=${state.room.code}#${state.room.screenToken}`);
    await state.command('start'); await state.command('open');
    await expect(tv.locator('.music-fragment iframe')).toHaveCount(0);
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    const frame = tv.locator('.music-fragment iframe');
    const src = new URL((await frame.getAttribute('src'))!);
    expect(src.hostname).toBe('www.youtube-nocookie.com');
    expect(src.searchParams.get('start')).toBe('23');
    expect(src.searchParams.get('end')).toBe('38');
    expect(src.searchParams.get('autoplay')).toBe('0');
    expect(src.searchParams.get('origin')).toBe(baseURL);
    expect(await frame.getAttribute('allow')).toContain('autoplay');
    const size = await frame.boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(200); expect(size!.height).toBeGreaterThanOrEqual(200);
    expect(await tv.evaluate(() => window.__musicMock.calls.filter(call => call.action === 'play'))).toHaveLength(0);
    expect(referers).toEqual([`${baseURL}/`]);
    await tv.evaluate(() => { window.__musicMock.blocked = true; });
    await page.getByRole('button', { name: 'Speel 15 seconden', exact: true }).click();
    await expect(tv.getByRole('alert')).toContainText('Afspelen is geblokkeerd');
    await tv.evaluate(() => { window.__musicMock.blocked = false; });
    await tv.getByRole('button', { name: 'Speel fragment hier' }).click();
    await expect(tv.getByText('Fragment speelt.', { exact: true })).toBeVisible();
    expect(await tv.evaluate(() => window.__musicMock.calls.filter(call => call.action === 'play').at(-1)))
      .toMatchObject({ startSeconds: 23, endSeconds: 38 });
    await tv.evaluate(() => { window.__musicMock.position = 38; });
    await expect(tv.getByText('Fragment afgelopen.', { exact: true })).toBeVisible();
    await state.command('resume'); await state.command('playFragment', 'screen');
    await expect(tv.getByText('Fragment speelt.', { exact: true })).toBeVisible();
    await state.command('pause');
    await expect(tv.getByText('Fragment speelt.', { exact: true })).toHaveCount(0);
    await tv.evaluate(() => window.__musicMock.player.events.onError({ data: 101 }));
    await expect(tv.getByRole('alert')).toContainText('Het fragment kan niet laden');
    await state.command('close'); await state.command('reveal'); await state.command('next');
    await expect(tv.locator('.music-fragment')).toHaveCount(0);
  } finally { await screen.close(); await state.cleanup(); }
});

test('missing and too-short audio fail explicitly and cannot start playback', async ({ browser, request, baseURL }) => {
  for (const missing of [true, false]) {
    const state = await setup(request);
    const context = await browser.newContext({ baseURL });
    try {
      if (missing) await context.route(audioUrl, route => route.fulfill({ status: 404 }));
      else await serveTone(context, 5);
      const tv = await context.newPage();
      await tv.goto(`/?screen=${state.room.code}#${state.room.screenToken}`);
      await state.command('start'); await state.command('open');
      await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
      await expect(tv.getByRole('alert')).toContainText('Het fragment kan niet laden');
      await expect(tv.getByRole('button', { name: 'Speel fragment hier' })).toHaveCount(0);
      expect(await tv.locator('.music-fragment audio').evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
    } finally { await context.close(); await state.cleanup(); }
  }
});

test('blocked native playback asks for a local click and a refreshed TV never replays the old request', async ({ browser, request, baseURL }) => {
  const state = await setup(request);
  const context = await browser.newContext({ baseURL });
  try {
    await serveTone(context);
    await context.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (document.documentElement.dataset.blockFragment === '1' && this.closest('.music-fragment'))
          return Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'));
        return play.call(this);
      };
    });
    const tv = await context.newPage();
    await tv.goto(`/?screen=${state.room.code}#${state.room.screenToken}`);
    await state.command('start'); await state.command('open');
    // A request that is already pending when the panel first renders counts as an old one, so wait for the panel.
    await expect(tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' })).toBeVisible();
    await state.command('playFragment', 'screen');
    await expect(tv.getByRole('alert')).toContainText('Bereid eerst dit apparaat voor');
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    await tv.evaluate(() => { document.documentElement.dataset.blockFragment = '1'; });
    await state.command('playFragment', 'screen');
    await expect(tv.getByRole('alert')).toContainText('Afspelen is geblokkeerd');
    await tv.evaluate(() => { delete document.documentElement.dataset.blockFragment; });
    await tv.getByRole('button', { name: 'Speel fragment hier' }).click();
    const clip = tv.locator('.music-fragment audio');
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    await tv.reload();
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    expect(await clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
    await state.command('playFragment', 'screen');
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    await state.command('stopFragment');
    await expect.poll(() => clip.evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
  } finally { await context.close(); await state.cleanup(); }
});

test('a TV remote prepares the music with OK, and the Chromecast receiver plays it without any click', async ({ browser, request, baseURL }) => {
  const state = await setup(request);
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  try {
    await serveTone(context);
    const tv = await context.newPage();
    await tv.goto(`/?screen=${state.room.code}#${state.room.screenToken}`);
    await state.command('start'); await state.command('open');
    await expect(tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' })).toBeVisible();
    await expect(tv.getByText('Luister goed… de tijd staat stil.')).toBeVisible();
    await tv.keyboard.press('Enter');
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    await tv.close();

    const pairing = await request.post(`${state.url}/screen-code`, { headers: headers(state.room.hostToken) });
    expect(pairing.status()).toBe(200);
    const receiver = await context.newPage();
    await receiver.goto('/cast-receiver/?test=1');
    expect(await receiver.evaluate(message => window.__roundmatesCastPair!(message), {
      room: state.room.code, code: (await pairing.json()).pairingCode as string,
    })).toBe(true);
    await expect(receiver.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    await expect(receiver.locator('.music-fragment button')).toHaveCount(0);
    await state.command('playFragment', 'screen');
    await expect.poll(() => receiver.locator('.music-fragment audio').evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
  } finally { await context.close(); await state.cleanup(); }
});

test('audio that cannot seek reports the start-position error instead of playing the wrong excerpt', async ({ browser, request, baseURL }) => {
  const state = await setup(request);
  const context = await browser.newContext({ baseURL });
  try {
    await context.route(audioUrl, route => route.fulfill({
      contentType: 'audio/wav', headers: { 'Accept-Ranges': 'none' }, body: tone(),
    }));
    const tv = await context.newPage();
    await tv.goto(`/?screen=${state.room.code}#${state.room.screenToken}`);
    await state.command('start'); await state.command('open');
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible();
    await state.command('playFragment', 'screen');
    await expect(tv.getByRole('alert')).toContainText('De starttijd kon niet worden geladen');
    expect(await tv.locator('.music-fragment audio').evaluate((node: HTMLAudioElement) => node.paused)).toBe(true);
  } finally { await context.close(); await state.cleanup(); }
});

for (const [language, add, fragment, link, startLabel] of [
  ['nl', 'Muziekvraag toevoegen', 'Muziekfragment van 15 seconden', 'HTTPS-link naar een YouTube-video', 'Starttijd fragment (seconden)'],
  ['en', 'Add music question', '15-second music fragment', 'HTTPS link to a YouTube video', 'Fragment start time (seconds)'],
  ['es', 'Añadir pregunta musical', 'Fragmento musical de 15 segundos', 'Enlace HTTPS a un vídeo de YouTube', 'Inicio del fragmento (segundos)'],
] as const) test(`a ${language} quizmaster can scaffold music questions and change timestamp or disable clipping`, async ({ page, request }) => {
  await page.context().addCookies((await request.storageState()).cookies);
  await page.context().addInitScript(language => localStorage.setItem('friendsquiz:language', language), language);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: language === 'nl' ? 'Nieuwe quiz' : language === 'en' ? 'New quiz' : 'Nuevo concurso', exact: true }).click();
  await page.getByRole('button', { name: add, exact: true }).click();
  const question = page.locator('.editor-question').nth(1);
  await expect(question.getByRole('checkbox', { name: fragment, exact: true })).toBeChecked();
  await expect(question.getByRole('spinbutton', { name: startLabel, exact: true })).toHaveValue('0');
  await question.getByRole('textbox', { name: link, exact: true }).fill('https://youtu.be/QuizDemo_01?t=1m30s');
  await expect(question.getByRole('spinbutton', { name: startLabel, exact: true })).toHaveValue('90');
  await question.getByRole('spinbutton', { name: startLabel, exact: true }).fill('42');
  await question.getByRole('checkbox', { name: fragment, exact: true }).uncheck();
  await expect(question.getByRole('spinbutton', { name: startLabel, exact: true })).toHaveCount(0);
  await question.getByRole('checkbox', { name: fragment, exact: true }).check();
  await expect(question.getByRole('spinbutton', { name: startLabel, exact: true })).toHaveValue('90');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
