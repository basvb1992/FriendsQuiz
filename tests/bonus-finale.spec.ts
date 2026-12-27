import { expect, test } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz, SessionDetail } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const quiz: Quiz = {
  title: 'Creatieve finale', theme: 'party', draft: false, anonymous: true, hostVotes: false,
  doubleFinale: true, teams: ['Rood', 'Blauw'], jokers: true,
  bonusFinale: { prompt: 'Maak een dansje', pointsCap: 3 },
  mascot: true, reactions: true, comebackSpotlight: true,
  rounds: [{ name: 'Ronde', description: '', multiplier: 2, questions: [{
    text: 'Welke?', seconds: 120, doublePoints: false, unanimityBonus: false,
    answers: ['A', 'B'], excludedNames: [], mode: 'trivia', correctAnswer: 'A',
  }] }],
};

test('bonus finale persists, hides awards and commits each eligible player exactly once', async ({ request }) => {
  expect((await request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const savedIds: string[] = [];
  let room: RoomAccess | undefined;
  try {
    for (const bonusFinale of [
      { prompt: '', pointsCap: 3 }, { prompt: 'x'.repeat(161), pointsCap: 3 },
      { prompt: 'Test', pointsCap: 0 }, { prompt: 'Test', pointsCap: 11 },
    ]) {
      expect((await request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, bonusFinale } })).status()).toBe(400);
    }
    const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    savedIds.push(saved.id);
    expect(saved.quiz.bonusFinale).toEqual(quiz.bonusFinale);
    const duplicate: SavedQuiz = await (await request.post(`/api/host/quizzes/${saved.id}/duplicate`, { headers: csrf })).json();
    savedIds.push(duplicate.id);
    expect(duplicate.quiz.bonusFinale).toEqual(quiz.bonusFinale);
    const imported: SavedQuiz = await (await request.post('/api/host/quizzes/import', {
      headers: csrf, data: { version: 1, quiz },
    })).json();
    savedIds.push(imported.id);
    expect(imported.quiz.bonusFinale).toEqual(quiz.bonusFinale);
    const old: SavedQuiz = await (await request.post('/api/host/quizzes', {
      headers: csrf, data: { ...quiz, bonusFinale: undefined, mascot: undefined, reactions: undefined, comebackSpotlight: undefined },
    })).json();
    savedIds.push(old.id);
    expect(old.quiz.bonusFinale).toBeNull();
    expect([old.quiz.mascot, old.quiz.reactions, old.quiz.comebackSpotlight]).toEqual([false, false, false]);

    room = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    const url = `/api/rooms/${room!.code}`, host = roomHeaders(room!.hostToken);
    const join = async (name: string) => (await (await request.post(`${url}/join`, {
      headers: csrf, data: { name, avatar: 'star' },
    })).json() as { token: string }).token;
    const read = async (token: string): Promise<Game> =>
      (await request.get(url, { headers: roomHeaders(token) })).json();
    const control = (action: string, token = room!.hostToken) =>
      request.post(`${url}/control`, { headers: roomHeaders(token), data: { action } });
    const award = (token: string, playerId: string, points: number) =>
      request.post(`${url}/bonus-award`, { headers: roomHeaders(token), data: { playerId, points } });
    const a = await join('Ada'), b = await join('Bo');
    const aId = (await read(a)).myPlayerId!, bId = (await read(b)).myPlayerId!;
    expect((await read(a)).bonusFinale).toBeNull();
    expect((await read(a)).mascot).toBe(true);
    expect((await read(a)).reactions).toBe(true);
    expect((await read(a)).comebackSpotlight).toBe(true);
    expect((await award(room!.hostToken, aId, 2)).status()).toBe(409);
    expect((await control('bonusFinale')).status()).toBe(409);
    expect((await control('start')).status()).toBe(204);
    expect((await control('open')).status()).toBe(204);
    const late = await join('Later');
    const lateId = (await read(late)).myPlayerId!;
    const question = await read(a);
    expect(question.bonusFinale).toBeNull();
    for (const token of [a, b]) expect((await request.post(`${url}/vote`, {
      headers: roomHeaders(token), data: { answerId: question.answers.find(answer => answer.name === 'A')!.id, joker: false },
    })).status()).toBe(204);
    expect((await control('close')).status()).toBe(204);
    expect((await control('reveal')).status()).toBe(204);
    expect((await control('bonusFinale', a)).status()).toBe(403);
    expect((await control('bonusFinale')).status()).toBe(204);
    expect((await control('bonusFinale')).status()).toBe(409);
    expect((await request.post(`${url}/join`, { headers: csrf, data: { name: 'Nieuw', avatar: 'star' } })).status()).toBe(409);
    const live = await read(a);
    expect(live.phase).toBe('BonusFinale');
    expect(live.bonusFinale).toEqual({ ...quiz.bonusFinale, awards: null });
    expect(live.leaderboard).toBeNull();
    expect(live.teamLeaderboard).toBeNull();
    expect(live.answerHistory).toBeNull();
    expect((await read(room!.screenToken)).bonusFinale!.awards).toBeNull();
    expect((await award(a, aId, 2)).status()).toBe(403);
    expect((await award(room!.screenToken, aId, 2)).status()).toBe(403);
    expect((await award(room!.hostToken, lateId, 1)).status()).toBe(400);
    expect((await award(room!.hostToken, aId, -1)).status()).toBe(400);
    expect((await award(room!.hostToken, aId, 4)).status()).toBe(400);
    const racing = await Promise.all([award(room!.hostToken, aId, 3), award(room!.hostToken, aId, 3)]);
    expect(racing.map(result => result.status()).sort()).toEqual([204, 409]);
    expect((await control('finish')).status()).toBe(409);
    expect((await read(room!.hostToken)).bonusFinale!.awards).toEqual([
      { playerId: aId, name: 'Ada', points: 3 }, { playerId: bId, name: 'Bo', points: null },
    ]);
    expect((await award(room!.hostToken, bId, 0)).status()).toBe(204);
    expect((await control('finish')).status()).toBe(204);
    expect((await award(room!.hostToken, bId, 1)).status()).toBe(409);
    const final = await read(a);
    expect(final.leaderboard!.find(row => row.playerId === aId)!.score).toBe(7);
    expect(final.leaderboard!.find(row => row.playerId === bId)!.score).toBe(4);
    expect(final.teamLeaderboard!.reduce((sum, team) => sum + team.score, 0)).toBe(11);
    expect(final.evening!.points).toBe(11);
    expect(final.answerHistory!.at(-1)!.bonusAwards).toEqual(final.bonusFinale!.awards);
    const detail: SessionDetail = await (await request.get(`/api/host/sessions/${room!.code}`)).json();
    expect(detail.questions.at(-1)!.bonusAwards).toEqual(final.bonusFinale!.awards);
    expect(detail.leaderboard.find(row => row.playerId === aId)!.score).toBe(7);
  } finally {
    if (room) await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    for (const id of savedIds) await request.delete(`/api/host/quizzes/${id}`, { headers: csrf });
  }
});

test('the host can cancel or confirm skipping the bonus without awarding points', async ({ page }) => {
  expect((await page.request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const player = (await (await page.request.post(`${url}/join`, { data: { name: 'Ada' } })).json()).token as string;
  await page.request.post(`${url}/join`, { data: { name: 'Bo' } });
  try {
    await page.goto('/?join=1');
    await page.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code: room.code, token: room.hostToken });
    await page.goto(`/?host=${room.code}`);
    for (const action of ['start', 'open', 'close', 'reveal', 'leaderboard']) {
      expect((await page.request.post(`${url}/control`, { headers: roomHeaders(room.hostToken), data: { action } })).status()).toBe(204);
    }
    const skip = page.getByRole('button', { name: 'Bonus overslaan' });
    page.once('dialog', dialog => { expect(dialog.message()).toContain('bonusfinale overslaan'); void dialog.dismiss(); });
    await skip.click();
    await expect(skip).toBeVisible();
    page.once('dialog', dialog => void dialog.accept());
    await skip.click();
    await expect(page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible();
    const final: Game = await (await page.request.get(url, { headers: roomHeaders(player) })).json();
    expect(final.leaderboard!.every(row => row.score === 0)).toBe(true);
    expect(final.answerHistory!.some(entry => entry.mode === 'bonusFinale')).toBe(false);
    const detail: SessionDetail = await (await page.request.get(`/api/host/sessions/${room.code}`)).json();
    expect(detail.questions.some(entry => entry.mode === 'bonusFinale')).toBe(false);
  } finally {
    await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});

test('host, player and TV complete the bonus finale without premature disclosure', async ({ page, browser, baseURL }, testInfo) => {
  expect((await page.request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const join = async (name: string) => (await (await page.request.post(`${url}/join`, { data: { name } })).json()).token as string;
  const ada = await join('Ada');
  await join('Bo');
  const command = async (action: string) => expect((await page.request.post(`${url}/control`, {
    headers: roomHeaders(room.hostToken), data: { action },
  })).status()).toBe(204);
  const playerContext = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  const player = await playerContext.newPage();
  const tv = await tvContext.newPage();
  try {
    await page.goto('/?join=1');
    await page.evaluate(({ code, host, screen }) => {
      localStorage.setItem(`friendsquiz:host:${code}`, host);
      localStorage.setItem(`friendsquiz:display:${code}`, screen);
    }, { code: room.code, host: room.hostToken, screen: room.screenToken });
    await page.goto(`/?host=${room.code}`);
    await player.goto('/?join=1');
    await player.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token: ada });
    await player.goto(`/?room=${room.code}`);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await expect(tv.locator('.connection.live')).toBeVisible();
    await page.getByRole('button', { name: 'Meer opties' }).click();
    await expect(page.getByRole('link', { name: /scorebord/i })).toHaveAttribute('href', `/?scoreboard=${room.code}#${room.screenToken}`);
    await expect(page.getByText(/scorebordlink bevat een schermsleutel/i)).toBeVisible();
    await page.getByRole('button', { name: /sluiten/i }).first().click();
    for (const action of ['start', 'open', 'close', 'reveal', 'leaderboard']) await command(action);
    await page.getByRole('button', { name: 'Start bonusfinale' }).click();
    await expect(player.getByRole('heading', { name: 'Creatieve bonusfinale' })).toBeVisible();
    await expect(tv.getByText('Maak een dansje')).toBeVisible();
    await expect(tv.locator('.bonus-awards')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Toon het eindpodium' })).toBeDisabled();
    const adaRow = page.locator('.bonus-award').filter({ hasText: 'Ada' });
    await adaRow.getByRole('combobox').selectOption('3');
    await adaRow.getByRole('button', { name: 'Controleer' }).click();
    await expect(adaRow.getByRole('button', { name: 'Definitief bevestigen' })).toBeFocused();
    await adaRow.getByRole('button', { name: 'Terug' }).click();
    await expect(adaRow.getByRole('button', { name: 'Controleer' })).toBeFocused();
    await adaRow.getByRole('button', { name: 'Controleer' }).click();
    await adaRow.getByRole('button', { name: 'Definitief bevestigen' }).click();
    await expect(adaRow).toContainText('3 punten bevestigd');
    await player.reload();
    await expect(player.getByText('Maak een dansje')).toBeVisible();
    await expect(player.getByText('3 punten bevestigd')).toHaveCount(0);
    expect(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await tv.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const [view, name] of [[player, 'bonus-mobile'], [tv, 'bonus-tv']] as const) {
      const path = testInfo.outputPath(`${name}.png`);
      await view.screenshot({ path, fullPage: true });
      await testInfo.attach(name, { path, contentType: 'image/png' });
    }
    const boRow = page.locator('.bonus-award').filter({ hasText: 'Bo' });
    await boRow.getByRole('combobox').selectOption('0');
    await boRow.getByRole('button', { name: 'Controleer' }).click();
    await boRow.getByRole('button', { name: 'Definitief bevestigen' }).click();
    await page.getByRole('button', { name: 'Toon het eindpodium' }).click();
    await player.getByText(/Alle antwoorden terugkijken/).click();
    await player.getByText('Creatieve bonusfinale: Maak een dansje').click();
    await expect(player.getByText(/Ada: 3/)).toBeVisible();
  } finally {
    await playerContext.close();
    await tvContext.close();
    await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});
