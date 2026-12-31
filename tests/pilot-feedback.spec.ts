import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import type { PilotFeedbackRoleSummary, PilotFeedbackSummary, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';
import { answerConfirm } from './support/confirm';

type Playwright = PlaywrightWorkerArgs['playwright'];

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const hostKey = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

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

function flat(summary: PilotFeedbackSummary): Record<string, number> {
  const role = (prefix: string, data: PilotFeedbackRoleSummary) => ({
    [`${prefix}Count`]: data.count, [`${prefix}Yes`]: data.repeat.yes, [`${prefix}Maybe`]: data.repeat.maybe, [`${prefix}No`]: data.repeat.no,
    [`${prefix}Trouble`]: data.trouble.yes, [`${prefix}Fine`]: data.trouble.no,
    ...Object.fromEntries(data.ratings.map((count, index) => [`${prefix}Rated${index + 1}`, count])),
  });
  return { total: summary.total, ...role('host', summary.host), ...role('player', summary.player), ...summary.languages, ...summary.sources };
}

async function summary(): Promise<PilotFeedbackSummary> {
  const response = await admin.get('/api/host/admin/pilot-feedback');
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

// The in-memory table store lives for the whole run, so what a test did is measured against a snapshot taken when it started.
async function watch() {
  const before = flat(await summary());
  return async () => {
    const now = flat(await summary());
    return Object.fromEntries(Object.keys(now).map(key => [key, now[key] - before[key]]).filter(([, change]) => change !== 0));
  };
}

async function openRoom(playwright: Playwright, baseURL: string) {
  const quiz: Quiz = { title: 'Feedbackavond', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{ text: 'Welke?', seconds: 120, doublePoints: false,
      unanimityBonus: false, answers: ['A', 'B'], excludedNames: [] }] }] };
  const saved: SavedQuiz = await (await admin.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const access: RoomAccess = await (await admin.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const guests = await playwright.request.newContext({ baseURL });
  const url = `/api/rooms/${access.code}`;
  const players: string[] = [];
  for (const [index, name] of ['Ada', 'Bo'].entries()) {
    const response = await guests.post(`${url}/join`, { headers: csrf, data: { name, avatar: `mate-0${index + 1}` } });
    expect(response.status(), await response.text()).toBe(200);
    players.push((await response.json()).token);
  }
  return {
    code: access.code, hostToken: access.hostToken, screenToken: access.screenToken, players,
    control: async (...actions: string[]) => {
      for (const action of actions)
        expect((await admin.post(`${url}/control`, { headers: roomHeaders(access.hostToken), data: { action } })).status(), action).toBe(204);
    },
    // The host speaks through the administrator's session, a player or a bare client through the guest session.
    send: (token: string, data: object, headers: Record<string, string> = roomHeaders(token)) =>
      (token === access.hostToken ? admin : guests).post(`${url}/pilot-feedback`, { headers, data }),
    close: async () => {
      await admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf });
      await admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
      await guests.dispose();
    },
  };
}

type Room = Awaited<ReturnType<typeof openRoom>>;

const finish = (room: Room) => room.control('start', 'open', 'close', 'reveal', 'leaderboard', 'finish');

async function phone(browser: Browser, baseURL: string, room: Room, player: number, language: 'nl' | 'en' | 'es') {
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await context.addInitScript(({ code, token, language }) => {
    localStorage.setItem(`friendsquiz:player:${code}`, token);
    localStorage.setItem('friendsquiz:language', language);
  }, { code: room.code, token: room.players[player], language });
  const page = await context.newPage();
  await page.goto(`/?room=${room.code}`);
  return { page, context };
}

async function quizmaster(browser: Browser, baseURL: string, room: Room, language: 'nl' | 'en' | 'es') {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  await context.addCookies(adminSession.cookies);
  await context.addInitScript(({ code, host, screen, language }) => {
    localStorage.setItem(`friendsquiz:host:${code}`, host);
    localStorage.setItem(`friendsquiz:display:${code}`, screen);
    localStorage.setItem('friendsquiz:language', language);
  }, { code: room.code, host: room.hostToken, screen: room.screenToken, language });
  const page = await context.newPage();
  await page.goto(`/?host=${room.code}`);
  return { page, context };
}

function feedbackPosts(page: Page) {
  const posts: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/pilot-feedback')) posts.push(request.postData() ?? '');
  });
  return posts;
}

const feedbackPost = (page: Page) => page.waitForResponse(item => item.url().endsWith('/pilot-feedback') && item.request().method() === 'POST');
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function violations(page: Page, selector: string) {
  const result = await new AxeBuilder({ page }).include(selector).analyze();
  return result.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.html).join(' | ')}`);
}

test.describe('the feedback form at the end of a quiz', () => {
  test.describe.configure({ mode: 'serial' });
  let room: Room;
  const marker = Math.random().toString(36).slice(2, 8);

  test.beforeAll(async ({ playwright, baseURL }) => { room = await openRoom(playwright, baseURL!); });
  test.afterAll(async () => { await room?.close(); });

  test('is offered to a player only after the quiz, and stays off the TV', async ({ browser, baseURL }) => {
    test.setTimeout(150_000);
    await room.control('start', 'open', 'close', 'reveal', 'leaderboard');
    const { page, context } = await phone(browser, baseURL!, room, 0, 'nl');
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
    try {
      await expect(page.getByRole('heading', { name: 'Zo staat het ervoor' })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.pilot-card')).toHaveCount(0);

      await room.control('finish');
      await expect(page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      const card = page.locator('section.pilot-card');
      await expect(card.getByRole('heading', { name: 'Help ons Roundmates beter te maken' })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Ja, graag' })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Nu niet' })).toBeVisible();
      await expect(card.getByRole('radio')).toHaveCount(0);
      await card.scrollIntoViewIfNeeded();
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);

      const tv = await tvContext.newPage();
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      await expect(tv.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expect(tv.locator('.pilot-card')).toHaveCount(0);
    } finally {
      await tvContext.close();
      await context.close();
    }
  });

  test('takes the answers of a player once and does not come back', async ({ browser, baseURL }) => {
    test.setTimeout(150_000);
    const changed = await watch();
    const { page, context } = await phone(browser, baseURL!, room, 0, 'nl');
    const posts = feedbackPosts(page);
    try {
      const card = page.locator('section.pilot-card');
      await expect(card.getByRole('button', { name: 'Ja, graag' })).toBeVisible({ timeout: 15_000 });
      await card.getByRole('button', { name: 'Ja, graag' }).click();
      await expect(card.getByRole('heading', { name: 'Help ons Roundmates beter te maken' })).toBeFocused();
      await expect(card.getByRole('group', { name: 'Hoe leuk vond je deze avond?' })).toBeVisible();
      await expect(card.getByRole('group', { name: 'Hoe makkelijk was het om een avond te starten?' })).toHaveCount(0);
      await expect(card.getByRole('group', { name: 'Hoe hoorde je van Roundmates?' })).toHaveCount(0);
      expect(await fits(page)).toBe(true);

      await card.getByRole('button', { name: 'Versturen' }).click();
      await expect(card.getByRole('alert')).toHaveText('Beantwoord minstens één vraag, of kies “Nu niet”.');
      expect(posts).toHaveLength(0);

      await card.getByRole('group', { name: 'Hoe leuk vond je deze avond?' }).getByRole('radio', { name: '4', exact: true }).check();
      await card.getByRole('group', { name: 'Zou je opnieuw spelen?' }).getByRole('radio', { name: 'Ja' }).check();
      await card.getByLabel('Wat was het belangrijkste dat beter moet?').fill(`Het geluid van de reveal ${marker}`);
      const trouble = card.getByRole('group', { name: 'Is iets niet goed gegaan of voelde iets ongemakkelijk?' });
      await expect(card.getByLabel('Wat gebeurde er? (zonder namen)')).toHaveCount(0);
      await trouble.getByRole('radio', { name: 'Ja' }).check();
      await card.getByLabel('Wat gebeurde er? (zonder namen)').fill(`De telefoon ging uit ${marker}`);

      const [response] = await Promise.all([feedbackPost(page), card.getByRole('button', { name: 'Versturen' }).click()]);
      expect(response.status()).toBe(204);
      const request = response.request();
      expect(request.postDataJSON()).toEqual({ language: 'nl', rating: 4, repeat: 'yes', improve: `Het geluid van de reveal ${marker}`,
        trouble: true, troubleText: `De telefoon ging uit ${marker}` });
      expect(request.postData()).not.toContain(room.code);
      expect(request.postData()).not.toContain('Ada');
      await expect(card.getByRole('heading', { name: 'Bedankt!' })).toBeVisible();
      await expect(card.getByRole('status')).toContainText('Je antwoorden zijn anoniem opgeslagen.');
      await expect(card.getByRole('status')).toContainText('Blijf in contact');
      expect(await fits(page)).toBe(true);
      expect(await changed()).toEqual({ total: 1, playerCount: 1, playerRated4: 1, playerYes: 1, playerTrouble: 1, nl: 1 });

      const now = await summary();
      expect(now.comments.filter(comment => comment.text.includes(marker)).map(({ role, language, kind, text }) => ({ role, language, kind, text })))
        .toEqual(expect.arrayContaining([
          { role: 'player', language: 'nl', kind: 'improve', text: `Het geluid van de reveal ${marker}` },
          { role: 'player', language: 'nl', kind: 'trouble', text: `De telefoon ging uit ${marker}` },
        ]));
      expect(now.comments.filter(comment => comment.text.includes(marker))).toHaveLength(2);
      for (const comment of now.comments) expect(comment.date).toMatch(isoDay);
      // Nothing that identifies a room, a key or a player may leave the server through the aggregate.
      const body = JSON.stringify(now);
      for (const secret of [room.code, room.hostToken, room.screenToken, ...room.players, 'Ada', 'Bo']) expect(body).not.toContain(secret);

      await card.getByRole('button', { name: 'Sluiten' }).click();
      await expect(card).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.pilot-card')).toHaveCount(0);
      expect(await page.evaluate(code => localStorage.getItem(`friendsquiz:pilot-feedback:${code}:player`), room.code)).toBe('done');
    } finally { await context.close(); }
  });

  test('takes the answers of the quizmaster, including where they heard of Roundmates', async ({ browser, baseURL }) => {
    test.setTimeout(150_000);
    const changed = await watch();
    const { page, context } = await quizmaster(browser, baseURL!, room, 'en');
    const posts = feedbackPosts(page);
    try {
      const card = page.locator('section.pilot-card');
      await expect(page.getByRole('heading', { name: 'Your podium' })).toBeVisible({ timeout: 15_000 });
      await expect(card.getByRole('heading', { name: 'Help us make Roundmates better' })).toBeHidden();
      await page.getByText('Wrap up: feedback and next evening').click();
      await expect(card.getByRole('heading', { name: 'Help us make Roundmates better' })).toBeVisible();
      await card.getByRole('button', { name: 'Yes, gladly' }).click();
      await expect(card.getByRole('group', { name: 'How easy was it to start your game night?' })).toBeVisible();
      await expect(card.getByRole('group', { name: 'How much did you enjoy the game?' })).toHaveCount(0);

      await card.getByRole('group', { name: 'How easy was it to start your game night?' }).getByRole('radio', { name: '5', exact: true }).check();
      await card.getByRole('group', { name: 'Would you play again?' }).getByRole('radio', { name: 'Maybe' }).check();
      await card.getByRole('group', { name: 'Did anything go wrong or feel uncomfortable?' }).getByRole('radio', { name: 'No' }).check();
      await card.getByRole('group', { name: 'How did you hear about Roundmates?' }).getByRole('radio', { name: 'Through a friend' }).check();
      const [response] = await Promise.all([feedbackPost(page), card.getByRole('button', { name: 'Send' }).click()]);
      expect(response.status()).toBe(204);
      expect(response.request().postDataJSON()).toEqual({ language: 'en', rating: 5, repeat: 'maybe', trouble: false, source: 'friend' });
      await expect(card.getByRole('heading', { name: 'Thank you!' })).toBeVisible();
      await expect(card.getByRole('status')).toContainText('Your answers were saved anonymously.');
      expect(posts).toHaveLength(1);
      expect(await changed()).toEqual({ total: 1, hostCount: 1, hostRated5: 1, hostMaybe: 1, hostFine: 1, friend: 1, en: 1 });
      expect(await page.evaluate(code => localStorage.getItem(`friendsquiz:pilot-feedback:${code}:host`), room.code)).toBe('done');
    } finally { await context.close(); }
  });

  test('is remembered when dismissed, is keyboard friendly and passes the accessibility checks in light and dark', async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(180_000);
    const changed = await watch();
    const { page, context } = await phone(browser, baseURL!, room, 1, 'es');
    const posts = feedbackPosts(page);
    const audit = new ContrastAudit(testInfo);
    try {
      const card = page.locator('section.pilot-card');
      await expect(card.getByRole('heading', { name: 'Ayúdanos a mejorar Roundmates' })).toBeVisible({ timeout: 15_000 });
      await card.scrollIntoViewIfNeeded();
      await audit.check(page, 'feedback invitation (light)');
      expect(await violations(page, '.pilot-card')).toEqual([]);

      await card.getByRole('button', { name: 'Sí, claro' }).focus();
      await page.keyboard.press('Enter');
      await expect(card.getByRole('heading', { name: 'Ayúdanos a mejorar Roundmates' })).toBeFocused();
      await card.getByRole('group', { name: '¿Cuánto disfrutaste de la partida?' }).getByRole('radio', { name: '3', exact: true }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(card.getByRole('group', { name: '¿Cuánto disfrutaste de la partida?' }).getByRole('radio', { name: '4', exact: true })).toBeChecked();
      await card.getByRole('group', { name: '¿Algo salió mal o te hizo sentir incómodo/a?' }).getByRole('radio', { name: 'Sí' }).check();
      await card.locator('summary').click();
      await expect(card.getByText('Todo se elimina a los 90 días.')).toBeVisible();
      await card.scrollIntoViewIfNeeded();
      await audit.check(page, 'feedback form (light)');
      expect(await violations(page, '.pilot-card')).toEqual([]);

      await page.evaluate(() => localStorage.setItem('roundmates:color-mode', 'dark'));
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(card.getByRole('heading', { name: 'Ayúdanos a mejorar Roundmates' })).toBeVisible({ timeout: 15_000 });
      await card.getByRole('button', { name: 'Sí, claro' }).click();
      await card.getByRole('group', { name: '¿Algo salió mal o te hizo sentir incómodo/a?' }).getByRole('radio', { name: 'Sí' }).check();
      await card.locator('summary').click();
      await card.scrollIntoViewIfNeeded();
      await audit.check(page, 'feedback form (dark)');
      expect(await violations(page, '.pilot-card')).toEqual([]);
      await audit.finish();

      await card.getByRole('button', { name: 'Ahora no' }).click();
      await expect(card).toHaveCount(0);
      expect(await page.evaluate(code => localStorage.getItem(`friendsquiz:pilot-feedback:${code}:player`), room.code)).toBe('dismissed');
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Guarda tu correo' })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.pilot-card')).toHaveCount(0);
      expect(posts).toHaveLength(0);
      expect(await changed()).toEqual({});
    } finally { await context.close(); }
  });
});

test.describe('the feedback endpoint', () => {
  test('waits for the end of the quiz and only answers to a player or the quizmaster', async ({ playwright, baseURL }) => {
    const room = await openRoom(playwright, baseURL!);
    const changed = await watch();
    const answer = { language: 'nl', rating: 3 };
    try {
      for (const token of [room.players[0], room.hostToken]) expect((await room.send(token, answer)).status(), 'lobby').toBe(409);
      await room.control('start', 'open', 'close', 'reveal', 'leaderboard');
      for (const token of [room.players[0], room.hostToken]) expect((await room.send(token, answer)).status(), 'before the finale').toBe(409);
      await room.control('finish');

      expect((await room.send(room.players[0], answer, csrf)).status(), 'no room key').toBe(401);
      expect((await room.send(room.players[0], answer, { 'X-FriendsQuiz-Room': room.players[0] })).status(), 'no same-origin header').toBe(403);
      expect((await room.send('A'.repeat(43), answer)).status(), 'unknown key').toBe(401);
      expect((await room.send(room.screenToken, answer)).status(), 'the TV').toBe(403);
      expect(await changed()).toEqual({});

      expect((await room.send(room.players[0], answer)).status()).toBe(204);
      expect((await room.send(room.hostToken, { ...answer, source: 'search' })).status()).toBe(204);
      expect(await changed()).toEqual({ total: 2, playerCount: 1, hostCount: 1, playerRated3: 1, hostRated3: 1, search: 1, nl: 2 });
    } finally { await room.close(); }
  });

  test('refuses what it cannot use, without storing or counting it', async ({ playwright, baseURL }) => {
    const room = await openRoom(playwright, baseURL!);
    const changed = await watch();
    try {
      await finish(room);
      const invalid: [string, object, string][] = [
        ['no answers', { language: 'nl' }, room.players[0]],
        ['only blanks', { language: 'nl', improve: '  \n\t ' }, room.players[0]],
        ['no language', { rating: 3 }, room.players[0]],
        ['an unknown language', { language: 'fr', rating: 3 }, room.players[0]],
        ['a rating above 5', { language: 'nl', rating: 6 }, room.players[0]],
        ['a rating of 0', { language: 'nl', rating: 0 }, room.players[0]],
        ['a text rating', { language: 'nl', rating: 'five' }, room.players[0]],
        ['an unknown choice', { language: 'nl', repeat: 'perhaps' }, room.players[0]],
        ['text that is too long', { language: 'nl', improve: 'x'.repeat(301) }, room.players[0]],
        ['an unknown source', { language: 'nl', source: 'tv' }, room.hostToken],
      ];
      for (const [name, data, token] of invalid) expect((await room.send(token, data)).status(), name).toBe(400);
      expect(await changed()).toEqual({});

      // Rejected forms do not count against the room, and what is stored is plain text on one line.
      const marker = Math.random().toString(36).slice(2, 8);
      expect((await room.send(room.players[0], { language: 'en', improve: `${marker}\u0000 one\n\n   two\u202e\u200b` })).status()).toBe(204);
      expect((await room.send(room.players[0], { language: 'en', improve: 'x'.repeat(300) })).status(), 'exactly 300').toBe(204);
      const comments = (await summary()).comments;
      expect(comments.filter(comment => comment.text.includes(marker)).map(comment => comment.text)).toEqual([`${marker} one two`]);
      // The cleanup removes both comments again so they do not clutter the list of later tests.
      for (const comment of comments.filter(item => item.text.includes(marker) || item.text === 'x'.repeat(300)))
        expect((await admin.post('/api/host/admin/pilot-feedback/delete', { headers: csrf, data: { id: comment.id } })).status()).toBe(204);
      expect(await changed()).toEqual({});
    } finally { await room.close(); }
  });

  test('limits how much one room can send, per role', async ({ playwright, baseURL }) => {
    test.setTimeout(120_000);
    const room = await openRoom(playwright, baseURL!);
    try {
      await finish(room);
      const answer = { language: 'es', rating: 4 };
      for (let sent = 1; sent <= 3; sent++) expect((await room.send(room.hostToken, answer)).status(), `host ${sent}`).toBe(204);
      const refused = await room.send(room.hostToken, answer);
      expect(refused.status()).toBe(429);
      expect((await refused.json()).title).toBeTruthy();

      // The quizmaster having reached the limit does not stop the players, who have their own, larger allowance.
      for (let sent = 1; sent <= 60; sent++) expect((await room.send(room.players[sent % 2], answer)).status(), `player ${sent}`).toBe(204);
      expect((await room.send(room.players[0], answer)).status()).toBe(429);
      expect((await room.send(room.hostToken, answer)).status()).toBe(429);
    } finally { await room.close(); }
  });
});

test.describe('the Feedback tab', () => {
  test('shows counts, distributions and comments without a room code, and removes an answer on request', async ({ browser, baseURL, playwright }, testInfo) => {
    test.setTimeout(180_000);
    const room = await openRoom(playwright, baseURL!);
    const marker = Math.random().toString(36).slice(2, 8);
    const changed = await watch();
    const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
    try {
      await finish(room);
      const rows: [string, object][] = [
        [room.players[0], { language: 'nl', rating: 2, repeat: 'no', trouble: true, troubleText: `${marker} ging mis` }],
        [room.players[1], { language: 'en', rating: 5, repeat: 'yes', improve: `${marker} better sound` }],
        [room.hostToken, { language: 'es', rating: 4, repeat: 'maybe', improve: `${marker} más rápido`, source: 'other' }],
      ];
      for (const [token, data] of rows) expect((await room.send(token, data)).status()).toBe(204);
      expect(await changed()).toEqual({ total: 3, playerCount: 2, hostCount: 1, playerRated2: 1, playerRated5: 1, hostRated4: 1, playerNo: 1, playerYes: 1,
        hostMaybe: 1, playerTrouble: 1, other: 1, nl: 1, en: 1, es: 1 });

      await context.addInitScript(() => { if (!localStorage.getItem('friendsquiz:language')) localStorage.setItem('friendsquiz:language', 'nl'); });
      await context.addCookies(adminSession.cookies);
      const page = await context.newPage();
      await page.goto('/?host=admin&tab=feedback');
      await expect(page.getByRole('tab', { name: 'Feedback', selected: true })).toBeVisible();
      const panel = page.locator('#admin-panel-feedback');
      await expect(panel.getByRole('heading', { name: 'Feedback na een avond' })).toBeVisible();

      const now = await summary();
      const figure = (label: string) => panel.locator('.admin-kpi').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').first();
      await expect(figure('Antwoorden')).toHaveText(String(now.total));
      await expect(figure('Nederlands')).toHaveText(String(now.languages.nl));
      await expect(figure('English')).toHaveText(String(now.languages.en));
      await expect(figure('Español')).toHaveText(String(now.languages.es));
      await expect(panel.getByRole('heading', { name: `Quizmasters (n = ${now.host.count})` })).toBeVisible();
      await expect(panel.getByRole('heading', { name: `Spelers (n = ${now.player.count})` })).toBeVisible();
      await expect(panel.getByRole('list', { name: 'Verdeling van de waarderingen' })).toHaveCount(2);
      await expect(panel.getByRole('heading', { name: 'Antwoorden per week' })).toBeVisible();
      await expect(panel.locator('.admin-list li').filter({ hasText: 'Week van' })).toHaveCount(8);
      expect(now.weeks).toHaveLength(8);

      const comments = panel.locator('.pf-comment').filter({ hasText: marker });
      await expect(comments).toHaveCount(3);
      const trouble = panel.locator('li.admin-row').filter({ has: page.locator('.pf-comment', { hasText: `${marker} ging mis` }) });
      await expect(trouble).toContainText('Speler');
      await expect(trouble).toContainText('NL');
      await expect(trouble).toContainText('Misgegaan of ongemakkelijk');
      await expect(trouble.locator('time')).toHaveAttribute('datetime', isoDay);
      expect(JSON.stringify(now)).not.toContain(room.code);
      expect(await panel.innerText()).not.toContain(room.code);

      const audit = new ContrastAudit(testInfo);
      await audit.check(page, 'admin/feedback (light)');
      expect(await violations(page, '#admin-panel-feedback')).toEqual([]);
      await audit.finish();

      await trouble.getByRole('button', { name: 'Verwijderen' }).click();
      await answerConfirm(page, true);
      await expect(panel.locator('.pf-comment').filter({ hasText: `${marker} ging mis` })).toHaveCount(0);
      await expect(comments).toHaveCount(2);
      expect(await changed()).toEqual({ total: 2, playerCount: 1, hostCount: 1, playerRated5: 1, hostRated4: 1, playerYes: 1, hostMaybe: 1, other: 1, en: 1, es: 1 });

      await page.evaluate(() => localStorage.setItem('friendsquiz:language', 'es'));
      await page.reload();
      await expect(page.getByRole('tab', { name: 'Opiniones', selected: true })).toBeVisible();
      await expect(panel.getByRole('heading', { name: 'Opiniones tras una velada' })).toBeVisible();
      await expect(panel.getByRole('heading', { name: /^Anfitriones \(n = / })).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Eliminar' }).first()).toBeVisible();

      for (const comment of (await summary()).comments.filter(item => item.text.includes(marker)))
        expect((await admin.post('/api/host/admin/pilot-feedback/delete', { headers: csrf, data: { id: comment.id } })).status()).toBe(204);
      expect(await changed()).toEqual({});
    } finally {
      await context.close();
      await room.close();
    }
  });

  test('is closed to anonymous visitors and refuses an unknown answer', async ({ request }) => {
    expect((await request.get('/api/host/admin/pilot-feedback')).status()).toBe(403);
    expect((await request.post('/api/host/admin/pilot-feedback/delete', { headers: csrf, data: { id: `2026-01-01_${'a'.repeat(32)}` } })).status()).toBe(403);
    expect((await admin.post('/api/host/admin/pilot-feedback/delete', { data: { id: `2026-01-01_${'a'.repeat(32)}` } })).status(), 'no same-origin header').toBe(403);
    for (const id of [`2026-01-01_${'a'.repeat(32)}`, 'nonsense', '', '../2026-01-01_x'])
      expect((await admin.post('/api/host/admin/pilot-feedback/delete', { headers: csrf, data: { id } })).status(), id).toBe(404);
  });
});
