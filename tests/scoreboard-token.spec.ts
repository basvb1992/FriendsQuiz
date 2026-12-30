import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;

async function openRoom(request: APIRequestContext, title: string): Promise<RoomAccess> {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const quiz: Quiz = { title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [
      { text: 'Wie is het vaakst te laat?', mode: 'majority', seconds: 60, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] },
    ] }] };
  const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const response = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(response.status()).toBe(200);
  return response.json();
}

const issue = async (request: APIRequestContext, code: string) => {
  const response = await request.post(`/api/host/sessions/${code}/scoreboard-token`, { headers: csrf });
  expect(response.status()).toBe(200);
  return await response.json() as { token: string; expiresUtc: string };
};

test('a scoreboard token shows the scoreboard read-only and keeps its secret out of URLs', async ({ request, page }) => {
  const room = await openRoom(request, 'Scoretoken lezen');
  const { token, expiresUtc } = await issue(request, room.code);
  expect(token).toHaveLength(43);
  expect(token).not.toBe(room.screenToken);
  expect(new Date(expiresUtc).getTime()).toBeGreaterThan(Date.now());
  expect((await request.post(`/api/rooms/${room.code}/join`, { data: { name: 'Esmi' } })).status()).toBe(200);

  const urls: string[] = [];
  page.on('request', seen => urls.push(seen.url()));
  const messages: string[] = [];
  page.on('console', message => messages.push(message.text()));
  await page.goto(`/?scoreboard=${room.code}#${token}`);
  await expect(page.getByRole('heading', { name: 'Scorebord' })).toBeVisible();
  await expect(page.locator('.scoreboard-status')).toContainText('Wordt automatisch bijgewerkt');
  await expect(page.getByRole('button')).toHaveCount(0);
  expect(page.url()).not.toContain(token);
  expect(urls.filter(url => url.includes(token))).toEqual([]);
  expect(messages.filter(text => text.includes(token))).toEqual([]);

  const board = await request.get(`/api/rooms/${room.code}/scoreboard`, { headers: roomHeaders(token) });
  expect(board.status()).toBe(200);
  expect(await board.json()).toMatchObject({ individuals: [], lastResult: null });
  expect(board.headers()['cache-control']).toContain('no-store');
});

test('a scoreboard token cannot read the room, join, vote, control or manage tokens', async ({ playwright, request, baseURL }) => {
  const room = await openRoom(request, 'Scoretoken schrijven');
  const { token } = await issue(request, room.code);
  const base = `/api/rooms/${room.code}`;
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    const controlled = await anonymous.post(`${base}/control`, { headers: roomHeaders(token), data: { action: 'start' } });
    expect([401, 403]).toContain(controlled.status());
    expect((await anonymous.get(base, { headers: roomHeaders(token) })).status()).toBe(401);
    expect((await anonymous.post(`${base}/vote`, { headers: roomHeaders(token), data: {} })).status()).toBe(401);
    expect((await anonymous.post(`${base}/team`, { headers: roomHeaders(token), data: { name: 'Rood' } })).status()).toBe(401);
    expect((await anonymous.post(`/api/host/sessions/${room.code}/scoreboard-token`, { headers: roomHeaders(token) })).status()).toBeGreaterThanOrEqual(400);
    expect((await anonymous.delete(`/api/host/sessions/${room.code}/scoreboard-token`, { headers: roomHeaders(token) })).status()).toBeGreaterThanOrEqual(400);
  } finally {
    await anonymous.dispose();
  }
  // The room is untouched by the refused attempts.
  const view = await (await request.get(base, { headers: roomHeaders(room.hostToken) })).json();
  expect(view.phase).toBe('Lobby');
});

test('revoked, regenerated and wrong-room tokens are refused while old screen links keep working', async ({ request, page }) => {
  const room = await openRoom(request, 'Scoretoken intrekken');
  const elsewhere = await openRoom(request, 'Scoretoken andere kamer');
  const board = (code: string, token: string) => request.get(`/api/rooms/${code}/scoreboard`, { headers: roomHeaders(token) });

  const first = await issue(request, room.code);
  expect((await board(room.code, first.token)).status()).toBe(200);
  expect((await board(elsewhere.code, first.token)).status()).toBe(401);
  expect((await board(room.code, 'x'.repeat(43))).status()).toBe(401);

  const second = await issue(request, room.code);
  expect((await board(room.code, first.token)).status()).toBe(401);
  expect((await board(room.code, second.token)).status()).toBe(200);

  expect((await request.delete(`/api/host/sessions/${room.code}/scoreboard-token`, { headers: csrf })).status()).toBe(204);
  expect((await board(room.code, second.token)).status()).toBe(401);
  // Links shared before the token existed use the screen key and keep working.
  expect((await board(room.code, room.screenToken)).status()).toBe(200);

  await page.goto(`/?scoreboard=${room.code}#${second.token}`);
  await expect(page.locator('.scoreboard-status')).toContainText('Geen toegang tot deze kamer');
});

test('rotating the room keys also revokes the scoreboard token', async ({ request }) => {
  const room = await openRoom(request, 'Scoretoken rotatie');
  const { token } = await issue(request, room.code);
  expect((await request.post(`/api/host/sessions/${room.code}/access`, { headers: csrf })).status()).toBe(200);
  expect((await request.get(`/api/rooms/${room.code}/scoreboard`, { headers: roomHeaders(token) })).status()).toBe(401);
});

test('an expired scoreboard link explains that it has expired', async ({ page }) => {
  await page.route('**/api/rooms/ABCDEF/scoreboard', route => route.fulfill({ status: 410,
    contentType: 'application/problem+json', body: JSON.stringify({ title: 'Deze scorebordlink is verlopen.' }) }));
  await page.goto('/?scoreboard=ABCDEF#' + 'x'.repeat(43));
  await expect(page.locator('.scoreboard-status')).toContainText('verlopen');
});
