import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import type { Game } from '../client/src/api';

const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
const shots = process.env.W1_SHOTS ? `.artifacts/w1-${process.env.W1_SHOTS}` : '';
type Room = { code: string; hostToken: string; screenToken: string };

async function snap(page: Page, name: string) {
  if (!shots) return;
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${shots}/${name}.png` });
}

async function createRoom(request: APIRequestContext, question = 'Wie kookt het lekkerst?'): Promise<Room> {
  const response = await request.post('/api/rooms', { headers: headers(key), data: { question, seconds: 60 } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function joinAs(request: APIRequestContext, room: Room, name: string, avatar = 'mate-03') {
  const response = await request.post(`/api/rooms/${room.code}/join`, { data: { name, avatar } });
  expect(response.status()).toBe(200);
  return (await response.json()).token as string;
}

const control = (request: APIRequestContext, room: Room, action: string) =>
  request.post(`/api/rooms/${room.code}/control`, { headers: headers(room.hostToken), data: { action } });

async function tvPage(browser: Browser, room: Room) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  await page.goto(`/?screen=${room.code}#${room.screenToken}`);
  return { page, context };
}

async function phonePage(browser: Browser, room: Room, token: string, role: 'player' | 'host') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.addInitScript(({ code, role, token, display }) => {
    localStorage.setItem(`friendsquiz:${role}:${code}`, token);
    if (role === 'host') localStorage.setItem(`friendsquiz:display:${code}`, display);
  }, { code: room.code, role, token, display: room.screenToken });
  const page = await context.newPage();
  await page.goto(role === 'host' ? `/?host=${room.code}` : `/?room=${room.code}`);
  return { page, context };
}

async function expectTvFits(page: Page, name: string) {
  await snap(page, name);
  const fit = await page.evaluate(() => {
    const stage = document.querySelector('.tv-stage')!;
    const main = document.querySelector('.tv-main')!;
    const corner = document.querySelector('.tv-corner')!;
    return {
      page: document.documentElement.scrollHeight <= innerHeight,
      main: main.scrollHeight <= main.clientHeight + 1,
      corner: corner.scrollHeight <= corner.clientHeight + 1,
      stage: stage.scrollWidth <= stage.clientWidth + 1,
      visibleControlsOutsideMusic: [...document.querySelectorAll('button, details, summary, a[href]')]
        .filter(element => (element as HTMLElement).offsetParent !== null && !element.closest('.lobby-music, .tv-effects')).length,
    };
  });
  expect(fit).toEqual({ page: true, main: true, corner: true, stage: true, visibleControlsOutsideMusic: 0 });
}

test('the join page is one calm screen with a sticky Meedoen button', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await page.goto('/?join=1');
    await expect(page.getByRole('heading', { name: 'Schuif aan.' })).toBeVisible();
    await expect(page.getByText('Foto toevoegen (optioneel)')).toBeHidden();
    await page.getByText('Pas je avatar aan (optioneel)').click();
    await expect(page.locator('.mates-grid input[type=radio]')).toHaveCount(12);
    await expect(page.getByText('Choose File')).toHaveCount(0);
    await expect(page.getByText('Foto toevoegen (optioneel)')).toBeVisible();
    await snap(page, 'join');
    const join = page.getByRole('button', { name: 'Meedoen' });
    const box = (await join.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    expect(box.height).toBeGreaterThanOrEqual(48);
    for (const control of await page.locator('input[type=text], input:not([type]), .mate-choice').all()) {
      const rect = await control.boundingBox();
      if (rect) expect(rect.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await snap(page, 'join');
    await page.locator('.mate-choice').nth(4).click();
    await expect(page.locator('.mate-choice input').nth(4)).toBeChecked();
  } finally {
    await context.close();
  }
});

test('the TV is a chrome-free stage that fits a 1920x1080 screen in every phase', async ({ browser, request }) => {
  const room = await createRoom(request, 'Wie van jullie zou als eerste een eigen eiland kopen?');
  const names = ['Noortje', 'Sam', 'Aletta-Maria', 'Dirk', 'Femke', 'Joost', 'Bo', 'Rosalinde'];
  const tokens = await Promise.all(names.map((name, index) => joinAs(request, room, name, `mate-${String(index + 1).padStart(2, '0')}`)));
  const { page: tv, context } = await tvPage(browser, room);
  try {
    await expect(tv.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    await expect(tv.getByText('Live', { exact: true })).toBeVisible();
    await expect(tv.getByText('8 spelers in de lobby')).toBeVisible();
    const lobbyQr = (await tv.locator('.tv-qr svg').boundingBox())!;
    expect(lobbyQr.height).toBeGreaterThanOrEqual(0.4 * 1080);
    expect(await tv.locator('.tv-stage').evaluate(stage => parseFloat(getComputedStyle(stage).fontSize))).toBeGreaterThanOrEqual(40);
    await expectTvFits(tv, 'tv-lobby');

    expect((await control(request, room, 'start')).status()).toBe(204);
    await expect(tv.getByRole('heading', { name: 'Wie van jullie zou als eerste een eigen eiland kopen?' })).toBeVisible();
    await expect(tv.locator('.timer-bar')).toBeVisible();
    await expect(tv.locator('.countdown')).toBeVisible();
    await expect(tv.locator('ul.answer-static li.answer')).toHaveCount(names.length);
    await expect(tv.locator('.tv-qr')).toHaveCount(0);
    await expectTvFits(tv, 'tv-question');

    const state: Game = await (await request.get(`/api/rooms/${room.code}`, { headers: headers(room.screenToken) })).json();
    const ids = state.players.map(player => player.id);
    const picks = [0, 0, 0, 1, 1, 2, 3, 4];
    for (const [index, token] of tokens.entries()) {
      const response = await request.post(`/api/rooms/${room.code}/vote`, { headers: headers(token), data: { answerId: ids[picks[index]] } });
      expect(response.status()).toBe(204);
    }
    await expect(tv.getByText('8 van 8 stemmen binnen')).toBeVisible();
    await expectTvFits(tv, 'tv-voted');

    expect((await control(request, room, 'close')).status()).toBe(204);
    expect((await control(request, room, 'reveal')).status()).toBe(204);
    await expect(tv.locator('.winner-line')).toBeVisible();
    await expectTvFits(tv, 'tv-results');
  } finally {
    await context.close();
  }
});

test('the phone keeps the question and the answers in view, and pills stay after voting', async ({ browser, request }) => {
  const room = await createRoom(request, 'Wie zou een weekend zonder telefoon overleven?');
  const tokens = await Promise.all(['Noortje', 'Sam', 'Dirk'].map((name, index) => joinAs(request, room, name, `mate-0${index + 1}`)));
  const { page: player, context } = await phonePage(browser, room, tokens[0], 'player');
  try {
    await expect(player.getByRole('heading', { name: 'Je zit aan tafel.' })).toBeVisible();
    await expect(player.locator('.seat.is-me')).toContainText('Noortje');
    await snap(player, 'phone-lobby');
    expect((await control(request, room, 'start')).status()).toBe(204);
    await expect(player.getByRole('heading', { name: 'Wie zou een weekend zonder telefoon overleven?' })).toBeVisible();
    const header = (await player.locator('header.brand').boundingBox())!;
    expect(header.height).toBeLessThanOrEqual(64);
    await expect(player.getByRole('link', { name: 'Uitleg voor deelnemers' })).toHaveCount(0);
    const pills = player.locator('button.answer');
    await expect(pills).toHaveCount(3);
    for (const pill of await pills.all()) expect((await pill.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await snap(player, 'phone-question');

    await player.getByRole('button', { name: /Sam/ }).click();
    await expect(player.getByText('Je koos Sam')).toBeVisible();
    await expect(pills).toHaveCount(3);
    await expect(player.locator('button.answer[aria-pressed=true]')).toHaveCount(1);
    await expect(player.locator('button.answer[aria-pressed=true]')).toContainText('Jouw keuze');
    for (const pill of await pills.all()) await expect(pill).toBeDisabled();
    expect(await player.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await snap(player, 'phone-voted');

    await player.getByRole('button', { name: 'Menu' }).click();
    const sheet = player.getByRole('dialog', { name: 'Menu' });
    await expect(sheet.getByRole('link', { name: 'Uitleg voor deelnemers' })).toBeVisible();
    await snap(player, 'phone-menu');
    await sheet.getByRole('button', { name: 'Sluiten' }).click();
    await expect(sheet).toBeHidden();
  } finally {
    await context.close();
  }
});

test('the host cockpit shows exactly one primary action and keeps Stop spel in the menu', async ({ browser, request }) => {
  const room = await createRoom(request, 'Wie belt als eerste het alarmnummer?');
  await Promise.all(['Noortje', 'Sam'].map(name => joinAs(request, room, name)));
  const { page: host, context } = await phonePage(browser, room, room.hostToken, 'host');
  try {
    const primary = host.locator('.cockpit .button.primary:visible');
    await expect(host.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    await expect(primary).toHaveCount(1);
    await expect(primary).toHaveText('Start de vraag');
    expect((await primary.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await snap(host, 'host-lobby');
    await primary.click();
    await expect(primary).toHaveText('Stemmen sluiten');
    await expect(primary).toHaveCount(1);
    await snap(host, 'host-question');
    await primary.click();
    await expect(primary).toHaveText('Onthul de uitslag');
    await expect(primary).toHaveCount(1);
    await expect(host.locator('.cockpit').getByText('Stop spel')).toHaveCount(0);
    await host.getByRole('button', { name: 'Meer opties' }).click();
    const sheet = host.getByRole('dialog', { name: 'Menu' });
    await expect(sheet.getByRole('link', { name: 'Open tv-scherm' })).toBeVisible();
    await snap(host, 'host-menu');
    await sheet.getByRole('button', { name: 'Sluiten' }).click();
    await primary.click();
    await expect(host.locator('p.winner-line, .winner-line')).toBeVisible();
    await snap(host, 'host-results');
  } finally {
    await context.close();
  }
});

test('reduced motion shows the result immediately', async ({ browser, request }) => {
  const room = await createRoom(request, 'Wie lacht het hardst om zijn eigen grap?');
  const tokens = await Promise.all(['Noortje', 'Sam'].map(name => joinAs(request, room, name)));
  expect((await control(request, room, 'start')).status()).toBe(204);
  const state: Game = await (await request.get(`/api/rooms/${room.code}`, { headers: headers(room.screenToken) })).json();
  await Promise.all(tokens.map(token => request.post(`/api/rooms/${room.code}/vote`, { headers: headers(token), data: { answerId: state.players[0].id } })));
  expect((await control(request, room, 'close')).status()).toBe(204);
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  const tv = await context.newPage();
  try {
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await expect(tv.getByRole('heading', { name: 'Wie lacht het hardst om zijn eigen grap?' })).toBeVisible();
    expect((await control(request, room, 'reveal')).status()).toBe(204);
    await expect(tv.locator('.winner-line')).toBeVisible({ timeout: 1000 });
    expect(await tv.locator('.winner-line').evaluate(line => getComputedStyle(line).opacity)).toBe('1');
  } finally {
    await context.close();
  }
});
