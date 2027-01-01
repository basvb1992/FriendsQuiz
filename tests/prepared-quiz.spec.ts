import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { answerConfirm } from './support/confirm';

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

test('ten independent windows verify scores, reconnect, TV, private history, full recap and profile photos', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await page.context().addCookies(editorSession.cookies);
  const contexts = await Promise.all(Array.from({ length: 10 }, () =>
    browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })));
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  let room: RoomAccess | undefined;
  let saved: SavedQuiz | undefined;
  try {
    const question = (text: string, mode: 'majority' | 'trivia' | 'open' | 'ranking', answers: string[]) =>
      ({ text, mode, answers, seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [] });
    const quiz: Quiz = { title: 'Tien spelers', theme: 'party', draft: false, anonymous: true, hostVotes: false,
      doubleFinale: true, jokers: true, rounds: [
        { name: 'Start', description: '', multiplier: 1, questions: [
          question('Kies A of B', 'majority', ['A', 'B']),
          { ...question('Trivia A', 'trivia', ['A', 'B']), correctAnswer: 'A' },
          { ...question('Ons uitje', 'open', []), unanimityBonus: true },
        ] },
        { name: 'Bonus', description: '', multiplier: 3, questions: [
          question('Een twee drie', 'ranking', ['Een', 'Twee', 'Drie']),
          { ...question('Finale A', 'trivia', ['A', 'B']), correctAnswer: 'A', doublePoints: true },
        ] },
      ] };
    saved = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    room = await (await page.request.post(`/api/host/quizzes/${saved!.id}/play`, { headers: csrf })).json();
    const code = room!.code, url = `/api/rooms/${code}`;
    const players = await Promise.all(contexts.map(context => context.newPage()));
    const tv = await tvContext.newPage();
    const windowIds = await Promise.all([...players, page, tv].map(async window => {
      const session = await window.context().newCDPSession(window);
      try { return (await session.send('Browser.getWindowForTarget')).windowId; }
      finally { await session.detach(); }
    }));
    expect(new Set(windowIds).size).toBe(12);
    await tv.goto(`/?screen=${code}#${room!.screenToken}`);
    await players[0].goto(`/?room=${code}`);
    const png = await players[0].evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'blue';
      context.fillRect(0, 0, 128, 128);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await players[0].getByLabel('Foto toevoegen (optioneel)', { exact: true })
      .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    const preview = players[0].getByAltText('Voorbeeld profielfoto');
    await expect(preview).toBeVisible();
    const photo = (await preview.getAttribute('src'))!;
    expect(photo.length).toBeLessThanOrEqual(3095);
    const image = Buffer.from(photo.split(',')[1], 'base64');
    const metadata = photo.startsWith('data:image/webp')
      ? Buffer.concat([image, Buffer.from('EXIF\x04\0\0\0Exif', 'latin1')])
      : Buffer.concat([image.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, 8, 69, 120, 105, 102, 0, 0]), image.subarray(2)]);
    for (const avatar of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,' + 'A'.repeat(3073),
      photo.slice(0, photo.indexOf(',') + 1) + metadata.toString('base64')]) {
      expect((await players[0].request.post(`${url}/join`, { data: { name: 'Invalid', avatar } })).status()).toBe(400);
    }
    const joined = await Promise.allSettled(players.map(async (player, index) => {
      if (index) await player.goto(`/?room=${code}`);
      await player.getByLabel('Je naam').fill(`Speler${index}`);
      await player.getByRole('button', { name: 'Meedoen', exact: true }).click();
      await expect.poll(async () => await player.getByRole('heading', { name: 'Je zit aan tafel', exact: false }).count()
        ? 'lobby' : (await player.getByRole('alert').allTextContents()).join('; ') || `Waiting for player ${index}`,
      { timeout: 15_000 }).toBe('lobby');
    }));
    expect(joined.filter(result => result.status === 'rejected').map(result => String(result.reason))).toEqual([]);
    await expect(tv.getByText('10 spelers in de lobby')).toBeVisible();
    const tokens = await Promise.all(players.map(player =>
      player.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`)!, code)));
    const read = async (token: string): Promise<Game> =>
      (await page.request.get(url, { headers: hostHeader(token) })).json();
    expect(new Set((await Promise.all(tokens.map(read))).map(game => game.myPlayerId)).size).toBe(10);
    // The photo is linked from the view and served as a cacheable image instead of travelling with every room read.
    const link = (await read(tokens[0])).players.find(player => player.name === 'Speler0')!.avatar;
    expect(link).toMatch(new RegExp(`^${url}/avatars/[0-9a-f]{32}/[0-9a-f]{32}$`));
    const served = await page.request.get(link);
    expect(served.headers()['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(served.headers()['content-type']).toBe(photo.slice(5, photo.indexOf(';')));
    expect((await served.body()).equals(image)).toBe(true);
    expect((await page.request.get(link.replace(/[0-9a-f]{32}$/, '0'.repeat(32)))).status()).toBe(404);
    await expect(players[1].locator('.seats img')).toHaveCount(1);
    for (const surface of [players[1].locator('.seats img'), tv.locator('img.avatar-photo').first()]) {
      await expect.poll(() => surface.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    await page.goto('/');
    await page.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code, token: room!.hostToken });
    await page.goto(`/?host=${code}`);
    const command = async (action: string) => {
      expect((await page.request.post(`${url}/control`, { headers: hostHeader(room!.hostToken), data: { action } })).status()).toBe(204);
    };
    const expected = [
      [2, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      [2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
      [3, 0, 3, 0, 3, 0, 3, 0, 3, 0],
      [6, 0, 0, 6, 0, 0, 6, 0, 0, 6],
    ];
    const totals = Array<number>(10).fill(0);
    await command('start');
    for (let index = 0; index < 5; index++) {
      await command('open');
      if (index === 0) await players[0].getByRole('checkbox', { name: /Zet mijn joker in/ }).check();
      if (index === 2) {
        await Promise.all(players.map(async (player, i) => {
          await player.getByLabel('Jouw anonieme antwoord').fill(i === 0 ? 'Bos' : 'Strand');
          await player.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
        }));
        await command('review');
        await command('open');
      }
      await Promise.all(players.map(async (player, i) => {
        if (index === 3) {
          const order = i % 2 === 0 ? ['Een', 'Twee', 'Drie'] : ['Drie', 'Twee', 'Een'];
          await expect(player.getByRole('button', { name: 'Volgorde insturen', exact: true })).toBeVisible();
          for (const [position, label] of order.entries()) {
            for (let n = 0; n < 3; n++) {
              if ((await player.locator('.ranking-list li').nth(position).innerText()).includes(label)) break;
              await player.getByRole('button', { name: `Verplaats ${label} omhoog`, exact: true }).click();
            }
          }
          await player.getByRole('button', { name: 'Volgorde insturen', exact: true }).click();
        } else {
          const answer = index === 0 ? (i < 6 ? 'A' : 'B') : index === 2 ? 'Bos'
            : (index === 4 ? i % 3 === 0 : i % 2 === 0) ? 'A' : 'B';
          await player.getByRole('button', { name: answer, exact: true }).click();
        }
      }));
      await expect.poll(async () => (await read(room!.hostToken)).voteCount).toBe(10);
      if (index === 0) {
        await expect(tv.getByText('10 van 10 stemmen binnen')).toBeVisible();
        await contexts[9].setOffline(true);
      }
      expect((await read(room!.hostToken)).answerHistory).toHaveLength(index);
      expect((await read(tokens[0])).answerHistory).toBeNull();
      await command('close');
      await command('reveal');
      if (index === 0) {
        await expect(tv.getByLabel('Stemverdeling')).toBeVisible();
        expect((await read(room!.screenToken)).result!.individualVotes).toBeNull();
        await contexts[9].setOffline(false);
        await players[9].reload();
        await expect(players[9].getByLabel('Stemverdeling')).toBeVisible();
        expect(await players[9].evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`), code)).toBe(tokens[9]);
      }
      const snapshots = await Promise.all(tokens.map(read));
      snapshots.forEach((game, i) => {
        expect(game.myPoints, `question ${index + 1}, player ${i}`).toBe(expected[index][i]);
        totals[i] += expected[index][i];
        expect(game.result!.leaderboard.find(row => row.name === `Speler${i}`)!.score).toBe(totals[i]);
      });
      const history = (await read(room!.hostToken)).answerHistory!;
      expect(history).toHaveLength(index + 1);
      expect(history.every(question => question.individualVotes === null)).toBe(true);
      await command('leaderboard');
      if (index < 4) await command('next');
    }
    await page.getByText('Eerdere uitslagen', { exact: true }).click();
    await page.getByText('1. Kies A of B', { exact: true }).click();
    await expect(page.getByText('1. Kies A of B', { exact: true }).locator('..').getByLabel('Stemverdeling')).toContainText('A');
    await command('finish');
    await expect(tv.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible();
    expect(totals).toEqual([14, 3, 7, 9, 7, 3, 12, 2, 6, 8]);
    const final = await read(tokens[0]);
    expect(final.evening!.points).toBe(71);
    expect(final.answerHistory).toHaveLength(5);
    expect(final.answerHistory![3].correctOrder).toEqual(['Een', 'Twee', 'Drie']);
    expect(final.answerHistory![3].correctCount).toBe(5);
    await players[0].getByText('Alle antwoorden terugkijken', { exact: true }).click();
    await players[0].getByText('3. Ons uitje', { exact: true }).click();
    await expect(players[0].getByText('3. Ons uitje', { exact: true }).locator('..').getByLabel('Stemverdeling')).toContainText('Bos');
    await players[0].reload();
    await expect(players[0].getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible();
    const detail = await (await page.request.get(`/api/host/sessions/${code}`)).json();
    expect(detail.questions[0].distribution.map((answer: { votes: number }) => answer.votes)).toEqual([6, 4]);
    expect(detail.questions.every((question: { individualVotes: unknown }) => question.individualVotes === null)).toBe(true);
  } finally {
    await Promise.all([...contexts, tvContext].map(context => context.close()));
    if (room) expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    if (saved) expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('non-anonymous history preserves named votes and excludes unfinished questions', async ({ page }) => {
  await page.context().addCookies(editorSession.cookies);
  const quiz: Quiz = { title: 'Zichtbare stemmen', theme: 'party', draft: false, anonymous: false,
    hostVotes: false, doubleFinale: false, rounds: [{ name: 'Ronde', description: '', multiplier: 1,
      questions: ['Eerste vraag', 'Niet onthulde vraag'].map(text =>
        ({ text, seconds: 120, doublePoints: false, unanimityBonus: false, answers: ['A', 'B'], excludedNames: [] })) }] };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  try {
    const players = await Promise.all(['Anna', 'Bram'].map(async name =>
      (await (await page.request.post(`${url}/join`, { data: { name } })).json()).token as string));
    const command = async (action: string) => {
      expect((await page.request.post(`${url}/control`, { headers: hostHeader(room.hostToken), data: { action } })).status()).toBe(204);
    };
    const read = async (token: string): Promise<Game> =>
      (await page.request.get(url, { headers: hostHeader(token) })).json();
    await command('start');
    await command('open');
    const answers = (await read(players[0])).answers;
    for (const [index, token] of players.entries()) {
      expect((await page.request.post(`${url}/vote`, {
        headers: hostHeader(token), data: { answerId: answers.find(answer => answer.name === ['A', 'B'][index])!.id },
      })).status()).toBe(204);
    }
    await command('close');
    await command('reveal');
    await command('leaderboard');
    await command('next');
    await command('open');
    expect((await read(players[0])).answerHistory).toBeNull();
    const history = (await read(room.hostToken)).answerHistory!;
    expect(history).toHaveLength(1);
    expect(history[0].individualVotes).toEqual(expect.arrayContaining([
      { player: 'Anna', answer: 'A' }, { player: 'Bram', answer: 'B' },
    ]));
    await command('finish');
    expect((await read(players[0])).answerHistory).toEqual(history);
    const detail = await (await page.request.get(`/api/host/sessions/${room.code}`)).json();
    expect(detail.questions).toEqual(history);
  } finally {
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('a quizmaster can save a draft, prepare and reorder questions, and publish', async ({ page }) => {
  await page.goto('/?host=dashboard');
  await page.getByText('Ik ben de beheerder').click();
  await page.getByLabel('Beheerderssleutel').fill(key);
  await page.getByRole('button', { name: 'Aanmelden als beheerder' }).click();
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  const title = 'Vriendenavond editorrepetitie';
  await page.getByLabel('Quiztitel').fill(title);
  const quizRow = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  const play = quizRow.getByRole('button', { name: 'Spelen', exact: true });
  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  await expect(play).toBeDisabled();
  await page.getByLabel('Rondenaam').fill('Vriendschap');
  await page.getByLabel('Vraag 1', { exact: true }).fill('Wie kent alle inside jokes?');
  await page.getByRole('button', { name: 'Vraag toevoegen', exact: true }).click();
  await page.getByLabel('Vraag 2', { exact: true }).fill('Wie komt altijd te laat?');
  await page.getByRole('button', { name: 'Vraag omhoog 2' }).click();
  await expect(page.getByLabel('Vraag 1', { exact: true })).toHaveValue('Wie komt altijd te laat?');
  await page.getByLabel('Vraagtype').first().selectOption('open');
  await expect(page.getByText('Spelers sturen anoniem een antwoord in.', { exact: false })).toBeVisible();
  await page.getByLabel('Vraagtype').nth(1).selectOption('trivia');
  await page.getByLabel('Trivia-antwoorden (één per regel)').fill('Ja\nNee');
  await page.getByLabel('Juiste antwoord').selectOption({ label: 'Ja' });
  await page.getByLabel('Quiztitel').press('Enter');
  await expect(page.getByLabel('Quiztitel')).toBeFocused();
  await expect(play).toBeDisabled();
  await page.getByRole('button', { name: 'Samenvatting', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Quizvoorbeeld' }).getByRole('listitem').first()).toContainText('Wie komt altijd te laat?');
  await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
  await expect(page.getByText('Quiz gepubliceerd.')).toBeVisible();
  const unpublish = page.getByRole('button', { name: 'Terugzetten naar concept' });
  await unpublish.click();
  await answerConfirm(page, false);
  await expect(play).toBeEnabled();
  await unpublish.click();
  await answerConfirm(page, true);
  await expect(play).toBeDisabled();
  await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
  await expect(play).toBeEnabled();
  await page.reload();
  await expect(quizRow.getByText('1 ronde · 2 vragen', { exact: true })).toBeVisible();
  await expect(quizRow.locator('.quiz-status')).toHaveText('Gepubliceerd');
  await play.click();
  await expect(page.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test('open answers are reviewed privately before players vote', async ({ page, browser, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  const playerContext = await browser.newContext({ baseURL });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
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
    await page.goto('/');
    await page.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token), { code: room.code, token: room.hostToken });
    await page.goto(`/?host=${room.code}`);
    await expect(page.getByText('2 van 3 antwoorden ontvangen')).toBeVisible();
    await page.getByRole('button', { name: 'Antwoorden controleren' }).click();
    await answerConfirm(page, false);
    expect((await state(room.screenToken)).phase).toBe('CollectingAnswers');
    expect((await suggest(players[2], 'naar het strand')).status()).toBe(204);
    expect((await state(room.screenToken)).suggestions).toBeNull();
    expect((await state(room.hostToken, true)).suggestions).toBeNull();
    await expect(page.getByText('3 van 3 antwoorden ontvangen')).toBeVisible();
    await page.getByRole('button', { name: 'Antwoorden controleren' }).click();
    expect((await suggest(players[1], 'Te laat')).status()).toBe(409);
    expect((await state(players[0])).suggestions).toBeNull();

    await expect(page.getByText('Niet geschikt')).toBeVisible();
    await expect(page.getByText('Naar het strand')).toBeVisible();
    await expect(page.getByText('2 antwoorden klaar · minimaal 2 nodig')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const button of ['Bewerken: Naar het strand', 'Verwijderen: Niet geschikt', 'Open de stemronde']) {
      const box = await page.getByRole('button', { name: button }).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(48);
    }
    const suggestion = (await state(room.hostToken, true)).suggestions!.find(answer => answer.name === 'Naar het strand')!;
    expect((await anonymous.post(`${url}/control`, {
      headers: hostHeader(players[0]), data: { action: 'editSuggestion', target: suggestion.id, name: 'Onbevoegd' },
    })).status()).toBe(403);
    await page.getByRole('button', { name: 'Bewerken: Naar het strand' }).click();
    await expect(page.getByRole('button', { name: 'Open de stemronde' })).toBeDisabled();
    const edited = page.getByLabel('Antwoord wijzigen');
    await edited.fill('niet geschikt');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Gebruik een uniek antwoord; maximaal 50 antwoorden zijn toegestaan.');
    await expect(edited).toHaveValue('niet geschikt');
    await edited.fill('Naar het bos');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.getByText('Naar het bos', { exact: true })).toBeVisible();
    expect((await state(room.hostToken, true)).suggestions).toContainEqual({ ...suggestion, name: 'Naar het bos' });
    expect((await state(room.screenToken)).suggestions).toBeNull();
    await page.setViewportSize({ width: 768, height: 1024 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
    await page.getByRole('button', { name: 'Verwijderen: Niet geschikt' }).click();
    await answerConfirm(page, true);
    await expect(page.getByRole('button', { name: 'Open de stemronde' })).toBeDisabled();
    await page.getByLabel('Antwoord toevoegen').fill('Naar het park');
    await expect(page.getByRole('button', { name: 'Open de stemronde' })).toBeDisabled();
    await page.getByRole('button', { name: 'Toevoegen', exact: true }).click();
    await expect(page.getByLabel('Antwoord toevoegen')).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Open de stemronde' })).toBeEnabled();
    await page.getByLabel('Antwoord toevoegen').fill('Nog niet toegevoegd');
    await expect(page.getByRole('button', { name: 'Open de stemronde' })).toBeDisabled();
    await page.getByLabel('Antwoord toevoegen').clear();
    expect((await state(room.screenToken)).answers).toEqual([]);
    await page.getByRole('button', { name: 'Open de stemronde' }).click();
    await expect(guest.getByRole('button', { name: 'Naar het bos' })).toBeVisible();
    const visible = await state(room.screenToken);
    expect(visible.answers.map(answer => answer.name)).toEqual(['Naar het bos', 'Naar het park']);
    expect(JSON.stringify(visible)).not.toContain('Niet geschikt');
    expect((await command('editSuggestion', suggestion.id, 'Te laat')).status()).toBe(409);
    await guest.getByRole('button', { name: 'Naar het bos' }).click();
    expect((await anonymous.post(`${url}/vote`, { headers: hostHeader(players[1]), data: { answerId: visible.answers[0].id } })).status()).toBe(204);
    expect((await command('close')).status()).toBe(204);
    expect((await command('reveal')).status()).toBe(204);
    const result = await state(players[0]);
    expect(result.myPoints).toBe(1);
    expect(result.result?.distribution.find(answer => answer.name === 'Naar het bos')).toMatchObject({ votes: 2, winner: true });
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

for (const language of ['nl', 'es'] as const) {
test(`direct invitation email requires an explicit send and reports send outcomes in ${language}`, async ({ page }) => {
  const spanish = language === 'es';
  await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  const recipient = 'quiz+test@example.test';
  const invite = { name: 'email-ui-host', code: 'x'.repeat(43), expiresUtc: new Date(Date.now() + 86400000).toISOString() };
  await page.context().addCookies(editorSession.cookies);

  await page.route('**/api/host/auth', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), invitationEmail: true } });
  });
  await page.route('**/api/host/accounts', route => route.request().method() === 'POST'
    ? route.fulfill({ json: invite })
    : route.continue());
  let submissions = 0;
  await page.route('**/api/host/accounts/email', async route => {
    expect(route.request().postDataJSON()).toEqual({ code: invite.code, recipient, language });
    submissions++;
    if (submissions === 1) {
      await route.fulfill({ status: 502, contentType: 'application/problem+json',
        json: { title: 'Het verzenden van de uitnodigingsmail is niet bevestigd.' } });
    } else {
      await route.fulfill({ status: 204 });
    }
  });
  await page.goto('/?host=admin&tab=quizmasters');
  await page.getByLabel(spanish ? 'Nuevo nombre de usuario' : 'Nieuwe gebruikersnaam').fill(invite.name);
  await page.getByRole('button', { name: spanish ? 'Crear invitación' : 'Uitnodiging maken' }).click();
  const send = page.getByRole('button', { name: spanish ? 'Enviar invitación' : 'Verstuur uitnodiging' });
  await expect(send).toBeVisible();
  expect(submissions).toBe(0);
  await page.getByLabel(spanish ? 'Correo electrónico del destinatario' : 'E-mailadres van de ontvanger').fill(recipient);
  await send.click();
  await expect(page.getByRole('alert')).toHaveText(spanish ? 'No se pudo confirmar el envío del correo de invitación.'
    : 'Het verzenden van de uitnodigingsmail is niet bevestigd.');
  await expect(page.getByRole('link', { name: spanish ? 'Abrir correo de invitación' : 'Open uitnodigingsmail' })).toBeVisible();
  await send.click();
  await expect(page.getByRole('status')).toContainText(spanish ? 'La entrega aún no está confirmada.' : 'Bezorging is nog niet bevestigd.');
  await expect(send).toBeDisabled();
  expect(submissions).toBe(2);
});
}

test('a quizmaster can invite another host through the dashboard', async ({ page, browser, baseURL }) => {
  await page.context().addCookies(editorSession.cookies);
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async (value: string) => sessionStorage.setItem('test:copied-invitation', value) },
  }));
  await page.goto('/?host=admin&tab=quizmasters');
  await expect(page).toHaveURL(/host=admin&tab=quizmasters/);
  await expect(page.getByRole('heading', { name: 'Quizmasters beheren' })).toBeVisible();
  const nameInput = page.getByLabel('Nieuwe gebruikersnaam');
  await nameInput.fill('host@example.test');
  expect(await nameInput.evaluate(input => (input as HTMLInputElement).validity.patternMismatch)).toBe(true);
  await nameInput.fill('host with spaces');
  expect(await nameInput.evaluate(input => (input as HTMLInputElement).validity.patternMismatch)).toBe(true);
  await expect(nameInput).toHaveAccessibleDescription(/Spaties zijn niet toegestaan/);
  await nameInput.fill('browser-host_1');
  await page.getByLabel('Weergavenaam (optioneel)', { exact: true }).fill('Quizmaster van Breda');
  await page.getByRole('button', { name: 'Uitnodiging maken' }).click();
  const invitedRow = page.locator('.admin-list > li').filter({ hasText: 'browser-host_1' });
  await expect(invitedRow).toContainText('Quizmaster van Breda');
  await expect(invitedRow).toContainText('@browser-host_1');
  const codeElement = page.locator('code');
  await expect(codeElement).toBeVisible();
  const code = await codeElement.innerText();
  const mailto = await page.getByRole('link', { name: 'Open uitnodigingsmail' }).getAttribute('href');
  expect(mailto).toBeTruthy();
  const draft = new URL(mailto!);
  expect(draft.protocol).toBe('mailto:');
  expect(draft.pathname).toBe('');
  expect(draft.searchParams.get('subject')).toContain('Uitnodiging');
  const body = draft.searchParams.get('body')!;
  expect(body).toContain(code);
  expect(body).toContain('browser-host_1');
  expect(body).toContain('Gebruikersnaam (zonder spaties)');
  expect(body).toContain('Weergavenaam: Quizmaster van Breda');
  expect(body).toContain('minimaal 12 tekens');
  expect(body).toContain('geen Microsoft-aanmelding');
  const activationUrl = `${baseURL}/?host=dashboard&activate=1`;
  expect(body).toContain(activationUrl);
  expect(activationUrl).not.toContain(code);
  await page.getByRole('button', { name: 'Kopieer uitnodiging' }).click();
  await expect(page.getByText('Uitnodiging gekopieerd.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('test:copied-invitation'))).toContain(body);
  const context = await browser.newContext({ baseURL });
  try {
    const guest = await context.newPage();
    await guest.goto(activationUrl);
    await expect(guest.getByLabel('Uitnodigingscode')).toBeVisible();
    await guest.getByLabel('Uitnodigingscode').fill(code);
    await guest.getByLabel('Weergavenaam (optioneel)', { exact: true }).fill('Quizmaster José');
    await guest.getByLabel('Nieuw wachtwoord').fill('a secure guest test password');
    await guest.getByLabel('Herhaal wachtwoord').fill('a secure guest test password');
    await guest.getByRole('button', { name: 'Account activeren' }).click();
    await expect(guest.getByText(/Account geactiveerd/)).toBeVisible();
    await guest.getByLabel('Gebruikersnaam', { exact: true }).fill('browser-host_1');
    await guest.getByLabel('Wachtwoord', { exact: true }).fill('a secure guest test password');
    await guest.getByRole('button', { name: 'Aanmelden', exact: true }).click();
    await expect(guest.getByText('Quizmaster José', { exact: true })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Nieuwe quiz' })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Quizmasters beheren' })).toHaveCount(0);
    await guest.goto('/?host=admin&tab=quizmasters');
    await expect(guest.getByText('Alleen de beheerder heeft toegang tot het beheerpaneel.', { exact: true })).toBeVisible();
    await expect(guest.getByLabel('Nieuwe gebruikersnaam')).toHaveCount(0);
    await guest.goto('/?host=dashboard&invite=1');
    await expect(guest.getByText('Alleen de beheerder kan quizmasters uitnodigen.', { exact: true })).toBeVisible();
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
    await page.getByLabel('Quiztitel').fill('Samen quizzen');
    await page.getByLabel('Rondenaam').fill('Samen');
    await page.getByLabel('Vraag 1', { exact: true }).fill('Wie maakt de quiz?');
    await page.getByRole('button', { name: 'Concept opslaan' }).click();
    const sharedRow = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Samen quizzen' }) });
    await sharedRow.getByText('Quiz delen met quizmaster').click();
    await sharedRow.getByLabel('Gebruikersnaam').fill('browser-host_1');
    await sharedRow.getByRole('button', { name: 'Toegang geven' }).click();
    await guest.reload();
    const guestSharedRow = guest.getByRole('listitem').filter({ has: guest.getByRole('heading', { name: 'Samen quizzen' }) });
    await expect(guestSharedRow).toContainText('Met mij gedeeld');
    await guestSharedRow.getByRole('button', { name: 'Bewerken' }).click();
    await guest.getByLabel('Quiztitel').fill('Eigen concept na conflict');
    await page.getByLabel('Quiztitel').fill('Samen aangepast');
    await page.getByRole('button', { name: 'Concept opslaan' }).click();
    await expect(page.getByRole('heading', { name: 'Samen aangepast' })).toBeVisible();
    await guest.getByRole('button', { name: 'Concept opslaan' }).click();
    await expect(guest.getByRole('alert')).toContainText('Je wijzigingen staan nog in de editor.');
    await expect(guest.getByLabel('Quiztitel')).toHaveValue('Eigen concept na conflict');
    await guest.getByRole('button', { name: 'Laad nieuwste versie' }).click();
    await answerConfirm(guest, false);
    await expect(guest.getByLabel('Quiztitel')).toHaveValue('Eigen concept na conflict');
    await guest.getByRole('button', { name: 'Bewaar mijn versie als concept' }).click();
    await expect(guest.getByText('De oorspronkelijke quiz is niet gewijzigd.', { exact: false })).toBeVisible();
    const draftCopy = guest.getByRole('listitem').filter({ has: guest.getByRole('heading', { name: 'Eigen concept na conflict' }) });
    await expect(draftCopy).toContainText('Concept');
    await expect(draftCopy).not.toContainText('Met mij gedeeld');
    const updatedShare = guest.getByRole('listitem').filter({ has: guest.getByRole('heading', { name: 'Samen aangepast' }) });
    await updatedShare.getByRole('button', { name: 'Bewerken' }).click();
    await page.getByLabel('Quiztitel').fill('Samen, nieuwste versie');
    await page.getByRole('button', { name: 'Concept opslaan' }).click();
    await expect(page.getByRole('heading', { name: 'Samen, nieuwste versie' })).toBeVisible();
    await guest.getByLabel('Quiztitel').fill('Samen aangepast');
    await guest.getByRole('button', { name: 'Concept opslaan' }).click();
    await expect(guest.getByRole('alert')).toContainText('Je wijzigingen staan nog in de editor.');
    await guest.getByRole('button', { name: 'Laad nieuwste versie' }).click();
    await expect(guest.getByLabel('Quiztitel')).toHaveValue('Samen, nieuwste versie');
    await guest.getByLabel('Quiztitel').fill('Samen gecontroleerd');
    await guest.getByRole('button', { name: 'Concept opslaan' }).click();
    await expect(guest.getByText('Concept opgeslagen.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Samen gecontroleerd' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Eigen concept na conflict' })).toHaveCount(0);
    await guest.locator('#feedback summary').click();
    await guest.locator('#feedback').getByLabel('Titel').fill('Feedback vanuit de interface');
    await guest.locator('#feedback').getByLabel('Beschrijving').fill('De feedbackflow werkt rechtstreeks vanuit de quizmasterbibliotheek.');
    await guest.locator('#feedback').getByRole('button', { name: 'Feedback versturen' }).click();
    await expect(guest.getByText('Bedankt! Je feedback is opgeslagen.')).toBeVisible();
    await page.reload();
    await page.locator('#feedback summary').click();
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
    await expect(guest.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    const roomCode = new URL(guest.url()).searchParams.get('host')!;
    const url = `/api/rooms/${roomCode}`;
    const playerTokens: string[] = [];
    for (const name of ['Noor', 'Sam']) {
      const joined = await guest.request.post(`${url}/join`, { data: { name, avatar: 'star' } });
      expect(joined.status()).toBe(200);
      playerTokens.push((await joined.json()).token);
    }
    await expect(guest.getByText('2 spelers in de lobby')).toBeVisible();
    await guest.getByRole('button', { name: 'Meer opties' }).click();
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
    await guest.getByRole('button', { name: 'Naar de finale' }).click();
    await expect(tv.getByRole('heading', { name: 'Jullie podium' })).toBeVisible();
    expect((await page.request.get(`/api/host/sessions/${roomCode}`)).status()).toBe(404);
    await guest.goto('/?host=dashboard');
    await expect(guest.getByRole('heading', { name: 'Mijn eigen quiz' }).first()).toBeVisible();
    const history = await guest.request.get(`/api/host/sessions/${roomCode}`);
    expect(history.status()).toBe(200);
    expect(await history.json()).toMatchObject({ title: 'Mijn eigen quiz', questions: [{ total: 2 }] });
    await page.goto('/?host=admin&tab=quizmasters');
    await page.getByRole('listitem').filter({ hasText: 'browser-host_1' }).getByRole('button', { name: 'Wachtwoord herstellen' }).click();
    await answerConfirm(page, true);
    await expect(page.locator('code')).not.toHaveText(code);
    const resetCode = await page.locator('code').innerText();
    expect(resetCode).not.toBe(code);
    const resetDraft = new URL((await page.getByRole('link', { name: 'Open uitnodigingsmail' }).getAttribute('href'))!);
    expect(resetDraft.searchParams.get('subject')).toContain('Herstel');
    expect(resetDraft.searchParams.get('body')).toContain(resetCode);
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
    expect((await request.post(`${url}/control`, {
      headers: hostHeader(room.hostToken), data: { action: 'rename', target: second.answers[1].id, name: 'Milou' },
    })).status()).toBe(204);
    const corrected = await state(mila);
    expect(corrected.myPlayerId).toBe(second.answers[1].id);
    expect(corrected.myVote).toBe(second.answers[1].id);
    expect(corrected.answers).toEqual([second.answers[0], { ...second.answers[1], name: 'Milou' }]);
    expect((await command('close')).status()).toBe(204);
    expect((await command('reveal')).status()).toBe(204);
    expect(await state(sam)).toMatchObject({ myPoints: 12, result: { unanimous: true } });
    expect((await command('finish')).status()).toBe(204);
    expect((await state()).leaderboard?.map(entry => entry.score)).toEqual([14, 14, 12]);
    expect((await command('highlights')).status()).toBe(204);
    expect((await state()).highlights).toContainEqual({ key: 'nominated', value: 'Milou', count: 3 });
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

test('YouTube media accepts single-video links and rejects other URLs', async ({ page }) => {
  await page.context().addCookies(editorSession.cookies);
  const id = 'QuizDemo_01';
  const canonical = `https://www.youtube.com/watch?v=${id}`;
  const question = { text: 'Wat zie je?', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] };
  const withVideo = (url: string) => ({ ...question, media: { kind: 'youtube' as const, url, description: 'Een quizvideo' } });
  const quiz: Quiz = { title: 'YouTube-linktest', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Video', description: '', multiplier: 1, questions: [
      withVideo(`https://m.youtube.com/watch?feature=share&v=${id}&t=42`),
      withVideo(`https://youtu.be/${id}?si=share`),
      withVideo(`https://www.youtube.com/shorts/${id}`),
      withVideo(`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`),
    ] }] };
  const save = (data: Quiz) => page.request.post('/api/host/quizzes', { headers: csrf, data });
  const response = await save(quiz);
  expect(response.status()).toBe(200);
  const saved: SavedQuiz = await response.json();
  expect(saved.quiz.rounds[0].questions.map(item => item.media?.url)).toEqual(quiz.rounds[0].questions.map(() => canonical));

  for (const url of [
    `http://youtu.be/${id}`,
    `https://www.youtube.com.example.test/watch?v=${id}`,
    `https://www.youtube.com/playlist?list=${id}`,
    'https://youtu.be/not-a-valid-id',
  ]) {
    const invalid = await save({ ...quiz, rounds: [{ ...quiz.rounds[0], questions: [withVideo(url)] }] });
    expect(invalid.status(), url).toBe(400);
  }
});

test('question media, team scores and jokers stay private until their reveal', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const players = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const description = 'Een rood en blauw vlak';
  const videoUrl = 'https://media.example.test/colors.webm';
  const youtubeDescription = 'Een video over kleuren';
  const embedUrl = 'https://www.youtube-nocookie.com/embed/QuizDemo_01?playsinline=1';
  // A short, silent 32×32 clip generated from a canvas for offline playback.
  const clip = Buffer.from(
    'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAJMEU2bdLlNu4tTq4QVSalmU6yBbk27i1OrhBZUrmtTrIGTTbuLU6uEH0O2dVOsgcFNu4xTq4QcU7trU6yCAjrsrgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBEiYREGpLhTYCGQ2hyb21lV0GGQ2hyb21lFlSua6mup9eBAXPFh0SxDe/NfQ2DgQFV7oEBhoVWX1ZQOOCKsIEguoEgU8CBAR9DtnUBAAAAAAABbeeBAKDtocCBAAAAMAMAnQEqIAAgAAAHCIWFiJmEiAEkEBOtUB/AH9AQQsl0g4D+/Vez/+wAhiL0n/sAT//b30gLpdL/7dsAdaGopqbugQGloVACAJ0BKiAAIAAABwiFhYiZhIgBJBAAPIeeTgD+/7qDAKDSobGBANYA8QEAABAJIADAAPK/oGACCHAA/v9NEv/9vfSAul0v/t77/7O2F/nbC/zu/vfAdaGZppfugQGlktEBAAAQCSAAwADCwX+gAEOAAPuBAKDQoa+BAaEA8QEAABAJIADAAPK/oGACCHAA/v1Xs//sAIYi9J/7AE//299IC6XS/+3bAHWhmaaX7oEBpZLRAQAAEAkgAMAAwsF/oABDgAD7gdag06GxgQJqAPEBAAAQCSAAwADyv6BgAghwAP7/TRL//b30gLpdL/7e+/+zthf52wv87v73wHWhmaaX7oEBpZLRAQAAEAkgAMAAwsF/oABDgAD7ggGhHFO7a427i7OBALeG94EB8YHB',
    'base64',
  );
  try {
    await page.context().addCookies(editorSession.cookies);
    const videoReferers: (string | null)[] = [];
    await page.context().route(videoUrl, async route => {
      videoReferers.push(await route.request().headerValue('referer'));
      await route.fulfill({ contentType: 'video/webm', body: clip });
    });
    const referers: (string | null)[] = [];
    await page.context().route('https://www.youtube-nocookie.com/**', async route => {
      referers.push(await route.request().headerValue('referer'));
      await route.fulfill({ contentType: 'text/html', body: '<p>YouTube mock</p>' });
    });
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
    await page.getByLabel('Quiztitel').fill('Volgorde met beeld');
    await page.getByRole('checkbox', { name: 'Anoniem stemmen' }).check();
    await page.getByLabel('Teams (optioneel, één naam per regel)').fill('Sterren\nManen');
    await page.getByRole('checkbox', { name: 'Eén joker per speler voor dubbele vraagpunten' }).check();
    await page.getByLabel('Rondenaam').fill('Ordenen');
    await page.getByLabel('Puntenvermenigvuldiger').fill('2');
    await page.getByLabel('Vraag 1', { exact: true }).fill('Zet de kleuren op volgorde');
    await page.getByLabel('Vraagtype').selectOption('ranking');
    await page.getByLabel('Juiste volgorde (3 tot 6 antwoorden, één per regel)').fill('Rood\nGroen\nBlauw');
    await page.getByLabel('Vraagmedia').selectOption('image');
    await page.getByLabel('Openbare HTTPS-link naar het bestand').fill('https://media.example.test/flag.svg');
    await page.getByLabel('Toegankelijke omschrijving').fill('Een vlag met drie kleuren');
    await page.getByRole('button', { name: 'Vraag toevoegen', exact: true }).click();
    await page.getByLabel('Vraag 2', { exact: true }).fill('Welke kleur zag je als eerste?');
    const videoQuestion = page.locator('.editor-question').nth(1);
    await videoQuestion.getByLabel('Vraagtype').selectOption('trivia');
    await videoQuestion.getByLabel('Trivia-antwoorden (één per regel)').fill('Rood\nBlauw');
    await videoQuestion.getByLabel('Juiste antwoord').selectOption({ label: 'Rood' });
    await videoQuestion.getByLabel('Vraagmedia').selectOption('video');
    const link = videoQuestion.getByLabel('Openbare HTTPS-link naar het bestand');
    await link.fill(videoUrl.replace('https:', 'http:'));
    await videoQuestion.getByLabel('Toegankelijke omschrijving').fill(description);
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Gebruik een openbare HTTPS-link voor de media.');
    await link.fill(videoUrl);
    await page.getByRole('button', { name: 'Vraag toevoegen', exact: true }).click();
    await page.getByLabel('Vraag 3', { exact: true }).fill('Wie zou deze video delen?');
    const youtubeQuestion = page.locator('.editor-question').nth(2);
    await youtubeQuestion.getByLabel('Vraagmedia').selectOption('youtube');
    await youtubeQuestion.getByLabel('HTTPS-link naar een YouTube-video').fill('https://youtu.be/QuizDemo_01?si=example');
    await youtubeQuestion.getByLabel('Toegankelijke omschrijving').fill(youtubeDescription);
    await page.getByRole('button', { name: 'Vraag toevoegen', exact: true }).click();
    const memoryQuestion = page.locator('.editor-question').nth(3);
    await memoryQuestion.getByLabel('Vraag 4', { exact: true }).fill('Wie herinnert zich deze foto?');
    await memoryQuestion.getByLabel('Vraagmedia').selectOption('memory');
    await memoryQuestion.getByLabel('Toegankelijke omschrijving').fill('Onze herinnering');
    const photo = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 30;
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await memoryQuestion.getByLabel('Herinneringsfoto kiezen').setInputFiles({
      name: 'herinnering.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64'),
    });
    await expect(memoryQuestion.getByRole('img', { name: 'Onze herinnering' })).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(page.getByText('Quiz gepubliceerd.')).toBeVisible();
    await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Volgorde met beeld' }) })
      .getByRole('button', { name: 'Spelen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    const code = new URL(page.url()).searchParams.get('host')!;
    const url = `/api/rooms/${code}`;
    await page.getByRole('button', { name: 'Meer opties' }).click();
    const [tv] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Open tv-scherm' }).click()]);
    const guest = await players.newPage();
    await guest.route('https://media.example.test/flag.svg', route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="red"/></svg>',
    }));
    await guest.route(videoUrl, route => route.fulfill({ status: 404 }));
    await guest.goto(`/?room=${code}`);
    await guest.getByLabel('Je naam').fill('Anna');
    await guest.getByRole('button', { name: 'Meedoen' }).click();
    const other = await players.request.post(`${url}/join`, { data: { name: 'Bram' } });
    expect(other.status()).toBe(200);
    const otherToken: string = (await other.json()).token;
    const teamSelect = guest.getByLabel('Jouw team');
    await expect(teamSelect).toHaveValue('Sterren');
    await teamSelect.selectOption('Manen');
    await expect(guest.locator('.seat').filter({ hasText: 'Anna' }).filter({ hasText: 'Manen' })).toBeVisible();
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(tv.getByText('Bonusronde · 2× punten')).toBeVisible();
    expect((await players.request.post(`${url}/team`, { headers: hostHeader(otherToken), data: { name: 'Sterren' } })).status()).toBe(409);
    await expect(guest.getByRole('img', { name: 'Een vlag met drie kleuren' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Open de vraag' }).click();
    await expect(guest.getByRole('img', { name: 'Een vlag met drie kleuren' })).toBeVisible();
    await guest.getByText('Hoe werkt de puntentelling?').click();
    await expect(guest.getByText('Alleen de volledige juiste volgorde levert een punt op.')).toBeVisible();
    await expect(guest.getByText('Een joker verdubbelt je vraagpunten', { exact: false })).toBeVisible();
    const state = async (): Promise<Game> => (await players.request.get(url, { headers: hostHeader(otherToken) })).json();
    const before = await state();
    expect(before.result).toBeNull();
    expect(before.teamLeaderboard).toBeNull();
    expect(before.evening).toBeNull();
    expect(before.answers.map(answer => answer.name)).not.toEqual(['Rood', 'Groen', 'Blauw']);
    const shuffledIds = before.answers.map(answer => answer.id);
    const submitOther = (order: string[]) => players.request.post(`${url}/vote`, { headers: hostHeader(otherToken), data: { order } });
    expect((await submitOther([shuffledIds[0], shuffledIds[0], shuffledIds[1]])).status()).toBe(400);
    expect((await submitOther(shuffledIds)).status()).toBe(204);
    // The same order may be sent again while voting is open; it still counts once.
    expect((await submitOther(shuffledIds)).status()).toBe(204);
    for (const [index, color] of ['Rood', 'Groen'].entries()) {
      const up = guest.getByRole('button', { name: `Verplaats ${color} omhoog` });
      for (let move = 0; move < 2 && !(await guest.locator('.ranking-list li').nth(index).innerText()).includes(color); move++)
        await up.click();
    }
    await guest.getByRole('checkbox', { name: /Zet mijn joker in/ }).check();
    await guest.getByRole('button', { name: 'Volgorde insturen' }).click();
    await expect(guest.getByText('Je volgorde is ingestuurd.')).toBeVisible();
    await guest.reload();
    await expect(guest.getByText('Je volgorde is ingestuurd.')).toBeVisible();
    await expect(guest.getByText('Joker ingezet voor deze vraag.')).toBeVisible();
    // The order can be rearranged and sent again; the joker stays on this question.
    await guest.getByRole('button', { name: 'Wijzig volgorde' }).click();
    await guest.getByRole('button', { name: 'Volgorde insturen' }).click();
    await expect(guest.getByRole('button', { name: 'Wijzig volgorde' })).toBeVisible();
    await expect(guest.getByText('Joker ingezet voor deze vraag.')).toBeVisible();
    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    expect((await state()).result).toBeNull();
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await expect(guest.getByText('Jouw score: 4 (+4)')).toBeVisible();
    expect(await state()).toMatchObject({ myPoints: 0, voteCount: 2,
      myJokerPlayed: false, teamLeaderboard: [{ name: 'Manen', score: 4 }, { name: 'Sterren', score: 0 }],
      result: { correctOrder: ['Rood', 'Groen', 'Blauw'], correctCount: 1, individualVotes: null } });

    await page.getByRole('button', { name: 'Toon scorebord' }).click();
    await page.getByRole('button', { name: 'Volgende vraag' }).click();
    for (const view of [tv, guest]) {
      await expect(view.getByRole('heading', { name: 'Klaar voor de volgende vraag?' })).toBeVisible();
      await expect(view.locator('video')).toHaveCount(0);
    }
    expect((await state()).media).toBeNull();
    await page.getByRole('button', { name: 'Open de vraag' }).click();
    await guest.getByText('Hoe werkt de puntentelling?').click();
    await expect(guest.getByText('Alleen het juiste antwoord levert een punt op.')).toBeVisible();
    const tvVideo = tv.getByLabel(description);
    await expect(tvVideo).toHaveAttribute('src', videoUrl);
    await expect(tvVideo).toHaveJSProperty('controls', true);
    await expect(tvVideo).toHaveJSProperty('autoplay', false);
    await expect(tvVideo).toHaveJSProperty('paused', true);
    await tvVideo.evaluate(async (video: HTMLVideoElement) => { video.muted = true; await video.play(); });
    await expect(tvVideo).toHaveJSProperty('videoWidth', 32);
    expect(videoReferers.length).toBeGreaterThan(0);
    expect(videoReferers.every(value => value === null)).toBe(true);

    const guestVideo = guest.getByLabel(description);
    await expect(guestVideo).toHaveJSProperty('playsInline', true);
    await guestVideo.evaluate((video: HTMLVideoElement) => video.load());
    await expect(guest.getByText('De media konden niet worden geladen.')).toBeVisible();
    await expect(guest.getByText(description, { exact: true })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Rood', exact: true })).toBeEnabled();
    await expect(guest.getByRole('checkbox', { name: /Zet mijn joker in/ })).toHaveCount(0);
    const guestToken = await guest.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`)!, code);
    const nextGame: Game = await (await players.request.get(url, { headers: hostHeader(guestToken) })).json();
    expect((await players.request.post(`${url}/vote`, {
      headers: hostHeader(guestToken), data: { answerId: nextGame.answers[0].id, joker: true },
    })).status()).toBe(409);

    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await page.getByRole('button', { name: 'Toon scorebord' }).click();
    await page.getByRole('button', { name: 'Volgende vraag' }).click();
    const loadYouTube = tv.getByRole('button', { name: 'YouTube-speler laden' });
    await expect(tv.getByRole('heading', { name: 'Klaar voor de volgende vraag?' })).toBeVisible();
    await expect(loadYouTube).toHaveCount(0);
    expect((await state()).media).toBeNull();
    await page.getByRole('button', { name: 'Open de vraag' }).click();
    await expect(loadYouTube).toBeVisible();
    await expect(guest.getByRole('button', { name: 'YouTube-speler laden' })).toBeVisible();
    await expect(tv.getByTitle(youtubeDescription)).toHaveCount(0);
    expect(referers).toEqual([]);
    await loadYouTube.click();
    await expect(tv.getByTitle(youtubeDescription)).toHaveAttribute('src', embedUrl);
    await expect(tv.frameLocator('iframe').getByText('YouTube mock')).toBeVisible();
    expect(referers).toEqual([`${new URL(page.url()).origin}/`]);
    await expect(tv.getByRole('link', { name: 'Open op YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=QuizDemo_01');
    await tv.getByRole('button', { name: 'YouTube-speler sluiten' }).click();
    await expect(tv.getByTitle(youtubeDescription)).toHaveCount(0);
    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await page.getByRole('button', { name: 'Toon scorebord' }).click();
    await page.getByRole('button', { name: 'Volgende vraag' }).click();
    await expect(tv.getByRole('heading', { name: 'Klaar voor de volgende vraag?' })).toBeVisible();
    expect((await state()).media).toBeNull();
    await page.getByRole('button', { name: 'Open de vraag' }).click();
    await expect(guest.getByRole('img', { name: 'Onze herinnering' })).toHaveJSProperty('naturalWidth', 40);
    await expect(tv.getByRole('img', { name: 'Onze herinnering' })).toBeVisible();
    await page.getByRole('button', { name: 'Stemmen sluiten' }).click();
    await page.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await page.getByRole('button', { name: 'Toon scorebord' }).click();
    await page.getByRole('button', { name: 'Naar de finale' }).click();
    await expect(tv.getByRole('heading', { name: 'Jullie podium' })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Quizavond-overzicht' })).toBeVisible();
    await expect(guest.getByText('Grootste puntensprong')).toBeVisible();
    expect((await state()).evening).toEqual({ players: 2, questions: 4, votes: 2, points: 4, jokers: 1 });
    const savedSession = await page.request.get(`/api/host/sessions/${code}`);
    expect(await savedSession.json()).toMatchObject({ evening: { jokers: 1, points: 4 }, teamLeaderboard: [{ name: 'Manen', score: 4 }, { name: 'Sterren', score: 0 }] });
  } finally { await players.close(); }
});

test('built-in quiz templates open as editable copies and can be published', async ({ page }) => {
  await page.context().addCookies(editorSession.cookies);
  await page.goto('/?host=dashboard');
  await page.getByText('Kies een quizsjabloon', { exact: true }).click();
  await page.getByRole('button', { name: 'Alle sjablonen tonen', exact: true }).click();
  for (const title of ['Vriendenavond', 'Wereldreis', 'Muziek & film', 'Feestdagen']) {
    const useTemplate = page.getByRole('button', { name: `Gebruik ${title}`, exact: true });
    await useTemplate.click();
    await expect(page.getByLabel('Quiztitel')).toHaveValue(title);
    await expect(page.getByLabel('Rondenaam')).toHaveCount(3);
    await expect(page.getByLabel('Vraagtype')).toHaveCount(9);

    const copy = `${title} (sjabloontest)`;
    const saved = page.locator('li').filter({ has: page.getByRole('heading', { name: copy, exact: true }) });
    await page.getByLabel('Quiztitel').fill(copy);
    await expect(saved).toHaveCount(0);
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(saved.getByRole('button', { name: 'Spelen', exact: true })).toBeEnabled();

    await useTemplate.click();
    await expect(page.getByLabel('Quiztitel')).toHaveValue(title);
  }
});

test('templates import as independent drafts and unsaved edits can be kept', async ({ page }) => {
  await page.context().addCookies(editorSession.cookies);
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  await page.getByLabel('Quiztitel').fill('Nog niet opgeslagen');
  await page.getByRole('button', { name: 'Sluiten', exact: true }).click();
  await answerConfirm(page, false);
  await expect(page.getByLabel('Quiztitel')).toHaveValue('Nog niet opgeslagen');
  await page.getByLabel('Quiztitel').fill('Te delen quiz');
  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Te delen quiz' }) });
  await row.getByLabel('Meer acties voor Te delen quiz').click();
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Download sjabloon' }).click()]);
  await page.getByText('Roundmates-bestand (.json) importeren').click();
  await page.getByLabel('Roundmates JSON-bestand').setInputFiles(await download.path());
  await expect(page.getByText('Sjabloon geïmporteerd als concept.')).toBeVisible();
  await expect(row).toHaveCount(2);
  await expect(page.getByLabel('Quiztitel')).toHaveValue('Te delen quiz');
});

test('the public home introduces the game and links to joining and quizmaster tools', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Wie kent jullie écht?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Zo ziet jullie avond eruit.' })).toBeVisible();
  await expect(page.locator('#hero').getByText('Geen app of account nodig')).toBeVisible();
  await page.getByText('Hoe word ik quizmaster?').click();
  await expect(page.getByText('Er zijn twee wegen', { exact: false })).toBeVisible();
  await page.getByText('Is een tv verplicht?').click();
  await expect(page.getByText('Nee. Het helpt wel', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.locator('#hero').getByLabel('Heb je al een kamercode?').fill('abc234');
  await page.locator('#hero').getByRole('button', { name: 'Ik doe mee' }).click();
  await expect(page.getByRole('heading', { name: 'Schuif aan.' })).toBeVisible();
  await expect(page.getByLabel('Kamercode')).toHaveValue('ABC234');
  await page.getByText('Wat gebeurt er met mijn gegevens?').click();
  await expect(page.getByText('Je naam en score zijn zichtbaar in de kamer.', { exact: false })).toBeVisible();
  await expect(page.getByText('De quizmaster kan de sessie verwijderen.', { exact: false })).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Inloggen', exact: false }).first().click();
  await expect(page.getByRole('heading', { name: 'Quizbibliotheek' })).toBeVisible();
  await page.route('**/api/host/auth', route => route.fulfill({
    json: { authenticated: false, development: false, administrator: false },
  }));
  await page.goto('/?host=dashboard&invite=1');
  await expect(page.getByText('Alleen de beheerder kan quizmasters uitnodigen.', { exact: false })).toBeVisible();
  const login = await page.getByRole('link', { name: 'Aanmelden met Microsoft' }).getAttribute('href');
  expect(new URL(login!, page.url()).searchParams.get('post_login_redirect_uri')).toBe('/?host=dashboard&invite=1');
  await page.goto('/');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'How well do you really know each other?' })).toBeVisible();
  await page.getByText('How do I become a quizmaster?').click();
  await expect(page.getByText('There are two routes', { exact: false })).toBeVisible();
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
    const emailRoute = '/api/host/accounts/email';
    const email = { code: newer.code, recipient: 'quiz+test@example.test', english: false };
    expect((await guest.post(emailRoute, { headers: csrf, data: email })).status()).toBe(403);
    expect((await request.post(emailRoute, { data: email })).status()).toBe(403);
    expect((await request.post(emailRoute, { headers: csrf, data: { ...email, recipient: `${email.recipient}, extra@example.test` } })).status()).toBe(400);
    const stale = await request.post(emailRoute, { headers: csrf, data: { ...email, code: invitation.code } });
    expect(stale.status()).toBe(400);
    expect(await stale.json()).toMatchObject({ title: 'Deze uitnodiging is niet meer beschikbaar.' });
    expect((await request.post(emailRoute, { headers: csrf, data: email })).status()).toBe(503);
    const invalidLanguage = await request.post(emailRoute, { headers: csrf, data: { ...email, language: 'xx' } });
    expect(invalidLanguage.status()).toBe(400);
    expect(await invalidLanguage.json()).toMatchObject({ title: 'Kies een geldige taal.' });
    expect((await request.post(emailRoute, { headers: csrf, data: { ...email, language: 'es' } })).status()).toBe(503);
    expect(await (await request.get('/api/host/auth')).json()).toMatchObject({ invitationEmail: false });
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
    expect((await request.post(emailRoute, { headers: csrf, data: { ...email, code: recovery.code } })).status()).toBe(503);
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
    const before = await (await request.get('/api/host/accounts/audit')).json();
    const alias = `#${before.find((entry: { name: string }) => entry.name === 'guesthost').requestId}`;
    expect((await request.delete('/api/host/accounts/guesthost/data', { headers: csrf })).status()).toBe(204);
    expect((await request.get('/api/host/feedback')).json()).resolves.not.toContainEqual(
      expect.objectContaining({ id: feedback.id }));
    expect((await guest.get(`/api/rooms/${room.code}`, { headers: hostHeader(room.screenToken) })).status()).toBe(404);
    expect((await secondHost.get(`/api/host/sessions/${secondRoom.code}`)).status()).toBe(200);
    expect(await (await request.get('/api/host/accounts')).json()).not.toContainEqual(expect.objectContaining({ name: 'guesthost' }));
    const audit = await (await request.get('/api/host/accounts/audit')).json();
    expect(audit.filter((entry: { name: string }) => entry.name === 'guesthost')).toEqual([]);
    expect(audit.filter((entry: { name: string }) => entry.name === alias).map((entry: { action: string }) => entry.action))
      .toEqual(['deleted', 'revoked', 'password-set', 'reset', 'password-set', 'reissued', 'created']);
    expect(JSON.stringify(audit)).not.toContain(recovery.code);
    expect((await request.post('/api/host/accounts', { headers: csrf, data: { name: 'guesthost' } })).status()).toBe(200);
  } finally { await Promise.all([guest.dispose(), secondHost.dispose(), players.dispose()]); }
});
