import { expect, test } from './support/built-app';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { fakeReceiverSdk, fakeSenderSdk, receiverScript, senderScript } from './cast-fixtures';

// Walks the main flows of the app against the built client, served by the real server with its real Content-Security-Policy
// (tests/support/built-app.ts). The guard fixture fails a test on any violation: a blocked script, style, image, frame or request,
// or a console message about one. Vite's dev server, which the rest of the suite uses, sends no policy at all.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const picture = 'https://pictures.example.com/pizza.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');

const quiz: Quiz = {
  title: 'Beveiligingsrondje', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, teams: ['Rood', 'Blauw'],
  rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [
    { text: 'Welke pizza zie je?', mode: 'trivia', correctAnswer: 'Margherita', answers: ['Margherita', 'Hawaii'], excludedNames: [], seconds: 30,
      doublePoints: false, unanimityBonus: false, media: { kind: 'image', url: picture, description: 'Een pizza' } },
    { text: 'Welk nummer hoor je?', mode: 'trivia', correctAnswer: 'Nummer A', answers: ['Nummer A', 'Nummer B'], excludedNames: [], seconds: 30,
      doublePoints: false, unanimityBonus: false,
      media: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', description: 'Een fragment', fragmentStartSeconds: 12 } },
    { text: 'Welke clip zie je?', mode: 'trivia', correctAnswer: 'Clip A', answers: ['Clip A', 'Clip B'], excludedNames: [], seconds: 30,
      doublePoints: false, unanimityBonus: false, media: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=ZyXwVuTsRqP', description: 'Een clip' } },
  ] }],
};

// A stand-in for the YouTube IFrame API: the music fragment asks it for a player once its script has loaded.
const youtubeApi = `window.YT = { Player: class {
  constructor(frame, options) { setTimeout(() => options.events.onReady({ target: this }), 0); }
  cueVideoById() {} loadVideoById() {} pauseVideo() {} getCurrentTime() { return 0; } destroy() {}
} };
window.onYouTubeIframeAPIReady();`;

// The images, the YouTube frame and the Google Cast scripts are on other origins, which the policy allows. Their answers are stubs,
// so the walk needs no network (a route answers after the browser has applied the policy to the request).
async function stubThirdParties(context: BrowserContext) {
  await context.route(picture, route => route.fulfill({ contentType: 'image/png', body: png }));
  await context.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>YouTube</title>' }));
  await context.route('https://www.youtube.com/iframe_api', route => route.fulfill({ contentType: 'text/javascript', body: youtubeApi }));
  await context.route(senderScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }));
  await context.route(receiverScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeReceiverSdk }));
}

async function watched(browser: Browser, guard: { watch: (context: BrowserContext) => Promise<void> }, baseURL: string, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext({ baseURL, ...options });
  await guard.watch(context);
  await stubThirdParties(context);
  return context;
}

// Draws a photo in the page, because a browser has no other way to produce a JPEG for the file input.
const selfie = async (page: Page) => Buffer.from(await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const drawing = canvas.getContext('2d')!;
  drawing.fillStyle = '#f59e0b';
  drawing.fillRect(0, 0, 640, 480);
  drawing.fillStyle = '#1d4ed8';
  drawing.beginPath();
  drawing.arc(320, 240, 140, 0, Math.PI * 2);
  drawing.fill();
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}), 'base64');

// Waits until the page has loaded everything it asked for, so a late blocked request is caught before the test ends.
const settled = (page: Page) => page.waitForLoadState('networkidle', { timeout: 20_000 });

// A YouTube frame keeps the page busy, so for those the test waits until the frame has been navigated to the embed, which is when the policy decides.
const framed = (page: Page) => expect.poll(() => page.frames().some(frame => frame.url().startsWith('https://www.youtube-nocookie.com/embed/'))).toBe(true);

test.use({ actionTimeout: 15_000 });

test('the policy is live in the browser: an injected script and eval are refused, and the guard sees it', async ({ page, guard }) => {
  // The page's own script asks for eval, because code that the test sends through the debugger protocol is exempt from the policy.
  await page.context().route('**/csp-probe.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'try { window.__evaluated = new Function("return true")() === true; } catch { window.__evaluated = false; }',
  }));
  await page.goto('/?join=1');
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.evaluate(() => new Promise<void>(done => {
    const inline = document.createElement('script');
    inline.textContent = 'window.__injected = true';
    document.head.append(inline);
    const probe = document.createElement('script');
    probe.src = '/csp-probe.js';
    probe.onload = () => done();
    probe.onerror = () => done();
    document.head.append(probe);
  }));
  const outcome = await page.evaluate(() => ({
    injected: (window as unknown as { __injected?: boolean }).__injected === true,
    evaluated: (window as unknown as { __evaluated?: boolean }).__evaluated,
  }));
  expect(outcome).toEqual({ injected: false, evaluated: false });
  await expect.poll(() => guard.problems.filter(problem => problem.includes('script-src')).length).toBeGreaterThanOrEqual(2);
  guard.problems.length = 0;
});

test('the public pages, their language switch and the legal pages load without a violation', async ({ page }) => {
  for (const path of ['/', '/en/', '/es/', '/borrel/', '/vriendenavond/', '/en/game-night/', '/es/noche-de-amigos/', '/ontdek/', '/privacy/', '/voorwaarden/', '/contact/']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await settled(page);
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'How well do you really know each other?' })).toBeVisible();
  await page.getByRole('button', { name: 'Español' }).click();
  await expect(page).toHaveURL(/\/es\/$/);
  await settled(page);
});

test('the join page, a selfie and the practice round work', async ({ browser, request, built, guard }) => {
  const room = await (await request.post('/api/rooms', { headers: { Authorization: `Bearer ${key}` }, data: { question: 'Wie heeft de mooiste foto?', seconds: 60 } })).json();
  const context = await watched(browser, guard, built.url, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto('/?join=1');
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await settled(page);
    await page.goto(`/?room=${room.code}`);
    await page.getByLabel('Foto toevoegen (optioneel)', { exact: true }).setInputFiles({ name: 'selfie.jpg', mimeType: 'image/jpeg', buffer: await selfie(page) });
    await expect(page.getByAltText('Voorbeeld profielfoto')).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('Je naam').fill('Selfie');
    await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Je zit aan tafel', exact: false })).toBeVisible();
    await expect(page.locator('.seats img')).toHaveCount(1);
    expect(await page.locator('.seats img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await settled(page);

    await page.goto('/?demo=1');
    await page.getByRole('button', { name: 'Noor' }).click();
    await expect(page.getByText('Dit kan ook met jullie eigen vrienden')).toBeVisible();
    await settled(page);
  } finally {
    await context.close();
  }
});

test('a quiz night shows on the host console, the TV, the phone and the scoreboard, with a picture and a YouTube frame', async ({ page, browser, built, guard }) => {
  test.setTimeout(150_000);
  await stubThirdParties(page.context());
  expect((await page.request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const base = `/api/rooms/${room.code}`;
  const join = async (name: string) => (await (await page.request.post(`${base}/join`, { data: { name } })).json()).token as string;
  const control = async (action: string) => expect((await page.request.post(`${base}/control`, { headers: roomHeaders(room.hostToken), data: { action } })).status()).toBe(204);
  const [anna, bo] = [await join('Anna'), await join('Bo')];
  const tvContext = await watched(browser, guard, built.url, { viewport: { width: 1280, height: 720 } });
  const phoneContext = await watched(browser, guard, built.url, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const boardContext = await watched(browser, guard, built.url, { viewport: { width: 1280, height: 720 } });
  try {
    await page.context().addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token), { code: room.code, token: room.hostToken });
    await phoneContext.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token: anna });
    const tv = await tvContext.newPage();
    const phone = await phoneContext.newPage();
    const board = await boardContext.newPage();
    await page.goto(`/?host=${room.code}`);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await phone.goto(`/?room=${room.code}`);
    await expect(page.getByText('Beveiligingsrondje').first()).toBeVisible();
    await page.getByRole('button', { name: 'Meer opties', exact: true }).click();
    await page.getByRole('button', { name: 'Cast naar tv', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Verbonden met Woonkamer' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.sheet')).toBeHidden();
    await expect(tv.getByText('Bo', { exact: true }).first()).toBeVisible();
    await expect(phone.getByRole('heading', { name: 'Je zit aan tafel', exact: false })).toBeVisible();
    await Promise.all([page, tv, phone].map(settled));

    const issued = await (await page.request.post(`/api/host/sessions/${room.code}/scoreboard-token`, { headers: csrf })).json() as { token: string };
    await board.goto(`/?scoreboard=${room.code}#${issued.token}`);
    await expect(board.getByRole('heading', { name: 'Scorebord' })).toBeVisible();

    await control('start');
    await control('open');
    await expect(tv.getByRole('heading', { name: 'Welke pizza zie je?' })).toBeVisible();
    await expect(tv.getByAltText('Een pizza')).toBeVisible();
    expect(await tv.getByAltText('Een pizza').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(phone.getByRole('heading', { name: 'Welke pizza zie je?' })).toBeVisible();
    await expect(page.getByAltText('Een pizza')).toBeVisible();
    for (const token of [anna, bo]) {
      const answers = (await (await page.request.get(base, { headers: roomHeaders(token) })).json()).answers as { id: string; name: string }[];
      expect((await page.request.post(`${base}/vote`, { headers: roomHeaders(token), data: { answerId: answers.find(answer => answer.name === 'Margherita')!.id } })).status()).toBe(204);
    }
    await control('close');
    await control('reveal');
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toBeVisible();
    await control('leaderboard');
    await settled(tv);
    await control('next');
    await control('open');
    await expect(tv.getByRole('heading', { name: 'Welk nummer hoor je?' })).toBeVisible();
    await tv.getByRole('button', { name: 'Muziek op deze tv voorbereiden' }).click();
    await expect(tv.locator('.music-fragment iframe[src^="https://www.youtube-nocookie.com/embed/"]')).toBeVisible();
    await framed(tv);
    await control('close');
    await control('reveal');
    await control('leaderboard');
    await control('next');
    await control('open');
    await expect(tv.getByRole('heading', { name: 'Welke clip zie je?' })).toBeVisible();
    for (const view of [tv, page]) {
      await view.getByRole('button', { name: 'YouTube-speler laden' }).click();
      await expect(view.locator('iframe[src^="https://www.youtube-nocookie.com/embed/"]')).toBeVisible();
      await framed(view);
    }
    await control('close');
    await control('reveal');
    await control('finish');
    await expect(tv.locator('main')).toBeVisible();
    await Promise.all([phone, board].map(settled));
  } finally {
    await Promise.all([tvContext.close(), phoneContext.close(), boardContext.close()]);
    await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});

test('the builder and its preview frames load without a violation', async ({ page }) => {
  test.setTimeout(120_000);
  await stubThirdParties(page.context());
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
  const form = page.locator('#quiz-editor');
  await form.getByLabel('Quiztitel').fill('Beveiligingsrondje');
  await form.getByLabel('Rondenaam').fill('Warming-up');
  await form.getByLabel('Vraag 1', { exact: true }).fill('Wie komt altijd te laat?');
  await form.getByRole('button', { name: 'Voorbeeld bekijken', exact: true }).click();
  const dialog = page.locator('dialog.quiz-preview');
  await expect(dialog).toBeVisible();
  await expect(dialog.frameLocator('iframe[title^="Voorbeeld van het tv"]').getByText('Beveiligingsrondje').first()).toBeVisible();
  await expect(dialog.frameLocator('iframe[title^="Voorbeeld van de telefoon"]').locator('main')).toBeVisible();
  await dialog.getByRole('button', { name: 'Volgende stap', exact: true }).click();
  await settled(page);
});

test('the minigame lab, a minigame and the administrator console load without a violation', async ({ page }) => {
  await page.goto('/?host=minigames');
  await expect(page.locator('main')).toBeVisible();
  await settled(page);
  await page.goto('/?minigame=maze');
  await expect(page.locator('main')).toBeVisible();
  await settled(page);
  await page.goto('/?host=admin');
  await expect(page.getByRole('heading', { name: 'Beheerpaneel' })).toBeVisible();
  await page.getByLabel('Beheerderssleutel').fill(key);
  await page.getByRole('button', { name: 'Aanmelden', exact: true }).click();
  await expect(page.getByRole('tablist', { name: 'Beheeronderdelen' })).toBeVisible();
  await settled(page);
});

test('the Cast receiver loads its framework without a violation', async ({ page, guard }) => {
  await stubThirdParties(page.context());
  await page.goto('/cast-receiver/');
  await expect(page.getByRole('heading', { name: 'Wacht op de quizmaster…' })).toBeVisible();
  await settled(page);
  await page.goto('/cast-receiver/?test=1');
  await expect(page.locator('main')).toBeVisible();
  await settled(page);
  expect(guard.problems).toEqual([]);
});
