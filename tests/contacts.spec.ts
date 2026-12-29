import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { ContactAnswer, ContactOutcome, ContactSummary, HostAccount, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';
import { confirmSignup } from './support/account-signup';

type Playwright = PlaywrightWorkerArgs['playwright'];
type LinkAction = 'confirm' | 'unsubscribe' | 'delete';
type Signup = { email: string; language?: string; source?: string; accountInterest?: boolean; marketing?: boolean; leaveEmpty?: string };
type Tally = { contacts: number; accounts: number; confirmed: number; pending: number; unsubscribed: number; queued: number;
  participant: number; website: number; nl: number; en: number; es: number };

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const hostKey = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';
const tokenShape = /^[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;
const bogusToken = `${'0'.repeat(32)}.${'A'.repeat(43)}`;
const invalidLink = 'Deze link is ongeldig of verlopen.';
const utcDate = () => new Date().toISOString().slice(0, 10);
const utcMoment = String.raw`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z`;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
let admin: APIRequestContext;
const addresses: string[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key: hostKey } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
});

test.afterAll(async () => { await admin.dispose(); });

// The in-memory table store lives for the whole run, so every address a test used is erased again.
test.afterEach(async () => {
  for (const address of addresses.splice(0)) {
    const response = await admin.post('/api/host/admin/contacts/delete', { headers: csrf, data: { email: address } });
    expect([204, 404], `erasing ${address}`).toContain(response.status());
  }
});

function unique(prefix: string) {
  const address = `${prefix}-${Math.random().toString(36).slice(2, 10)}@example.test`;
  addresses.push(address);
  return address;
}

const none: Tally = { contacts: 0, accounts: 0, confirmed: 0, pending: 0, unsubscribed: 0, queued: 0, participant: 0, website: 0, nl: 0, en: 0, es: 0 };
const delta = (changes: Partial<Tally>): Tally => ({ ...none, ...changes });

function tally({ totals, sources, languages }: ContactSummary): Tally {
  return { contacts: totals.contacts, accounts: totals.accountInterest, confirmed: totals.confirmed, pending: totals.pending,
    unsubscribed: totals.unsubscribed, queued: totals.queuedMails, participant: sources.participant, website: sources.website,
    nl: languages.nl, en: languages.en, es: languages.es };
}

async function summary(api: APIRequestContext = admin): Promise<ContactSummary> {
  const response = await api.get('/api/host/admin/contacts');
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

// The store is shared with every earlier test, so what a test did is measured against a snapshot taken when it started.
async function watch() {
  const before = tally(await summary());
  return async () => {
    const now = tally(await summary());
    return Object.fromEntries((Object.keys(none) as (keyof Tally)[]).map(key => [key, now[key] - before[key]])) as Tally;
  };
}

const send = (api: APIRequestContext, signup: Signup, headers: Record<string, string> = csrf) =>
  api.post('/api/contacts', { headers, data: { language: 'nl', source: 'website', accountInterest: false, marketing: true, leaveEmpty: '', ...signup } });

async function submit(api: APIRequestContext, signup: Signup): Promise<ContactAnswer> {
  const response = await send(api, signup);
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

function tokenOf(answer: ContactAnswer) {
  expect(answer.devToken).toMatch(tokenShape);
  return answer.devToken!;
}

const link = (api: APIRequestContext, action: LinkAction, token?: string | null, headers: Record<string, string> = csrf) =>
  api.post(`/api/contacts/${action}`, { headers, data: { token } });

async function outcome(api: APIRequestContext, token: string): Promise<ContactOutcome> {
  const response = await link(api, 'confirm', token);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).outcome;
}

const problem = async (response: APIResponse): Promise<string> => (await response.json()).title;

const contactPost = (page: Page) => page.waitForResponse(item => new URL(item.url()).pathname === '/api/contacts' && item.request().method() === 'POST');

async function violations(page: Page, selector: string) {
  const result = await new AxeBuilder({ page }).include(selector).analyze();
  return result.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.html).join(' | ')}`);
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('the website footer', () => {
  test('asks for news and the links in the mails only act on a click', async ({ page }) => {
    test.setTimeout(120_000);
    const email = unique('footer');
    const changed = await watch();
    await page.goto('/');
    const news = page.locator('#nieuws');
    await expect(news.getByRole('heading', { name: 'Blijf op de hoogte' })).toBeVisible();
    await expect(news.locator('#news-consent')).toContainText('Je krijgt eerst een bevestigingsmail');
    const field = news.getByLabel('E-mailadres', { exact: true });
    const submitButton = news.getByRole('button', { name: 'Aanmelden', exact: true });

    // The browser accepts this address, so the refusal comes from the server and arrives in the visitor's language.
    await field.fill('someone@localhost');
    await submitButton.click();
    await expect(news.getByRole('alert')).toHaveText('Vul één geldig e-mailadres in.');
    expect(await changed()).toEqual(none);

    await field.fill(email);
    const [response] = await Promise.all([contactPost(page), submitButton.click()]);
    expect(response.status()).toBe(200);
    const answer: ContactAnswer = await response.json();
    expect(answer).toMatchObject({ saved: true, confirmation: 'unavailable' });
    const token = tokenOf(answer);
    expect(response.request().postDataJSON()).toEqual({ email, language: 'nl', source: 'website', accountInterest: false, marketing: true, leaveEmpty: '' });
    const thanks = news.getByRole('status');
    await expect(thanks.getByRole('heading', { name: 'Bedankt!' })).toBeVisible();
    await expect(thanks).toContainText('Bevestigen per e-mail is nu niet beschikbaar. Je ontvangt pas nieuws nadat je bevestigd hebt');
    await expect(field).toHaveCount(0);
    expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, nl: 1, queued: 1 }));

    const open = (action: LinkAction) => page.goto(`/?contact=${action}&token=${token}`);
    const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
    const title = (name: string) => expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();

    await open('confirm');
    await title('Bevestig je aanmelding');
    // Mail scanners and link previews open links, so opening one must not change anything.
    expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, nl: 1, queued: 1 }));
    await press('Ja, ik wil nieuws ontvangen');
    await title('Aanmelding bevestigd');
    expect(await changed()).toEqual(delta({ contacts: 1, confirmed: 1, website: 1, nl: 1 }));
    await page.reload();
    await press('Ja, ik wil nieuws ontvangen');
    await title('Al bevestigd');
    expect(await changed()).toEqual(delta({ contacts: 1, confirmed: 1, website: 1, nl: 1 }));

    await open('unsubscribe');
    await title('Afmelden');
    expect(await changed()).toEqual(delta({ contacts: 1, confirmed: 1, website: 1, nl: 1 }));
    await press('Alleen afmelden');
    await title('Je bent afgemeld');
    expect(await changed()).toEqual(delta({ unsubscribed: 1 }));

    await open('confirm');
    await press('Ja, ik wil nieuws ontvangen');
    await title('Deze aanmelding is niet meer actief');
    await expect(page.getByRole('link', { name: 'Opnieuw aanmelden voor nieuws' })).toHaveAttribute('href', '/#nieuws');

    await open('delete');
    await title('Verwijder je e-mailadres');
    await press('Verwijder mijn gegevens');
    await title('Je gegevens zijn verwijderd');
    expect(await changed()).toEqual(none);

    await page.reload();
    await press('Verwijder mijn gegevens');
    await title('Deze link werkt niet');

    await page.goto('/?contact=confirm');
    await title('Deze link werkt niet');
    await expect(page.getByRole('button', { name: 'Ja, ik wil nieuws ontvangen' })).toHaveCount(0);
  });

  for (const [name, path] of [['standalone site', '/ontdek/'], ['social page', '/borrel/']] as const) {
    test(`also works on the ${name}`, async ({ page }) => {
      const email = unique('promo');
      const changed = await watch();
      await page.goto(path);
      const news = page.locator('#nieuws');
      await news.getByLabel('E-mailadres', { exact: true }).fill(email);
      const [response] = await Promise.all([contactPost(page), news.getByRole('button', { name: 'Aanmelden', exact: true }).click()]);
      expect(response.status()).toBe(200);
      await expect(news.getByRole('status').getByRole('heading', { name: 'Bedankt!' })).toBeVisible();
      expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, nl: 1, queued: 1 }));
    });
  }

  for (const spoken of [
    { code: 'en', heading: 'Stay in the loop', field: 'Email address', button: 'Sign up', thanks: 'Thank you!',
      refused: 'Enter one valid email address.', title: 'Confirm your subscription', action: 'Yes, send me news', done: 'Subscription confirmed' },
    { code: 'es', heading: 'Mantente al día', field: 'Correo electrónico', button: 'Suscribirme', thanks: '¡Gracias!',
      refused: 'Introduce una dirección de correo electrónico válida.', title: 'Confirma tu suscripción',
      action: 'Sí, quiero recibir novedades', done: 'Suscripción confirmada' },
  ] as const) {
    test(`signs up and confirms in ${spoken.code}`, async ({ page }) => {
      test.setTimeout(90_000);
      const email = unique(`taal-${spoken.code}`);
      const changed = await watch();
      await page.context().addInitScript(code => localStorage.setItem('friendsquiz:language', code), spoken.code);
      await page.goto('/');
      const news = page.locator('#nieuws');
      await expect(news.getByRole('heading', { name: spoken.heading })).toBeVisible();
      const field = news.getByLabel(spoken.field, { exact: true });
      const submitButton = news.getByRole('button', { name: spoken.button, exact: true });

      await field.fill('someone@localhost');
      await submitButton.click();
      await expect(news.getByRole('alert')).toHaveText(spoken.refused);

      await field.fill(email);
      const [response] = await Promise.all([contactPost(page), submitButton.click()]);
      expect(response.request().postDataJSON()).toMatchObject({ language: spoken.code, source: 'website' });
      const token = tokenOf(await response.json());
      await expect(news.getByRole('status').getByRole('heading', { name: spoken.thanks })).toBeVisible();
      expect(await changed()).toEqual({ ...delta({ contacts: 1, pending: 1, website: 1, queued: 1 }), [spoken.code]: 1 });

      await page.goto(`/?contact=confirm&token=${token}`);
      await expect(page.getByRole('heading', { level: 1, name: spoken.title, exact: true })).toBeVisible();
      await page.getByRole('button', { name: spoken.action, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: spoken.done, exact: true })).toBeVisible();
      expect(await changed()).toEqual({ ...delta({ contacts: 1, confirmed: 1, website: 1 }), [spoken.code]: 1 });
    });
  }

  test('and the link pages stay readable in light and dark', async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const audit = new ContrastAudit(testInfo);
    for (const mode of ['light', 'dark'] as const) {
      // The page loads with the stored choice, so the dark pass only has to store it once.
      if (mode === 'dark') await page.evaluate(() => localStorage.setItem('roundmates:color-mode', 'dark'));
      const email = unique(`kleur-${mode}`);
      const inspect = async (state: string, selector: string) => {
        await audit.check(page, `${state} (${mode})`);
        expect(await violations(page, selector), `${state} (${mode})`).toEqual([]);
      };

      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      const news = page.locator('#nieuws');
      await news.scrollIntoViewIfNeeded();
      await inspect('footer form', '#nieuws');
      await news.getByLabel('E-mailadres', { exact: true }).fill('someone@localhost');
      await news.getByRole('button', { name: 'Aanmelden', exact: true }).click();
      await expect(news.getByRole('alert')).toBeVisible();
      await inspect('footer error', '#nieuws');
      await news.getByLabel('E-mailadres', { exact: true }).fill(email);
      const [response] = await Promise.all([contactPost(page), news.getByRole('button', { name: 'Aanmelden', exact: true }).click()]);
      const token = tokenOf(await response.json());
      await expect(news.getByRole('status').getByRole('heading', { name: 'Bedankt!' })).toBeVisible();
      await inspect('footer thanks', '#nieuws');

      const visit = async (query: string, button: string | null, heading: string, state: string) => {
        await page.goto(`/?contact=${query}`);
        if (button) {
          await inspect(`${state} question`, '.contact-page');
          await page.getByRole('button', { name: button, exact: true }).click();
        }
        await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
        await inspect(state, '.contact-page');
      };
      await visit(`confirm&token=${token}`, 'Ja, ik wil nieuws ontvangen', 'Aanmelding bevestigd', 'confirmed');
      await visit(`unsubscribe&token=${token}`, 'Alleen afmelden', 'Je bent afgemeld', 'unsubscribed');
      await visit(`delete&token=${token}`, 'Verwijder mijn gegevens', 'Je gegevens zijn verwijderd', 'deleted');
      await visit('confirm', null, 'Deze link werkt niet', 'invalid link');
    }
    await audit.finish();
  });
});

test.describe('the contact request', () => {
  test('answers alike whether or not an address is known, and ignores bots', async ({ request }) => {
    const changed = await watch();
    const email = unique('privacy');
    const first = await submit(request, { email });
    const token = tokenOf(first);
    // The same person gets the same answer however the address is typed, so nobody can find out who is on the list.
    expect(await submit(request, { email })).toEqual(first);
    expect(await submit(request, { email: ` ${email.toUpperCase()} ` })).toEqual(first);
    expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, nl: 1, queued: 1 }));

    const other = await submit(request, { email: unique('privacy-other') });
    expect(Object.keys(other).sort()).toEqual(Object.keys(first).sort());
    expect(other.devToken).not.toBe(token);
    expect(await changed()).toEqual(delta({ contacts: 2, pending: 2, website: 2, nl: 2, queued: 2 }));

    const trapped = await submit(request, { email: unique('bot'), leaveEmpty: 'https://spam.example' });
    expect(trapped).toMatchObject({ saved: true });
    expect(trapped.devToken ?? null).toBeNull();
    expect(await changed()).toEqual(delta({ contacts: 2, pending: 2, website: 2, nl: 2, queued: 2 }));
  });

  test('refuses what it cannot use without storing anything', async ({ request }) => {
    const changed = await watch();
    const valid = unique('refused');
    const cases: [string, Signup, string][] = [
      ['an empty address', { email: '' }, 'Vul één geldig e-mailadres in.'],
      ['words instead of an address', { email: 'not an address' }, 'Vul één geldig e-mailadres in.'],
      ['a host without a dot', { email: 'someone@localhost' }, 'Vul één geldig e-mailadres in.'],
      ['two addresses', { email: 'two@example.test, three@example.test' }, 'Vul één geldig e-mailadres in.'],
      ['a very long address', { email: `${'x'.repeat(250)}@example.test` }, 'Vul één geldig e-mailadres in.'],
      ['an unknown language', { email: valid, language: 'fr' }, 'Kies een geldige taal.'],
      ['an unknown source', { email: valid, source: 'poster' }, 'Kies waar je je aanmeldt.'],
      ['no purpose at all', { email: valid, accountInterest: false, marketing: false }, 'Kies waarvoor we je e-mailadres mogen bewaren.'],
    ];
    for (const [label, signup, message] of cases) {
      const response = await send(request, signup);
      expect(response.status(), label).toBe(400);
      expect(await problem(response), label).toBe(message);
    }
    expect(await changed()).toEqual(none);
  });

  test('is refused without the same-origin header on every endpoint', async ({ request }) => {
    const changed = await watch();
    const email = unique('foreign');
    const token = tokenOf(await submit(request, { email }));
    for (const [path, data] of [['/api/contacts', { email, language: 'nl', source: 'website', accountInterest: false, marketing: true, leaveEmpty: '' }],
      ['/api/contacts/confirm', { token }], ['/api/contacts/unsubscribe', { token }], ['/api/contacts/delete', { token }]] as const) {
      const response = await request.post(path, { data });
      expect(response.status(), path).toBe(403);
      expect(await problem(response), path).toBe('Dit verzoek is niet toegestaan.');
    }
    expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, nl: 1, queued: 1 }));
  });

  test('keeps an account interest apart from a news request', async ({ request }) => {
    const changed = await watch();
    await submit(request, { email: unique('account'), language: 'en', accountInterest: true, marketing: false });
    expect(await changed()).toEqual(delta({ contacts: 1, accounts: 1, en: 1, queued: 1 }));

    await submit(request, { email: unique('both'), language: 'es', source: 'participant', accountInterest: true, marketing: true });
    expect(await changed()).toEqual(delta({ contacts: 2, accounts: 2, pending: 1, participant: 1, en: 1, es: 1, queued: 2 }));
  });

  test('asks for a fresh confirmation when someone signs up again after unsubscribing', async ({ request }) => {
    const changed = await watch();
    const email = unique('returning');
    const token = tokenOf(await submit(request, { email }));
    expect(await outcome(request, token)).toBe('confirmed');
    expect((await link(request, 'unsubscribe', token)).status()).toBe(204);
    expect(await changed()).toEqual(delta({ unsubscribed: 1 }));

    const again = await submit(request, { email, language: 'en' });
    expect(again.devToken).toBe(token);
    expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, en: 1, queued: 1 }));
    expect(await outcome(request, token)).toBe('confirmed');
    expect(await changed()).toEqual(delta({ contacts: 1, confirmed: 1, website: 1, en: 1 }));
  });
});

test.describe('the links in the mails', () => {
  test('act on one address, change nothing when forged, and are dead after a deletion', async ({ request }) => {
    const changed = await watch();
    const email = unique('tokens');
    const token = tokenOf(await submit(request, { email, language: 'es' }));
    const [id] = token.split('.');
    const forged: [string, string | null | undefined][] = [
      ['nonsense', 'nonsense'], ['an empty token', ''], ['no token at all', undefined], ['a null token', null],
      ['a wrong secret', `${id}.${'A'.repeat(43)}`], ['an unknown address', bogusToken], ['trailing characters', `${token}x`],
    ];
    for (const action of ['confirm', 'unsubscribe', 'delete'] as const)
      for (const [label, forgery] of forged) {
        const response = await link(request, action, forgery);
        expect(response.status(), `${action} with ${label}`).toBe(404);
        expect(await problem(response), `${action} with ${label}`).toBe(invalidLink);
      }
    expect(await changed()).toEqual(delta({ contacts: 1, pending: 1, website: 1, es: 1, queued: 1 }));

    expect(await outcome(request, token)).toBe('confirmed');
    expect(await outcome(request, token)).toBe('already');
    expect((await link(request, 'unsubscribe', token)).status()).toBe(204);
    expect((await link(request, 'unsubscribe', token)).status()).toBe(204);
    expect(await outcome(request, token)).toBe('unavailable');
    expect(await changed()).toEqual(delta({ unsubscribed: 1 }));

    expect((await link(request, 'delete', token)).status()).toBe(204);
    expect(await changed()).toEqual(none);
    for (const action of ['confirm', 'unsubscribe', 'delete'] as const) {
      const response = await link(request, action, token);
      expect(response.status(), action).toBe(404);
      expect(await problem(response), action).toBe(invalidLink);
    }
  });
});

async function openRoom(playwright: Playwright, baseURL: string) {
  const quiz: Quiz = { title: 'Contactkaart', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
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
    read: async (token: string) => {
      const response = await (token === access.hostToken ? admin : guests).get(url, { headers: roomHeaders(token) });
      expect(response.status()).toBe(200);
      return response.text();
    },
    close: async () => {
      await admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf });
      await admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
      await guests.dispose();
    },
  };
}

type Room = Awaited<ReturnType<typeof openRoom>>;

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

function contactPosts(page: Page) {
  const posts: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/contacts') posts.push(request.postData() ?? '');
  });
  return posts;
}

test.describe('the card at the end of a quiz', () => {
  test.describe.configure({ mode: 'serial' });
  let room: Room;

  test.beforeAll(async ({ playwright, baseURL }) => { room = await openRoom(playwright, baseURL!); });
  test.afterAll(async () => { await room?.close(); });

  test('appears on the phone only once the quiz is over and keeps the address out of the room', async ({ browser, baseURL }) => {
    test.setTimeout(150_000);
    const email = unique('card');
    const changed = await watch();
    await room.control('start', 'open', 'close', 'reveal', 'leaderboard');
    const { page, context } = await phone(browser, baseURL!, room, 0, 'nl');
    const posts = contactPosts(page);
    try {
      await expect(page.getByRole('heading', { name: 'Zo staat het ervoor' })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.contact-card')).toHaveCount(0);

      await room.control('finish');
      await expect(page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      const card = page.locator('section.contact-card');
      await expect(card.getByRole('heading', { name: 'Bewaar je e-mailadres' })).toBeVisible();
      await card.scrollIntoViewIfNeeded();
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(await fits(page)).toBe(true);

      await card.getByLabel('E-mailadres', { exact: true }).fill(email);
      await card.getByRole('button', { name: 'Opslaan', exact: true }).click();
      await expect(card.getByRole('alert')).toHaveText('Kies waarvoor we je e-mailadres mogen bewaren.');
      expect(posts).toHaveLength(0);

      await card.getByRole('checkbox', { name: 'Bewaar mijn adres voor een Roundmates-account' }).check();
      await card.getByRole('checkbox', { name: 'Stuur mij nieuws, tips en aanbiedingen van Roundmates per e-mail' }).check();
      const [response] = await Promise.all([contactPost(page), card.getByRole('button', { name: 'Opslaan', exact: true }).click()]);
      expect(response.status()).toBe(200);
      expect(response.request().postDataJSON()).toEqual({ email, language: 'nl', source: 'participant', accountInterest: true, marketing: true, leaveEmpty: '' });
      await expect(card.getByRole('heading', { name: 'Bedankt!' })).toBeVisible();
      await expect(card.getByRole('status')).toContainText('Bevestigen per e-mail is nu niet beschikbaar');
      await expect(card.getByRole('status')).toContainText('Je e-mailadres is ook bewaard voor een Roundmates-account.');
      await expect(card.getByLabel('E-mailadres', { exact: true })).toHaveCount(0);
      expect(await fits(page)).toBe(true);
      expect(await changed()).toEqual(delta({ contacts: 1, accounts: 1, pending: 1, participant: 1, nl: 1, queued: 1 }));

      // Neither the room, nor the host's view of it, nor the host's session history may carry the address.
      const [local] = email.split('@');
      const bodies = [await room.read(room.players[0]), await room.read(room.players[1]), await room.read(room.hostToken), await room.read(room.screenToken),
        await (await admin.get(`/api/host/sessions/${room.code}`)).text(), await (await admin.get('/api/host/sessions')).text()];
      for (const body of bodies) {
        expect(body).not.toContain(email);
        expect(body).not.toContain(local);
      }
    } finally { await context.close(); }
  });

  test('stays off the TV and the host screen', async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
    const hostContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    try {
      const tv = await tvContext.newPage();
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      await expect(tv.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expect(tv.locator('.contact-card')).toHaveCount(0);

      await hostContext.addCookies(adminSession.cookies);
      await hostContext.addInitScript(({ code, host, screen }) => {
        localStorage.setItem(`friendsquiz:host:${code}`, host);
        localStorage.setItem(`friendsquiz:display:${code}`, screen);
      }, { code: room.code, host: room.hostToken, screen: room.screenToken });
      const host = await hostContext.newPage();
      await host.goto(`/?host=${room.code}`);
      await expect(host.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expect(host.locator('.contact-card')).toHaveCount(0);
    } finally {
      await tvContext.close();
      await hostContext.close();
    }
  });

  test('speaks the language of the phone and stays readable in light and dark', async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(180_000);
    const email = unique('tarjeta');
    const changed = await watch();
    const { page, context } = await phone(browser, baseURL!, room, 1, 'es');
    const audit = new ContrastAudit(testInfo);
    try {
      const card = page.locator('section.contact-card');
      await expect(card.getByRole('heading', { name: 'Guarda tu correo' })).toBeVisible({ timeout: 15_000 });
      await card.scrollIntoViewIfNeeded();
      expect(await fits(page)).toBe(true);
      await audit.check(page, 'finale card (light)');
      expect(await violations(page, '.contact-card')).toEqual([]);

      await page.evaluate(() => localStorage.setItem('roundmates:color-mode', 'dark'));
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(card.getByRole('heading', { name: 'Guarda tu correo' })).toBeVisible({ timeout: 15_000 });
      await card.scrollIntoViewIfNeeded();
      await audit.check(page, 'finale card (dark)');
      expect(await violations(page, '.contact-card')).toEqual([]);

      await card.getByLabel('Correo electrónico', { exact: true }).fill(email);
      await card.getByRole('checkbox', { name: 'Guarda mi dirección para una cuenta de Roundmates' }).check();
      const [response] = await Promise.all([contactPost(page), card.getByRole('button', { name: 'Guardar', exact: true }).click()]);
      expect(response.request().postDataJSON()).toEqual({ email, language: 'es', source: 'participant', accountInterest: true, marketing: false, leaveEmpty: '' });
      await expect(card.getByRole('heading', { name: '¡Gracias!' })).toBeVisible();
      await expect(card.getByRole('status')).toContainText('Tu correo se ha guardado para una cuenta de Roundmates.');
      await expect(card.getByRole('status')).toContainText('Ahora mismo no se pueden enviar correos');
      expect(await fits(page)).toBe(true);
      expect(await changed()).toEqual(delta({ contacts: 1, accounts: 1, es: 1, queued: 1 }));
      await audit.check(page, 'finale card done (dark)');
      expect(await violations(page, '.contact-card')).toEqual([]);
      await audit.finish();
    } finally { await context.close(); }
  });
});

type Quizmaster = { name: string; host: APIRequestContext };

async function signUp(playwright: Playwright, baseURL: string | undefined, displayName: string): Promise<Quizmaster> {
  const name = `contacts-${Math.random().toString(36).slice(2, 8)}`;
  const host = await playwright.request.newContext({ baseURL });
  await confirmSignup(host, await host.post('/api/host/account/request', { headers: csrf, data: {
    name, displayName, password, email: `${name}@example.test`, message: 'Ik test de contactlijsten met een eigen account.' } }));
  expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
  expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  return { name, host };
}

async function signOff({ name, host }: Quizmaster) {
  const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
  if (accounts.find(account => account.name === name)?.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
  await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
  await host.dispose();
}

test.describe('the Contacten tab', () => {
  test('shows counts only, exports the two lists and erases an address on request', async ({ page, request }, testInfo) => {
    test.setTimeout(180_000);
    const changed = await watch();
    const fortnight = async () => (await summary()).days.reduce((sum, day) => sum + day.contacts, 0);
    const before = await fortnight();
    const confirmed = unique('confirmed');
    const formula = unique('=sum+x');
    const interested = unique('interested');
    const waiting = unique('waiting');
    for (const email of [confirmed, formula]) expect(await outcome(request, tokenOf(await submit(request, { email })))).toBe('confirmed');
    await submit(request, { email: interested, language: 'en', source: 'participant', accountInterest: true, marketing: false });
    await submit(request, { email: waiting });
    const created = delta({ contacts: 4, accounts: 1, confirmed: 2, pending: 1, queued: 2, website: 3, nl: 3, en: 1 });
    expect(await changed()).toEqual(created);
    expect(await fortnight()).toBe(before + 4);

    await page.context().addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
    await page.context().addCookies(adminSession.cookies);
    await page.goto('/?host=admin&tab=contacts');
    await expect(page.getByRole('tab', { name: 'Contacten', selected: true })).toBeVisible();
    const panel = page.locator('#admin-panel-contacts');
    await expect(panel.getByRole('heading', { name: 'Contacten en toestemmingen' })).toBeVisible();

    const figure = (label: string) => panel.locator('.admin-kpi').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').first();
    const now = await summary();
    const shown = tally(now);
    for (const [label, value] of Object.entries({
      'Contacten': shown.contacts, 'Bevestigd voor nieuws': shown.confirmed, 'Wacht op bevestiging': shown.pending, 'Afgemeld': shown.unsubscribed,
      'Interesse in een account': shown.accounts, 'Mails in de wachtrij': shown.queued, 'Via deelnemers': shown.participant,
      'Via de website': shown.website, 'Nederlands': shown.nl, 'English': shown.en, 'Español': shown.es,
    })) await expect(figure(label), label).toHaveText(String(value));
    await expect(panel.locator('.admin-bars > li')).toHaveCount(14);
    expect(now.emailEnabled).toBe(false);
    await expect(panel.getByText('E-mail is niet ingesteld op deze omgeving.')).toBeVisible();
    // Addresses leave the system through the exports only, never through the counts.
    expect(JSON.stringify(now)).not.toContain('@');
    await expect(panel).not.toContainText('@example.test');

    const audit = new ContrastAudit(testInfo);
    await audit.check(page, 'admin/contacten (light)');
    expect(await violations(page, '#admin-panel-contacts')).toEqual([]);

    const download = async (name: string) => {
      const [file] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name }).click()]);
      return { filename: file.suggestedFilename(), lines: readFileSync(await file.path(), 'utf8').replace(/^\uFEFF/, '').split('\r\n') };
    };
    const header = 'email,language,marketing,marketing_source,marketing_confirmed_utc,consent_version,account_interest,account_utc';
    const rowOf = (lines: string[], quoted: string) => lines.find(line => line.startsWith(`"${quoted}"`));

    const news = await download('Nieuwslijst downloaden (CSV)');
    expect(news.filename).toBe(`roundmates-marketing-${utcDate()}.csv`);
    expect(news.lines[0]).toBe(header);
    expect(news.lines.at(-1)).toBe('');
    expect(rowOf(news.lines, confirmed)).toMatch(new RegExp(`^"${escapeRegExp(confirmed)}","nl","confirmed","website","${utcMoment}","\\d{4}-\\d{2}-\\d{2}",false,""$`));
    // A spreadsheet would run an address that starts with = as a formula, so it is exported as text.
    expect(rowOf(news.lines, `'${formula}`)).toMatch(new RegExp(`^"'${escapeRegExp(formula)}","nl","confirmed","website","${utcMoment}"`));
    expect(news.lines.filter(line => line.includes(interested) || line.includes(waiting))).toEqual([]);

    const accounts = await download('Accountlijst downloaden (CSV)');
    expect(accounts.filename).toBe(`roundmates-accounts-${utcDate()}.csv`);
    expect(accounts.lines[0]).toBe(header);
    expect(rowOf(accounts.lines, interested)).toMatch(new RegExp(`^"${escapeRegExp(interested)}","en","none",.*,true,"${utcMoment}"$`));
    expect(accounts.lines.filter(line => line.includes(confirmed) || line.includes(waiting) || line.includes(formula))).toEqual([]);

    const exported = await admin.get('/api/host/admin/contacts/export?audience=marketing');
    expect(exported.status()).toBe(200);
    expect(exported.headers()['content-type']).toContain('text/csv');
    expect(exported.headers()['content-disposition']).toContain(`roundmates-marketing-${utcDate()}.csv`);
    for (const query of ['?audience=everyone', '']) {
      const refused = await admin.get(`/api/host/admin/contacts/export${query}`);
      expect(refused.status(), query).toBe(400);
      expect(await problem(refused), query).toBe('Kies welke lijst je wilt exporteren.');
    }

    const form = panel.locator('form.admin-erase');
    let asked = '';
    page.once('dialog', dialog => { asked = dialog.message(); void dialog.accept(); });
    await form.getByLabel('E-mailadres', { exact: true }).fill(confirmed.toUpperCase());
    await form.getByRole('button', { name: 'Adres verwijderen' }).click();
    await expect(panel.getByText('Het adres is verwijderd.')).toBeVisible();
    expect(asked).toBe('Dit adres en alle bijbehorende toestemmingen definitief verwijderen?');
    expect(await changed()).toEqual(delta({ contacts: 3, accounts: 1, confirmed: 1, pending: 1, queued: 2, website: 2, nl: 2, en: 1 }));
    await expect(figure('Contacten')).toHaveText(String(tally(await summary()).contacts));

    page.once('dialog', dialog => void dialog.accept());
    await form.getByLabel('E-mailadres', { exact: true }).fill(confirmed);
    await form.getByRole('button', { name: 'Adres verwijderen' }).click();
    await expect(panel.getByRole('alert')).toHaveText('Dit e-mailadres staat niet op de lijst.');
    expect(await changed()).toEqual(delta({ contacts: 3, accounts: 1, confirmed: 1, pending: 1, queued: 2, website: 2, nl: 2, en: 1 }));

    await page.evaluate(() => localStorage.setItem('roundmates:color-mode', 'dark'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(panel.getByRole('heading', { name: 'Contacten en toestemmingen' })).toBeVisible();
    await audit.check(page, 'admin/contacten (dark)');
    expect(await violations(page, '#admin-panel-contacts')).toEqual([]);
    await audit.finish();
  });

  test('is closed to quizmasters and anonymous visitors', async ({ playwright, baseURL, request }) => {
    const quizmaster = await signUp(playwright, baseURL, 'Contact Tester');
    try {
      for (const [who, api] of [['a quizmaster', quizmaster.host], ['an anonymous visitor', request]] as const) {
        const attempts = [
          await api.get('/api/host/admin/contacts'),
          await api.get('/api/host/admin/contacts/export?audience=marketing'),
          await api.post('/api/host/admin/contacts/delete', { headers: csrf, data: { email: 'nobody@example.test' } }),
        ];
        for (const response of attempts) expect(response.status(), `${who}: ${response.url()}`).toBe(403);
      }
    } finally { await signOff(quizmaster); }
  });
});
