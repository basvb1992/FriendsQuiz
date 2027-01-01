import { devices, expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import type { Game } from '../client/src/api';

declare global {
  interface Window {
    __wakeLockTest: { requests: number; setVisible(isVisible: boolean): Promise<void> };
  }
}

const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
type Room = { code: string; hostToken: string; screenToken: string };

async function create(request: APIRequestContext, seconds = 30): Promise<Room> {
  const response = await request.post('/api/rooms', {
    headers: headers(key),
    data: { question: 'Wie kookt het lekkerst?', seconds },
  });
  expect(response.status()).toBe(201);
  return response.json();
}

async function join(request: APIRequestContext, room: Room, name: string): Promise<string> {
  const response = await request.post(`/api/rooms/${room.code}/join`, { data: { name } });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

async function snapshot(request: APIRequestContext, room: Room, token = room.screenToken): Promise<Game> {
  const response = await request.get(`/api/rooms/${room.code}`, { headers: headers(token) });
  expect(response.status()).toBe(200);
  return response.json();
}

function command(request: APIRequestContext, room: Room, action: string, token = room.hostToken) {
  return request.post(`/api/rooms/${room.code}/control`, { headers: headers(token), data: { action } });
}

function vote(request: APIRequestContext, room: Room, token: string, answerId: string) {
  return request.post(`/api/rooms/${room.code}/vote`, { headers: headers(token), data: { answerId } });
}

async function mockWakeLock(context: BrowserContext) {
  await context.addInitScript(() => {
    let visibility: DocumentVisibilityState = 'visible';
    const sentinels: Array<{
      release(): Promise<void>;
      addEventListener(type: 'release', listener: () => void): void;
    }> = [];
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          let released = false;
          const listeners: Array<() => void> = [];
          const sentinel = {
            async release() {
              if (released) return;
              released = true;
              listeners.forEach(listener => listener());
            },
            addEventListener(_type: 'release', listener: () => void) { listeners.push(listener); },
          };
          sentinels.push(sentinel);
          return sentinel;
        },
      },
    });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    Object.defineProperty(window, '__wakeLockTest', {
      value: {
        get requests() { return sentinels.length; },
        async setVisible(isVisible: boolean) {
          visibility = isVisible ? 'visible' : 'hidden';
          if (!isVisible && sentinels.length) await sentinels.at(-1)?.release();
          document.dispatchEvent(new Event('visibilitychange'));
        },
      },
    });
  });
}

async function openMenu(page: Page, name = 'Meer opties') {
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function closeMenu(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('readiness verifies storage and is not cached', async ({ request }) => {
  const readiness = await request.get('/health/ready');
  expect(readiness.status()).toBe(200);
  expect(await readiness.text()).toBe('Ready');
  expect(readiness.headers()['cache-control']).toContain('no-store');
});

test('Roundmates is installable and launches at the public home', async ({ page }) => {
  await page.goto('/?join=1');
  await expect(page).toHaveTitle(/^Roundmates/);
  await expect(page.getByRole('link', { name: 'Roundmates startpagina', exact: true })).toBeVisible();
  expect(await (await page.request.get('/manifest.webmanifest')).json()).toMatchObject({ name: 'Roundmates', short_name: 'Roundmates', id: '/' });
  const session = await page.context().newCDPSession(page);
  try {
    const { parsed, manifest } = await session.send('Page.getAppManifest');
    const home = new URL('/', page.url()).href;
    expect(parsed?.scope).toBe(home);
    expect(manifest).toMatchObject({ startUrl: home, display: 'kStandalone' });
    const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
  } finally {
    await session.detach();
  }
});

test('TV calibration previews playback-sized text and offers a keyboard fullscreen exit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto('/?tv=check');
  const sample = page.getByRole('heading', { name: 'Wie is er altijd te laat?' });
  await expect(sample).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const confirmDisplay = page.getByRole('checkbox', { name: 'Ik zie alle vier de hoeken en kan de tekst lezen.' });
  await confirmDisplay.check();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(confirmDisplay).not.toBeChecked();

  await page.getByRole('button', { name: 'Test volledig scherm' }).press('Enter');
  const exit = page.getByRole('button', { name: 'Volledig scherm verlaten' });
  await expect(exit).toBeFocused();
  const frame = page.locator('.tv-test-frame:fullscreen');
  await expect(frame).toBeVisible();
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const corners = await frame.locator('.tv-test-pattern > span').evaluateAll(markers => markers.map(marker => {
    const { x, y, right, bottom } = marker.getBoundingClientRect();
    return { x, y, right, bottom };
  }));
  expect(corners).toHaveLength(4);
  for (const [index, corner] of corners.entries()) {
    expect(corner.x).toBeGreaterThanOrEqual(0);
    expect(corner.right).toBeLessThanOrEqual(viewport.width);
    expect(corner.y).toBeGreaterThanOrEqual(0);
    expect(corner.bottom).toBeLessThanOrEqual(viewport.height);
    if (index % 2 === 0) expect(corner.x).toBeLessThan(viewport.width * .1);
    else expect(corner.right).toBeGreaterThan(viewport.width * .9);
    if (index < 2) expect(corner.y).toBeLessThan(viewport.height * .15);
    else expect(corner.bottom).toBeGreaterThan(viewport.height * .85);
  }
  await expect(sample).toHaveCSS('font-size', `${viewport.height * 0.08}px`);
  await exit.press('Enter');
  await expect(frame).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Test volledig scherm' })).toBeFocused();
});

test('the host, two mobile players, and the TV complete a private round', async ({ page, browser, request }) => {
  let first = await browser.newContext(devices['iPhone 13']);
  const second = await browser.newContext(devices['Pixel 7']);
  const tvContext = await browser.newContext();
  await mockWakeLock(first);
  let noor = await first.newPage();
  const sam = await second.newPage();
  try {
    await page.goto('/?host=new');
    await page.getByLabel('Quizmastersleutel').fill(key);
    await page.getByLabel('Vraag', { exact: true }).fill('Wie komt altijd te laat?');
    await page.getByLabel('Tijd in seconden').fill('90');
    await page.getByLabel('Dubbele punten').check();
    await page.getByLabel('Bonus bij unanimiteit').check();
    await page.getByRole('button', { name: 'Kamer aanmaken' }).click();
    await expect(page.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    const joinUrl = await page.locator('.qr-card a').getAttribute('href');
    expect(joinUrl).toBeTruthy();
    await openMenu(page);
    await page.getByRole('button', { name: 'Tv-code maken' }).click();
    const codes = page.getByRole('status').filter({ hasText: 'Eenmalige tv-code' });
    const roomCode = await codes.locator('strong').first().innerText();
    const pairingCode = await codes.locator('strong').last().innerText();
    const tv = await tvContext.newPage();
    await tv.goto(new URL('/?tv=1', page.url()).href);
    await tv.getByLabel('Kamercode').fill(roomCode);
    await tv.getByText('Handmatig koppelen met tv-code').click();
    await tv.getByLabel('Tv-code').fill('00000000');
    await tv.getByRole('button', { name: 'Koppel scherm' }).click();
    await expect(tv.getByRole('alert')).toHaveText('De tv-code is onjuist, verlopen of al gebruikt.');
    await tv.getByLabel('Tv-code').fill(pairingCode);
    await tv.getByRole('button', { name: 'Koppel scherm' }).click();
    await expect(tv.getByText('Live', { exact: true })).toBeVisible();
    const hint = tv.locator('.tv-hint');
    await expect(hint).toContainText('S Geluid uit');
    await tv.keyboard.press('s');
    await expect(hint).toContainText('S Geluid aan');
    if (await tv.evaluate(() => document.fullscreenEnabled)) {
      await tv.keyboard.press('f');
      await expect(hint).toContainText('verlaat volledig scherm');
      expect(await tv.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
      await tv.keyboard.press('f');
      await expect(hint).toContainText('F volledig scherm');
      expect(await tv.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
    }
    const replay = await tv.request.post(`/api/rooms/${roomCode}/pair-screen`, { data: { pairingCode } });
    expect(replay.status()).toBe(400);
    const displayToken = await tv.evaluate(code => sessionStorage.getItem(`friendsquiz:screen:${code}`)!, roomCode);
    const roomApi = `/api/rooms/${roomCode}`;
    expect((await tv.request.post(`${roomApi}/screen-code`, { headers: headers(displayToken) })).status()).toBe(403);
    const qrTv = await tvContext.newPage();
    await qrTv.goto('/?tv=check');
    await expect(qrTv.getByText('Serververbinding: Geslaagd')).toBeVisible();
    await expect(qrTv.getByText('Live updates: Geslaagd')).toBeVisible();
    await qrTv.getByRole('checkbox', { name: 'Ik zie alle vier de hoeken en kan de tekst lezen.' }).check();
    await expect(qrTv.getByText('Schermweergave bevestigd.')).toBeVisible();
    await qrTv.getByRole('link', { name: 'Tv-scherm koppelen' }).click();
    await qrTv.getByLabel('Kamercode').fill(roomCode);
    await qrTv.getByRole('button', { name: 'Toon koppel-QR' }).click();
    const approvalUrl = await qrTv.getByRole('link', { name: 'Open goedkeuringslink' }).getAttribute('href');
    expect(approvalUrl).toBeTruthy();
    const qrData = new URL(approvalUrl!);
    expect(qrData.searchParams.has('token')).toBe(false);
    const approvalData = { approval: qrData.hash.slice(1) };
    expect((await tv.request.post(`${roomApi}/approve-screen`, { headers: headers(displayToken), data: approvalData })).status()).toBe(403);
    const approval = await page.context().newPage();
    await approval.goto(approvalUrl!);
    await approval.getByRole('button', { name: 'Koppel deze tv' }).click();
    await expect(approval.getByText('De tv is gekoppeld', { exact: false })).toBeVisible();
    await expect(qrTv.getByText('Live', { exact: true })).toBeVisible();
    await expect(qrTv.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    const qrToken = await qrTv.evaluate(code => sessionStorage.getItem(`friendsquiz:screen:${code}`)!, roomCode);
    expect(qrToken).not.toBe(approvalData.approval);
    expect((await qrTv.request.post(`${roomApi}/control`, { headers: headers(qrToken), data: { action: 'start' } })).status()).toBe(403);
    await approval.close();
    await qrTv.close();
    await Promise.all([noor.goto(joinUrl!), sam.goto(joinUrl!)]);
    await noor.getByLabel('Je naam').fill('Noor');
    await sam.getByLabel('Je naam').fill('Sam');
    await Promise.all([noor.getByRole('button', { name: 'Meedoen' }).click(), sam.getByRole('button', { name: 'Meedoen' }).click()]);
    await expect(tv.getByText('2 spelers in de lobby')).toBeVisible();

    const temporaryJoin = await request.post(`/api/rooms/${roomCode}/join`, { data: { name: 'Tijdelijk' } });
    expect(temporaryJoin.status()).toBe(200);
    const temporaryToken: string = (await temporaryJoin.json()).token;
    const hostToken = await page.evaluate(code => localStorage.getItem(`friendsquiz:host:${code}`), roomCode);
    if (!hostToken) throw new Error('The host room token is missing from this browser.');
    const hostStateResponse = await request.get(`/api/rooms/${roomCode}`, { headers: headers(hostToken) });
    const hostState: Game = await hostStateResponse.json();
    const noorPlayer = hostState.players.find(player => player.name === 'Noor')!;
    const rename = (token: string, target: string, name: string) => request.post(`${roomApi}/control`, {
      headers: headers(token), data: { action: 'rename', target, name },
    });
    expect((await rename(displayToken, noorPlayer.id, 'Noortje')).status()).toBe(403);
    const noorToken = await noor.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`)!, roomCode);
    expect((await rename(noorToken, noorPlayer.id, 'Noortje')).status()).toBe(403);
    expect((await rename(hostToken, noorPlayer.id, ' ')).status()).toBe(400);
    await openMenu(page);
    await page.getByText('Spelers beheren', { exact: true }).click();
    await page.getByRole('button', { name: 'Naam wijzigen: Noor', exact: true }).click();
    const nameInput = page.getByLabel('Nieuwe spelersnaam');
    const saveName = page.getByRole('button', { name: 'Naam opslaan' });
    await nameInput.fill(' sam ');
    await saveName.click();
    await expect(page.getByRole('alert')).toHaveText('Die naam is al bezet. Kies een bijnaam.');
    await nameInput.fill('Noortje');
    await saveName.click();
    await expect(tv.locator('.seats').getByText('Noortje', { exact: false })).toBeVisible();
    await expect(nameInput).toHaveCount(0);
    await closeMenu(page);
    const temporaryPlayer = hostState.players.find(player => player.name === 'Tijdelijk');
    if (!temporaryPlayer) throw new Error('The temporary player is missing from the host lobby.');
    const removal = await request.post(`/api/rooms/${roomCode}/control`, {
      headers: headers(hostToken), data: { action: 'remove', target: temporaryPlayer.id },
    });
    expect(removal.status()).toBe(204);
    const removedContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
    try {
      const removedPlayer = await removedContext.newPage();
      await removedPlayer.addInitScript(({ code, token }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
      }, { code: roomCode, token: temporaryToken });
      await removedPlayer.goto(`/?room=${roomCode}`);
      await expect(removedPlayer.getByRole('alert')).toHaveText(
        'Je opgeslagen deelname is niet meer geldig. Je kunt opnieuw meedoen als de kamer nog open is.',
      );
      await removedPlayer.getByRole('button', { name: 'Opnieuw deelnemen' }).click();
      await removedPlayer.getByLabel('Je naam').fill('Tijdelijk');
      await removedPlayer.getByRole('button', { name: 'Meedoen' }).click();
      await expect(removedPlayer.getByRole('heading', { name: 'Je zit aan tafel' })).toBeVisible();
    } finally {
      await removedContext.close();
    }
    const rejoinedState: Game = await (await request.get(`/api/rooms/${roomCode}`, { headers: headers(hostToken) })).json();
    const rejoinedPlayer = rejoinedState.players.find(player => player.name === 'Tijdelijk');
    if (!rejoinedPlayer) throw new Error('The rejoined player is missing from the host lobby.');
    expect((await request.post(`/api/rooms/${roomCode}/control`, {
      headers: headers(hostToken), data: { action: 'remove', target: rejoinedPlayer.id },
    })).status()).toBe(204);
    await expect(tv.getByText('2 spelers in de lobby')).toBeVisible();

    const persistedStorage = await first.storageState();
    await first.close();
    first = await browser.newContext({ ...devices['iPhone 13'], storageState: persistedStorage });
    await mockWakeLock(first);
    noor = await first.newPage();
    await noor.goto(joinUrl!);
    await expect(noor.getByLabel('Je naam')).toHaveCount(0);
    await expect(tv.getByText('2 spelers in de lobby')).toBeVisible();
    await openMenu(noor, 'Menu');
    await noor.getByRole('button', { name: 'Houd scherm actief' }).click();
    const keepAwake = noor.getByRole('button', { name: 'Scherm actief' });
    await expect(keepAwake).toHaveAttribute('aria-pressed', 'true');
    await noor.evaluate(() => window.__wakeLockTest.setVisible(false));
    await noor.evaluate(() => window.__wakeLockTest.setVisible(true));
    await expect.poll(() => noor.evaluate(() => window.__wakeLockTest.requests)).toBe(2);
    await keepAwake.click();
    await expect(noor.getByRole('button', { name: 'Houd scherm actief' })).toHaveAttribute('aria-pressed', 'false');
    await closeMenu(noor);

    await sam.goto(new URL('/?join=1', page.url()).href);
    await sam.getByLabel('Kamercode').fill(roomCode);
    await sam.getByLabel('Je naam').fill('Sam');
    await sam.getByRole('button', { name: 'Meedoen' }).click();
    await expect(sam.getByRole('heading', { name: 'Je zit aan tafel' })).toBeVisible();
    await sam.reload();
    await expect(sam.getByRole('heading', { name: 'Je zit aan tafel' })).toBeVisible();
    await sam.goto(new URL('/?join=1', page.url()).href);
    await sam.getByLabel('Kamercode').fill(roomCode);
    await sam.getByLabel('Je naam').fill('Sam');
    await sam.getByRole('button', { name: 'Meedoen' }).click();
    await expect(sam.getByRole('heading', { name: 'Je zit aan tafel' })).toBeVisible();
    await sam.reload();
    await expect(sam.getByRole('heading', { name: 'Je zit aan tafel' })).toBeVisible();
    const restoredName = await sam.evaluate(async code => {
      const token = localStorage.getItem(`friendsquiz:player:${code}`)!;
      const response = await fetch(`/api/rooms/${code}`, { headers: { 'X-FriendsQuiz-Room': token } });
      const state: Game = await response.json();
      return state.players.find(player => player.id === state.myPlayerId)?.name;
    }, roomCode);
    expect(restoredName).toBe('Sam');
    await expect(tv.getByText('2 spelers in de lobby')).toBeVisible();

    await page.getByRole('button', { name: 'Start de vraag' }).click();
    await expect(noor.getByRole('heading', { name: 'Wie komt altijd te laat?' })).toBeVisible();
    await noor.getByText('Hoe werkt de puntentelling?').click();
    await expect(noor.getByText('Kies een van de antwoorden met de meeste stemmen', { exact: false })).toBeVisible();
    await expect(noor.getByText('Je kunt je stem wijzigen tot het stemmen sluit', { exact: false })).toBeVisible();
    await noor.getByRole('button', { name: 'Noortje', exact: true }).click();
    await expect(noor.getByText('Je koos Noortje ✓', { exact: true })).toBeVisible();
    await openMenu(page);
    await page.getByText('Spelers beheren', { exact: true }).click();
    await page.getByRole('button', { name: 'Naam wijzigen: Noortje', exact: true }).click();
    await nameInput.fill('NOORTJE');
    await saveName.click();
    await closeMenu(page);
    await expect(noor.getByText('Je koos NOORTJE ✓', { exact: true })).toBeVisible();
    await noor.reload();
    await expect(noor.getByText('Je koos NOORTJE ✓', { exact: true })).toBeVisible();
    await expect(tv.getByText('1 van 2 stemmen binnen')).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Pauzeren' }).click();
    await expect(sam.getByText('De vraag is gepauzeerd.')).toBeVisible();
    await expect(sam.getByRole('button', { name: 'NOORTJE', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Verder spelen' }).click();
    await sam.getByRole('button', { name: 'NOORTJE', exact: true }).click();
    await expect(tv.getByText('2 van 2 stemmen binnen')).toBeVisible();
    await sam.reload();
    await expect(sam.getByText('Je koos NOORTJE ✓')).toBeVisible();
    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    await expect(tv.getByText('Stemmen gesloten. Wacht op de uitslag.')).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await expect(tv.getByText('Winnaar: NOORTJE', { exact: true })).toBeVisible();
    await expect(noor.getByText('Jouw score: 4')).toBeVisible();
    await expect(sam.getByText('Jouw score: 4')).toBeVisible();
    expect((await rename(hostToken, noorPlayer.id, 'Noor')).status()).toBe(409);
    await tv.reload();
    await expect(tv.getByText('Winnaar: NOORTJE', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([first.close(), second.close(), tvContext.close()]);
  }
});

test('50 simultaneous votes produce one tied result without crossing room boundaries', async ({ request }) => {
  const game = await create(request, 60);
  const other = await create(request);
  const tokens = await Promise.all(Array.from({ length: 50 }, (_, index) => join(request, game, `Speler ${index + 1}`)));
  expect((await request.post(`/api/rooms/${game.code}/join`, { data: { name: 'Te veel' } })).status()).toBe(409);
  expect((await request.get(`/api/rooms/${game.code}`)).status()).toBe(401);
  expect((await request.get(`/api/rooms/${other.code}`, { headers: headers(tokens[0]) })).status()).toBe(401);
  expect((await command(request, game, 'start', game.screenToken)).status()).toBe(403);
  expect((await command(request, game, 'start')).status()).toBe(204);
  const { players: [answerA, answerB] } = await snapshot(request, game);
  const votes = await Promise.all(tokens.map((token, index) => vote(request, game, token, index % 2 ? answerA.id : answerB.id)));
  expect(votes.map(response => response.status())).toEqual(Array<number>(50).fill(204));
  expect((await vote(request, game, tokens[0], answerB.id)).status()).toBe(204);
  expect((await command(request, game, 'close')).status()).toBe(204);
  const hidden = await snapshot(request, game, game.hostToken);
  expect(hidden).toMatchObject({ voteCount: 50, result: null, myVote: null });
  expect((await command(request, game, 'reveal')).status()).toBe(204);
  expect((await command(request, game, 'reveal')).status()).toBe(409);
  const { result } = await snapshot(request, game);
  expect(result?.distribution.filter(entry => entry.winner).map(entry => entry.votes)).toEqual([25, 25]);
  expect(result?.leaderboard).toHaveLength(50);
  expect(result?.leaderboard.every(entry => entry.score === 1 && entry.rank === 1)).toBe(true);
});

test('a server deadline closes voting without awarding points for an empty round', async ({ request }) => {
  const game = await create(request, 5);
  const token = await join(request, game, 'Noor');
  const duplicate = await request.post(`/api/rooms/${game.code}/join`, { data: { name: 'noor' } });
  expect(duplicate.status()).toBe(409);
  await join(request, game, 'Sam');
  expect((await command(request, game, 'start')).status()).toBe(204);
  const lateJoin = await request.post(`/api/rooms/${game.code}/join`, { data: { name: 'Mila' } });
  expect(lateJoin.status()).toBe(409);
  await expect.poll(async () => (await snapshot(request, game)).phase, { timeout: 10_000 }).toBe('VotingClosed');
  const before = await snapshot(request, game);
  // A tap that left the phone just before the deadline is still counted for one second (Game.AnswerGrace).
  await new Promise(resolve => setTimeout(resolve, 1_250));
  expect((await vote(request, game, token, before.players[0].id)).status()).toBe(409);
  expect(before.result).toBeNull();
  expect((await command(request, game, 'reveal')).status()).toBe(204);
  const { result } = await snapshot(request, game);
  expect(result?.distribution.some(entry => entry.winner)).toBe(false);
  expect(result?.leaderboard.map(entry => entry.score)).toEqual([0, 0]);
});
