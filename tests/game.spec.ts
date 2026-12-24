import { devices, expect, test, type APIRequestContext } from '@playwright/test';
import type { Game } from '../client/src/api';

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

test('the host, two mobile players, and the TV complete a private round', async ({ page, browser }) => {
  const first = await browser.newContext(devices['iPhone 13']);
  const second = await browser.newContext(devices['Pixel 7']);
  const noor = await first.newPage();
  const sam = await second.newPage();
  try {
    await page.goto('/?host=new');
    await page.getByLabel('Quizmastersleutel').fill(key);
    await page.getByLabel('Vraag', { exact: true }).fill('Wie komt altijd te laat?');
    await page.getByLabel('Tijd in seconden').fill('90');
    await page.getByLabel('Dubbele punten').check();
    await page.getByLabel('Bonus bij unanimiteit').check();
    await page.getByRole('button', { name: 'Kamer aanmaken' }).click();
    await expect(page.getByRole('heading', { name: 'De lobby' })).toBeVisible();
    const joinUrl = await page.locator('.qr-card a').getAttribute('href');
    expect(joinUrl).toBeTruthy();
    const [tv] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: 'Open tv-scherm' }).click(),
    ]);
    await expect(tv.getByText('Live', { exact: true })).toBeVisible();
    await Promise.all([noor.goto(joinUrl!), sam.goto(joinUrl!)]);
    await noor.getByLabel('Je naam').fill('Noor');
    await sam.getByLabel('Je naam').fill('Sam');
    await Promise.all([noor.getByRole('button', { name: 'Meedoen' }).click(), sam.getByRole('button', { name: 'Meedoen' }).click()]);
    await expect(tv.getByText('2 spelers in de lobby')).toBeVisible();

    await page.getByRole('button', { name: 'Start de vraag' }).click();
    await expect(noor.getByRole('heading', { name: 'Wie komt altijd te laat?' })).toBeVisible();
    await noor.getByRole('button', { name: 'Noor' }).click();
    await expect(noor.getByText('Je stem op Noor is verzonden.')).toBeVisible();
    await noor.reload();
    await expect(noor.getByText('Je stem op Noor is verzonden.')).toBeVisible();
    await expect(tv.getByText('1 van 2 stemmen binnen')).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Pauzeren' }).click();
    await expect(sam.getByText('De vraag is gepauzeerd.')).toBeVisible();
    await expect(sam.getByRole('button', { name: 'Noor' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Verder spelen' }).click();
    await sam.getByRole('button', { name: 'Noor' }).click();
    await expect(tv.getByText('2 van 2 stemmen binnen')).toBeVisible();
    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    await expect(tv.getByText('Stemmen gesloten. Wacht op de uitslag.')).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await expect(tv.getByText('Winnaar: Noor')).toBeVisible();
    await expect(noor.getByText('Jouw score: 4')).toBeVisible();
    await expect(sam.getByText('Jouw score: 4')).toBeVisible();
    await tv.reload();
    await expect(tv.getByText('Winnaar: Noor')).toBeVisible();
  } finally {
    await Promise.all([first.close(), second.close()]);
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
  expect((await vote(request, game, tokens[0], answerA.id)).status()).toBe(409);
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
  expect((await vote(request, game, token, before.players[0].id)).status()).toBe(409);
  expect(before.result).toBeNull();
  expect((await command(request, game, 'reveal')).status()).toBe(204);
  const { result } = await snapshot(request, game);
  expect(result?.distribution.some(entry => entry.winner)).toBe(false);
  expect(result?.leaderboard.map(entry => entry.score)).toEqual([0, 0]);
});
