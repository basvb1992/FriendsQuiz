import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import type { ChatSummary, ChatView, HostAccount, SavedQuiz, SupportItem } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';
import { approveAndSetPassword, confirmSignup } from './support/account-signup';
import { answerConfirm } from './support/confirm';

// "Hulp vragen": the quizmaster asks the administrators for help with a message, the two sides talk about that quiz, and the quizmaster
// can stop the help at any time. Every test makes its own quizmasters, because the server is shared with the other specs.

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';
const notShared = 'Deze quiz wordt niet (meer) met beheerders gedeeld.';
const noQuiz = 'Quiz niet gevonden.';
const adminOnly = 'Alleen de beheerder kan quizmasters beheren.';
const signIn = 'Meld je aan als quizmaster.';

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
});

test.afterAll(async () => { await admin.dispose(); });

const unique = (label: string) => `${label} ${Math.random().toString(36).slice(2, 8)}`;

const plainQuiz = (title: string) => ({
  title, language: 'nl', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
  rounds: [{ name: 'Boerderij', description: '', multiplier: 1, questions: [
    { text: 'Welk dier hoor je?', mode: 'trivia', seconds: 25, doublePoints: false, unanimityBonus: false, answers: ['Koe', 'Paard', 'Schaap'],
      excludedNames: [], correctAnswer: 'Koe' },
    { text: 'Hoeveel poten heeft een spin?', mode: 'trivia', seconds: 25, doublePoints: false, unanimityBonus: false, answers: ['6', '8', '10'],
      excludedNames: [], correctAnswer: '8' },
  ] }],
});

type Quizmaster = { name: string; displayName: string; host: APIRequestContext };

async function signUp(playwright: PlaywrightWorkerArgs['playwright'], baseURL: string | undefined, label: string): Promise<Quizmaster> {
  const name = `chat-${Math.random().toString(36).slice(2, 8)}`;
  const displayName = unique(label);
  const host = await playwright.request.newContext({ baseURL });
  await confirmSignup(host, await host.post('/api/host/account/request', { headers: csrf, data: {
    name, displayName, email: `${name}@example.test`, message: 'Ik test het gesprek met beheerders met een eigen account.' } }));
  await approveAndSetPassword(admin, host, name, password);
  expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  return { name, displayName, host };
}

async function dismiss(...people: Quizmaster[]) {
  for (const person of people) {
    const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
    const state = accounts.find(account => account.name === person.name)?.state;
    if (state === 'requested') await admin.post(`/api/host/accounts/${person.name}/decline`, { headers: csrf });
    if (state === 'active' || state === 'pending') await admin.delete(`/api/host/accounts/${person.name}`, { headers: csrf });
    await admin.delete(`/api/host/accounts/${person.name}/data`, { headers: csrf });
    await person.host.dispose();
  }
}

async function team(playwright: PlaywrightWorkerArgs['playwright'], baseURL: string | undefined, ...labels: string[]) {
  const people: Quizmaster[] = [];
  try {
    for (const label of labels) people.push(await signUp(playwright, baseURL, label));
  } catch (error) {
    await dismiss(...people);
    throw error;
  }
  return people;
}

async function keep(host: APIRequestContext, quiz: object) {
  const response = await host.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(response.status()).toBe(200);
  return await response.json() as SavedQuiz;
}

async function expectProblem(response: APIResponse, status: number, title: string) {
  expect(response.status()).toBe(status);
  expect(await response.json()).toMatchObject({ status, title });
}

const ownerChat = (id: string) => `/api/host/quizzes/${id}/support-chat`;
const adminChat = (owner: string, id: string) => `/api/host/admin/support/${owner}/${id}/chat`;
const view = async (response: APIResponse) => { expect(response.status()).toBe(200); return await response.json() as ChatView; };
const texts = (chat: ChatView) => chat.messages.filter(message => message.kind === 'message').map(message => message.text);
const kinds = (chat: ChatView) => chat.messages.map(message => message.kind);

const ask = async (owner: Quizmaster, id: string, text: string) => {
  const response = await owner.host.post(`${ownerChat(id)}/request`, { headers: csrf, data: { text } });
  expect(response.status()).toBe(200);
  return await response.json() as { chat: ChatView; saved: SavedQuiz };
};
const write = (owner: Quizmaster, id: string, text: string) => owner.host.post(ownerChat(id), { headers: csrf, data: { text } });
const reply = (owner: string, id: string, text: string) => admin.post(adminChat(owner, id), { headers: csrf, data: { text } });
const stopHelp = async (owner: Quizmaster, id: string) =>
  expect((await owner.host.put(`/api/host/quizzes/${id}/admin-help`, { headers: csrf, data: { enabled: false } })).status()).toBe(200);
const summaryOf = async (owner: Quizmaster, id: string) =>
  (await (await owner.host.get('/api/host/support-chats')).json() as ChatSummary[]).find(item => item.quizId.toLowerCase() === id.toLowerCase());
const queue = async (owner: string) =>
  (await (await admin.get('/api/host/admin/support')).json() as SupportItem[]).filter(item => item.owner === owner);

test.describe('the conversation behind Hulp vragen', () => {
  test('asking for help shares the quiz and starts the conversation; both sides write, read and mark it resolved', async ({ playwright, baseURL }) => {
    const [anna] = await team(playwright, baseURL, 'Anna');
    try {
      const saved = await keep(anna.host, plainQuiz(unique('Hulp')));
      expect(saved.adminHelp?.enabled ?? false).toBe(false);
      expect(await view(await anna.host.get(ownerChat(saved.id)))).toMatchObject({ exists: false, helpOn: false, canPost: false, messages: [] });
      await expectProblem(await anna.host.post(`${ownerChat(saved.id)}/request`, { headers: csrf, data: { text: '  \u0000 ' } }), 400, 'Schrijf eerst een bericht.');
      expect((await queue(anna.name))).toEqual([]);

      const asked = await ask(anna, saved.id, 'Ronde 2 voelt te moeilijk.\u0000 Kun je meekijken?\u202E');
      expect(asked.saved.adminHelp).toMatchObject({ enabled: true });
      expect(kinds(asked.chat)).toEqual(['requested', 'message']);
      expect(texts(asked.chat)).toEqual(['Ronde 2 voelt te moeilijk. Kun je meekijken?']);
      expect(asked.chat.messages[1]).toMatchObject({ role: 'owner', mine: true });
      expect(asked.chat).toMatchObject({ exists: true, helpOn: true, canPost: true, status: 'open' });

      // The administrators see the request with the first message, and it is new for them until they read it.
      const [item] = await queue(anna.name);
      expect(item.chat).toMatchObject({ unread: true, resolved: false, lastRole: 'owner', snippet: 'Ronde 2 voelt te moeilijk. Kun je meekijken?' });
      const seen = await view(await admin.get(adminChat(anna.name, saved.id)));
      expect(texts(seen)).toEqual(['Ronde 2 voelt te moeilijk. Kun je meekijken?']);
      expect(seen.messages.every(message => !message.mine)).toBe(true);
      expect((await queue(anna.name))[0].chat?.unread).toBe(false);

      // The answer is new for the quizmaster.
      expect(await summaryOf(anna, saved.id)).toMatchObject({ unread: false });
      const answered = await view(await reply(anna.name, saved.id, 'Ik kijk even mee.'));
      expect(answered.messages.at(-1)).toMatchObject({ role: 'admin', mine: true, text: 'Ik kijk even mee.' });
      expect(await summaryOf(anna, saved.id)).toMatchObject({ unread: true, lastRole: 'admin', snippet: 'Ik kijk even mee.' });
      const read = await view(await anna.host.get(ownerChat(saved.id)));
      expect(texts(read)).toEqual(['Ronde 2 voelt te moeilijk. Kun je meekijken?', 'Ik kijk even mee.']);
      expect(read.messages.at(-1)).toMatchObject({ role: 'admin', mine: false });
      expect(await summaryOf(anna, saved.id)).toMatchObject({ unread: false });

      // Reading only what is new: the server answers with the tail since a moment, never with a gap.
      const tail = await view(await anna.host.get(`${ownerChat(saved.id)}?after=${encodeURIComponent(read.messages.at(-1)!.at)}`));
      expect(texts(tail)).toContain('Ik kijk even mee.');

      // Either side marks it resolved; nobody writes until it is reopened, and it stays readable.
      expect((await view(await admin.put(`${adminChat(anna.name, saved.id)}/status`, { headers: csrf, data: { status: 'resolved' } }))).status).toBe('resolved');
      await expectProblem(await write(anna, saved.id, 'Nog een vraag'), 409, 'Dit gesprek is opgelost. Heropen het om verder te praten.');
      await expectProblem(await reply(anna.name, saved.id, 'Nog iets'), 409, 'Dit gesprek is opgelost. Heropen het om te antwoorden.');
      expect((await queue(anna.name))[0].chat).toMatchObject({ resolved: true });
      expect((await view(await anna.host.put(`${ownerChat(saved.id)}/status`, { headers: csrf, data: { status: 'open' } }))).status).toBe('open');
      expect((await write(anna, saved.id, 'Nog een vraag')).status()).toBe(200);
      await expectProblem(await anna.host.put(`${ownerChat(saved.id)}/status`, { headers: csrf, data: { status: 'maybe' } }), 400, 'Kies open of opgelost.');
    } finally { await dismiss(anna); }
  });

  test('stopping the help closes the door for administrators at once and keeps the history for the quizmaster', async ({ playwright, baseURL }) => {
    const [anna] = await team(playwright, baseURL, 'Anna');
    try {
      const saved = await keep(anna.host, plainQuiz(unique('Stoppen')));
      await ask(anna, saved.id, 'Kun je mijn quiz nakijken?');
      await reply(anna.name, saved.id, 'Natuurlijk.');
      expect((await admin.get(`/api/host/admin/support/${anna.name}/${saved.id}`)).status()).toBe(200);

      await stopHelp(anna, saved.id);
      await expectProblem(await admin.get(adminChat(anna.name, saved.id)), 404, notShared);
      await expectProblem(await reply(anna.name, saved.id, 'Nog even?'), 404, notShared);
      await expectProblem(await admin.put(`${adminChat(anna.name, saved.id)}/status`, { headers: csrf, data: { status: 'resolved' } }), 404, notShared);
      await expectProblem(await admin.get(`/api/host/admin/support/${anna.name}/${saved.id}`), 404, notShared);
      expect(await queue(anna.name)).toEqual([]);

      // An administrator who still had the quiz open cannot save it either.
      const stale = await anna.host.get('/api/host/quizzes');
      const current = (await stale.json() as SavedQuiz[]).find(item => item.id === saved.id)!;
      await expectProblem(await admin.put(`/api/host/admin/support/${anna.name}/${saved.id}`, {
        headers: { ...csrf, 'If-Match': current.version }, data: current.quiz }), 404, notShared);

      // The quizmaster keeps reading, cannot write, and sees how it ended.
      const kept = await view(await anna.host.get(ownerChat(saved.id)));
      expect(texts(kept)).toEqual(['Kun je mijn quiz nakijken?', 'Natuurlijk.']);
      expect(kinds(kept).at(-1)).toBe('stopped');
      expect(kept).toMatchObject({ exists: true, helpOn: false, canPost: false });
      await expectProblem(await write(anna, saved.id, 'Hallo?'), 409, 'De hulp van beheerders staat uit. Vraag eerst opnieuw hulp.');
      await expectProblem(await anna.host.put(`${ownerChat(saved.id)}/status`, { headers: csrf, data: { status: 'resolved' } }), 409, 'De hulp van beheerders staat uit.');

      // Asking again continues the same conversation; the old messages are still there and the administrators are back in.
      const again = await ask(anna, saved.id, 'Toch nog een vraag.');
      expect(texts(again.chat)).toEqual(['Kun je mijn quiz nakijken?', 'Natuurlijk.', 'Toch nog een vraag.']);
      expect(kinds(again.chat)).toEqual(['requested', 'message', 'message', 'stopped', 'requested', 'message']);
      expect(texts(await view(await admin.get(adminChat(anna.name, saved.id)))).at(-1)).toBe('Toch nog een vraag.');

      // Switching the sharing off in the editor is the same thing as the button.
      await stopHelp(anna, saved.id);
      await expectProblem(await admin.get(adminChat(anna.name, saved.id)), 404, notShared);
    } finally { await dismiss(anna); }
  });

  test('only the quizmaster and, while help is on, administrators can reach a conversation', async ({ playwright, baseURL }) => {
    const [anna, bram, cato] = await team(playwright, baseURL, 'Anna', 'Bram', 'Cato');
    const anonymous = await playwright.request.newContext({ baseURL });
    try {
      const saved = await keep(anna.host, plainQuiz(unique('Privé')));
      expect((await anna.host.post(`/api/host/quizzes/${saved.id}/collaborators`, { headers: csrf, data: { name: bram.name } })).status()).toBe(200);
      await ask(anna, saved.id, 'Alleen voor beheerders.');
      await reply(anna.name, saved.id, 'Begrepen.');

      for (const stranger of [bram, cato]) {
        await expectProblem(await stranger.host.get(ownerChat(saved.id)), 404, noQuiz);
        await expectProblem(await write(stranger, saved.id, 'Ik kijk mee'), 404, noQuiz);
        await expectProblem(await stranger.host.post(`${ownerChat(saved.id)}/request`, { headers: csrf, data: { text: 'Ik ook' } }), 404, noQuiz);
        await expectProblem(await stranger.host.put(`${ownerChat(saved.id)}/status`, { headers: csrf, data: { status: 'resolved' } }), 404, noQuiz);
        await expectProblem(await stranger.host.delete(ownerChat(saved.id), { headers: csrf }), 404, noQuiz);
        await expectProblem(await stranger.host.get(adminChat(anna.name, saved.id)), 403, adminOnly);
        await expectProblem(await stranger.host.post(adminChat(anna.name, saved.id), { headers: csrf, data: { text: 'Beheerder' } }), 403, adminOnly);
        expect(await (await stranger.host.get('/api/host/support-chats')).json()).toEqual([]);
      }
      expect(texts(await view(await anna.host.get(ownerChat(saved.id))))).toEqual(['Alleen voor beheerders.', 'Begrepen.']);

      await expectProblem(await anonymous.get(ownerChat(saved.id)), 401, signIn);
      await expectProblem(await anonymous.post(ownerChat(saved.id), { headers: csrf, data: { text: 'Hoi' } }), 401, signIn);
      await expectProblem(await anonymous.get(adminChat(anna.name, saved.id)), 403, adminOnly);
      await expectProblem(await anonymous.post(adminChat(anna.name, saved.id), { headers: csrf, data: { text: 'Hoi' } }), 403, adminOnly);

      // Writes need the request header of the app, from either side.
      await expectProblem(await anna.host.post(ownerChat(saved.id), { data: { text: 'Zonder header' } }), 403, 'Dit verzoek is niet toegestaan.');
      await expectProblem(await anna.host.post(`${ownerChat(saved.id)}/request`, { data: { text: 'Zonder header' } }), 403, 'Dit verzoek is niet toegestaan.');
      await expectProblem(await admin.post(adminChat(anna.name, saved.id), { data: { text: 'Zonder header' } }), 403, 'Dit verzoek is niet toegestaan.');
      await expectProblem(await anna.host.delete(ownerChat(saved.id)), 403, 'Dit verzoek is niet toegestaan.');

      // The quiz of somebody else, a made-up quizmaster and a quiz that is not shared give the administrator nothing.
      const other = await keep(bram.host, plainQuiz(unique('Bram')));
      await expectProblem(await admin.get(adminChat(bram.name, other.id)), 404, notShared);
      await expectProblem(await admin.get(adminChat(bram.name, saved.id)), 404, notShared);
      expect((await admin.get(adminChat('niemand-bestaat', saved.id))).status()).toBe(404);
      // An administrator is no quizmaster in this conversation.
      expect((await admin.get(ownerChat(saved.id))).status()).toBe(400);
      expect(await (await admin.get('/api/host/support-chats')).json()).toEqual([]);

      // The queue only lists the quiz of the quizmaster who asked.
      expect((await queue(anna.name)).map(item => item.id)).toEqual([saved.id]);
      expect(await queue(bram.name)).toEqual([]);
    } finally {
      await anonymous.dispose();
      await dismiss(anna, bram, cato);
    }
  });

  test('keeps messages plain and within their limits', async ({ playwright, baseURL }) => {
    const [anna] = await team(playwright, baseURL, 'Anna');
    try {
      const saved = await keep(anna.host, plainQuiz(unique('Grenzen')));
      const hostile = '<img src=x onerror=alert(1)> &amp; <b>vet</b>';
      const first = await ask(anna, saved.id, `  ${hostile}\t\u200B\u0007\r\n\r\n\r\n\r\nregel twee  `);
      expect(texts(first.chat)).toEqual([`${hostile.replace('\t', ' ')}\n\nregel twee`]);

      const longest = 'x'.repeat(1000);
      expect((await write(anna, saved.id, longest)).status()).toBe(200);
      await expectProblem(await write(anna, saved.id, `${longest}y`), 400, 'Een bericht mag maximaal 1000 tekens bevatten.');
      await expectProblem(await write(anna, saved.id, ' \n\t '), 400, 'Schrijf eerst een bericht.');
      await expectProblem(await reply(anna.name, saved.id, `${longest}y`), 400, 'Een bericht mag maximaal 1000 tekens bevatten.');

      // One person writes at most ten messages a minute: the request, the long one and eight more fill it, the next one waits.
      for (let count = 3; count <= 10; count++) expect((await write(anna, saved.id, `Bericht ${count}`)).status()).toBe(200);
      await expectProblem(await write(anna, saved.id, 'Bericht 11'), 429, 'Je verstuurt te snel berichten. Wacht even en probeer het opnieuw.');
      // The other side has its own allowance.
      expect((await reply(anna.name, saved.id, 'De beheerder mag nog wel')).status()).toBe(200);
      expect(texts(await view(await anna.host.get(ownerChat(saved.id)))).filter(Boolean)).toHaveLength(11);
    } finally { await dismiss(anna); }
  });

  test('is removed with the quiz, and can be cleared once the help is off', async ({ playwright, baseURL }) => {
    const [anna] = await team(playwright, baseURL, 'Anna');
    try {
      const kept = await keep(anna.host, plainQuiz(unique('Wissen')));
      await ask(anna, kept.id, 'Hallo beheerders');
      await expectProblem(await anna.host.delete(ownerChat(kept.id), { headers: csrf }), 409, 'Stop eerst de hulp van beheerders om het gesprek te wissen.');
      await stopHelp(anna, kept.id);
      expect((await anna.host.delete(ownerChat(kept.id), { headers: csrf })).status()).toBe(204);
      expect(await view(await anna.host.get(ownerChat(kept.id)))).toMatchObject({ exists: false, messages: [], helpOn: false });
      expect(await summaryOf(anna, kept.id)).toBeUndefined();
      // Starting over works as for a quiz that never had a conversation.
      expect(kinds((await ask(anna, kept.id, 'Opnieuw')).chat)).toEqual(['requested', 'message']);

      const doomed = await keep(anna.host, plainQuiz(unique('Weg')));
      await ask(anna, doomed.id, 'Dit verdwijnt met de quiz');
      expect((await anna.host.delete(`/api/host/quizzes/${doomed.id}`, { headers: csrf })).status()).toBe(204);
      await expectProblem(await anna.host.get(ownerChat(doomed.id)), 404, noQuiz);
      await expectProblem(await admin.get(adminChat(anna.name, doomed.id)), 404, notShared);
      expect(await summaryOf(anna, doomed.id)).toBeUndefined();
      expect((await queue(anna.name)).map(item => item.id)).toEqual([kept.id]);

      // The conversation of a deleted account goes with the account.
      await admin.delete(`/api/host/accounts/${anna.name}`, { headers: csrf });
      expect((await admin.delete(`/api/host/accounts/${anna.name}/data`, { headers: csrf })).status()).toBeLessThan(300);
      expect(await queue(anna.name)).toEqual([]);
    } finally { await dismiss(anna); }
  });
});

type Language = 'nl' | 'en' | 'es';

async function visit(page: Page, route: string, who: 'admin' | Quizmaster = 'admin', language: Language = 'nl') {
  await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  await page.context().addInitScript(() => localStorage.setItem('roundmates:assistant-auto-apply', 'off'));
  await page.context().addCookies((who === 'admin' ? adminSession : await who.host.storageState()).cookies);
  await page.goto(route);
}

// The administrator and the quizmaster work in two browsers at the same time.
async function second(browser: Browser, baseURL: string | undefined, width = 1280, height = 800) {
  const context = await browser.newContext({ baseURL, viewport: { width, height }, reducedMotion: 'reduce' });
  return { context, page: await context.newPage() };
}

const quizCard = (page: Page, saved: SavedQuiz) => page.locator(`li.quiz-card[aria-labelledby="quiz-title-${saved.id}"]`);
const helpDialog = (page: Page) => page.getByRole('dialog', { name: 'Hulp van beheerders' });
const conversation = (page: Page) => helpDialog(page).getByRole('log', { name: 'Gesprek met beheerders' });
const supportDesk = (page: Page) => page.locator('#support');
const supportCard = (page: Page, title: string) => supportDesk(page).locator('li.support-card')
  .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const panel = (page: Page) => page.locator('.chat-panel');

async function findInQueue(page: Page, title: string) {
  await supportDesk(page).getByLabel('Zoeken').fill(title);
  await expect(supportCard(page, title)).toBeVisible();
}

test.describe('the conversation in the browser', () => {
  test.use({ actionTimeout: 20_000 });

  test('a quizmaster asks for help in the library, the administrator answers next to the quiz and the quizmaster stops the help', async ({ page, browser, playwright, baseURL }) => {
    test.setTimeout(180_000);
    const [anna] = await team(playwright, baseURL, 'Anna');
    const desk = await second(browser, baseURL);
    const adminPage = desk.page;
    try {
      const title = unique('Gesprek');
      const saved = await keep(anna.host, plainQuiz(title));
      await visit(page, '/?host=dashboard', anna);
      const card = quizCard(page, saved);
      await expect(card).toBeVisible();
      await expect(card.getByText('Beheerders mogen meekijken')).toHaveCount(0);

      // The button is on the card itself; nothing is sent until the quizmaster has written why.
      await card.getByRole('button', { name: 'Hulp vragen', exact: true }).click();
      await expect(helpDialog(page)).toBeVisible();
      await expect(helpDialog(page).getByRole('button', { name: 'Hulp stoppen' })).toHaveCount(0);
      const send = helpDialog(page).getByRole('button', { name: 'Hulp vragen', exact: true });
      await expect(send).toBeDisabled();
      const message = 'Ronde 1 voelt te makkelijk <b>en</b> de tweede vraag klopt niet.';
      await helpDialog(page).getByLabel('Waar wil je hulp bij?').fill(message);
      await expect(helpDialog(page).getByText(`${message.length}/1000`)).toBeVisible();
      await send.click();
      await expect(helpDialog(page).getByRole('status')).toContainText('Hulp gevraagd');
      await expect(conversation(page).getByRole('listitem').filter({ hasText: 'Hulp gevraagd' })).toBeVisible();
      const own = conversation(page).locator('li.chat-message');
      await expect(own).toHaveCount(1);
      await expect(own).toContainText('Ronde 1 voelt te makkelijk <b>en</b> de tweede vraag klopt niet.');
      await expect(own.locator('b')).toHaveCount(0);
      await expect(own).toContainText('Jij');
      await expect(helpDialog(page).getByRole('button', { name: 'Hulp stoppen' })).toBeVisible();
      expect((await queue(anna.name)).map(item => item.id)).toEqual([saved.id]);
      await helpDialog(page).getByRole('button', { name: 'Sluiten' }).click();
      await expect(helpDialog(page)).toBeHidden();
      await expect(card.getByText('Beheerders mogen meekijken')).toBeVisible();
      await expect(card.getByRole('button', { name: 'Gesprek met beheerders', exact: true })).toBeVisible();

      // The administrator finds the request with the message and opens the quiz with the conversation beside it.
      await visit(adminPage, '/?host=admin&tab=support');
      await findInQueue(adminPage, title);
      const entry = supportCard(adminPage, title);
      await expect(entry).toContainText('Nieuw bericht');
      await expect(entry.locator('.support-chat-last')).toContainText('Ronde 1 voelt te makkelijk <b>en</b> de tweede vraag klopt niet.');
      await entry.getByRole('button', { name: `Quiz openen: ${title}`, exact: true }).click();
      await expect(adminPage.locator('#support-banner')).toBeVisible();
      await expect(panel(adminPage)).toHaveAttribute('open', '');
      await expect(panel(adminPage).getByRole('log')).toContainText('Ronde 1 voelt te makkelijk');
      await expect(panel(adminPage).getByRole('log').locator('b')).toHaveCount(0);
      const editorBox = await adminPage.locator('#quiz-editor').boundingBox();
      const panelBox = await panel(adminPage).boundingBox();
      expect(panelBox!.x, 'the conversation sits beside the editor').toBeGreaterThan(editorBox!.x + editorBox!.width - 2);
      await panel(adminPage).getByLabel('Je antwoord aan de quizmaster').fill('Ik kijk even mee: welke vraag klopt niet?');
      await panel(adminPage).getByRole('button', { name: 'Verstuur', exact: true }).click();
      await expect(panel(adminPage).locator('li.chat-message[data-mine]')).toContainText('Ik kijk even mee');

      // The quizmaster sees it without reloading when the conversation is open, and on the card with a dot when it is not.
      await page.reload();
      await expect(card.getByRole('button', { name: /^Gesprek met beheerders\s*Nieuw bericht$/ })).toBeVisible();
      await card.getByRole('button', { name: /^Gesprek met beheerders/ }).click();
      await expect(conversation(page)).toContainText('welke vraag klopt niet?');
      await expect(conversation(page).locator('li.chat-message[data-role="admin"]')).toContainText('Beheerder');
      await helpDialog(page).getByLabel('Je bericht aan de beheerders').fill('De tweede vraag: spinnen hebben 8 poten.');
      await helpDialog(page).getByRole('button', { name: 'Verstuur', exact: true }).click();
      await expect(conversation(page)).toContainText('spinnen hebben 8 poten');
      await expect(panel(adminPage).getByRole('log')).toContainText('spinnen hebben 8 poten', { timeout: 25_000 });

      // Resolved by the administrator, reopened by the quizmaster.
      await panel(adminPage).getByRole('button', { name: 'Markeer als opgelost' }).click();
      await expect(panel(adminPage).locator('.notice').getByText('Opgelost gemarkeerd')).toBeVisible();
      await expect(helpDialog(page).getByText('gemarkeerd als opgelost')).toBeVisible({ timeout: 25_000 });
      await expect(helpDialog(page).getByLabel('Je bericht aan de beheerders')).toHaveCount(0);
      await helpDialog(page).getByRole('button', { name: 'Heropenen' }).click();
      await expect(helpDialog(page).getByLabel('Je bericht aan de beheerders')).toBeVisible();
      await expect(panel(adminPage).getByLabel('Je antwoord aan de quizmaster')).toBeVisible({ timeout: 25_000 });

      // One click withdraws the access: the administrator is taken back to the list while the quizmaster keeps the history.
      await helpDialog(page).getByRole('button', { name: 'Hulp stoppen' }).click();
      await expect(helpDialog(page).getByRole('status')).toContainText('Hulp gestopt');
      await expect(helpDialog(page).getByRole('button', { name: 'Hulp stoppen' })).toHaveCount(0);
      await expect(conversation(page)).toContainText('Hulp gestopt. Beheerders hebben geen toegang meer');
      await expect(conversation(page)).toContainText('Ronde 1 voelt te makkelijk');
      await expect(helpDialog(page).getByRole('button', { name: 'Opnieuw hulp vragen' })).toBeDisabled();
      await expect(adminPage.locator('#support-banner')).toBeHidden({ timeout: 25_000 });
      await expect(adminPage.getByText('De quizmaster deelt deze quiz niet meer met beheerders.').first()).toBeVisible();
      await expect(supportCard(adminPage, title)).toHaveCount(0);
      await expectProblem(await admin.get(adminChat(anna.name, saved.id)), 404, notShared);
      await expectProblem(await admin.get(`/api/host/admin/support/${anna.name}/${saved.id}`), 404, notShared);

      // Asking again continues the conversation; clearing it is only possible while the help is off.
      await helpDialog(page).getByLabel('Waar wil je hulp bij?').fill('Ik heb de vraag aangepast.');
      await helpDialog(page).getByRole('button', { name: 'Opnieuw hulp vragen' }).click();
      await expect(helpDialog(page).getByRole('status')).toContainText('Hulp gevraagd');
      await expect(conversation(page)).toContainText('Ronde 1 voelt te makkelijk');
      await expect(helpDialog(page).getByRole('button', { name: 'Gesprek wissen' })).toHaveCount(0);
      await helpDialog(page).getByRole('button', { name: 'Hulp stoppen' }).click();
      await expect(helpDialog(page).getByRole('button', { name: 'Gesprek wissen' })).toBeVisible();
      await helpDialog(page).getByRole('button', { name: 'Gesprek wissen' }).click();
      expect(await answerConfirm(page, true)).toContain('definitief wissen');
      await expect(helpDialog(page).getByRole('status')).toContainText('Gesprek gewist');
      await expect(conversation(page)).toHaveCount(0);
      await expect(helpDialog(page).getByLabel('Waar wil je hulp bij?')).toBeVisible();
    } finally {
      await desk.context.close();
      await dismiss(anna);
    }
  });

  test('the editor offers the same button next to the consent switch, and the switch and the conversation agree', async ({ page, playwright, baseURL }) => {
    const [anna] = await team(playwright, baseURL, 'Anna');
    try {
      const title = unique('Editor');
      const saved = await keep(anna.host, plainQuiz(title));
      await visit(page, '/?host=dashboard', anna);
      await quizCard(page, saved).getByRole('button', { name: 'Bewerken', exact: true }).click();
      const group = page.locator('#quiz-editor').getByRole('group', { name: 'Hulp van beheerders' });
      await expect(group.getByRole('checkbox', { name: 'Beheerders mogen meehelpen' })).not.toBeChecked();
      await group.getByRole('button', { name: 'Hulp vragen', exact: true }).click();
      await helpDialog(page).getByLabel('Waar wil je hulp bij?').fill('Hulp vanuit de editor.');
      await helpDialog(page).getByRole('button', { name: 'Hulp vragen', exact: true }).click();
      await expect(helpDialog(page).getByRole('status')).toContainText('Hulp gevraagd');
      await helpDialog(page).getByRole('button', { name: 'Sluiten' }).click();
      await expect(group.getByRole('checkbox', { name: 'Beheerders mogen meehelpen' })).toBeChecked();
      await expect(group.getByRole('button', { name: 'Gesprek met beheerders', exact: true })).toBeVisible();

      // Unticking the box withdraws the access just like the button; the history stays with the quizmaster.
      await group.getByRole('checkbox', { name: 'Beheerders mogen meehelpen' }).click();
      await expect(group.getByRole('checkbox', { name: 'Beheerders mogen meehelpen' })).not.toBeChecked();
      await expect(group.getByRole('button', { name: 'Hulp vragen', exact: true })).toBeVisible();
      await expectProblem(await admin.get(adminChat(anna.name, saved.id)), 404, notShared);
      await group.getByRole('button', { name: 'Hulp vragen', exact: true }).click();
      await expect(conversation(page)).toContainText('Hulp vanuit de editor.');
      await expect(conversation(page)).toContainText('Hulp gestopt');
    } finally { await dismiss(anna); }
  });
});

const longWord = 'Superlangewoordzonderspatiesomdeoverloopteprovoceren'.repeat(2);

async function sticksOut(page: Page) {
  return await page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= screen) return [];
    const wide = [...document.querySelectorAll('body *')].filter(element => element.getBoundingClientRect().right > screen + 1)
      .map(element => `${element.tagName.toLowerCase()}.${(element.getAttribute('class') ?? '').split(/\s+/)[0]} ends at ${Math.round(element.getBoundingClientRect().right)}`);
    return [`the page is ${document.documentElement.scrollWidth}px wide on a ${screen}px screen`, ...wide.slice(0, 10)];
  });
}

async function escapes(page: Page, selector: string) {
  return await page.evaluate(selector => {
    const roots = [...document.querySelectorAll(selector)];
    if (roots.length === 0) return [`nothing matches ${selector}`];
    const screen = document.documentElement.clientWidth;
    const found: string[] = [];
    for (const root of roots) {
      const box = root.getBoundingClientRect();
      if (box.left < -1 || box.right > screen + 1) found.push(`${selector} runs from ${Math.round(box.left)} to ${Math.round(box.right)} on a ${screen}px screen`);
      for (const element of root.querySelectorAll('*')) {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1 || getComputedStyle(element).visibility === 'hidden') continue;
        if (rect.left < box.left - 1 || rect.right > box.right + 1) {
          found.push(`${element.tagName.toLowerCase()}.${(element.getAttribute('class') ?? '').split(/\s+/)[0]} “${(element.textContent ?? '').trim().slice(0, 30)}” runs from ${Math.round(rect.left)} to ${Math.round(rect.right)}, outside ${Math.round(box.left)} to ${Math.round(box.right)}`);
        }
      }
    }
    return found;
  }, selector);
}

async function smallTargets(page: Page, selector: string) {
  return await page.evaluate(selector => {
    const found: string[] = [];
    for (const root of document.querySelectorAll(selector)) {
      for (const control of root.querySelectorAll<HTMLElement>('button, select, summary, textarea, input:not([type=hidden])')) {
        const style = getComputedStyle(control);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = control.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (Math.round(rect.width) < 44 || Math.round(rect.height) < 44) {
          found.push(`${control.tagName.toLowerCase()} “${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 30)}” is ${Math.round(rect.width)}×${Math.round(rect.height)}`);
        }
      }
    }
    return found;
  }, selector);
}

for (const width of [320, 390]) {
  test.describe(`on a ${width}px phone screen`, () => {
    test.use({ viewport: { width, height: 844 }, contextOptions: { reducedMotion: 'reduce' }, actionTimeout: 20_000 });

    test('the card, the dialog and the administrator conversation stay inside the screen', async ({ page, playwright, baseURL }) => {
      test.setTimeout(120_000);
      const [anna] = await team(playwright, baseURL, 'Wilhelmina van der Bergh-Jansen');
      try {
        const title = unique(`Smal ${longWord}`).slice(0, 70);
        const saved = await keep(anna.host, plainQuiz(title));
        await ask(anna, saved.id, `${longWord} https://voorbeeld.example.test/een/erg/lang/pad/zonder/spaties/dat/niet/past/op/een/smal/scherm?vraag=${'x'.repeat(60)}`);
        await reply(anna.name, saved.id, `Ik kijk mee. ${longWord}`);
        await write(anna, saved.id, 'Dank je!\n\nEn nog een tweede regel in hetzelfde bericht.');

        await visit(page, '/?host=dashboard', anna);
        const card = quizCard(page, saved);
        await expect(card).toBeVisible();
        expect(await sticksOut(page), 'the library scrolls sideways').toEqual([]);
        expect(await smallTargets(page, `li.quiz-card[aria-labelledby="quiz-title-${saved.id}"] .quiz-help-row`)).toEqual([]);
        expect(await escapes(page, `li.quiz-card[aria-labelledby="quiz-title-${saved.id}"]`)).toEqual([]);

        await card.getByRole('button', { name: /^Gesprek met beheerders/ }).click();
        await expect(conversation(page).locator('li.chat-message')).toHaveCount(3);
        await expect(helpDialog(page).getByRole('button', { name: 'Hulp stoppen' })).toBeVisible();
        expect(await sticksOut(page), 'the dialog scrolls the page sideways').toEqual([]);
        expect(await escapes(page, 'dialog.sheet')).toEqual([]);
        expect(await smallTargets(page, 'dialog.sheet')).toEqual([]);
        await helpDialog(page).getByLabel('Je bericht aan de beheerders').fill('x'.repeat(1000));
        expect(await escapes(page, 'dialog.sheet')).toEqual([]);
        await helpDialog(page).getByRole('button', { name: 'Hulp stoppen' }).click();
        await expect(helpDialog(page).getByRole('button', { name: 'Hulp stoppen' })).toHaveCount(0);
        expect(await escapes(page, 'dialog.sheet')).toEqual([]);
        expect(await smallTargets(page, 'dialog.sheet')).toEqual([]);
        await helpDialog(page).getByRole('button', { name: 'Sluiten' }).click();

        // The administrator's side: the conversation sits above the quiz, collapsed, and opens with a tap.
        await ask(anna, saved.id, 'Ik heb weer hulp nodig.');
        await visit(page, '/?host=admin&tab=support');
        await findInQueue(page, title);
        expect(await sticksOut(page), 'the queue scrolls sideways').toEqual([]);
        expect(await escapes(page, '#support li.support-card')).toEqual([]);
        await supportCard(page, title).getByRole('button', { name: `Quiz openen: ${title}`, exact: true }).click();
        await expect(page.locator('#support-banner')).toBeVisible();
        await expect(panel(page)).not.toHaveAttribute('open', '');
        await expect(panel(page).locator('summary .chat-badge')).toContainText('nieuw');
        expect(await escapes(page, '.chat-panel')).toEqual([]);
        expect(await smallTargets(page, '.chat-panel')).toEqual([]);
        await panel(page).locator('summary').click();
        await expect(panel(page).getByRole('log').locator('li.chat-message')).toHaveCount(4);
        await expect(panel(page).locator('summary .chat-badge')).toHaveCount(0);
        expect(await sticksOut(page), 'the support session scrolls sideways').toEqual([]);
        expect(await escapes(page, '.chat-panel')).toEqual([]);
        expect(await smallTargets(page, '.chat-panel')).toEqual([]);
        await panel(page).getByLabel('Je antwoord aan de quizmaster').fill('Welkom terug. ' + longWord);
        await panel(page).getByRole('button', { name: 'Verstuur', exact: true }).click();
        await expect(panel(page).getByRole('log').locator('li.chat-message')).toHaveCount(5);
        expect(await escapes(page, '.chat-panel')).toEqual([]);
        expect(await sticksOut(page)).toEqual([]);
      } finally { await dismiss(anna); }
    });
  });
}

test.describe('the languages', () => {
  test('the dialog and the administrator conversation are available in English and Spanish', async ({ page, browser, playwright, baseURL }) => {
    test.setTimeout(120_000);
    const [anna] = await team(playwright, baseURL, 'Anna');
    const desk = await second(browser, baseURL);
    const words = {
      en: { ask: 'Ask for help', label: 'What do you need help with?', open: 'Chat with administrators', stop: 'Stop help', dialog: 'Help from administrators',
        log: 'Conversation with administrators', reply: 'Your reply to the quizmaster', send: 'Send', search: 'Search', quiz: 'Open quiz', close: 'Close' },
      es: { ask: 'Pedir ayuda', label: '¿Con qué necesitas ayuda?', open: 'Chat con administradores', stop: 'Detener ayuda', dialog: 'Ayuda de los administradores',
        log: 'Conversación con los administradores', reply: 'Tu respuesta al anfitrión', send: 'Enviar', search: 'Buscar', quiz: 'Abrir concurso', close: 'Cerrar' },
    };
    try {
      for (const language of ['en', 'es'] as const) {
        const copy = words[language];
        const title = unique(`Idioma ${language}`);
        const saved = await keep(anna.host, { ...plainQuiz(title), language });
        await visit(page, '/?host=dashboard', anna, language);
        const card = quizCard(page, saved);
        await card.getByRole('button', { name: copy.ask, exact: true }).click();
        const dialog = page.getByRole('dialog', { name: copy.dialog });
        await dialog.getByLabel(copy.label).fill('Hello');
        await dialog.getByRole('button', { name: copy.ask, exact: true }).click();
        await expect(dialog.getByRole('log', { name: copy.log })).toContainText('Hello');
        await expect(dialog.getByRole('button', { name: copy.stop })).toBeVisible();
        await dialog.getByRole('button', { name: copy.close }).click();
        await expect(card.getByRole('button', { name: copy.open, exact: true })).toBeVisible();

        await visit(desk.page, '/?host=admin&tab=support', 'admin', language);
        await desk.page.locator('#support').getByLabel(copy.search).fill(title);
        await desk.page.getByRole('button', { name: `${copy.quiz}: ${title}`, exact: true }).click();
        await expect(panel(desk.page).getByRole('log')).toContainText('Hello');
        await panel(desk.page).getByLabel(copy.reply).fill('Hi!');
        await panel(desk.page).getByRole('button', { name: copy.send, exact: true }).click();
        await expect(panel(desk.page).locator('li.chat-message[data-mine]')).toContainText('Hi!');
        await stopHelp(anna, saved.id);
      }
    } finally {
      await desk.context.close();
      await dismiss(anna);
    }
  });
});

test.describe('contrast and accessibility of the conversation', () => {
  test.use({ viewport: { width: 1440, height: 1000 }, contextOptions: { reducedMotion: 'reduce' }, actionTimeout: 20_000, navigationTimeout: 20_000 });

  test('is readable for the quizmaster and the administrator', async ({ page, playwright, baseURL }, testInfo) => {
    test.setTimeout(300_000);
    const [anna] = await team(playwright, baseURL, 'Anna');
    const audit = new ContrastAudit(testInfo);
    try {
      const title = unique('Kleur');
      const saved = await keep(anna.host, plainQuiz(title));
      const idle = await keep(anna.host, plainQuiz(unique('Zonder hulp')));
      await ask(anna, saved.id, 'Ik kom er niet uit met ronde 2.');
      await reply(anna.name, saved.id, 'Ik kijk mee, even geduld.');
      await write(anna, saved.id, 'Dank je wel!');

      await visit(page, '/?host=dashboard', anna);
      await expect(quizCard(page, saved)).toBeVisible();
      await expect(quizCard(page, idle)).toBeVisible();
      await audit.check(page, 'quizmaster/library');
      expect((await new AxeBuilder({ page }).include('.quiz-help-row').analyze()).violations).toEqual([]);

      await quizCard(page, saved).getByRole('button', { name: /^Gesprek met beheerders/ }).click();
      await expect(conversation(page).locator('li.chat-message')).toHaveCount(3);
      await audit.check(page, 'quizmaster/dialog-open');
      expect((await new AxeBuilder({ page }).include('dialog.sheet').analyze()).violations).toEqual([]);
      await helpDialog(page).getByLabel('Je bericht aan de beheerders').fill('Een bericht in het veld.');
      await helpDialog(page).getByRole('button', { name: 'Markeer als opgelost' }).click();
      await expect(helpDialog(page).getByText('gemarkeerd als opgelost')).toBeVisible();
      await audit.check(page, 'quizmaster/dialog-resolved');
      expect((await new AxeBuilder({ page }).include('dialog.sheet').analyze()).violations).toEqual([]);
      await helpDialog(page).getByRole('button', { name: 'Heropenen' }).click();
      await helpDialog(page).getByRole('button', { name: 'Hulp stoppen' }).click();
      await expect(helpDialog(page).getByRole('button', { name: 'Gesprek wissen' })).toBeVisible();
      await audit.check(page, 'quizmaster/dialog-stopped');
      expect((await new AxeBuilder({ page }).include('dialog.sheet').analyze()).violations).toEqual([]);
      await helpDialog(page).getByRole('button', { name: 'Sluiten' }).click();
      await audit.check(page, 'quizmaster/library-stopped');

      await ask(anna, saved.id, 'Weer hulp nodig, graag.');
      await visit(page, '/?host=admin&tab=support');
      await findInQueue(page, title);
      await audit.check(page, 'admin/queue-with-chat');
      expect((await new AxeBuilder({ page }).include('#admin-panel-support').analyze()).violations).toEqual([]);
      await supportCard(page, title).getByRole('button', { name: `Quiz openen: ${title}`, exact: true }).click();
      await expect(panel(page).getByRole('log').locator('li.chat-message')).toHaveCount(4);
      await audit.check(page, 'admin/session-with-chat');
      expect((await new AxeBuilder({ page }).include('.chat-panel').analyze()).violations).toEqual([]);
      await panel(page).getByRole('button', { name: 'Markeer als opgelost' }).click();
      await expect(panel(page).locator('.notice').getByText('Opgelost gemarkeerd')).toBeVisible();
      await audit.check(page, 'admin/session-resolved');
      expect((await new AxeBuilder({ page }).include('.chat-panel').analyze()).violations).toEqual([]);
    } finally { await dismiss(anna); }
    await audit.finish();
  });
});
