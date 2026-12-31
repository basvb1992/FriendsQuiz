import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { HostAccount, RoomAccess, SavedQuiz } from '../client/src/api';
import type { NoticeView } from '../client/src/AdminNotice';
import type { SiteAuditEntry } from '../client/src/AdminSettings';
import type { PublicSite } from '../client/src/siteSettings';
import { approveAndSetPassword, confirmSignup } from './support/account-signup';
import { overflowOf, removeAccount, unique } from './builder-helpers';

// The announcement and the maintenance mode: what the administrator may publish, who sees it where, and what maintenance refuses
// (new rooms and new access requests, never a running evening or the administrator's own sign-in). Every spec of a shard shares one
// server and one notice row, so each test ends with the one stop button.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const noticeUrl = '/api/host/admin/notice';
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
  await stop();
});

test.afterAll(async () => {
  await stop();
  await admin.dispose();
  await guest.dispose();
});

test.afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!().catch(() => undefined);
  await stop();
  await setSwitch('pauseRooms', null);
});

type Draft = { text: Record<string, string>; severity: string; audience: string; startsUtc: string | null; endsUtc: string | null };

const stop = async () => expect((await admin.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(200);
const state = async () => await (await admin.get(noticeUrl)).json() as NoticeView;
const site = async () => await (await guest.get('/api/site')).json() as PublicSite;
const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
const inHours = (hours: number) => inSeconds(hours * 3600);

const draftOf = (extra: Partial<Draft> = {}): Draft => ({
  text: { nl: 'Vanavond korte storing', en: 'A short disruption tonight', es: 'Una breve interrupción esta noche' },
  severity: 'info', audience: 'everyone', startsUtc: null, endsUtc: null, ...extra,
});

async function publishWith(data: unknown, version?: string, headers: Record<string, string> = csrf) {
  return admin.put(`${noticeUrl}/announcement`, { headers: { ...headers, 'If-Match': version ?? (await state()).version }, data });
}

async function publish(extra: Partial<Draft> = {}) {
  const response = await publishWith(draftOf(extra));
  expect(response.status(), await response.text()).toBe(200);
  return await response.json() as NoticeView;
}

async function maintenanceWith(untilUtc: string | null, version?: string) {
  return admin.put(`${noticeUrl}/maintenance`, { headers: { ...csrf, 'If-Match': version ?? (await state()).version }, data: { untilUtc } });
}

async function maintain(untilUtc: string | null = null) {
  const response = await maintenanceWith(untilUtc);
  expect(response.status(), await response.text()).toBe(200);
  return await response.json() as NoticeView;
}

// A kill switch of the site settings, to show that it and maintenance mode share one gate.
async function setSwitch(name: string, value: boolean | null) {
  const view = await (await admin.get('/api/host/admin/settings')).json() as { version: string; fields: { key: string; section: string; overridden: boolean }[] };
  const field = view.fields.find(item => item.key === name)!;
  if (value === null && !field.overridden) return;
  const response = await admin.put(`/api/host/admin/settings/${field.section}`, { headers: { ...csrf, 'If-Match': view.version }, data: { values: { [name]: value } } });
  expect(response.status(), await response.text()).toBe(200);
}

const question = (text: string) => ({ text, mode: 'majority', seconds: 60, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] });
const quizOf = (title: string) => ({
  title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
  rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions: [question('Vraag 1')] }],
});

async function create(title = `Berichtenavond ${Date.now()}`) {
  const response = await admin.post('/api/host/quizzes', { headers: csrf, data: quizOf(title) });
  expect(response.status(), await response.text()).toBe(200);
  const saved = await response.json() as SavedQuiz;
  cleanup.push(() => admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf }));
  return saved;
}

const play = (id: string) => admin.post(`/api/host/quizzes/${id}/play`, { headers: csrf });

async function openRoom() {
  const saved = await create();
  const response = await play(saved.id);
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
  const body = await response.json() as { title: string; code?: string; until?: string };
  return { status: response.status(), code: body.code, title: body.title, until: body.until };
}

const noticeAudit = async () => (await (await admin.get('/api/host/admin/settings/audit')).json() as SiteAuditEntry[]).filter(entry => entry.kind === 'notice');

type Room = Awaited<ReturnType<typeof openRoom>>;

async function visitor(browser: Browser, options: { language?: 'nl' | 'en' | 'es'; administrator?: boolean; room?: Room; viewport?: { width: number; height: number } } = {}): Promise<BrowserContext> {
  const { language = 'nl', administrator = false, room, viewport = { width: 1280, height: 800 } } = options;
  const context = await browser.newContext({ viewport, storageState: administrator ? adminSession : undefined });
  await context.addInitScript(({ language, code, host, screen }) => {
    localStorage.setItem('friendsquiz:language', language);
    if (code) { localStorage.setItem(`friendsquiz:host:${code}`, host); localStorage.setItem(`friendsquiz:display:${code}`, screen); }
  }, { language, code: room?.access.code ?? '', host: room?.access.hostToken ?? '', screen: room?.access.screenToken ?? '' });
  return context;
}

const banner = (page: Page, kind: 'announcement' | 'maintenance' = 'announcement') => page.locator(`.noticebar[data-notice=${kind}]`);

// Where the banner may appear it waits for the public read, so an absent banner is really absent and not merely late.
async function visit(page: Page, url: string) {
  const read = page.waitForResponse(response => new URL(response.url()).pathname === '/api/site', { timeout: 15_000 }).catch(() => null);
  await page.goto(url);
  await read;
  await page.waitForTimeout(400);
}

test('is off by default: nothing is published and nothing is refused', async () => {
  const view = await state();
  expect(view).toMatchObject({ announcement: null, maintenance: null, maxText: 280 });
  expect(await site()).toMatchObject({ notice: null, maintenance: null });
  const room = await openRoom();
  expect((await join(room.url, 'Ada')).status()).toBe(200);
});

test('only the administrator reads or changes the notice', async ({ playwright, baseURL }) => {
  const before = await state();
  const draft = draftOf();
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await anonymous.get(noticeUrl)).status()).toBe(403);
    expect((await anonymous.post(`${noticeUrl}/announcement/preview`, { headers: csrf, data: draft })).status()).toBe(403);
    expect((await anonymous.put(`${noticeUrl}/announcement`, { headers: { ...csrf, 'If-Match': before.version }, data: draft })).status()).toBe(403);
    expect((await anonymous.put(`${noticeUrl}/maintenance`, { headers: { ...csrf, 'If-Match': before.version }, data: { untilUtc: null } })).status()).toBe(403);
    expect((await anonymous.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(403);
  } finally { await anonymous.dispose(); }

  // Even the administrator's own session needs the same-origin header for a change.
  expect((await publishWith(draft, before.version, {})).status()).toBe(403);
  expect((await admin.put(`${noticeUrl}/maintenance`, { headers: { 'If-Match': before.version }, data: { untilUtc: null } })).status()).toBe(403);
  expect((await admin.post(`${noticeUrl}/stop`)).status()).toBe(403);

  const name = unique('notice');
  const quizmaster = await playwright.request.newContext({ baseURL });
  try {
    const password = 'a sufficiently long test password';
    await confirmSignup(quizmaster, await quizmaster.post('/api/host/account/request', { headers: csrf, data: {
      name, displayName: 'Notice tester', email: `${name}@example.test`, message: 'Ik test de aankondigingen van de site.' } }));
    await approveAndSetPassword(admin, quizmaster, name, password);
    expect((await quizmaster.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
    expect((await quizmaster.get(noticeUrl)).status()).toBe(403);
    expect((await quizmaster.put(`${noticeUrl}/announcement`, { headers: { ...csrf, 'If-Match': before.version }, data: draft })).status()).toBe(403);
    expect((await quizmaster.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(403);
  } finally {
    await removeAccount(admin, name);
    await quizmaster.dispose();
  }
  expect(await state()).toEqual(before);
  expect(await site()).toMatchObject({ notice: null, maintenance: null });
});

test.describe('the announcement text', () => {
  const tooLong = 'x'.repeat(281);
  const refused: [string, Partial<Draft>][] = [
    ['HTML', { text: { nl: 'Let op <b>vet</b>' } }],
    ['a script tag', { text: { nl: '<script>alert(1)</script>' } }],
    ['a link with a scheme', { text: { nl: 'Kijk op https://example.org voor meer' } }],
    ['a bare domain', { text: { nl: 'Ga naar roundmates.nl voor meer' } }],
    ['an e-mail address', { text: { nl: 'Mail ons via ada@example.org' } }],
    ['a www address', { text: { nl: 'Zie www.example voor meer' } }],
    ['a javascript scheme', { text: { nl: 'javascript:alert(1)' } }],
    ['281 characters', { text: { nl: tooLong } }],
    ['a language without text in Dutch', { text: { en: 'Only English' } }],
    ['a blank Dutch text', { text: { nl: '   \n ' } }],
    ['an unknown language', { text: { nl: 'Hallo', fr: 'Bonjour' } }],
    ['a control character', { text: { nl: 'Hallo\u0007wereld' } }],
    ['a right-to-left override', { text: { nl: 'Hallo \u202eeldnaw' } }],
    ['an unknown severity', { severity: 'danger' }],
    ['an unknown audience', { audience: 'admins' }],
    ['an end in the past', { endsUtc: inSeconds(-60) }],
    ['an end before the start', { startsUtc: inHours(3), endsUtc: inHours(2) }],
    ['an end more than a year away', { endsUtc: inHours(24 * 400) }],
    ['a start more than a year away', { startsUtc: inHours(24 * 400) }],
  ];

  for (const [name, extra] of refused) {
    test(`refuses ${name}, in a preview and in a publication, and saves nothing`, async () => {
      const before = await state();
      const audits = (await noticeAudit()).length;
      const draft = { ...draftOf(), ...extra };
      const preview = await admin.post(`${noticeUrl}/announcement/preview`, { headers: csrf, data: draft });
      expect(await refusal(preview)).toMatchObject({ status: 400, code: 'notice-invalid' });
      const published = await publishWith(draft, before.version);
      expect(await refusal(published)).toMatchObject({ status: 400, code: 'notice-invalid' });
      expect(await state()).toEqual(before);
      expect((await noticeAudit()).length).toBe(audits);
    });
  }

  test('accepts 280 characters, tidies white space, and a preview publishes nothing', async () => {
    const before = await state();
    const audits = (await noticeAudit()).length;
    const preview = await admin.post(`${noticeUrl}/announcement/preview`, { headers: csrf, data: draftOf({
      text: { nl: '  Eerste regel\n\n   tweede   regel ', en: 'a'.repeat(280) }, endsUtc: inHours(2) }) });
    expect(preview.status(), await preview.text()).toBe(200);
    const shown = await preview.json() as { text: Record<string, string>; status: string; revision: string };
    expect(shown.text).toEqual({ nl: 'Eerste regel tweede regel', en: 'a'.repeat(280) });
    expect(shown).toMatchObject({ status: 'live', revision: expect.stringMatching(/^[0-9a-f]{6}$/) });
    expect(await state()).toEqual(before);
    expect(await site()).toMatchObject({ notice: null });
    expect((await noticeAudit()).length).toBe(audits);
  });
});

test('needs the current version of the notice to publish, start maintenance or stop', async () => {
  const first = await state();
  const missing = await admin.put(`${noticeUrl}/announcement`, { headers: csrf, data: draftOf() });
  expect(await refusal(missing)).toMatchObject({ status: 400, code: 'notice-version' });
  expect(await refusal(await publishWith(draftOf(), '*'))).toMatchObject({ status: 400, code: 'notice-version' });
  expect(await refusal(await admin.put(`${noticeUrl}/maintenance`, { headers: csrf, data: { untilUtc: null } }))).toMatchObject({ status: 400, code: 'notice-version' });
  expect(await state()).toEqual(first);

  const published = await publish();
  expect(published.version).not.toBe(first.version);
  expect(await refusal(await publishWith(draftOf({ audience: 'players' }), first.version))).toMatchObject({ status: 409, code: 'notice-conflict' });
  expect(await refusal(await maintenanceWith(null, first.version))).toMatchObject({ status: 409, code: 'notice-conflict' });
  expect((await state()).announcement).toMatchObject({ audience: 'everyone' });

  // The stop button needs no version: however recently something changed, it still works.
  expect((await admin.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(200);
  expect(await state()).toMatchObject({ announcement: null, maintenance: null });
});

test.describe('publishing', () => {
  test('shows exactly the public fields, and a new revision only when the shown words change', async () => {
    const first = await publish({ endsUtc: inHours(3) });
    expect(first.announcement).toMatchObject({ status: 'live', severity: 'info', audience: 'everyone' });
    const seen = await site();
    expect(Object.keys(seen.notice!).sort()).toEqual(['audience', 'endsUtc', 'revision', 'severity', 'text']);
    expect(seen.notice).toMatchObject({ text: draftOf().text, severity: 'info', audience: 'everyone', revision: first.announcement!.revision });
    expect(seen.maintenance).toBeNull();

    const sameWordsOtherEnd = await publish({ endsUtc: inHours(5) });
    expect(sameWordsOtherEnd.announcement!.revision).toBe(first.announcement!.revision);
    const otherWords = await publish({ text: { nl: 'Nieuwe tekst voor vanavond' } });
    expect(otherWords.announcement!.revision).not.toBe(first.announcement!.revision);
    const otherSeverity = await publish({ text: { nl: 'Nieuwe tekst voor vanavond' }, severity: 'warning' });
    expect(otherSeverity.announcement!.revision).not.toBe(otherWords.announcement!.revision);
  });

  test('keeps a scheduled announcement back until its start and shows an ended one to nobody', async () => {
    const view = await publish({ startsUtc: inHours(2), endsUtc: inHours(4) });
    expect(view.announcement).toMatchObject({ status: 'scheduled' });
    expect(await site()).toMatchObject({ notice: null });
  });

  test('stops showing an announcement by itself when its end passes', async () => {
    await publish({ endsUtc: inSeconds(4) });
    expect((await site()).notice).not.toBeNull();
    await expect.poll(async () => (await site()).notice, { timeout: 20_000 }).toBeNull();
    expect((await state()).announcement).toMatchObject({ status: 'ended' });
  });

  test('is withdrawn by the stop button, which also ends maintenance', async () => {
    await publish();
    await maintain(null);
    expect(await site()).toMatchObject({ notice: expect.anything(), maintenance: { untilUtc: null } });
    expect((await admin.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(200);
    expect(await state()).toMatchObject({ announcement: null, maintenance: null });
    expect(await site()).toMatchObject({ notice: null, maintenance: null });
  });

  test('is written to the trail without the text or any secret, newest first', async () => {
    const secret = `Geheimzin ${Math.random().toString(36).slice(2, 8)}`;
    await publish({ text: { nl: secret, en: `${secret} in English` } });
    const second = await publish({ text: { nl: secret, en: `${secret} in English` }, severity: 'warning', audience: 'players' });
    await maintain(inHours(2));
    expect((await admin.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(200);

    // The two entries of the stop share one moment, so their order is not defined.
    const [firstStop, secondStop, maintenanceOn, changed, published] = await noticeAudit();
    const stopped = [firstStop, secondStop];
    const stopMaintenance = stopped.find(entry => entry.section === 'maintenance')!;
    const stopAnnouncement = stopped.find(entry => entry.section === 'announcement')!;
    expect(stopMaintenance).toMatchObject({ kind: 'notice', section: 'maintenance', field: 'status', new: 'uit' });
    expect(stopMaintenance.old).toMatch(/^aan · until \d{4}-\d\d-\d\d \d\d:\d\dZ$/);
    expect(stopAnnouncement).toMatchObject({ kind: 'notice', section: 'announcement', field: 'status', new: 'uit' });
    expect(stopAnnouncement.old).toBe(`aan · players · warning · NL/EN · #${second.announcement!.revision}`);
    expect(maintenanceOn).toMatchObject({ section: 'maintenance', old: 'uit' });
    expect(changed).toMatchObject({ section: 'announcement', old: expect.stringMatching(/^aan · everyone · info · NL\/EN · #[0-9a-f]{6}$/) });
    expect(changed.new).toBe(`aan · players · warning · NL/EN · #${second.announcement!.revision}`);
    expect(published).toMatchObject({ section: 'announcement', old: 'uit', new: expect.stringMatching(/^aan · everyone · info · NL\/EN · #[0-9a-f]{6}$/) });
    for (const entry of [stopMaintenance, stopAnnouncement, maintenanceOn, changed, published]) {
      expect(entry.actor).toBeTruthy();
      expect(entry.occurredUtc).toMatch(/^\d{4}-\d\d-\d\dT/);
    }
    const written = JSON.stringify(await (await admin.get('/api/host/admin/settings/audit')).json());
    expect(written).not.toContain(secret);
    expect(written).not.toContain(key);
  });
});

test.describe('maintenance mode', () => {
  test('refuses new rooms and new access requests with a code and the end time, and lets a running evening finish', async ({ playwright, baseURL }) => {
    const running = await openRoom();
    const ada = await (await join(running.url, 'Ada')).json() as { token: string };
    const quiz = await create();
    const until = inHours(2);
    const view = await maintain(until);
    expect(view.maintenance).toMatchObject({ active: true });
    expect(await site()).toMatchObject({ maintenance: { untilUtc: expect.any(String) } });

    const refused = await refusal(await play(quiz.id));
    expect(refused).toMatchObject({ status: 503, code: 'maintenance', title: expect.stringContaining('Roundmates is in onderhoud') });
    expect(Math.abs(Date.parse(refused.until!) - Date.parse(until))).toBeLessThan(1000);
    expect(await refusal(await admin.post('/api/rooms', { headers: { Authorization: `Bearer ${key}` }, data: { question: 'Welke?', seconds: 60 } })))
      .toMatchObject({ status: 503, code: 'maintenance' });

    const name = unique('onderhoud');
    const applicant = await playwright.request.newContext({ baseURL });
    try {
      const request = await applicant.post('/api/host/account/request', { headers: csrf, data: { name, email: `${name}@example.test`, language: 'nl' } });
      expect(await refusal(request)).toMatchObject({ status: 503, code: 'maintenance' });
      expect((await (await admin.get('/api/host/accounts')).json() as HostAccount[]).some(account => account.name === name)).toBe(false);
    } finally { await applicant.dispose(); }

    // What is already running carries on: players join and play, the quizmaster steers, and the administrator signs in again.
    expect((await join(running.url, 'Bo')).status()).toBe(200);
    await control(running, 'start', 'open');
    expect((await guest.get(running.url, { headers: roomHeaders(ada.token) })).status()).toBe(200);
    expect((await admin.get(running.url, { headers: roomHeaders(running.access.hostToken) })).status()).toBe(200);
    const again = await playwright.request.newContext({ baseURL });
    try {
      expect((await again.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
      expect((await again.get(noticeUrl)).status()).toBe(200);
    } finally { await again.dispose(); }

    expect((await admin.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(200);
    const opened = await play(quiz.id);
    expect(opened.status(), await opened.text()).toBe(200);
    const access = await opened.json() as RoomAccess;
    cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
  });

  test('without an end time it stays on until it is stopped', async () => {
    const quiz = await create();
    const view = await maintain(null);
    expect(view.maintenance).toMatchObject({ active: true, untilUtc: null });
    const refused = await refusal(await play(quiz.id));
    expect(refused).toMatchObject({ status: 503, code: 'maintenance' });
    expect(refused.until).toBeUndefined();
    expect(await site()).toMatchObject({ maintenance: { untilUtc: null } });
  });

  test('ends by itself at its end time', async () => {
    const quiz = await create();
    await maintain(inSeconds(4));
    expect((await refusal(await play(quiz.id))).code).toBe('maintenance');
    let opened: RoomAccess | undefined;
    await expect.poll(async () => {
      const response = await play(quiz.id);
      if (response.status() === 200) opened = await response.json() as RoomAccess;
      return response.status();
    }, { timeout: 20_000 }).toBe(200);
    cleanup.push(() => admin.delete(`/api/host/sessions/${opened!.code}`, { headers: csrf }));
    expect(await site()).toMatchObject({ maintenance: null });
    expect((await state()).maintenance).toMatchObject({ active: false });
  });

  test('refuses an end time in the past or more than 14 days away', async () => {
    const before = await state();
    for (const until of [inSeconds(-30), inHours(24 * 15)])
      expect(await refusal(await maintenanceWith(until, before.version))).toMatchObject({ status: 400, code: 'notice-invalid' });
    expect(await state()).toEqual(before);
  });

  test('shares the gate with the kill switches: the first reason that applies is the one named', async () => {
    const quiz = await create();
    await setSwitch('pauseRooms', true);
    expect(await refusal(await play(quiz.id))).toMatchObject({ status: 503, code: 'paused-rooms' });
    await maintain(null);
    expect(await refusal(await play(quiz.id))).toMatchObject({ status: 503, code: 'maintenance' });
    expect((await admin.post(`${noticeUrl}/stop`, { headers: csrf })).status()).toBe(200);
    expect(await refusal(await play(quiz.id))).toMatchObject({ status: 503, code: 'paused-rooms' });
    await setSwitch('pauseRooms', null);
    const opened = await play(quiz.id);
    expect(opened.status(), await opened.text()).toBe(200);
    const access = await opened.json() as RoomAccess;
    cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
  });
});

test.describe('for visitors', () => {
  const everywhere = ['page', 'host', 'evening', 'player'] as const;
  const shownAt: Record<string, readonly string[]> = { everyone: everywhere, quizmasters: ['host', 'evening'], players: ['player'] };

  for (const [audience, places] of Object.entries(shownAt)) {
    test(`an announcement for ${audience} shows where it is meant and nowhere else`, async ({ browser }) => {
      const room = await openRoom();
      await publish({ audience });
      const context = await visitor(browser, { administrator: true, room });
      const page = await context.newPage();
      const urls = { page: '/', host: '/?host=dashboard', evening: `/?host=${room.access.code}`, player: `/?room=${room.access.code}` };
      try {
        for (const place of everywhere) {
          await visit(page, urls[place]);
          await expect(banner(page), place).toHaveCount(places.includes(place) ? 1 : 0);
          if (places.includes(place)) await expect(banner(page), place).toContainText('Vanavond korte storing');
        }
      } finally { await context.close(); }
    });
  }

  for (const [language, text] of [
    ['nl', 'Vanavond korte storing'],
    ['en', 'A short disruption tonight'],
    ['es', 'Una breve interrupción esta noche'],
  ] as const) {
    test(`shows the text in ${language}, as a status with the right severity`, async ({ browser }) => {
      await publish({ severity: 'warning' });
      const context = await visitor(browser, { language });
      const page = await context.newPage();
      try {
        await visit(page, '/');
        await expect(banner(page)).toHaveText(new RegExp(`^${text}`));
        await expect(banner(page)).toHaveAttribute('data-severity', 'warning');
        await expect(banner(page)).toHaveAttribute('role', 'status');
      } finally { await context.close(); }
    });
  }

  test('falls back to the Dutch text for a language without its own text', async ({ browser }) => {
    await publish({ text: { nl: 'Alleen in het Nederlands', en: 'English only' } });
    const context = await visitor(browser, { language: 'es' });
    const page = await context.newPage();
    try {
      await visit(page, '/');
      await expect(banner(page)).toContainText('Alleen in het Nederlands');
    } finally { await context.close(); }
  });

  test('can be dismissed, stays dismissed over a reload and the same words, and comes back when the words change', async ({ browser }) => {
    await publish({ endsUtc: inHours(3) });
    const context = await visitor(browser);
    const page = await context.newPage();
    try {
      await visit(page, '/');
      await page.getByRole('button', { name: 'Melding sluiten' }).click();
      await expect(banner(page)).toHaveCount(0);
      const remembered = await page.evaluate(() => localStorage.getItem('roundmates:notice'));
      expect(remembered).toBe((await site()).notice!.revision);

      await visit(page, '/');
      await expect(banner(page)).toHaveCount(0);
      await publish({ endsUtc: inHours(6) });
      await visit(page, '/');
      await expect(banner(page)).toHaveCount(0);

      await publish({ text: { nl: 'Vanavond is het weer in orde' } });
      await visit(page, '/');
      await expect(banner(page)).toContainText('Vanavond is het weer in orde');
    } finally { await context.close(); }
  });

  test('shows nothing when no announcement is live, and nothing for a scheduled one', async ({ browser }) => {
    await publish({ startsUtc: inHours(2) });
    const context = await visitor(browser);
    const page = await context.newPage();
    try {
      await visit(page, '/');
      await expect(page.locator('.noticebar-stack')).toHaveCount(0);
    } finally { await context.close(); }
  });

  test('keeps clear of the quizmaster bottom bar and of the page flow', async ({ browser }) => {
    const room = await openRoom();
    await join(room.url, 'Ada');
    await publish({ severity: 'warning', text: { nl: 'Een wat langere mededeling zodat de balk op een telefoon over twee regels loopt en toch niet in de weg zit.' } });
    const context = await visitor(browser, { administrator: true, room, viewport: { width: 360, height: 640 } });
    const page = await context.newPage();
    try {
      await visit(page, `/?host=${room.access.code}`);
      await expect(banner(page)).toBeVisible();
      const bar = page.locator('.cockpit');
      await expect(bar.first()).toBeVisible();
      const boxes = await page.evaluate(() => {
        const notice = document.querySelector('.noticebar-stack')!;
        const cockpit = document.querySelector('.cockpit')!.getBoundingClientRect();
        const box = notice.getBoundingClientRect();
        return { position: getComputedStyle(notice).position, noticeBottom: box.bottom, noticeTop: box.top, cockpitTop: cockpit.top, scrollY: window.scrollY, width: box.width, viewport: innerWidth };
      });
      expect(boxes.position).toBe('static');
      expect(boxes.noticeTop).toBeGreaterThanOrEqual(0);
      expect(boxes.noticeBottom).toBeLessThanOrEqual(boxes.cockpitTop);
      expect(boxes.width).toBeLessThanOrEqual(boxes.viewport);
      expect(await overflowOf(page)).toBeLessThanOrEqual(0);
    } finally { await context.close(); }
  });

  test('has readable contrast for both severities', async ({ browser }) => {
    const context = await visitor(browser);
    const page = await context.newPage();
    try {
      for (const severity of ['info', 'warning']) {
        await publish({ severity });
        await visit(page, '/');
        await expect(banner(page)).toHaveAttribute('data-severity', severity);
        const found = await new AxeBuilder({ page }).include('.noticebar-stack').analyze();
        expect(found.violations.map(violation => violation.id), severity).toEqual([]);
      }
    } finally { await context.close(); }
  });

  test('shows the maintenance strip with the expected end where a visitor starts something, in every language', async ({ browser }) => {
    const room = await openRoom();
    await maintain(inHours(5));
    for (const [language, base, expected] of [
      ['nl', 'Roundmates is in onderhoud', 'Verwacht klaar:'],
      ['en', 'Roundmates is under maintenance', 'Expected back:'],
      ['es', 'Roundmates está en mantenimiento', 'Previsto:'],
    ] as const) {
      const context = await visitor(browser, { language, administrator: true, room });
      const page = await context.newPage();
      try {
        await visit(page, '/');
        await expect(banner(page, 'maintenance')).toContainText(base);
        await expect(banner(page, 'maintenance')).toContainText(expected);
        await expect(banner(page, 'maintenance')).toHaveAttribute('data-severity', 'warning');
        await expect(banner(page, 'maintenance').getByRole('button')).toHaveCount(0);
        await visit(page, '/?host=dashboard');
        await expect(banner(page, 'maintenance')).toHaveCount(1);
        if (language !== 'nl') continue;
        // A running evening is not interrupted by a notice about what cannot start.
        await visit(page, `/?host=${room.access.code}`);
        await expect(banner(page, 'maintenance')).toHaveCount(0);
        await visit(page, `/?room=${room.access.code}`);
        await expect(banner(page, 'maintenance')).toHaveCount(0);
      } finally { await context.close(); }
    }
  });

  test('tells the quizmaster in the dashboard that a new room cannot start, and the evening that is running carries on', async ({ browser }) => {
    const title = `Onderhoud ${Date.now()}`;
    const quiz = await create(title);
    await maintain(null);
    const context = await visitor(browser, { administrator: true });
    const page = await context.newPage();
    try {
      await visit(page, '/?host=dashboard');
      await page.locator('li.quiz-card').filter({ has: page.getByRole('heading', { name: title }) }).getByRole('button', { name: 'Spelen', exact: true }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Roundmates is in onderhoud: nieuwe kamers' })).toBeVisible();
      expect((await play(quiz.id)).status()).toBe(503);
    } finally { await context.close(); }
  });

  test('tells an applicant that a new request cannot be sent right now', async ({ browser }) => {
    await maintain(null);
    const name = unique('aanvraag');
    const context = await visitor(browser);
    const page = await context.newPage();
    try {
      await page.goto('/?host=dashboard&request=1');
      await page.getByLabel('Weergavenaam', { exact: true }).fill('Onderhoud Test');
      await page.getByLabel('Gewenste gebruikersnaam', { exact: true }).fill(name);
      await page.getByLabel('E-mailadres', { exact: true }).fill(`${name}@example.test`);
      await page.getByRole('button', { name: 'Aanvraag versturen', exact: true }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Roundmates is in onderhoud: nieuwe kamers' })).toBeVisible();
      expect((await (await admin.get('/api/host/accounts')).json() as HostAccount[]).some(account => account.name === name)).toBe(false);
    } finally { await context.close(); }
  });

  test('keeps the TV, the scoreboard, the practice round, the minigame lab and the builder preview clean, whatever is on', async ({ browser }) => {
    const room = await openRoom();
    await join(room.url, 'Ada');
    await join(room.url, 'Bo');
    await publish();
    await maintain(null);
    await control(room, 'start', 'open');
    const context = await visitor(browser, { administrator: true, room });
    const page = await context.newPage();
    try {
      await visit(page, '/');
      await expect(banner(page)).toHaveCount(1);
      await expect(banner(page, 'maintenance')).toHaveCount(1);

      await page.goto(`/?screen=${room.access.code}#${room.access.screenToken}`);
      await expect(page.locator('.tv-stage')).toBeVisible();
      await page.waitForTimeout(1500);
      await expect(page.locator('.noticebar-stack, .noticebar')).toHaveCount(0);
      await expect(page.getByText('Vanavond korte storing')).toHaveCount(0);

      for (const hidden of ['/tv', '/?scoreboard=abc', '/?demo=1', '/?minigame=maze', '/?preview=frame', '/?screen=ABCD#nothing']) {
        await page.goto(hidden);
        await page.waitForTimeout(1000);
        await expect(page.locator('.noticebar-stack, .noticebar'), hidden).toHaveCount(0);
      }
    } finally { await context.close(); }
  });
});

test.describe('in the admin console', () => {
  const open = async (page: Page, language: 'nl' | 'en' | 'es' = 'nl', route = '/?host=admin&tab=notice') => {
    await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.context().addCookies(adminSession.cookies);
    await page.goto(route);
  };
  const status = (page: Page, part: 'announcement' | 'maintenance') => page.locator(`[data-part=${part}] dd`);

  test('starts with everything off, and publishing needs a preview of exactly what will be published', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { name: 'Aankondiging en onderhoud', exact: true })).toBeVisible();
    await expect(status(page, 'announcement')).toHaveAttribute('data-status', 'off');
    await expect(status(page, 'maintenance')).toHaveAttribute('data-status', 'off');
    await expect(page.getByTestId('noticeadm-stop')).toBeDisabled();
    const publishButton = page.getByTestId('noticeadm-publish');
    await expect(publishButton).toBeDisabled();

    await page.locator('textarea[name=text-nl]').fill('Vrijdag een korte pauze');
    await page.locator('textarea[name=text-en]').fill('A short break on Friday');
    await page.locator('select[name=severity]').selectOption('warning');
    await page.locator('select[name=audience]').selectOption('quizmasters');
    await expect(page.getByText('Toon eerst het voorbeeld.')).toBeVisible();
    await expect(publishButton).toBeDisabled();
    await page.getByTestId('noticeadm-preview').click();
    const preview = page.getByTestId('noticeadm-previewed');
    await expect(preview).toBeVisible();
    await expect(preview.locator('[data-preview-language=nl] .noticebar')).toContainText('Vrijdag een korte pauze');
    await expect(preview.locator('[data-preview-language=en] .noticebar')).toContainText('A short break on Friday');
    await expect(preview.locator('[data-preview-language=es] .noticebar')).toContainText('Vrijdag een korte pauze');
    await expect(preview.locator('[data-preview-language=nl] .noticebar')).toHaveAttribute('data-severity', 'warning');
    expect((await state()).announcement).toBeNull();
    await expect(publishButton).toBeEnabled();

    await page.locator('textarea[name=text-nl]').fill('Vrijdag een iets langere pauze');
    await expect(preview).toHaveCount(0);
    await expect(publishButton).toBeDisabled();
    await page.getByTestId('noticeadm-preview').click();
    await expect(publishButton).toBeEnabled();
    await publishButton.click();
    await expect(page.getByText('De aankondiging is gepubliceerd.')).toBeVisible();
    await expect(status(page, 'announcement')).toHaveAttribute('data-status', 'live');
    await expect(status(page, 'announcement')).toContainText('Quizmasters');
    await expect(status(page, 'announcement')).toContainText('Waarschuwing');
    expect((await state()).announcement).toMatchObject({ audience: 'quizmasters', severity: 'warning', text: { nl: 'Vrijdag een iets langere pauze', en: 'A short break on Friday' } });
    await expect(page.getByTestId('noticeadm-stop')).toBeEnabled();

    await page.getByTestId('noticeadm-stop').click();
    await expect(page.getByText('Alles is gestopt: geen aankondiging en geen onderhoud.')).toBeVisible();
    await expect(status(page, 'announcement')).toHaveAttribute('data-status', 'off');
    await expect(page.getByTestId('noticeadm-stop')).toBeDisabled();
    expect(await state()).toMatchObject({ announcement: null, maintenance: null });
  });

  test('tells what is wrong before and after asking the server', async ({ page }) => {
    await open(page);
    const nl = page.locator('textarea[name=text-nl]');
    const preview = page.getByTestId('noticeadm-preview');
    await expect(page.getByRole('alert').filter({ hasText: 'Vul de Nederlandse tekst in.' })).toBeVisible();
    await expect(preview).toBeDisabled();

    await nl.fill('x'.repeat(281));
    await expect(page.getByRole('alert').filter({ hasText: 'De Nederlands-tekst is te lang (maximaal 280 tekens).' })).toBeVisible();
    await expect(page.locator('#noticeadm-count-nl')).toHaveText('281 / 280');
    await expect(preview).toBeDisabled();

    await nl.fill('Kijk op roundmates.nl');
    await expect(preview).toBeEnabled();
    await preview.click();
    await expect(page.getByRole('alert').filter({ hasText: 'mag geen links of e-mailadressen bevatten' })).toBeVisible();
    await expect(page.getByTestId('noticeadm-previewed')).toHaveCount(0);

    await nl.fill('Prima tekst');
    await page.locator('input[name=ends]').fill('2020-01-01T10:00');
    await expect(page.getByRole('alert').filter({ hasText: 'De einddatum ligt in het verleden.' })).toBeVisible();
    await expect(preview).toBeDisabled();
    expect((await state()).announcement).toBeNull();
  });

  test('starts and updates maintenance, and says so in the status', async ({ page }) => {
    const quiz = await create();
    await open(page);
    const start = page.getByTestId('noticeadm-maintenance-start');
    await expect(page.getByTestId('noticeadm-maintenance-preview')).toContainText('Roundmates is in onderhoud');
    await start.click();
    await expect(page.getByText('Onderhoud staat aan.')).toBeVisible();
    await expect(status(page, 'maintenance')).toHaveAttribute('data-status', 'live');
    await expect(status(page, 'maintenance')).toContainText('zonder einddatum');
    await expect(start).toHaveText('Eindtijd bijwerken');
    expect((await refusal(await play(quiz.id))).code).toBe('maintenance');
    await expect(page.locator('.noticebar[data-notice=maintenance]')).toBeVisible();

    const end = new Date(Date.now() + 3 * 3600_000);
    const local = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}T${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
    await page.locator('input[name=until]').fill(local);
    await expect(page.getByTestId('noticeadm-maintenance-preview')).toContainText('Verwacht klaar:');
    await start.click();
    await expect(status(page, 'maintenance')).toContainText('tot');
    const until = (await state()).maintenance!.untilUtc!;
    expect(Math.abs(Date.parse(until) - end.getTime())).toBeLessThan(60_000);

    await page.getByTestId('noticeadm-stop').click();
    await expect(status(page, 'maintenance')).toHaveAttribute('data-status', 'off');
    const opened = await play(quiz.id);
    expect(opened.status(), await opened.text()).toBe(200);
    const access = await opened.json() as RoomAccess;
    cleanup.push(() => admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf }));
  });

  test('says when the announcement changed in the meantime and loads the latest on request', async ({ page }) => {
    await open(page);
    await page.locator('textarea[name=text-nl]').fill('Mijn eigen tekst');
    await page.getByTestId('noticeadm-preview').click();
    await expect(page.getByTestId('noticeadm-publish')).toBeEnabled();
    await publish({ text: { nl: 'Intussen door iemand anders' } });
    await page.getByTestId('noticeadm-publish').click();
    await expect(page.getByRole('alert').filter({ hasText: 'De aankondiging is intussen gewijzigd' })).toBeVisible();
    expect((await state()).announcement!.text.nl).toBe('Intussen door iemand anders');
    await page.getByRole('button', { name: 'Nieuwste versie laden' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'De aankondiging is intussen gewijzigd' })).toHaveCount(0);
    await expect(page.locator('textarea[name=text-nl]')).toHaveValue('Mijn eigen tekst');
    await page.getByTestId('noticeadm-preview').click();
    await page.getByTestId('noticeadm-publish').click();
    await expect(page.getByText('De aankondiging is gepubliceerd.')).toBeVisible();
    expect((await state()).announcement!.text.nl).toBe('Mijn eigen tekst');
  });

  test('lists the changes in the Activiteit tab in the language of the console', async ({ page }) => {
    await publish({ audience: 'players', severity: 'warning' });
    await maintain(null);
    await open(page, 'nl', '/?host=admin&tab=activity');
    const rows = page.locator('li.sitecfg-log-row[data-kind=notice]');
    await expect(rows.first().locator('[data-part=field]')).toHaveText('Onderhoudsmodus');
    await expect(rows.first().locator('[data-part=change]')).toHaveText('uit → aan · zonder einddatum');
    await expect(rows.nth(1).locator('[data-part=field]')).toHaveText('Aankondiging');
    await expect(rows.nth(1).locator('[data-part=change]')).toContainText(/^uit → aan · Spelers · Waarschuwing · NL\/EN\/ES · #[0-9a-f]{6}$/);
    await expect(rows.first().locator('[data-part=actor]')).toContainText('Beheerder');
  });

  for (const [language, tab, heading, stopLabel] of [
    ['en', 'Announcement', 'Announcement and maintenance', 'Stop everything'],
    ['es', 'Anuncio', 'Anuncio y mantenimiento', 'Detener todo'],
  ] as const) {
    test(`speaks ${language}`, async ({ page }) => {
      await open(page, language);
      await expect(page.getByRole('tab', { name: tab, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect(page.getByTestId('noticeadm-stop')).toHaveText(stopLabel);
    });
  }

  test('fits a phone without sideways scrolling', async ({ page }) => {
    await publish({ endsUtc: inHours(2) });
    await maintain(inHours(2));
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    await expect(status(page, 'announcement')).toHaveAttribute('data-status', 'live');
    await page.getByTestId('noticeadm-preview').click();
    await expect(page.getByTestId('noticeadm-previewed')).toBeVisible();
    await expect.poll(() => overflowOf(page)).toBeLessThanOrEqual(0);
  });
});
