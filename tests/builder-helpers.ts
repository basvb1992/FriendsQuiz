import { expect, type APIRequestContext, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import type { HostAccount, Quiz, QuizQuestion, SavedQuiz } from '../client/src/api';
import { confirmSignup } from './support/account-signup';

export const csrf = { 'X-FriendsQuiz-Request': '1' };
export const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
export const password = 'a sufficiently long test password';
export const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
export const unique = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

export type Session = Awaited<ReturnType<APIRequestContext['storageState']>>;
export type Factory = PlaywrightWorkerArgs['playwright'];

export const dialogOnce = (page: Page, accept: boolean) => new Promise<string>(resolve => page.once('dialog', dialog => {
  resolve(dialog.message());
  void (accept ? dialog.accept() : dialog.dismiss());
}));

export const overflowOf = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

export async function administrator(playwright: Factory, baseURL: string | undefined): Promise<Session> {
  const admin = await playwright.request.newContext({ baseURL });
  try {
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    return await admin.storageState();
  } finally { await admin.dispose(); }
}

export async function askAccess(client: APIRequestContext, name: string, extra: object = {}) {
  const response = await client.post('/api/host/account/request', { headers: csrf, data: {
    name, password, message, email: `${name}@example.test`, ...extra } });
  if (response.status() === 200) await confirmSignup(client, response);
  return response;
}

export async function accountsOf(admin: APIRequestContext) {
  return await (await admin.get('/api/host/accounts')).json() as HostAccount[];
}

export async function removeAccount(admin: APIRequestContext, name: string) {
  const listed = (await accountsOf(admin)).find(account => account.name === name);
  if (!listed) return;
  if (listed.state === 'requested') await admin.post(`/api/host/accounts/${name}/decline`, { headers: csrf });
  if (listed.state === 'active' || listed.state === 'pending') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
  await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
}

export async function approvedQuizmaster(playwright: Factory, baseURL: string | undefined, admin: APIRequestContext, name: string): Promise<Session> {
  const applicant = await playwright.request.newContext({ baseURL });
  try {
    expect((await askAccess(applicant, name)).status()).toBe(200);
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
    const login = await applicant.post('/api/host/account/login', { headers: csrf, data: { name, password } });
    expect(login.status(), await login.text()).toBe(204);
    return await applicant.storageState();
  } finally { await applicant.dispose(); }
}

export const question = (text: string, extra: Partial<QuizQuestion> = {}): QuizQuestion => ({
  text, mode: 'majority', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [], ...extra,
});

export const quizOf = (title: string, questions: QuizQuestion[] = [question('Wie komt altijd te laat?')], extra: Partial<Quiz> = {}): Quiz => ({
  title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
  rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions }], ...extra,
});

export async function saveQuiz(client: APIRequestContext, quiz: Quiz): Promise<SavedQuiz> {
  const created = await client.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(created.status(), await created.text()).toBe(200);
  return created.json();
}

export async function quizzesOf(client: APIRequestContext) {
  const listed = await client.get('/api/host/quizzes');
  expect(listed.status()).toBe(200);
  return await listed.json() as SavedQuiz[];
}

export async function clearLibrary(client: APIRequestContext) {
  for (const saved of await quizzesOf(client)) await client.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
}
