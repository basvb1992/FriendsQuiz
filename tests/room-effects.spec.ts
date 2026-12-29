import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test';

declare global {
  interface Window {
    __effectsProbe: { peaks: number[]; animations: number; audio?: AudioContext };
  }
}

type Room = { code: string; hostToken: string; screenToken: string; playerToken: string };
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });

async function room(request: APIRequestContext): Promise<Room> {
  const response = await request.post('/api/rooms', {
    headers: headers(process.env.FRIENDSQUIZ_E2E_HOST_KEY!),
    data: { question: 'Wie kookt het lekkerst?', seconds: 60 },
  });
  expect(response.status()).toBe(201);
  const result: Omit<Room, 'playerToken'> = await response.json();
  const tokens: string[] = [];
  for (const name of ['Anna', 'Bo']) {
    const join = await request.post(`/api/rooms/${result.code}/join`, { data: { name } });
    expect(join.status()).toBe(200);
    tokens.push((await join.json()).token);
  }
  return { ...result, playerToken: tokens[0] };
}

async function instrument(context: BrowserContext, transitions = false) {
  await context.addInitScript(transitions => {
    if (transitions) localStorage.setItem('roundmates:screen-transitions', '1');
    const probe: Window['__effectsProbe'] = window.__effectsProbe = { peaks: [], animations: 0 };
    const NativeContext = window.AudioContext;
    class ObservedContext extends NativeContext {
      constructor() {
        super();
        probe.audio = this;
      }
      createGain() {
        const gain = super.createGain();
        const analyser = this.createAnalyser();
        const samples = new Float32Array(analyser.fftSize);
        const index = probe.peaks.push(0) - 1;
        gain.connect(analyser);
        analyser.connect(this.destination);
        const timer = window.setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          probe.peaks[index] = Math.max(probe.peaks[index], ...samples.map(Math.abs));
        }, 10);
        window.setTimeout(() => { clearInterval(timer); analyser.disconnect(); }, 1000);
        return gain;
      }
    }
    window.AudioContext = ObservedContext;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.hasAttribute('data-transitions')) probe.animations++;
      return animate.apply(this, args);
    };
  }, transitions);
}

test('TV sound produces audio, can be switched off and is driven by the S key once the quiz has started', async ({ browser, request }) => {
  const game = await room(request);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await instrument(context);
  const tv = await context.newPage();
  const command = async (action: string) =>
    expect((await request.post(`/api/rooms/${game.code}/control`, { headers: headers(game.hostToken), data: { action } })).status()).toBe(204);
  try {
    await tv.goto(`/?screen=${game.code}#${game.screenToken}`);
    const bottom = await tv.locator('.tv-corner').evaluate(element => element.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(720);
    const music = tv.locator('.lobby-music audio');
    await tv.getByRole('button', { name: 'Speel wachtmuziek', exact: true }).click();
    await expect.poll(() => music.evaluate((node: HTMLAudioElement) => node.currentTime)).toBeGreaterThan(.1);
    const button = tv.getByRole('button', { name: 'Geluidseffecten' });
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => tv.evaluate(() => Math.max(0, ...window.__effectsProbe.peaks))).toBeGreaterThan(0.005);
    expect(await tv.evaluate(() => window.__effectsProbe.peaks.length)).toBe(2);
    const musicTime = await music.evaluate((node: HTMLAudioElement) => node.currentTime);
    await command('start');
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionActive');
    await expect.poll(() => tv.evaluate(() => window.__effectsProbe.peaks.length)).toBe(4);
    await expect.poll(() => music.evaluate((node: HTMLAudioElement) => node.currentTime)).toBeGreaterThan(musicTime + .1);
    expect(await music.evaluate((node: HTMLAudioElement) => ({ paused: node.paused, volume: node.volume }))).toEqual({ paused: false, volume: .25 });
    // After the start the TV has no buttons; the S key still switches sound.
    await expect(button).toHaveCount(0);
    await tv.keyboard.press('s');
    expect(await music.evaluate((node: HTMLAudioElement) => node.paused)).toBe(false);
    await command('pause');
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'Paused');
    await command('resume');
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionActive');
    expect(await tv.evaluate(() => window.__effectsProbe.peaks.length)).toBe(4);
    await tv.keyboard.press('s');
    await expect.poll(() => tv.evaluate(() => window.__effectsProbe.peaks.length)).toBe(6);
    await command('close');
    await command('reveal');
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'ResultsRevealed');
    await expect.poll(() => tv.evaluate(() => window.__effectsProbe.peaks.length)).toBe(9);
    await expect.poll(() => tv.evaluate(() => Math.max(0, ...window.__effectsProbe.peaks.slice(6)))).toBeGreaterThan(0.005);
    await expect(tv.getByRole('alert')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the lobby TV reports interrupted sound and lets the viewer switch it on again', async ({ browser, request }) => {
  const game = await room(request);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await instrument(context);
  const tv = await context.newPage();
  try {
    await tv.goto(`/?screen=${game.code}#${game.screenToken}`);
    const button = tv.getByRole('button', { name: 'Geluidseffecten' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await tv.evaluate(() => window.__effectsProbe.audio!.suspend());
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(tv.getByRole('alert')).toContainText('Geluid is onderbroken');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(tv.getByRole('alert')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('host and player can independently control their room effects', async ({ browser, request }) => {
  const game = await room(request);
  const hostContext = await browser.newContext();
  const playerContext = await browser.newContext();
  await instrument(hostContext);
  await instrument(playerContext);
  await hostContext.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
    { code: game.code, token: game.hostToken });
  await playerContext.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token),
    { code: game.code, token: game.playerToken });
  const host = await hostContext.newPage();
  const player = await playerContext.newPage();
  try {
    await host.goto(`/?host=${game.code}`);
    await player.goto(`/?room=${game.code}`);
    await host.getByRole('button', { name: 'Meer opties' }).click();
    await player.getByRole('button', { name: 'Menu' }).click();
    const hostSound = host.getByRole('button', { name: 'Geluidseffecten' });
    const playerSound = player.getByRole('button', { name: 'Geluidseffecten' });
    await hostSound.click();
    await expect(hostSound).toHaveAttribute('aria-pressed', 'true');
    await expect(playerSound).toHaveAttribute('aria-pressed', 'false');
    await host.getByRole('button', { name: 'Schermovergangen' }).click();
    await expect(host.getByRole('button', { name: 'Schermovergangen' })).toHaveAttribute('aria-pressed', 'true');
    await expect(player.getByRole('button', { name: 'Schermovergangen' })).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => host.evaluate(() => Math.max(0, ...window.__effectsProbe.peaks))).toBeGreaterThan(0.005);
    expect(await player.evaluate(() => window.__effectsProbe.peaks.length)).toBe(0);
  } finally {
    await hostContext.close();
    await playerContext.close();
  }
});

test('screen transitions are optional, local, persistent and respect reduced motion', async ({ browser, request }) => {
  const game = await room(request);
  const normal = await browser.newContext({ reducedMotion: 'no-preference', viewport: { width: 1280, height: 720 } });
  const reduced = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
  await instrument(normal);
  await instrument(reduced, true);
  const tv = await normal.newPage();
  const quiet = await reduced.newPage();
  const command = async (action: string) =>
    expect((await request.post(`/api/rooms/${game.code}/control`, { headers: headers(game.hostToken), data: { action } })).status()).toBe(204);
  try {
    await tv.goto(`/?screen=${game.code}#${game.screenToken}`);
    await quiet.goto(`/?screen=${game.code}#${game.screenToken}`);
    const toggle = tv.getByRole('button', { name: 'Schermovergangen' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(quiet.getByRole('button', { name: 'Schermovergangen' })).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // A screen that first loads mid-game has no earlier screen to animate from.
    for (const screen of [tv, quiet]) await expect(screen.locator('.tv-stage')).toHaveAttribute('data-phase', 'Lobby');
    await command('start');
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionActive');
    await expect(quiet.locator('.tv-stage')).toHaveAttribute('data-phase', 'QuestionActive');
    await expect.poll(() => tv.evaluate(() => window.__effectsProbe.animations)).toBe(1);
    expect(await quiet.evaluate(() => window.__effectsProbe.animations)).toBe(0);
    // The switch is for setting up the TV in the lobby; once the quiz has started the choice stays and the TV shows no buttons.
    await expect(toggle).toHaveCount(0);
    await command('close');
    await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'VotingClosed');
    await tv.reload();
    await expect(tv.locator('.room-phase')).toHaveAttribute('data-transitions', 'on');
    expect(await tv.evaluate(() => localStorage.getItem('roundmates:screen-transitions'))).toBe('1');
  } finally {
    await normal.close();
    await reduced.close();
  }
});

test('sound startup failures are visible and do not claim sound is enabled', async ({ browser, request }) => {
  const game = await room(request);
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: class { constructor() { throw new Error('unavailable'); } } });
  });
  const tv = await context.newPage();
  try {
    await tv.goto(`/?screen=${game.code}#${game.screenToken}`);
    const button = tv.getByRole('button', { name: 'Geluidseffecten' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(tv.getByRole('alert')).toContainText('Geluid kon niet starten');
  } finally {
    await context.close();
  }
});
