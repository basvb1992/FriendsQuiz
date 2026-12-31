import { expect, test, type APIRequestContext, type Browser, type PlaywrightWorkerArgs } from '@playwright/test';
import type { Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const hostKey = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key: hostKey } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
});

test.afterAll(async () => { await admin.dispose(); });

async function openRoom(playwright: PlaywrightWorkerArgs['playwright'], baseURL: string) {
  const quiz: Quiz = { title: 'Referralavond', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{ text: 'Welke?', seconds: 120, doublePoints: false,
      unanimityBonus: false, answers: ['A', 'B'], excludedNames: [] }] }] };
  const saved: SavedQuiz = await (await admin.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const access: RoomAccess = await (await admin.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const guests = await playwright.request.newContext({ baseURL });
  const url = `/api/rooms/${access.code}`;
  const joinAs = async (name: string, avatar: string) => {
    const response = await guests.post(`${url}/join`, { headers: csrf, data: { name, avatar } });
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json()).token as string;
  };
  const player = await joinAs('Ada', 'mate-01');
  await joinAs('Bo', 'mate-02');
  const control = async (...actions: string[]) => {
    for (const action of actions)
      expect((await admin.post(`${url}/control`, { headers: roomHeaders(access.hostToken), data: { action } })).status(), action).toBe(204);
  };
  return {
    code: access.code, hostToken: access.hostToken, screenToken: access.screenToken, player, control,
    close: async () => {
      await admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf });
      await admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
      await guests.dispose();
    },
  };
}

type Room = Awaited<ReturnType<typeof openRoom>>;
type Language = 'nl' | 'en' | 'es';

async function open(browser: Browser, baseURL: string, room: Room, who: 'player' | 'host' | 'screen', language: Language,
  options: { clipboard?: boolean; share?: boolean } = {}) {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  if (who === 'host') await context.addCookies(adminSession.cookies);
  await context.addInitScript(({ code, room, who, language, clipboard, share }) => {
    localStorage.setItem('friendsquiz:language', language);
    if (who === 'player') localStorage.setItem(`friendsquiz:player:${code}`, room.player);
    if (who === 'host') { localStorage.setItem(`friendsquiz:host:${code}`, room.hostToken); localStorage.setItem(`friendsquiz:display:${code}`, room.screenToken); }
    if (who === 'screen') localStorage.setItem(`friendsquiz:display:${code}`, room.screenToken);
    if (!clipboard) Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    else Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } }, configurable: true });
    if (share) Object.defineProperty(navigator, 'share', { value: async (data: object) => { (window as unknown as { shared: object }).shared = data; }, configurable: true });
    else Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  }, { code: room.code, room: { player: room.player, hostToken: room.hostToken, screenToken: room.screenToken }, who, language,
    clipboard: options.clipboard ?? true, share: options.share ?? false });
  const page = await context.newPage();
  await page.goto(who === 'player' ? `/?room=${room.code}` : who === 'host' ? `/?host=${room.code}` : `/?screen=${room.code}`);
  return { page, context };
}

test.describe('the referral at the end of an evening', () => {
  test.describe.configure({ mode: 'serial' });
  let room: Room;

  test.beforeEach(async ({ playwright, baseURL }) => { room = await openRoom(playwright, baseURL!); });
  test.afterEach(async () => { await room.close(); });

  test('is not shown before the finale', async ({ browser, baseURL }) => {
    await room.control('start');
    const { page, context } = await open(browser, baseURL!, room, 'player', 'nl');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByTestId('finale-referral')).toHaveCount(0);
    await context.close();
  });

  test('is offered to a player with a campaign link that lands on the public page, and never on the TV', async ({ browser, baseURL }) => {
    await room.control('start', 'open', 'close', 'reveal', 'leaderboard', 'finish');
    const player = await open(browser, baseURL!, room, 'player', 'nl');
    const card = player.page.getByTestId('finale-referral');
    await expect(card.getByRole('heading', { name: 'Wil je zelf een avond organiseren?' })).toBeVisible();
    const href = (await card.getByRole('link', { name: 'Bekijk Roundmates' }).getAttribute('href'))!;
    const url = new URL(href);
    expect(url.searchParams.get('utm_source')).toBe('finale');
    expect(url.searchParams.get('utm_campaign')).toBe('referral');
    expect(href).not.toContain(room.code);
    expect(href).not.toContain(room.player);
    expect(href).not.toContain(room.hostToken);
    expect(href).not.toMatch(/[€$]|price|prijs/i);
    await card.getByRole('link', { name: 'Bekijk Roundmates' }).click();
    await expect(player.page).toHaveURL(/utm_campaign=referral/);
    await expect(player.page.getByTestId('finale-referral')).toHaveCount(0);
    await expect(player.page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    expect(new URL(player.page.url()).searchParams.has('room')).toBe(false);
    await player.context.close();

    const tv = await open(browser, baseURL!, room, 'screen', 'nl');
    await expect(tv.page.locator('main')).toBeVisible();
    await expect(tv.page.getByTestId('finale-referral')).toHaveCount(0);
    await tv.context.close();
  });

  test('is offered to the host to plan again and to share, with native share when available', async ({ browser, baseURL }) => {
    await room.control('start', 'open', 'close', 'reveal', 'leaderboard', 'finish');
    const host = await open(browser, baseURL!, room, 'host', 'en', { share: true });
    const card = host.page.getByTestId('finale-referral');
    await host.page.getByText('Wrap up: feedback and next evening').click();
    await expect(card.getByRole('heading', { name: 'Plan another evening?' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Plan a new evening' })).toHaveAttribute('href', '/?host=dashboard');
    await card.getByRole('button', { name: 'Share Roundmates' }).click();
    const shared = await host.page.evaluate(() => (window as unknown as { shared: { url: string } }).shared);
    expect(new URL(shared.url).searchParams.get('utm_medium')).toBe('host');
    expect(shared.url).not.toContain(room.code);
    await card.getByRole('button', { name: 'Copy link' }).click();
    await expect(card.getByRole('status')).toHaveText('Link copied.');
    expect(await host.page.evaluate(() => (window as unknown as { copied: string }).copied)).toContain('utm_campaign=referral');
    await host.context.close();
  });

  test('falls back to a selectable link when copying is not possible', async ({ browser, baseURL }) => {
    await room.control('start', 'open', 'close', 'reveal', 'leaderboard', 'finish');
    const host = await open(browser, baseURL!, room, 'host', 'en', { clipboard: false });
    const card = host.page.getByTestId('finale-referral');
    await host.page.getByText('Wrap up: feedback and next evening').click();
    await expect(card.getByRole('button', { name: 'Share Roundmates' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Copy link' }).click();
    const link = card.getByRole('textbox', { name: 'Link to share' });
    await expect(link).toHaveValue(/utm_campaign=referral/);
    await expect(card.getByRole('status')).toContainText('copy it yourself');
    await host.context.close();
  });

  for (const [language, heading] of [['en', 'Want to host an evening yourself?'], ['es', '¿Quieres organizar una velada tú?']] as const) {
    test(`speaks ${language}`, async ({ browser, baseURL }) => {
      await room.control('start', 'open', 'close', 'reveal', 'leaderboard', 'finish');
      const player = await open(browser, baseURL!, room, 'player', language);
      await expect(player.page.getByTestId('finale-referral').getByRole('heading', { name: heading })).toBeVisible();
      await player.context.close();
    });
  }
});
