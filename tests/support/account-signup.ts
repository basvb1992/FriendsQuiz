import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import type { AccountRequestAnswer } from '../../client/src/api';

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
