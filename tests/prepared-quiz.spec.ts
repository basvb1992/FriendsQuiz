import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const hostHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });

test('a quizmaster can save a draft, prepare and reorder questions, and publish', async ({ page }) => {
  await page.goto('/?host=dashboard');
  await page.getByLabel('Quizmastersleutel').fill(key);
  await page.getByRole('button', { name: 'Aanmelden' }).click();
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  await page.getByLabel('Quiztitel').fill('Vriendenavond');
  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spelen', exact: true })).toBeDisabled();
  await page.getByLabel('Rondenaam').fill('Vriendschap');
  await page.getByLabel('Vraag 1', { exact: true }).fill('Wie kent alle inside jokes?');
  await page.getByRole('button', { name: 'Vraag toevoegen' }).click();
  await page.getByLabel('Vraag 2', { exact: true }).fill('Wie komt altijd te laat?');
  await page.getByRole('button', { name: 'Vraag omhoog 2' }).click();
  await expect(page.getByLabel('Vraag 1', { exact: true })).toHaveValue('Wie komt altijd te laat?');
  await page.getByRole('button', { name: 'Voorbeeld', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Quizvoorbeeld' }).getByRole('listitem').first()).toHaveText('Wie komt altijd te laat?');
  await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
  await expect(page.getByText('Quiz gepubliceerd.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 rondes · 2 vragen · Gepubliceerd')).toBeVisible();
  await page.getByRole('button', { name: 'Spelen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'De lobby' })).toBeVisible();
  await expect(page.getByText('Vriendenavond')).toBeVisible();
});

test('round scores carry over, late joiners wait, and history preserves privacy', async ({ request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await anonymous.get('/api/host/quizzes')).status()).toBe(401);
    expect((await request.post('/api/host/login', { data: { key } })).status()).toBe(403);
    expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    const quiz: Quiz = {
      title: 'Party test', draft: false, anonymous: true, hostVotes: false, doubleFinale: true, theme: 'neon',
      rounds: [
        { name: 'Op reis', description: 'Kies een vervoermiddel', multiplier: 2, questions: [
          { text: 'Waarmee vertrekken we?', seconds: 60, doublePoints: false, unanimityBonus: false, answers: ['Trein', 'Auto'], excludedNames: [] },
        ] },
        { name: 'Finale', description: '', multiplier: 3, questions: [
          { text: 'Wie kiest de muziek?', seconds: 60, doublePoints: true, unanimityBonus: true, answers: [], excludedNames: ['Noor'] },
        ] },
      ],
    };
    const created = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
    expect(created.ok()).toBe(true);
    const { id }: SavedQuiz = await created.json();
    const session = await request.post(`/api/host/quizzes/${id}/play`, { headers: csrf });
    expect(session.ok()).toBe(true);
    const room: RoomAccess = await session.json();
    const url = `/api/rooms/${room.code}`;
    async function join(name: string) {
      const response = await anonymous.post(`${url}/join`, { data: { name, avatar: 'bolt' } });
      expect(response.status()).toBe(200);
      return (await response.json()).token as string;
    }
    async function state(token = room.screenToken): Promise<Game> {
      const response = await anonymous.get(url, { headers: hostHeader(token) });
      expect(response.ok()).toBe(true);
      return response.json();
    }
    async function command(action: string, context: APIRequestContext = request) {
      return context.post(`${url}/control`, { headers: hostHeader(room.hostToken), data: { action } });
    }
    async function vote(token: string, answerId: string) {
      return anonymous.post(`${url}/vote`, { headers: hostHeader(token), data: { answerId } });
    }
    const noor = await join('Noor');
    const sam = await join('Sam');
    expect((await command('start', anonymous)).status()).toBe(401);
    expect((await command('start')).status()).toBe(204);
    expect(await state()).toMatchObject({ phase: 'RoundIntroduction', roundName: 'Op reis', question: null });
    expect((await command('open')).status()).toBe(204);
    const first = await state();
    expect(first.answers.map(answer => answer.name)).toEqual(['Trein', 'Auto']);
    const mila = await join('Mila');
    expect((await state(mila)).mayVote).toBe(false);
    expect((await vote(mila, first.answers[0].id)).status()).toBe(409);
    for (const token of [noor, sam]) expect((await vote(token, first.answers[0].id)).status()).toBe(204);
    expect((await command('close')).status()).toBe(204);
    expect(await state()).toMatchObject({ result: null, voteCount: 2 });
    expect((await command('reveal')).status()).toBe(204);
    expect(await state(noor)).toMatchObject({ myPoints: 2, result: { individualVotes: null } });
    expect((await command('leaderboard')).status()).toBe(204);
    expect((await state()).leaderboard?.map(entry => entry.score)).toEqual([2, 2, 0]);
    expect((await command('next')).status()).toBe(204);
    expect(await state()).toMatchObject({ roundName: 'Finale', questionNumber: 2, phase: 'RoundIntroduction' });
    expect((await command('open')).status()).toBe(204);
    const second = await state();
    expect(second.answers.map(answer => answer.name)).toEqual(['Sam', 'Mila']);
    expect((await state(mila)).mayVote).toBe(true);
    for (const token of [noor, sam, mila]) expect((await vote(token, second.answers[1].id)).status()).toBe(204);
    expect((await command('close')).status()).toBe(204);
    expect((await command('reveal')).status()).toBe(204);
    expect(await state(sam)).toMatchObject({ myPoints: 12, result: { unanimous: true } });
    expect((await command('finish')).status()).toBe(204);
    expect((await state()).leaderboard?.map(entry => entry.score)).toEqual([14, 14, 12]);
    expect((await command('highlights')).status()).toBe(204);
    expect((await state()).highlights).toContainEqual({ key: 'nominated', value: 'Mila', count: 3 });
    const history = await request.get(`/api/host/sessions/${room.code}`);
    expect(await history.json()).toMatchObject({ questions: [{ total: 2 }, { total: 3 }] });
    const csv = await request.get(`/api/host/sessions/${room.code}/csv`);
    const text = await csv.text();
    expect(text).toContain('1,"Noor",14');
    expect(text).not.toContain('Trein');
    expect((await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await anonymous.get(url, { headers: hostHeader(mila) })).status()).toBe(404);
  } finally {
    await anonymous.dispose();
  }
});
