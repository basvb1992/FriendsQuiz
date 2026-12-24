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
  await page.getByLabel('Vraagtype').first().selectOption('open');
  await expect(page.getByText('Spelers sturen anoniem een antwoord in.', { exact: false })).toBeVisible();
  await page.getByLabel('Vraagtype').nth(1).selectOption('trivia');
  await page.getByLabel('Eigen antwoorden (één per regel; leeg gebruikt spelersnamen)').fill('Ja\nNee');
  await page.getByLabel('Juiste antwoord').selectOption({ label: 'Ja' });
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

test('open answers are reviewed privately before players vote', async ({ page, browser, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  const playerContext = await browser.newContext({ baseURL });
  try {
    expect((await page.request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    const quiz: Quiz = { title: 'Open antwoorden', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Ideeën', description: '', multiplier: 1, questions: [
        { text: 'Wat doen we morgen?', seconds: 60, doublePoints: false, unanimityBonus: false,
          answers: [], excludedNames: [], mode: 'open' },
        { text: 'Wat doen we daarna?', seconds: 5, doublePoints: false, unanimityBonus: false,
          answers: [], excludedNames: [], mode: 'open' },
      ] }] };
    const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    const url = `/api/rooms/${room.code}`;
    const players: string[] = [];
    for (const name of ['Anna', 'Bram', 'Cato']) {
      const joined = await anonymous.post(`${url}/join`, { data: { name, avatar: 'star' } });
      expect(joined.status()).toBe(200);
      players.push((await joined.json()).token);
    }
    const command = (action: string, target?: string, name?: string) =>
      page.request.post(`${url}/control`, { headers: hostHeader(room.hostToken), data: { action, target, name } });
    const state = async (token: string, host = false): Promise<Game> =>
      (await (host ? page.request : anonymous).get(url, { headers: hostHeader(token) })).json();
    const suggest = (token: string, text: string) =>
      anonymous.post(`${url}/suggestion`, { headers: hostHeader(token), data: { text } });
    expect((await command('start')).status()).toBe(204);
    expect((await command('open')).status()).toBe(204);
    expect((await state(room.screenToken)).phase).toBe('CollectingAnswers');
    expect((await suggest(room.screenToken, 'Not a player')).status()).toBe(403);

    const guest = await playerContext.newPage();
    await guest.goto('/');
    await guest.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token: players[0] });
    await guest.goto(`/?room=${room.code}`);
    await guest.getByLabel('Jouw anonieme antwoord').fill('Naar het strand');
    await guest.getByRole('button', { name: 'Antwoord insturen' }).click();
    await expect(guest.getByText('Je antwoord is ingestuurd.')).toBeVisible();
    expect((await suggest(players[0], 'Nog een idee')).status()).toBe(409);
    expect((await suggest(players[1], 'Niet geschikt')).status()).toBe(204);
    expect((await suggest(players[2], 'naar het strand')).status()).toBe(204);
    expect((await state(room.screenToken)).suggestions).toBeNull();
    expect((await state(room.hostToken, true)).suggestions).toBeNull();
    expect((await command('review')).status()).toBe(204);
    expect((await suggest(players[1], 'Te laat')).status()).toBe(409);
    expect((await state(players[0])).suggestions).toBeNull();

    await page.goto('/');
    await page.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token), { code: room.code, token: room.hostToken });
    await page.goto(`/?host=${room.code}`);
    await expect(page.getByText('Niet geschikt')).toBeVisible();
    await expect(page.getByText('Naar het strand')).toBeVisible();
    await page.getByRole('button', { name: 'Verwijder antwoord Niet geschikt' }).click();
    await expect(page.getByRole('button', { name: 'Open stemming' })).toBeDisabled();
    await page.getByLabel('Antwoord toevoegen').fill('Naar het park');
    await page.getByRole('button', { name: 'Toevoegen', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Open stemming' })).toBeEnabled();
    expect((await state(room.screenToken)).answers).toEqual([]);
    await page.getByRole('button', { name: 'Open stemming' }).click();
    await expect(guest.getByRole('button', { name: 'Naar het strand' })).toBeVisible();
    const visible = await state(room.screenToken);
    expect(visible.answers.map(answer => answer.name)).toEqual(['Naar het strand', 'Naar het park']);
    expect(JSON.stringify(visible)).not.toContain('Niet geschikt');
    await guest.getByRole('button', { name: 'Naar het strand' }).click();
    expect((await anonymous.post(`${url}/vote`, { headers: hostHeader(players[1]), data: { answerId: visible.answers[0].id } })).status()).toBe(204);
    expect((await command('close')).status()).toBe(204);
    expect((await command('reveal')).status()).toBe(204);
    const result = await state(players[0]);
    expect(result.myPoints).toBe(1);
    expect(result.result?.distribution.find(answer => answer.name === 'Naar het strand')).toMatchObject({ votes: 2, winner: true });
    expect((await command('leaderboard')).status()).toBe(204);
    expect((await command('next')).status()).toBe(204);
    expect((await command('open')).status()).toBe(204);
    const late = await anonymous.post(`${url}/join`, { data: { name: 'Daan', avatar: 'star' } });
    const lateToken: string = (await late.json()).token;
    expect((await suggest(lateToken, 'Te laat')).status()).toBe(409);
    await expect.poll(async () => (await state(room.screenToken)).phase, { timeout: 10_000 }).toBe('ReviewingAnswers');
    expect((await state(room.hostToken, true)).suggestions).toEqual([]);
    expect((await command('addSuggestion', undefined, 'Spel')).status()).toBe(204);
    expect((await command('addSuggestion', undefined, 'Film')).status()).toBe(204);
    expect((await command('open')).status()).toBe(204);
    const options = (await state(room.screenToken)).answers;
    expect((await anonymous.post(`${url}/vote`, { headers: hostHeader(lateToken), data: { answerId: options[0].id } })).status()).toBe(409);
    expect((await command('close')).status()).toBe(204);
    expect((await command('reveal')).status()).toBe(204);
    const emptyResult = await state(players[0]);
    expect(emptyResult.myPoints).toBe(0);
    expect(emptyResult.result?.distribution.every(answer => !answer.winner && answer.votes === 0)).toBe(true);
  } finally {
    await playerContext.close();
    await anonymous.dispose();
  }
});

test('a quizmaster can invite another host through the dashboard', async ({ page, browser, baseURL }) => {
  await page.goto('/?host=dashboard');
  await page.getByLabel('Quizmastersleutel').fill(key);
  await page.getByRole('button', { name: 'Aanmelden', exact: true }).click();
  await page.getByLabel('Nieuwe quizmasternaam').fill('browserhost');
  await page.getByRole('button', { name: 'Uitnodiging maken' }).click();
  const codeElement = page.locator('code');
  await expect(codeElement).toBeVisible();
  const code = await codeElement.innerText();
  const context = await browser.newContext({ baseURL });
  try {
    const guest = await context.newPage();
    await guest.goto('/?host=dashboard');
    await guest.getByText('Uitnodigingscode gebruiken').click();
    await guest.getByLabel('Uitnodigingscode').fill(code);
    await guest.getByLabel('Nieuw wachtwoord').fill('a secure guest test password');
    await guest.getByLabel('Herhaal wachtwoord').fill('a secure guest test password');
    await guest.getByRole('button', { name: 'Account activeren' }).click();
    await expect(guest.getByText(/Account geactiveerd/)).toBeVisible();
    await guest.getByText('Aanmelden met quizmasteraccount').click();
    await guest.getByLabel('Quizmasternaam', { exact: true }).fill('browserhost');
    await guest.getByLabel('Wachtwoord', { exact: true }).fill('a secure guest test password');
    await guest.getByRole('button', { name: 'Account aanmelden' }).click();
    await expect(guest.getByRole('button', { name: 'Nieuwe quiz' })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Quizmasters beheren' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ververs quizmasters' }).click();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Wachtwoord herstellen' }).click();
    await expect(page.locator('code')).not.toHaveText(code);
    const resetCode = await page.locator('code').innerText();
    expect(resetCode).not.toBe(code);
    await guest.reload();
    await guest.getByText('Uitnodigingscode gebruiken').click();
    await guest.getByLabel('Uitnodigingscode').fill(resetCode);
    await guest.getByLabel('Nieuw wachtwoord').fill('a new secure test password');
    await guest.getByLabel('Herhaal wachtwoord').fill('a new secure test password');
    await guest.getByRole('button', { name: 'Account activeren' }).click();
    await expect(guest.getByText(/Account geactiveerd/)).toBeVisible();
  } finally { await context.close(); }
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

test('trivia awards the correct choice rather than the most popular choice', async ({ request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    const quiz: Quiz = { title: 'Trivia', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Kennis', description: '', multiplier: 1, questions: [
        { text: 'Welk antwoord klopt?', seconds: 60, doublePoints: false, unanimityBonus: false,
          answers: ['Fout', 'Juist'], excludedNames: [], mode: 'trivia', correctAnswer: 'Juist' },
      ] }] };
    const response = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
    expect(response.ok()).toBe(true);
    const saved: SavedQuiz = await response.json();
    const played = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
    const room: RoomAccess = await played.json();
    const url = `/api/rooms/${room.code}`;
    const players: string[] = [];
    for (const name of ['Anna', 'Bram', 'Cato']) {
      const joined = await anonymous.post(`${url}/join`, { data: { name, avatar: 'star' } });
      expect(joined.ok()).toBe(true);
      players.push((await joined.json()).token);
    }
    const control = (action: string) => request.post(`${url}/control`, { headers: hostHeader(room.hostToken), data: { action } });
    expect((await control('start')).status()).toBe(204);
    expect((await control('open')).status()).toBe(204);
    const visible: Game = await (await anonymous.get(url, { headers: hostHeader(room.screenToken) })).json();
    expect(visible.questionMode).toBe('trivia');
    expect(visible.result).toBeNull();
    expect(JSON.stringify(visible)).not.toContain('correctAnswer');
    for (const [index, player] of players.entries()) {
      expect((await anonymous.post(`${url}/vote`, { headers: hostHeader(player),
        data: { answerId: visible.answers[index === 2 ? 1 : 0].id } })).status()).toBe(204);
    }
    expect((await control('close')).status()).toBe(204);
    expect((await control('reveal')).status()).toBe(204);
    const result: Game = await (await anonymous.get(url, { headers: hostHeader(players[2]) })).json();
    expect(result.myPoints).toBe(1);
    expect(result.result?.distribution.find(answer => answer.name === 'Juist')).toMatchObject({ votes: 1, winner: true });
    expect(result.result?.distribution.find(answer => answer.name === 'Fout')).toMatchObject({ votes: 2, winner: false });
    expect(result.result?.leaderboard.find(player => player.name === 'Cato')?.score).toBe(1);
    expect(result.result?.leaderboard.find(player => player.name === 'Anna')?.score).toBe(0);
  } finally { await anonymous.dispose(); }
});

test('administrator invitations create isolated accounts and revocation immediately removes access', async ({ request, playwright, baseURL }) => {
  const guest = await playwright.request.newContext({ baseURL });
  try {
    expect((await guest.post('/api/host/accounts', { headers: csrf, data: { name: 'guesthost' } })).status()).toBe(403);
    expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    const created = await request.post('/api/host/accounts', { headers: csrf, data: { name: 'guesthost' } });
    expect(created.ok()).toBe(true);
    const invitation: { code: string } = await created.json();
    expect(invitation.code).toHaveLength(43);
    const accounts = await (await request.get('/api/host/accounts')).text();
    expect(accounts).not.toContain(invitation.code);
    const renewed = await request.post('/api/host/accounts/guesthost/invite', { headers: csrf });
    expect(renewed.ok()).toBe(true);
    const newer: { code: string } = await renewed.json();
    const password = 'a sufficiently long test password';
    const redeem = (code: string) => guest.post('/api/host/account/redeem', { headers: csrf, data: { code, password } });
    expect((await redeem(invitation.code)).status()).toBe(400);
    const concurrent = await Promise.all([redeem(newer.code), redeem(newer.code)]);
    expect(concurrent.filter(response => response.status() === 204)).toHaveLength(1);
    expect(concurrent.filter(response => [400, 409].includes(response.status()))).toHaveLength(1);
    expect((await redeem(newer.code)).status()).toBe(400);
    expect((await guest.post('/api/host/account/login', { headers: csrf, data: { name: 'guesthost', password } })).status()).toBe(204);
    expect(await (await guest.get('/api/host/auth')).json()).toMatchObject({ authenticated: true, administrator: false });
    expect((await guest.get('/api/host/accounts')).status()).toBe(403);
    const ownQuiz: Quiz = { title: 'Private guest quiz', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [
        { text: 'Wie?', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] },
      ] }] };
    const own = await guest.post('/api/host/quizzes', { headers: csrf, data: ownQuiz });
    expect(own.ok()).toBe(true);
    const saved: SavedQuiz = await own.json();
    const adminQuizzes: SavedQuiz[] = await (await request.get('/api/host/quizzes')).json();
    expect(adminQuizzes.some(quiz => quiz.id === saved.id)).toBe(false);
    expect((await request.put(`/api/host/quizzes/${saved.id}`, { headers: csrf, data: ownQuiz })).status()).toBe(404);
    const played = await guest.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
    expect(played.status()).toBe(200);
    const room: RoomAccess = await played.json();
    expect((await guest.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.hostToken) })).status()).toBe(200);
    expect((await guest.post('/api/host/accounts/guesthost/reset', { headers: csrf })).status()).toBe(403);
    const reset = await request.post('/api/host/accounts/guesthost/reset', { headers: csrf });
    expect(reset.status()).toBe(200);
    const recovery: { code: string } = await reset.json();
    expect((await guest.get('/api/host/quizzes')).status()).toBe(401);
    expect((await guest.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.hostToken) })).status()).toBe(401);
    expect((await guest.post('/api/host/account/login', { headers: csrf, data: { name: 'guesthost', password } })).status()).toBe(401);
    const newPassword = 'a different sufficiently long password';
    expect((await guest.post('/api/host/account/redeem', { headers: csrf, data: { code: recovery.code, password: newPassword } })).status()).toBe(204);
    expect((await guest.post('/api/host/account/login', { headers: csrf, data: { name: 'guesthost', password: newPassword } })).status()).toBe(204);
    expect((await guest.get('/api/host/quizzes')).status()).toBe(200);
    expect((await guest.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.hostToken) })).status()).toBe(200);
    expect((await request.delete('/api/host/accounts/guesthost', { headers: csrf })).status()).toBe(204);
    expect((await guest.get('/api/host/quizzes')).status()).toBe(401);
    expect((await guest.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.hostToken) })).status()).toBe(401);
  } finally { await guest.dispose(); }
});
