import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import type { AccountApproval, AccountRequestAnswer } from '../../client/src/api';

const headers = { 'X-FriendsQuiz-Request': '1' };
const token = /^[A-Za-z0-9_-]{43}$/;

// Approval no longer activates a request: the administrator's approval queues a single-use link to choose a password.
export async function approveRequest(admin: APIRequestContext, name: string): Promise<AccountApproval & { devToken: string }> {
  const response = await admin.post(`/api/host/accounts/${name}/approve`, { headers });
  expect(response.status(), await response.text()).toBe(200);
  const answer = await response.json() as AccountApproval;
  expect(answer.mode).toBe('password-link');
  expect(answer.devToken).toMatch(token);
  return answer as AccountApproval & { devToken: string };
}

export async function setPassword(api: APIRequestContext, code: string, password: string) {
  const response = await api.post('/api/host/account/redeem', { headers, data: { code, password } });
  expect(response.status(), await response.text()).toBe(204);
}

export async function approveAndSetPassword(admin: APIRequestContext, applicant: APIRequestContext, name: string, password: string) {
  await setPassword(applicant, (await approveRequest(admin, name)).devToken, password);
}

export async function confirmSignup(api: APIRequestContext, response: Pick<APIResponse, 'status' | 'json'>) {
  expect(response.status()).toBe(200);
  const answer = await response.json() as AccountRequestAnswer;
  expect(answer.devToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const confirmed = await api.post('/api/host/account/confirm', {
    headers: { 'X-FriendsQuiz-Request': '1' }, data: { token: answer.devToken },
  });
  expect(confirmed.status()).toBe(200);
  expect(await confirmed.json()).toEqual({ outcome: 'confirmed' });
}
