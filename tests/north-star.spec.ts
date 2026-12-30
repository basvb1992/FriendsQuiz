import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, NorthStarSummary, Quiz, RoomAccess } from '../client/src/api';
import { administrator, approvedQuizmaster, csrf, key, question, quizOf, removeAccount, saveQuiz, unique } from './builder-helpers';

test.describe.configure({ mode: 'serial' });

const endpoint = '/api/host/admin/north-star';
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
let admin: APIRequestContext;
let guests: APIRequestContext;
let quizmaster: APIRequestContext;
const quizmasterName = unique('nsq');

test.beforeAll(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: await administrator(playwright, baseURL) });
  guests = await playwright.request.newContext({ baseURL });
  quizmaster = await playwright.request.newContext({ baseURL, storageState: await approvedQuizmaster(playwright, baseURL, admin, quizmasterName) });
});

test.afterAll(async () => {
  await quizmaster.dispose();
  await removeAccount(admin, quizmasterName);
  await admin.dispose();
  await guests.dispose();
});

async function summary(): Promise<NorthStarSummary> {
  const response = await admin.get(endpoint);
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

async function measure(play: () => Promise<void>) {
  const before = await summary();
  await play();
  const after = await summary();
  return {
    created: after.funnel.created - before.funnel.created, joined: after.funnel.joined - before.funnel.joined,
    revealed: after.funnel.revealed - before.funnel.revealed, finale: after.funnel.finale - before.funnel.finale,
    evenings: after.funnel.evenings - before.funnel.evenings, today: after.daily.at(-1)!.evenings - before.daily.at(-1)!.evenings,
    rehearsals: after.funnel.rehearsals - before.funnel.rehearsals,
    after,
  };
}

let controller: APIRequestContext;

async function control(code: string, hostToken: string, ...actions: string[]) {
  for (const action of actions)
    expect((await (controller ?? admin).post(`/api/rooms/${code}/control`, { headers: roomHeaders(hostToken), data: { action } })).status(), action).toBe(204);
}

// Every player votes for someone else, so the question really scores.
async function everyoneVotes(code: string, tokens: string[]) {
  for (const token of tokens) {
    const view: Game = await (await guests.get(`/api/rooms/${code}`, { headers: { Authorization: `Bearer ${token}` } })).json();
    const choice = view.answers.find(option => option.id !== view.myPlayerId)!;
    expect((await guests.post(`/api/rooms/${code}/vote`, { headers: roomHeaders(token), data: { answerId: choice.id } })).status()).toBe(204);
  }
}

async function evening(players: number, questions: number, finish: boolean, host: APIRequestContext = quizmaster,
  afterFinish?: (code: string, tokens: string[]) => Promise<void>) {
  const quiz: Quiz = quizOf(`Northstar ${unique('q')}`, Array.from({ length: questions }, (_, index) => question(`Vraag ${index + 1}?`)));
  const saved = await saveQuiz(host, quiz);
  const access: RoomAccess = await (await host.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  controller = host;
  const tokens: string[] = [];
  for (let index = 0; index < players; index++) {
    const joined = await guests.post(`/api/rooms/${access.code}/join`, { headers: csrf, data: { name: `Speler${index + 1}`, avatar: `mate-0${index + 1}` } });
    expect(joined.status(), await joined.text()).toBe(200);
    tokens.push((await joined.json()).token);
  }
  try {
    await control(access.code, access.hostToken, 'start');
    for (let index = 0; index < questions; index++) {
      await control(access.code, access.hostToken, 'open');
      await everyoneVotes(access.code, tokens);
      await control(access.code, access.hostToken, 'close', 'reveal');
      if (index < questions - 1) await control(access.code, access.hostToken, 'next');
    }
    if (finish) await control(access.code, access.hostToken, 'finish');
    await afterFinish?.(access.code, tokens);
  } finally {
    await host.delete(`/api/host/sessions/${access.code}`, { headers: csrf });
    await host.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
}

test('a finished evening hosted by the administrator is a rehearsal, not an evening', async () => {
  const change = await measure(() => evening(3, 5, true, admin));
  expect(change).toMatchObject({ created: 1, joined: 1, revealed: 1, finale: 1, evenings: 0, rehearsals: 1, today: 0 });
  const short = await measure(() => evening(2, 5, true, admin));
  expect(short).toMatchObject({ created: 1, joined: 0, evenings: 0, rehearsals: 0 });
});

test('requests and feedback are summarized without personal data', async ({ playwright, baseURL }) => {
  const before = await summary();
  const name = unique('nsr');
  try {
    await approvedQuizmaster(playwright, baseURL, admin, name);
    await evening(3, 5, true, quizmaster, async (code, tokens) => {
      const sent = await guests.post(`/api/rooms/${code}/pilot-feedback`, { headers: roomHeaders(tokens[0]), data: { language: 'nl', rating: 4, repeat: 'yes' } });
      expect(sent.status(), await sent.text()).toBe(204);
    });
    const after = await summary();
    expect(after.requests.created - before.requests.created).toBe(1);
    expect(after.requests.approved - before.requests.approved).toBe(1);
    expect(after.requests.medianHours).not.toBeNull();
    expect(after.requests.maxHours!).toBeGreaterThanOrEqual(after.requests.medianHours!);
    expect(after.feedback.total - before.feedback.total).toBe(1);
    expect(after.feedback.wouldRepeat - before.feedback.wouldRepeat).toBe(1);
    expect(after.feedback.medianRating).not.toBeNull();
    expect(JSON.stringify(after)).not.toContain(name);
  } finally { await removeAccount(admin, name); }
});

test('a finished evening with three players and five reveals is counted once', async () => {
  const change = await measure(() => evening(3, 5, true));
  expect(change).toMatchObject({ created: 1, joined: 1, revealed: 1, finale: 1, evenings: 1, today: 1 });
  expect(change.after.minPlayers).toBe(3);
  expect(change.after.minReveals).toBe(5);
  expect(change.after.players.evenings).toBeGreaterThanOrEqual(1);
  expect(change.after.weekly.at(-1)!.evenings).toBeGreaterThanOrEqual(1);
  expect(change.after.monthly.at(-1)!.evenings).toBeGreaterThanOrEqual(1);
});

test('two players, an unfinished evening and too few reveals do not count', async () => {
  const twoPlayers = await measure(() => evening(2, 5, true));
  expect(twoPlayers).toMatchObject({ created: 1, joined: 0, revealed: 0, finale: 0, evenings: 0 });

  const unfinished = await measure(() => evening(3, 5, false));
  expect(unfinished).toMatchObject({ created: 1, joined: 1, revealed: 1, finale: 0, evenings: 0 });

  const short = await measure(() => evening(3, 4, true));
  expect(short).toMatchObject({ created: 1, joined: 1, revealed: 1, finale: 1, evenings: 0 });
});

test('a local test room is left out of every count', async () => {
  const change = await measure(async () => {
    const created = await admin.post('/api/rooms', { headers: { Authorization: `Bearer ${key}` }, data: { question: 'Testvraag?', seconds: 30 } });
    expect(created.status()).toBe(201);
    const room: { code: string; hostToken: string } = await created.json();
    const tokens: string[] = [];
    for (const name of ['A', 'B', 'C']) {
      const joined = await guests.post(`/api/rooms/${room.code}/join`, { headers: csrf, data: { name } });
      tokens.push((await joined.json()).token);
    }
    await control(room.code, room.hostToken, 'start');
    await everyoneVotes(room.code, tokens);
    await control(room.code, room.hostToken, 'close', 'reveal');
  });
  expect(change).toMatchObject({ created: 0, joined: 0, revealed: 0, finale: 0, evenings: 0 });
});

test('only the administrator sees the statistics, and they hold no personal data', async ({ playwright, baseURL }) => {
  expect((await guests.get(endpoint)).status()).toBeGreaterThanOrEqual(401);
  const name = unique('ns');
  const quizmaster = await approvedQuizmaster(playwright, baseURL, admin, name);
  const own = await playwright.request.newContext({ baseURL, storageState: quizmaster });
  try {
    expect((await own.get(endpoint)).status()).toBe(403);
  } finally {
    await own.dispose();
    await removeAccount(admin, name);
  }
  const text = JSON.stringify(await summary());
  expect(text).not.toMatch(/Speler\d|Northstar|hostToken|@/);
});

test('the administrator sees the metrics in the overview', async ({ page }) => {
  await page.context().addCookies((await admin.storageState()).cookies);
  await page.goto('/?host=admin&tab=overview');
  const card = page.locator('section[aria-labelledby="north-star-title"]');
  await expect(card.getByRole('heading', { name: 'North Star: echte quizavonden' })).toBeVisible();
  const data = await summary();
  await expect(card.locator('[data-metric=evenings] dd').first()).toHaveText(String(data.funnel.evenings));
  await expect(card.locator('[data-metric=created] dd')).toHaveText(String(data.funnel.created));
  await expect(card.locator('[data-metric=finale] dd')).toHaveText(String(data.funnel.finale));
  await expect(card.locator('[data-metric=funnel-evenings] dd')).toHaveText(String(data.funnel.evenings));
  await expect(card.locator('[data-metric=rehearsals] dd')).toHaveText(String(data.funnel.rehearsals));
  await expect(card.locator('[data-metric=requests-created] dd')).toHaveText(String(data.requests.created));
  await expect(card.locator('[data-metric=requests-approved] dd')).toHaveText(String(data.requests.approved));
  await expect(card.locator('[data-metric=requests-median] dd')).toContainText(/\d|–/);
  await expect(card.locator('[data-metric=feedback-total] dd')).toHaveText(String(data.feedback.total));
  await expect(card.getByRole('heading', { name: /Toegangsaanvragen/ })).toBeVisible();
  await expect(card.locator('[data-metric=median] .admin-kpi-note')).toContainText(`${data.players.evenings} avonden`);
  await expect(card.getByText(/minstens 3 spelers, minstens 5 onthulde/)).toBeVisible();
});
