import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { HostAccount, RoomAccess, SavedQuiz } from '../client/src/api';
import type { SiteAuditEntry, SiteFieldView, SiteSettingsView } from '../client/src/AdminSettings';
import { approveAndSetPassword, confirmSignup } from './support/account-signup';
import { answerConfirm } from './support/confirm';

// The adjustable site settings: what a field defaults to, which values the server accepts, that a stale save conflicts, that a change is
// really applied (and audited), and that a lowered limit or a switched-off option only restricts what is new. Every spec of a shard shares one
// server and one settings row, so each test puts every override back.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const settingsUrl = '/api/host/admin/settings';
const auditUrl = `${settingsUrl}/audit`;
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });

test.describe.configure({ mode: 'serial' });

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
let admin: APIRequestContext;
let guest: APIRequestContext;
const cleanup: (() => Promise<unknown>)[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  guest = await playwright.request.newContext({ baseURL });
});

test.afterAll(async () => {
  await admin.dispose();
  await guest.dispose();
});

test.afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!().catch(() => undefined);
  await restore();
});

const read = async () => {
  const response = await admin.get(settingsUrl);
  expect(response.status(), await response.text()).toBe(200);
  return await response.json() as SiteSettingsView;
};
const find = (view: SiteSettingsView, name: string): SiteFieldView => view.fields.find(field => field.key === name)!;
const audit = async () => await (await admin.get(auditUrl)).json() as SiteAuditEntry[];

async function put(section: string, values: Record<string, unknown>, version?: string, headers: Record<string, string> = csrf) {
  const match = version ?? (await read()).version;
  return admin.put(`${settingsUrl}/${section}`, { headers: { ...headers, 'If-Match': match }, data: { values } });
}

// Saves the values the way the console does: one request per section.
async function apply(values: Record<string, unknown>) {
  const view = await read();
  const bySection = new Map<string, Record<string, unknown>>();
  for (const [name, value] of Object.entries(values)) {
    const section = find(view, name).section;
    bySection.set(section, { ...bySection.get(section), [name]: value });
  }
  for (const [section, part] of bySection) {
    const response = await put(section, part);
    expect(response.status(), await response.text()).toBe(200);
  }
}

async function restore() {
  const view = await read();
  for (const section of new Set(view.fields.filter(field => field.overridden).map(field => field.section))) {
    const values = Object.fromEntries(view.fields.filter(field => field.section === section && field.overridden).map(field => [field.key, null]));
    expect((await put(section, values)).status()).toBe(200);
  }
}

const question = (text: string, extra: object = {}) => ({
  text, mode: 'majority', seconds: 60, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [], ...extra,
});
const gameQuestion = (miniGame: string) => question(`Spel ${miniGame}`, { mode: 'minigame', miniGame, miniGameDifficulty: 'easy', seconds: 120 });
const quizOf = (title: string, rounds: number, extra: object = {}) => ({
  title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, ...extra,
  rounds: Array.from({ length: rounds }, (_, index) => ({ name: `Ronde ${index + 1}`, description: '', multiplier: 1, questions: [question(`Vraag ${index + 1}`)] })),
});
const gamesQuiz = (title: string, games: string[], extra: object = {}) => ({
  ...quizOf(title, 1, extra), rounds: [{ name: 'Spelletjes', description: '', multiplier: 1, questions: games.map(gameQuestion) }],
});

const saveQuiz = (quiz: object) => admin.post('/api/host/quizzes', { headers: csrf, data: quiz });

async function create(quiz: object) {
  const response = await saveQuiz(quiz);
  expect(response.status(), await response.text()).toBe(200);
  const saved = await response.json() as SavedQuiz;
  cleanup.push(() => admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf }));
  return saved;
}

async function openRoom(quiz: object = quizOf(`Instellingenavond ${Date.now()}`, 1)) {
  const saved = await create(quiz);
  const response = await admin.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(response.status(), await response.text()).toBe(200);
  const access = await response.json() as RoomAccess;
  cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
  return { saved, access, url: `/api/rooms/${access.code}` };
}

const join = (url: string, name: string) => guest.post(`${url}/join`, { headers: csrf, data: { name } });
const control = async (room: { url: string; access: RoomAccess }, ...actions: string[]) => {
  for (const action of actions)
    expect((await admin.post(`${room.url}/control`, { headers: roomHeaders(room.access.hostToken), data: { action } })).status(), action).toBe(204);
};

async function refusal(response: Awaited<ReturnType<APIRequestContext['get']>>) {
  const body = await response.json() as { title: string; code?: string };
  return { status: response.status(), code: body.code, title: body.title };
}

async function open(page: Page, route = '/?host=admin&tab=settings', language: 'nl' | 'en' | 'es' = 'nl') {
  await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  await page.context().addCookies(adminSession.cookies);
  await page.goto(route);
}

const allOn = {
  miniGamesOff: [], answerStylesOff: [], revealStylesOff: [], reactions: true, cast: true, contactForm: true, pilotFeedback: true,
  pauseRooms: false, pauseJoining: false, pauseMiniGames: false, notice: null, maintenance: null,
};

test('starts with exactly the values that were hard-coded before, and publishes only switches', async ({ request }) => {
  const view = await read();
  expect(view.fields.filter(field => field.overridden)).toEqual([]);
  const defaults: Record<string, unknown> = {
    maxOpenRequests: 50, accessPerEmailDay: 3, accessResendsDay: 6,
    confirmationDays: 7, setupDays: 7, maxPlayers: 50, retentionLiveDays: 7, retentionFinishedDays: 90,
    scoreboardDefaultHours: 12, scoreboardMaxHours: 72, quizMaxRounds: 12, quizMaxQuestions: 60, quizMaxTeams: 6, quizMaxMemoryPhotos: 6,
    miniGamesOff: [], answerStylesOff: [], revealStylesOff: [], reactions: true, cast: true, contactForm: true, pilotFeedback: true,
    pauseRooms: false, pauseJoining: false, pauseMiniGames: false, pauseContact: false,
    assistantDailyRequests: 30, assistantReasoning: 'medium', chatMaxText: 1000, chatMaxMessages: 200, chatBurst: 10, mailHourly: 6,
    'rate.join': 90, 'rate.create': 12, 'rate.hostauth': 12, 'rate.hostredeem': 12, 'rate.hostmanage': 12, 'rate.hostrequest': 4,
    'rate.inviteemail': 6, 'rate.feedback': 6, 'rate.assistant': 12, 'rate.contact': 20, 'rate.screenpair': 12, 'rate.vote': 240,
    'rate.supportchat': 240, 'rate.pilotfeedback': 20, 'rate.readiness': 12,
  };
  for (const [name, value] of Object.entries(defaults)) expect(find(view, name), name).toMatchObject({ value, default: value, overridden: false });
  // The per-network access limits are switched off in Development (and so in this suite) unless an app setting says otherwise.
  for (const name of ['accessPerIpHour', 'accessTokenAttemptsHour']) expect(find(view, name), name).toMatchObject({ overridden: false });
  expect(view.fields.map(field => field.section)).toEqual(expect.arrayContaining(['access', 'game', 'features', 'assistant', 'chat', 'limits']));

  // Mini-games and styles: everything is on, and a quiz keeps the limits it always had.
  expect(find(view, 'miniGamesOff').options).toHaveLength(12);
  expect((await saveQuiz(quizOf('Twaalf rondes', 12))).status()).toBe(200);
  expect((await saveQuiz(quizOf('Dertien rondes', 13))).status()).toBe(400);
  const stored = await (await admin.get('/api/host/quizzes')).json() as SavedQuiz[];
  for (const saved of stored.filter(item => item.quiz.title === 'Twaalf rondes')) await admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });

  const response = await request.get('/api/site');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toMatch(/public, max-age=\d+/);
  expect(await response.json()).toEqual(allOn);
});

test('refuses values outside the bounds and changes nothing', async () => {
  const before = await read();
  const refused: [string, Record<string, unknown>][] = [
    ['game', { maxPlayers: 1 }], ['game', { maxPlayers: 101 }], ['game', { maxPlayers: 2.5 }], ['game', { maxPlayers: '50' }], ['game', { maxPlayers: true }],
    ['game', { retentionFinishedDays: 6 }], ['game', { retentionLiveDays: 31 }], ['game', { quizMaxRounds: 13 }], ['game', { quizMaxRounds: 0 }],
    ['game', { quizMaxQuestions: 61 }], ['game', { quizMaxTeams: 1 }], ['game', { quizMaxMemoryPhotos: -1 }],
    ['game', { miniGamesOff: ['nope'] }], ['game', { miniGamesOff: 'clock' }], ['game', { answerStylesOff: ['classic'] }],
    ['game', { revealStylesOff: ['bars'] }], ['game', { scoreboardDefaultHours: 100 }], ['game', { scoreboardMaxHours: 6 }],
    ['game', { scoreboardDefaultHours: 10, scoreboardMaxHours: 5 }], ['game', { nonsense: 1 }], ['game', { reactions: false }],
    ['features', { reactions: 'yes' }], ['features', { pauseRooms: 1 }], ['features', { pauseJoining: null, pauseRooms: 'on' }],
    ['limits', { 'rate.hostmanage': 5 }], ['limits', { 'rate.hostauth': 2 }], ['limits', { 'rate.join': 0 }], ['limits', { 'rate.join': 10_001 }],
    ['chat', { chatMaxText: 49 }], ['chat', { chatMaxText: 2001 }], ['chat', { chatMaxMessages: 241 }], ['chat', { chatBurst: 1 }], ['chat', { mailHourly: 0 }],
    ['assistant', { assistantReasoning: 'extreme' }], ['assistant', { assistantDailyTokens: 999 }], ['assistant', { assistantDailyRequests: 0 }],
    ['access', { maxOpenRequests: 0 }], ['access', { maxOpenRequests: 1001 }], ['access', { confirmationDays: 31 }], ['access', { setupDays: 0 }],
    // One bad value refuses the whole section, so a good value next to it is not saved either.
    ['game', { maxPlayers: 5, quizMaxRounds: 99 }],
  ];
  for (const [section, values] of refused) {
    const response = await put(section, values, before.version);
    expect(await refusal(response), JSON.stringify(values)).toMatchObject({ status: 400, code: 'setting-invalid' });
  }
  expect((await put('nope', { maxPlayers: 5 }, before.version)).status()).toBe(404);
  expect(await refusal(await admin.put(`${settingsUrl}/game`, { headers: csrf, data: { values: { maxPlayers: 5 } } }))).toMatchObject({ status: 400, code: 'setting-version' });
  expect(await refusal(await put('game', { maxPlayers: 5 }, '*'))).toMatchObject({ status: 400, code: 'setting-version' });
  expect(await refusal(await put('game', {}, before.version))).toMatchObject({ status: 400, code: 'setting-invalid' });
  expect(await read()).toEqual(before);

  // The bounds themselves are fine.
  await apply({
    maxPlayers: 2, quizMaxRounds: 1, quizMaxMemoryPhotos: 0, retentionFinishedDays: 365, chatMaxText: 2000, chatBurst: 2,
    'rate.vote': 1, 'rate.hostauth': 3, scoreboardDefaultHours: 1, scoreboardMaxHours: 168,
  });
  const view = await read();
  for (const [name, value] of Object.entries({ maxPlayers: 2, quizMaxRounds: 1, quizMaxMemoryPhotos: 0, retentionFinishedDays: 365,
    chatMaxText: 2000, chatBurst: 2, 'rate.vote': 1, 'rate.hostauth': 3, scoreboardDefaultHours: 1, scoreboardMaxHours: 168 }))
    expect(find(view, name), name).toMatchObject({ value, overridden: true });
});

test('a save with an old version conflicts, and only one of two writers wins', async () => {
  const stale = (await read()).version;
  await apply({ maxPlayers: 10 });
  expect(await refusal(await put('game', { maxPlayers: 20 }, stale))).toMatchObject({ status: 409, code: 'setting-conflict' });
  expect(find(await read(), 'maxPlayers').value).toBe(10);

  const version = (await read()).version;
  const results = await Promise.all([put('game', { maxPlayers: 11 }, version), put('game', { maxPlayers: 12 }, version)]);
  expect(results.map(result => result.status()).sort()).toEqual([200, 409]);
  expect([11, 12]).toContain(find(await read(), 'maxPlayers').value);
});

test('a reset returns the default, and saving the default is no change', async () => {
  await apply({ maxPlayers: 10 });
  expect(find(await read(), 'maxPlayers')).toMatchObject({ value: 10, default: 50, overridden: true });
  await apply({ maxPlayers: null });
  expect(find(await read(), 'maxPlayers')).toMatchObject({ value: 50, default: 50, overridden: false });

  const version = (await read()).version;
  const trail = (await audit()).length;
  const response = await put('game', { maxPlayers: 50 }, version);
  expect(response.status()).toBe(200);
  expect((await response.json() as SiteSettingsView).version).toBe(version);
  expect((await audit()).length).toBe(trail);
  expect(find(await read(), 'maxPlayers').overridden).toBe(false);
});

test('every change is audited with who, what, old and new value, and nothing personal', async () => {
  const before = (await audit()).length;
  const [first, second] = [...find(await read(), 'miniGamesOff').options!.slice(0, 2)].sort();
  await apply({ maxPlayers: 10 });
  await apply({ pauseRooms: true });
  await apply({ miniGamesOff: [second, first] });
  await apply({ maxPlayers: null });

  const trail = await audit();
  expect(trail.length - before).toBe(4);
  expect(trail.slice(0, 4).map(entry => [entry.kind, entry.section, entry.field, entry.old, entry.new])).toEqual([
    ['setting', 'game', 'maxPlayers', '10', '50'],
    ['setting', 'game', 'miniGamesOff', '-', `${first}, ${second}`],
    ['setting', 'features', 'pauseRooms', 'uit', 'aan'],
    ['setting', 'game', 'maxPlayers', '50', '10'],
  ]);
  for (const entry of trail.slice(0, 4)) {
    expect(entry.actor.length).toBeGreaterThan(0);
    expect(Math.abs(Date.now() - new Date(entry.occurredUtc).getTime())).toBeLessThan(120_000);
  }
  expect(JSON.stringify(trail)).not.toContain(key);
  expect(Object.keys(trail[0]).sort()).toEqual(['actor', 'field', 'kind', 'new', 'occurredUtc', 'old', 'section']);
});

test('only the administrator can read or change the settings', async ({ playwright, baseURL }) => {
  const before = await read();
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await anonymous.get(settingsUrl)).status()).toBe(403);
    expect((await anonymous.get(auditUrl)).status()).toBe(403);
    expect((await anonymous.put(`${settingsUrl}/game`, { headers: { ...csrf, 'If-Match': before.version }, data: { values: { maxPlayers: 5 } } })).status()).toBe(403);
  } finally { await anonymous.dispose(); }

  // Even the administrator's own session needs the same-origin header for a change.
  expect((await put('game', { maxPlayers: 5 }, before.version, {})).status()).toBe(403);

  const name = `settings-${Math.random().toString(36).slice(2, 8)}`;
  const quizmaster = await playwright.request.newContext({ baseURL });
  try {
    const password = 'a sufficiently long test password';
    await confirmSignup(quizmaster, await quizmaster.post('/api/host/account/request', { headers: csrf, data: {
      name, displayName: 'Settings tester', email: `${name}@example.test`, message: 'Ik test de instellingen van de site.' } }));
    await approveAndSetPassword(admin, quizmaster, name, password);
    expect((await quizmaster.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
    expect((await quizmaster.get(settingsUrl)).status()).toBe(403);
    expect((await quizmaster.get(auditUrl)).status()).toBe(403);
    expect((await quizmaster.put(`${settingsUrl}/game`, { headers: { ...csrf, 'If-Match': before.version }, data: { values: { maxPlayers: 5 } } })).status()).toBe(403);
  } finally {
    const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
    if (accounts.find(account => account.name === name)?.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
    await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
    await quizmaster.dispose();
  }
  expect(await read()).toEqual(before);
});

test('the public read follows the switches and carries nothing else', async ({ request }) => {
  const [game] = find(await read(), 'miniGamesOff').options!;
  await apply({
    pauseRooms: true, pauseJoining: true, pauseMiniGames: true, reactions: false, cast: false, pilotFeedback: false,
    miniGamesOff: [game], answerStylesOff: ['gameshow'], revealStylesOff: ['podium'],
  });
  expect(await (await request.get('/api/site')).json()).toEqual({
    miniGamesOff: [game], answerStylesOff: ['gameshow'], revealStylesOff: ['podium'], reactions: false, cast: false, contactForm: true,
    pilotFeedback: false, pauseRooms: true, pauseJoining: true, pauseMiniGames: true, notice: null, maintenance: null,
  });
  await restore();
  await apply({ pauseContact: true });
  expect(await (await request.get('/api/site')).json()).toEqual({ ...allOn, contactForm: false });
});

test('the maximum number of players is applied to the next player and never removes one', async () => {
  const room = await openRoom();
  await apply({ maxPlayers: 2 });
  expect((await join(room.url, 'Ada')).status()).toBe(200);
  expect((await join(room.url, 'Bo')).status()).toBe(200);
  expect(await refusal(await join(room.url, 'Cy'))).toMatchObject({ status: 409, title: 'Deze kamer is vol.' });
  await apply({ maxPlayers: 3 });
  expect((await join(room.url, 'Cy')).status()).toBe(200);
  await apply({ maxPlayers: 2 });
  const view = await (await admin.get(room.url, { headers: roomHeaders(room.access.hostToken) })).json() as { players: unknown[] };
  expect(view.players).toHaveLength(3);
});

test('a lowered quiz limit applies to new saves, and a quiz that is already longer stays valid', async () => {
  const existing = await create(quizOf('Twee rondes', 2));
  await apply({ quizMaxRounds: 1 });
  expect((await saveQuiz(quizOf('Nog twee rondes', 2))).status()).toBe(400);
  await create(quizOf('Een ronde', 1));

  const renamed = await admin.put(`/api/host/quizzes/${existing.id}`, { headers: { ...csrf, 'If-Match': existing.version }, data: quizOf('Twee rondes, hernoemd', 2) });
  expect(renamed.status(), await renamed.text()).toBe(200);
  const saved = await renamed.json() as SavedQuiz;
  const longer = await admin.put(`/api/host/quizzes/${existing.id}`, { headers: { ...csrf, 'If-Match': saved.version }, data: quizOf('Drie rondes', 3) });
  expect(longer.status()).toBe(400);
  const play = await admin.post(`/api/host/quizzes/${existing.id}/play`, { headers: csrf });
  expect(play.status()).toBe(200);
  const access = await play.json() as RoomAccess;
  cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
});

test('a switched-off mini-game or style cannot be chosen again, while quizzes that use it keep working', async () => {
  const existing = await create(gamesQuiz('Met een klok', ['clock'], { answerStyle: 'gameshow', revealStyle: 'podium' }));
  await apply({ miniGamesOff: ['clock'], answerStylesOff: ['gameshow'], revealStylesOff: ['podium'] });

  const code = async (quiz: object) => { const response = await saveQuiz(quiz); return [response.status(), (await response.json() as { code?: string }).code]; };
  expect(await code(quizOf('Nieuwe letters', 1, { answerStyle: 'gameshow' }))).toEqual([400, 'style-off']);
  expect(await code(quizOf('Nieuw podium', 1, { revealStyle: 'podium' }))).toEqual([400, 'style-off']);
  expect(await code(gamesQuiz('Nieuwe klok', ['clock']))).toEqual([400, 'minigame-off']);
  await create(quizOf('Verrassing', 1, { answerStyle: 'surprise', revealStyle: 'surprise' }));
  await create(gamesQuiz('Ander spel', ['maze'], { answerStyle: 'bubbles', revealStyle: 'flip' }));

  const update = await admin.put(`/api/host/quizzes/${existing.id}`, { headers: { ...csrf, 'If-Match': existing.version }, data: gamesQuiz('Met een klok, hernoemd', ['clock'], { answerStyle: 'gameshow', revealStyle: 'podium' }) });
  expect(update.status(), await update.text()).toBe(200);
  const play = await admin.post(`/api/host/quizzes/${existing.id}/play`, { headers: csrf });
  expect(play.status()).toBe(200);
  const access = await play.json() as RoomAccess;
  cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
});

test('"new rooms paused" refuses a new room with a code, while a running evening carries on', async () => {
  const room = await openRoom();
  expect((await join(room.url, 'Ada')).status()).toBe(200);
  await apply({ pauseRooms: true });
  expect(await refusal(await admin.post(`/api/host/quizzes/${room.saved.id}/play`, { headers: csrf })))
    .toMatchObject({ status: 503, code: 'paused-rooms', title: expect.stringContaining('Nieuwe kamers worden tijdelijk niet aangemaakt') });
  expect(await refusal(await admin.post('/api/rooms', { headers: { Authorization: `Bearer ${key}` }, data: { question: 'Welke?', seconds: 60 } })))
    .toMatchObject({ status: 503, code: 'paused-rooms' });

  expect((await join(room.url, 'Bo')).status()).toBe(200);
  await control(room, 'start', 'open');
  expect((await admin.get(room.url, { headers: roomHeaders(room.access.hostToken) })).status()).toBe(200);

  await apply({ pauseRooms: false });
  const again = await admin.post(`/api/host/quizzes/${room.saved.id}/play`, { headers: csrf });
  expect(again.status()).toBe(200);
  const access = await again.json() as RoomAccess;
  cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
});

test('"joining paused" refuses new players, while the players who are in keep playing', async () => {
  const room = await openRoom();
  const ada = await (await join(room.url, 'Ada')).json() as { token: string };
  expect((await join(room.url, 'Bo')).status()).toBe(200);
  await apply({ pauseJoining: true });
  expect(await refusal(await join(room.url, 'Cy'))).toMatchObject({ status: 503, code: 'paused-joining' });
  await control(room, 'start', 'open');
  expect((await guest.get(room.url, { headers: roomHeaders(ada.token) })).status()).toBe(200);
  await apply({ pauseJoining: false });
  expect((await join(room.url, 'Cy')).status()).toBe(200);
});

test('"mini-games paused" refuses a mini-game move with a code', async () => {
  const room = await openRoom(gamesQuiz('Pauze voor spelletjes', ['price']));
  const { token } = await (await join(room.url, 'Ada')).json() as { token: string };
  expect((await join(room.url, 'Bo')).status()).toBe(200);
  const move = () => guest.post(`${room.url}/minigame`, { headers: roomHeaders(token), data: { questionNumber: 1, step: 1, action: 'estimate', choice: 10 } });
  await control(room, 'start', 'open');
  await apply({ pauseMiniGames: true });
  expect(await refusal(await move())).toMatchObject({ status: 503, code: 'paused-minigames' });
  await apply({ pauseMiniGames: false });
  expect((await move()).status()).not.toBe(503);
});

test('the contact form can be paused or switched off, and says why', async () => {
  const payload = { email: 'someone@localhost', language: 'nl', source: 'website', accountInterest: false, marketing: true, leaveEmpty: '' };
  const post = () => guest.post('/api/contacts', { headers: csrf, data: payload });
  expect((await post()).status()).toBe(400);
  for (const change of [{ pauseContact: true }, { pauseContact: false, contactForm: false }]) {
    await apply(change);
    expect(await refusal(await post()), JSON.stringify(change)).toMatchObject({ status: 503, code: 'paused-contact' });
  }
  await restore();
  expect((await post()).status()).toBe(400);
});

test('feedback after the evening can be switched off', async () => {
  const room = await openRoom();
  const send = () => admin.post(`${room.url}/pilot-feedback`, { headers: roomHeaders(room.access.hostToken), data: {} });
  expect((await send()).status()).not.toBe(503);
  await apply({ pilotFeedback: false });
  expect(await refusal(await send())).toMatchObject({ status: 503, code: 'feature-off' });
});

test('audience reactions follow the switch', async () => {
  const room = await openRoom(quizOf('Met reacties', 1, { reactions: true }));
  const view = async () => (await (await admin.get(room.url, { headers: roomHeaders(room.access.hostToken) })).json() as { reactions: boolean }).reactions;
  expect(await view()).toBe(true);
  await apply({ reactions: false });
  expect(await view()).toBe(false);
  await restore();
  expect(await view()).toBe(true);
});

test('the daily limits of Assistmate are the ones the administrator sets', async () => {
  const usage = async () => await (await admin.get('/api/host/assistant/usage')).json() as { limit: number; tokenLimit: number };
  const before = await usage();
  expect(before).toMatchObject({ limit: 30, tokenLimit: 20_000 });
  await apply({ assistantDailyRequests: 7, assistantDailyTokens: 12_345 });
  expect(await usage()).toMatchObject({ limit: 7, tokenLimit: 12_345 });
  await restore();
  expect(await usage()).toMatchObject(before);
});

test('a rate limit follows the setting at once, and its reset restores it', async ({ request }) => {
  const statuses = async (count: number) => {
    const found: number[] = [];
    for (let index = 0; index < count; index += 1) found.push((await request.get('/health/ready')).status());
    return found;
  };
  await apply({ 'rate.readiness': 2 });
  expect((await statuses(5)).filter(status => status === 429).length).toBeGreaterThanOrEqual(1);
  await restore();
  expect((await statuses(5)).filter(status => status === 429)).toEqual([]);

  const room = await openRoom();
  await apply({ 'rate.join': 2 });
  expect([await join(room.url, 'Ada'), await join(room.url, 'Bo'), await join(room.url, 'Cy')].map(response => response.status())).toEqual([200, 200, 429]);
  await restore();
  expect((await join(room.url, 'Cy')).status()).toBe(200);
});

test.describe('in the admin console', () => {
  test('shows every setting with its default, bounds and a reset, and saves one section at a time', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { name: 'Instellingen', exact: true })).toBeVisible();
    await expect(page.locator('li.sitecfg-field').first()).toBeVisible();
    for (const section of ['access', 'game', 'features', 'assistant', 'chat', 'limits']) {
      await expect(page.locator(`section[data-section=${section}]`)).toBeVisible();
      await expect(page.locator(`button[data-save=${section}]`)).toBeDisabled();
    }
    await expect(page.locator('li.sitecfg-field[data-overridden]')).toHaveCount(0);
    await expect(page.getByTestId('sitecfg-paused')).toHaveCount(0);

    const players = page.locator('li.sitecfg-field[data-field=maxPlayers]');
    const input = players.locator('#sitecfg-maxPlayers');
    await expect(players.locator('[data-part=current]')).toHaveText('Nu: 50');
    await expect(players.locator('[data-part=default]')).toHaveText('Standaard: 50');
    await expect(players.locator('.sitecfg-meta')).toContainText('Toegestaan: 2–100');
    const save = page.locator('button[data-save=game]');
    const reset = players.getByRole('button', { name: 'Standaardwaarde terugzetten: Spelers per kamer (maximum)' });
    await expect(reset).toBeDisabled();

    await input.fill('1');
    await expect(players.getByRole('alert')).toHaveText('Kies een geheel getal van 2 tot 100.');
    await expect(save).toBeDisabled();
    await input.fill('3');
    await expect(players.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('section[data-section=game]').getByText('1 niet opgeslagen')).toBeVisible();
    await expect(page.locator('button[data-save=limits]')).toBeDisabled();
    await save.click();
    await expect(page.getByText('Opgeslagen: Spel.')).toBeVisible();
    await expect(players.locator('[data-part=current]')).toHaveText('Nu: 3');
    expect(find(await read(), 'maxPlayers')).toMatchObject({ value: 3, overridden: true });

    await reset.click();
    await expect(input).toHaveValue('50');
    await save.click();
    await expect(players.locator('[data-part=current]')).toHaveText('Nu: 50');
    await expect.poll(async () => find(await read(), 'maxPlayers').overridden).toBe(false);
  });

  test('shows an active kill switch at the top until it is switched off again', async ({ page }) => {
    await open(page);
    const banner = page.getByTestId('sitecfg-paused');
    await page.locator('li.sitecfg-field[data-field=pauseRooms] #sitecfg-pauseRooms').check();
    await page.locator('button[data-save=features]').click();
    await expect(banner).toContainText('Nieuwe kamers pauzeren');
    await expect.poll(async () => find(await read(), 'pauseRooms').value).toBe(true);
    await page.locator('li.sitecfg-field[data-field=pauseRooms] #sitecfg-pauseRooms').uncheck();
    await page.locator('button[data-save=features]').click();
    await expect(banner).toHaveCount(0);
    await expect.poll(async () => find(await read(), 'pauseRooms').value).toBe(false);
  });

  test('says when the settings changed in the meantime and loads the latest on request', async ({ page }) => {
    await open(page);
    const input = page.locator('#sitecfg-maxPlayers');
    await expect(input).toHaveValue('50');
    await apply({ maxPlayers: 10 });
    await input.fill('20');
    await page.locator('button[data-save=game]').click();
    await expect(page.getByRole('alert').filter({ hasText: 'De instellingen zijn intussen gewijzigd' })).toBeVisible();
    expect(find(await read(), 'maxPlayers').value).toBe(10);
    await page.getByRole('button', { name: 'Nieuwste instellingen laden' }).click();
    await answerConfirm(page, true);
    await expect(input).toHaveValue('10');
    await expect(page.getByRole('alert').filter({ hasText: 'De instellingen zijn intussen gewijzigd' })).toHaveCount(0);
  });

  test('lists the changes in the Activiteit tab, newest first', async ({ page }) => {
    await apply({ maxPlayers: 10 });
    await apply({ pauseJoining: true });
    await open(page);
    await page.getByRole('tab', { name: 'Activiteit' }).click();
    await expect(page.getByRole('heading', { name: 'Wijzigingen in instellingen' })).toBeVisible();
    const rows = page.locator('li.sitecfg-log-row');
    await expect(rows.first().locator('[data-part=field]')).toHaveText('Meedoen pauzeren');
    await expect(rows.first().locator('[data-part=change]')).toHaveText('uit → aan');
    await expect(rows.nth(1).locator('[data-part=field]')).toHaveText('Spelers per kamer (maximum)');
    await expect(rows.nth(1).locator('[data-part=change]')).toHaveText('50 → 10');
    await expect(rows.first().locator('[data-part=actor]')).toContainText('Beheerder');
  });

  for (const [language, heading, tab, save, label] of [
    ['en', 'Settings', 'Settings', 'Save Game', 'Players per room (maximum)'],
    ['es', 'Ajustes', 'Ajustes', 'Guardar Juego', 'Participantes por sala (máximo)'],
  ] as const) {
    test(`speaks ${language}`, async ({ page }) => {
      await open(page, '/?host=admin&tab=settings', language);
      await expect(page.getByRole('tab', { name: tab })).toBeVisible();
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect(page.locator('button[data-save=game]')).toHaveText(save);
      await expect(page.locator('li.sitecfg-field[data-field=maxPlayers] .sitecfg-label')).toHaveText(label);
    });
  }
});

test.describe('for quizmasters and players', () => {
  test('the quiz builder no longer offers a switched-off mini-game, answer display or reveal', async ({ page }) => {
    await apply({ miniGamesOff: ['clock'], answerStylesOff: ['gameshow'], revealStylesOff: ['podium'] });
    await open(page, '/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
    await page.getByText('Minigame toevoegen · 11', { exact: true }).click();
    const library = page.getByRole('combobox', { name: 'Spel uit de bibliotheek', exact: true });
    await expect(library.locator('option[value=maze]')).toHaveCount(1);
    await expect(library.locator('option[value=clock]')).toHaveCount(0);
    const answers = page.getByLabel('Antwoordweergave').first();
    const reveals = page.getByLabel('Onthulanimatie').first();
    await expect(answers.locator('option[value=bubbles]')).toHaveCount(1);
    await expect(answers.locator('option[value=gameshow]')).toHaveCount(0);
    await expect(reveals.locator('option[value=flip]')).toHaveCount(1);
    await expect(reveals.locator('option[value=podium]')).toHaveCount(0);
  });

  for (const [language, message] of [
    ['nl', 'Meedoen aan een nieuwe kamer is tijdelijk gepauzeerd.'],
    ['en', 'Joining a room is paused for a moment.'],
    ['es', 'Unirse a una sala está en pausa un momento.'],
  ] as const) {
    test(`a paused room tells a new player so in ${language}`, async ({ page }) => {
      const room = await openRoom();
      await apply({ pauseJoining: true });
      await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
      await page.goto(`/?room=${room.access.code}`);
      await page.getByLabel(language === 'nl' ? 'Je naam' : language === 'en' ? 'Your name' : 'Tu nombre').fill('Anna');
      await page.getByRole('button', { name: language === 'nl' ? 'Meedoen' : language === 'en' ? 'Join' : 'Entrar' }).click();
      await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
    });
  }

  test('the website says the contact form is unavailable instead of offering it', async ({ page }) => {
    await apply({ pauseContact: true });
    await page.goto('/');
    const news = page.locator('#nieuws');
    await expect(news.getByText('Het contactformulier is tijdelijk niet beschikbaar. Probeer het later opnieuw.')).toBeVisible();
    await expect(news.getByLabel('E-mailadres', { exact: true })).toHaveCount(0);
  });
});
