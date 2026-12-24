import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const hostHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
let editorSession: Awaited<ReturnType<APIRequestContext['storageState']>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  const editor = await playwright.request.newContext({ baseURL });
  try {
    expect((await editor.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    editorSession = await editor.storageState();
  } finally { await editor.dispose(); }
});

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
  await page.getByLabel('Trivia-antwoorden (één per regel)').fill('Ja\nNee');
  await page.getByLabel('Juiste antwoord').selectOption({ label: 'Ja' });
  await page.getByRole('button', { name: 'Voorbeeld', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Quizvoorbeeld' }).getByRole('listitem').first()).toContainText('Wie komt altijd te laat?');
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
    await page.context().addCookies(editorSession.cookies);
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
  await page.context().addCookies(editorSession.cookies);
  await page.goto('/?host=dashboard');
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
    await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
    await page.getByLabel('Quiztitel').fill('Samen quizzen');
    await page.getByLabel('Rondenaam').fill('Samen');
    await page.getByLabel('Vraag 1', { exact: true }).fill('Wie maakt de quiz?');
    await page.getByRole('button', { name: 'Concept opslaan' }).click();
    const sharedRow = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Samen quizzen' }) });
    await sharedRow.getByText('Quiz delen met quizmaster').click();
    await sharedRow.getByLabel('Quizmasternaam').fill('browserhost');
    await sharedRow.getByRole('button', { name: 'Toegang geven' }).click();
    await guest.reload();
    const guestSharedRow = guest.getByRole('listitem').filter({ has: guest.getByRole('heading', { name: 'Samen quizzen' }) });
    await expect(guestSharedRow).toContainText('Met mij gedeeld');
    await guestSharedRow.getByRole('button', { name: 'Bewerken' }).click();
    await guest.getByLabel('Quiztitel').fill('Samen aangepast');
    await guest.getByRole('button', { name: 'Concept opslaan' }).click();
    await expect(guest.getByText('Concept opgeslagen.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Samen aangepast' })).toBeVisible();
    await guest.locator('#feedback').getByLabel('Titel').fill('Feedback vanuit de interface');
    await guest.locator('#feedback').getByLabel('Beschrijving').fill('De feedbackflow werkt rechtstreeks vanuit de quizmasterbibliotheek.');
    await guest.locator('#feedback').getByRole('button', { name: 'Feedback versturen' }).click();
    await expect(guest.getByText('Bedankt! Je feedback is opgeslagen.')).toBeVisible();
    await page.reload();
    const feedbackRow = page.getByRole('listitem').filter({ hasText: 'Feedback vanuit de interface' });
    await expect(feedbackRow).toBeVisible();
    await feedbackRow.getByLabel('Status').selectOption('planned');
    await expect(feedbackRow.getByLabel('Status')).toHaveValue('planned');
    await guest.getByRole('button', { name: 'Nieuwe quiz' }).click();
    await guest.getByLabel('Quiztitel').fill('Mijn eigen quiz');
    await guest.getByLabel('Rondenaam').fill('Mijn ronde');
    await guest.getByLabel('Vraag 1', { exact: true }).fill('Wie is de winnaar?');
    await guest.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(guest.getByText('Quiz gepubliceerd.')).toBeVisible();
    const ownQuizRow = guest.getByRole('listitem').filter({ has: guest.getByRole('heading', { name: 'Mijn eigen quiz' }) });
    await ownQuizRow.getByRole('button', { name: 'Spelen', exact: true }).click();
    await expect(guest.getByRole('heading', { name: 'De lobby' })).toBeVisible();
    const roomCode = new URL(guest.url()).searchParams.get('host')!;
    const url = `/api/rooms/${roomCode}`;
    const playerTokens: string[] = [];
    for (const name of ['Noor', 'Sam']) {
      const joined = await guest.request.post(`${url}/join`, { data: { name, avatar: 'star' } });
      expect(joined.status()).toBe(200);
      playerTokens.push((await joined.json()).token);
    }
    await expect(guest.getByText('2 spelers in de lobby')).toBeVisible();
    const [tv] = await Promise.all([
      guest.waitForEvent('popup'), guest.getByRole('link', { name: 'Open tv-scherm' }).click(),
    ]);
    await expect(tv.getByText('2 spelers in de lobby')).toBeVisible();
    await guest.getByRole('button', { name: 'Start quiz' }).click();
    await guest.getByRole('button', { name: 'Open de vraag' }).click();
    await expect(tv.getByRole('heading', { name: 'Wie is de winnaar?' })).toBeVisible();
    const state: Game = await (await guest.request.get(url, { headers: hostHeader(playerTokens[0]) })).json();
    for (const token of playerTokens) {
      expect((await guest.request.post(`${url}/vote`, {
        headers: hostHeader(token), data: { answerId: state.answers[0].id },
      })).status()).toBe(204);
    }
    await guest.getByRole('button', { name: 'Stemmen sluiten' }).click();
    await guest.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toBeVisible();
    await guest.getByRole('button', { name: 'Toon scorebord' }).click();
    await guest.getByRole('button', { name: 'Spel beëindigen' }).click();
    await expect(tv.getByRole('heading', { name: 'Het erepodium' })).toBeVisible();
    expect((await page.request.get(`/api/host/sessions/${roomCode}`)).status()).toBe(404);
    await guest.goto('/?host=dashboard');
    await expect(guest.getByRole('heading', { name: 'Mijn eigen quiz' }).first()).toBeVisible();
    const history = await guest.request.get(`/api/host/sessions/${roomCode}`);
    expect(history.status()).toBe(200);
    expect(await history.json()).toMatchObject({ title: 'Mijn eigen quiz', questions: [{ total: 2 }] });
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

test('trivia rewards correctness and only grants the speed bonus in the first half', async ({ request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    const quiz: Quiz = { title: 'Trivia', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Kennis', description: '', multiplier: 1, questions: [
        { text: 'Welk antwoord klopt?', seconds: 12, doublePoints: false, unanimityBonus: false,
          answers: ['Fout', 'Juist'], excludedNames: [], mode: 'trivia', correctAnswer: 'Juist', speedBonus: true },
      ] }] };
    const response = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
    expect(response.ok()).toBe(true);
    const saved: SavedQuiz = await response.json();
    const played = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
    const room: RoomAccess = await played.json();
    const url = `/api/rooms/${room.code}`;
    const players: string[] = [];
    for (const name of ['Anna', 'Bram', 'Cato', 'Daan', 'Eva']) {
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
    const vote = (index: number, correct: boolean) => anonymous.post(`${url}/vote`, {
      headers: hostHeader(players[index]), data: { answerId: visible.answers[correct ? 1 : 0].id },
    });
    for (const index of [0, 1, 2, 4]) expect((await vote(index, index === 2)).status()).toBe(204);
    await expect.poll(async () => {
      const current: Game = await (await anonymous.get(url, { headers: hostHeader(room.screenToken) })).json();
      return Date.parse(current.deadlineUtc!) - Date.parse(current.serverNow);
    }, { timeout: 8500, intervals: [100, 250, 500] }).toBeLessThan(6000);
    expect((await vote(3, true)).status()).toBe(204);
    expect((await control('close')).status()).toBe(204);
    expect((await control('reveal')).status()).toBe(204);
    const result: Game = await (await anonymous.get(url, { headers: hostHeader(players[2]) })).json();
    expect(result.myPoints).toBe(2);
    expect(result.result?.speedBonusCount).toBe(1);
    expect(result.result?.distribution.find(answer => answer.name === 'Juist')).toMatchObject({ votes: 2, winner: true });
    expect(result.result?.distribution.find(answer => answer.name === 'Fout')).toMatchObject({ votes: 3, winner: false });
    expect(result.result?.leaderboard.find(player => player.name === 'Cato')?.score).toBe(2);
    expect(result.result?.leaderboard.find(player => player.name === 'Daan')?.score).toBe(1);
    expect(result.result?.leaderboard.find(player => player.name === 'Anna')?.score).toBe(0);
  } finally { await anonymous.dispose(); }
});

test('a ranked media question stays private until reveal and scores the exact order', async ({ page, browser, baseURL }) => {
  const players = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await page.context().addCookies(editorSession.cookies);
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
    await page.getByLabel('Quiztitel').fill('Volgorde met beeld');
    await page.getByLabel('Rondenaam').fill('Ordenen');
    await page.getByLabel('Vraag 1', { exact: true }).fill('Zet de kleuren op volgorde');
    await page.getByLabel('Vraagtype').selectOption('ranking');
    await page.getByLabel('Juiste volgorde (3 tot 6 antwoorden, één per regel)').fill('Rood\nGroen\nBlauw');
    await page.getByLabel('Vraagmedia').selectOption('image');
    await page.getByLabel('Openbare HTTPS-link naar het bestand').fill('http://media.example.test/flag.svg');
    await page.getByLabel('Toegankelijke omschrijving').fill('Een vlag met drie kleuren');
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Gebruik een openbare HTTPS-link voor de media.');
    await page.getByLabel('Openbare HTTPS-link naar het bestand').fill('https://media.example.test/flag.svg');
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(page.getByText('Quiz gepubliceerd.')).toBeVisible();
    await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Volgorde met beeld' }) })
      .getByRole('button', { name: 'Spelen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'De lobby' })).toBeVisible();
    const code = new URL(page.url()).searchParams.get('host')!;
    const url = `/api/rooms/${code}`;
    const guest = await players.newPage();
    await guest.route('https://media.example.test/flag.svg', route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="red"/></svg>',
    }));
    await guest.goto(`/?room=${code}`);
    await guest.getByLabel('Je naam').fill('Anna');
    await guest.getByRole('button', { name: 'Meedoen' }).click();
    const other = await players.request.post(`${url}/join`, { data: { name: 'Bram' } });
    expect(other.status()).toBe(200);
    const otherToken: string = (await other.json()).token;
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(guest.getByRole('img', { name: 'Een vlag met drie kleuren' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Open de vraag' }).click();
    await expect(guest.getByRole('img', { name: 'Een vlag met drie kleuren' })).toBeVisible();
    const state = async (): Promise<Game> => (await players.request.get(url, { headers: hostHeader(otherToken) })).json();
    const before = await state();
    expect(before.result).toBeNull();
    expect(before.answers.map(answer => answer.name)).not.toEqual(['Rood', 'Groen', 'Blauw']);
    const shuffledIds = before.answers.map(answer => answer.id);
    const submitOther = (order: string[]) => players.request.post(`${url}/vote`, { headers: hostHeader(otherToken), data: { order } });
    expect((await submitOther([shuffledIds[0], shuffledIds[0], shuffledIds[1]])).status()).toBe(400);
    expect((await submitOther(shuffledIds)).status()).toBe(204);
    expect((await submitOther(shuffledIds)).status()).toBe(409);
    for (const [index, color] of ['Rood', 'Groen'].entries()) {
      const up = guest.getByRole('button', { name: `Verplaats ${color} omhoog` });
      for (let move = 0; move < 2 && !(await guest.locator('.ranking-list li').nth(index).innerText()).includes(color); move++)
        await up.click();
    }
    await guest.getByRole('button', { name: 'Volgorde insturen' }).click();
    await expect(guest.getByText('Je volgorde is ingestuurd.')).toBeVisible();
    await guest.reload();
    await expect(guest.getByText('Je volgorde is ingestuurd.')).toBeVisible();
    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    expect((await state()).result).toBeNull();
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await expect(guest.getByText('Jouw score: 1 (+1)')).toBeVisible();
    expect(await state()).toMatchObject({ myPoints: 0, voteCount: 2,
      result: { correctOrder: ['Rood', 'Groen', 'Blauw'], correctCount: 1, individualVotes: null } });
  } finally { await players.close(); }
});

test('templates import as independent drafts and unsaved edits can be kept', async ({ page }) => {
  await page.context().addCookies(editorSession.cookies);
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  await page.getByLabel('Quiztitel').fill('Nog niet opgeslagen');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Sluiten', exact: true }).click();
  await expect(page.getByLabel('Quiztitel')).toHaveValue('Nog niet opgeslagen');
  await page.getByLabel('Quiztitel').fill('Te delen quiz');
  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Te delen quiz' }) });
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Download sjabloon' }).click()]);
  await page.getByText('Quizsjabloon importeren').click();
  await page.getByLabel('Friends Quiz JSON-bestand').setInputFiles(await download.path());
  await expect(page.getByText('Sjabloon geïmporteerd als concept.')).toBeVisible();
  await expect(row).toHaveCount(2);
  await expect(page.getByLabel('Quiztitel')).toHaveValue('Te delen quiz');
});

test('the public home introduces the game and links to joining and quizmaster tools', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Glitter & Glamour — New Year’s Eve' })).toBeVisible();
  await expect(page.getByText('Van eerste vraag tot laatste confetti')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('link', { name: 'Ik doe mee' }).click();
  await expect(page.getByRole('heading', { name: 'Wie van jullie?' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Quizmaster worden' }).click();
  await expect(page.getByRole('heading', { name: 'Quizbibliotheek' })).toBeVisible();
});

test('invited quizmasters run isolated sessions and revocation removes access', async ({ request, playwright, baseURL }) => {
  const guest = await playwright.request.newContext({ baseURL });
  const secondHost = await playwright.request.newContext({ baseURL });
  const players = await playwright.request.newContext({ baseURL });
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
    expect((await guest.get('/api/host/accounts/audit')).status()).toBe(403);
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
    const secondInvite = await request.post('/api/host/accounts', { headers: csrf, data: { name: 'otherhost' } });
    expect(secondInvite.status()).toBe(200);
    const otherCode: string = (await secondInvite.json()).code;
    expect((await secondHost.post('/api/host/account/redeem', {
      headers: csrf, data: { code: otherCode, password },
    })).status()).toBe(204);
    expect((await secondHost.post('/api/host/account/login', {
      headers: csrf, data: { name: 'otherhost', password },
    })).status()).toBe(204);
    expect(await (await secondHost.get('/api/host/auth')).json()).toMatchObject({ authenticated: true, administrator: false });
    expect((await guest.post(`/api/host/quizzes/${saved.id}/collaborators`, {
      headers: csrf, data: { name: 'otherhost' },
    })).status()).toBe(200);
    expect(await (await guest.get(`/api/host/quizzes/${saved.id}/collaborators`)).json())
      .toContainEqual(expect.objectContaining({ name: 'otherhost' }));
    const sharedQuizzes: SavedQuiz[] = await (await secondHost.get('/api/host/quizzes')).json();
    const shared = sharedQuizzes.find(quiz => quiz.id === saved.id);
    expect(shared).toMatchObject({ sharedWithMe: true });
    expect((await secondHost.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(404);
    const coedited = await secondHost.put(`/api/host/quizzes/${saved.id}`, {
      headers: { ...csrf, 'If-Match': shared!.version }, data: { ...ownQuiz, title: 'Edited together' },
    });
    expect(coedited.status()).toBe(200);
    expect((await coedited.json()).quiz.title).toBe('Edited together');
    expect((await guest.put(`/api/host/quizzes/${saved.id}`, {
      headers: { ...csrf, 'If-Match': saved.version }, data: ownQuiz,
    })).status()).toBe(409);
    expect((await guest.delete(`/api/host/quizzes/${saved.id}/collaborators/otherhost`, { headers: csrf })).status()).toBe(204);
    expect((await secondHost.get('/api/host/quizzes')).json()).resolves.not.toContainEqual(
      expect.objectContaining({ id: saved.id }));

    const feedbackResponse = await guest.post('/api/host/feedback', {
      headers: csrf, data: { category: 'idea', title: 'Add team quiz editing', details: 'Let another host help prepare questions.' },
    });
    expect(feedbackResponse.status()).toBe(200);
    const feedback = await feedbackResponse.json();
    expect((await secondHost.get('/api/host/feedback')).json()).resolves.not.toContainEqual(
      expect.objectContaining({ id: feedback.id }));
    expect((await secondHost.put(`/api/host/feedback/${feedback.owner}/${feedback.id}`, {
      headers: csrf, data: { status: 'planned' },
    })).status()).toBe(403);
    expect((await request.get('/api/host/feedback')).json()).resolves.toContainEqual(
      expect.objectContaining({ id: feedback.id }));
    expect((await request.put(`/api/host/feedback/${feedback.owner}/${feedback.id}`, {
      headers: csrf, data: { status: 'planned' },
    })).status()).toBe(200);
    expect((await guest.get('/api/host/feedback')).json()).resolves.toContainEqual(
      expect.objectContaining({ id: feedback.id, status: 'planned' }));

    const secondQuizResponse = await secondHost.post('/api/host/quizzes', {
      headers: csrf, data: { ...ownQuiz, title: 'Second private quiz' },
    });
    expect(secondQuizResponse.status()).toBe(200);
    const secondQuiz: SavedQuiz = await secondQuizResponse.json();
    const secondRoomResponse = await secondHost.post(`/api/host/quizzes/${secondQuiz.id}/play`, { headers: csrf });
    expect(secondRoomResponse.status()).toBe(200);
    const secondRoom: RoomAccess = await secondRoomResponse.json();
    expect(secondRoom.code).not.toBe(room.code);
    await expect((await guest.get('/api/host/quizzes')).json()).resolves.not.toContainEqual(expect.objectContaining({ id: secondQuiz.id }));
    await expect((await secondHost.get('/api/host/quizzes')).json()).resolves.not.toContainEqual(expect.objectContaining({ id: saved.id }));
    expect((await guest.get(`/api/host/sessions/${secondRoom.code}`)).status()).toBe(404);
    expect((await secondHost.get(`/api/host/sessions/${room.code}`)).status()).toBe(404);
    expect((await secondHost.post(`/api/host/sessions/${room.code}/access`, { headers: csrf })).status()).toBe(404);
    expect((await secondHost.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.hostToken) })).status()).toBe(404);
    expect((await secondHost.post(`/api/rooms/${room.code}/control`, {
      headers: hostHeader(room.hostToken), data: { action: 'start' },
    })).status()).toBe(404);

    const playRoom = async (host: APIRequestContext, active: RoomAccess, names: string[]) => {
      const url = `/api/rooms/${active.code}`;
      const tokens: string[] = [];
      for (const name of names) {
        const joined = await players.post(`${url}/join`, { data: { name, avatar: 'star' } });
        expect(joined.status()).toBe(200);
        tokens.push((await joined.json()).token);
      }
      const command = (action: string) => host.post(`${url}/control`, {
        headers: hostHeader(active.hostToken), data: { action },
      });
      expect((await command('start')).status()).toBe(204);
      expect((await command('open')).status()).toBe(204);
      const state: Game = await (await players.get(url, { headers: hostHeader(tokens[0]) })).json();
      expect(state.result).toBeNull();
      for (const token of tokens) {
        expect((await players.post(`${url}/vote`, {
          headers: hostHeader(token), data: { answerId: state.answers[0].id },
        })).status()).toBe(204);
      }
      expect((await command('close')).status()).toBe(204);
      expect((await command('reveal')).status()).toBe(204);
      const result: Game = await (await players.get(url, { headers: hostHeader(tokens[0]) })).json();
      expect(result.result?.leaderboard.map(entry => entry.score)).toEqual([1, 1]);
      expect((await command('finish')).status()).toBe(204);
      const history = await host.get(`/api/host/sessions/${active.code}`);
      expect(history.status()).toBe(200);
      expect(await history.json()).toMatchObject({ questions: [{ total: 2 }], leaderboard: [{ score: 1 }, { score: 1 }] });
      const csv = await host.get(`/api/host/sessions/${active.code}/csv`);
      expect(csv.status()).toBe(200);
      expect(await csv.text()).toContain(names[0]);
      return tokens[0];
    };
    const guestPlayer = await playRoom(guest, room, ['Anna', 'Bram']);
    await playRoom(secondHost, secondRoom, ['Cato', 'Daan']);
    expect((await players.get(`/api/rooms/${secondRoom.code}`, { headers: hostHeader(guestPlayer) })).status()).toBe(401);
    expect((await secondHost.get(`/api/host/sessions/${room.code}/csv`)).status()).toBe(404);
    expect((await guest.delete(`/api/host/sessions/${secondRoom.code}`, { headers: csrf })).status()).toBe(404);
    const guestSessions = await (await guest.get('/api/host/sessions')).json();
    const otherSessions = await (await secondHost.get('/api/host/sessions')).json();
    expect(guestSessions).toContainEqual(expect.objectContaining({ code: room.code }));
    expect(guestSessions).not.toContainEqual(expect.objectContaining({ code: secondRoom.code }));
    expect(otherSessions).toContainEqual(expect.objectContaining({ code: secondRoom.code }));
    expect(otherSessions).not.toContainEqual(expect.objectContaining({ code: room.code }));
    expect((await guest.post('/api/host/accounts/guesthost/reset', { headers: csrf })).status()).toBe(403);
    expect((await request.delete('/api/host/accounts/guesthost/data', { headers: csrf })).status()).toBe(409);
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
    expect((await guest.delete('/api/host/accounts/guesthost/data', { headers: csrf })).status()).toBe(403);
    expect((await request.delete('/api/host/accounts/guesthost/data', { headers: csrf })).status()).toBe(204);
    expect((await request.get('/api/host/feedback')).json()).resolves.not.toContainEqual(
      expect.objectContaining({ id: feedback.id }));
    expect((await guest.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.screenToken) })).status()).toBe(404);
    expect((await secondHost.get(`/api/host/sessions/${secondRoom.code}`)).status()).toBe(200);
    expect(await (await request.get('/api/host/accounts')).json()).not.toContainEqual(expect.objectContaining({ name: 'guesthost' }));
    const audit = await (await request.get('/api/host/accounts/audit')).json();
    expect(audit.filter((entry: { name: string }) => entry.name === 'guesthost').map((entry: { action: string }) => entry.action))
      .toEqual(['deleted', 'revoked', 'reset', 'reissued', 'created']);
    expect(JSON.stringify(audit)).not.toContain(recovery.code);
    expect((await request.post('/api/host/accounts', { headers: csrf, data: { name: 'guesthost' } })).status()).toBe(200);
  } finally { await Promise.all([guest.dispose(), secondHost.dispose(), players.dispose()]); }
});
