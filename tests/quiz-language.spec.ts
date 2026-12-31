import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { Quiz, RoomAccess, SavedQuiz, Theme } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
// Joined players choose their language in the menu; the host page shows the selector directly.
const openMenu = async (page: Page) => {
  if (!await page.getByRole('dialog').isVisible()) await page.getByRole('button', { name: /^Men[uú]$/ }).click();
};

for (const theme of ['party', 'neon', 'classic', 'contrast', 'lounge'] satisfies Theme[]) {
  test(`language flags remain visible and readable for host and player: ${theme}`, async ({ browser, page, baseURL }, info) => {
    test.setTimeout(120_000);
    expect((await page.request.post('/api/host/login', {
      headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
    })).status()).toBe(204);
    const quiz: Quiz = { title: 'Taaltest', language: 'es', theme, draft: false, anonymous: true, hostVotes: false,
      doubleFinale: false, rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{
        text: '¿Qué comida?', mode: 'trivia', answers: ['Paella', 'Tortilla'], correctAnswer: 'Paella',
        seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [],
      }] }] };
    const savedResponse = await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz });
    expect(savedResponse.status()).toBe(200);
    const saved: SavedQuiz = await savedResponse.json();
    const play = await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
    expect(play.status()).toBe(200);
    const room: RoomAccess = await play.json();
    const base = `/api/rooms/${room.code}`;
    const contexts: BrowserContext[] = [];
    const audit = new ContrastAudit(info);
    try {
      const joined = await page.request.post(`${base}/join`, { data: { name: 'Anna' } });
      expect(joined.status()).toBe(200);
      const { token } = await joined.json();
      expect((await page.request.post(`${base}/join`, { data: { name: 'Ben' } })).status()).toBe(200);
      for (const [role, access] of [['host', room.hostToken], ['player', token]] as const) {
        const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 844 }, reducedMotion: 'reduce',
          storageState: await page.context().storageState() });
        contexts.push(context);
        await context.addInitScript(({ role, code, access }) => localStorage.setItem(`friendsquiz:${role}:${code}`, access),
          { role, code: room.code, access });
        const personal = await context.newPage();
        await personal.goto(role === 'host' ? `/?host=${room.code}` : `/?room=${room.code}`);
        const selector = personal.locator('.language-selector');
        await expect(personal.locator('.room-code').first()).toHaveText(room.code);
        if (role === 'player') await openMenu(personal);
        await expect(selector).toBeVisible();
        expect((await personal.locator('header.brand').boundingBox())!.height).toBeLessThanOrEqual(64);
        for (const [name, code] of [['Nederlands', 'nl'], ['English', 'en'], ['Español', 'es']] as const) {
          await personal.getByRole('button', { name, exact: true }).click();
          await expect(personal.locator('html')).toHaveAttribute('lang', code);
          if (role === 'player') await openMenu(personal);
          await expect(personal.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
          await expect(selector.locator('svg.language-flag')).toHaveCount(3);
          expect(await personal.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          await audit.check(personal, `${theme}/${role}/${code}`);
        }
        if (theme === 'party' && role === 'player')
          await personal.screenshot({ path: info.outputPath('language-player-mobile.png') });
      }
    } finally {
      await Promise.all(contexts.map(context => context.close()));
      expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
      await audit.finish();
    }
  });
}

test('quiz language controls shared screens while participants choose their own language', async ({ browser, page, baseURL }) => {
  test.setTimeout(120_000);
  expect((await page.request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const quiz: Quiz = { title: 'Noche de amigos', language: 'es', theme: 'party', draft: false,
    anonymous: true, hostVotes: false, doubleFinale: false, rounds: [{
      name: 'Primera', description: '', multiplier: 1, questions: [{
        text: '¿Qué comida?', mode: 'trivia', answers: ['Paella', 'Tortilla'], correctAnswer: 'Paella',
        seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [],
      }],
    }] };
  const create = await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(create.status(), await create.text()).toBe(200);
  const saved: SavedQuiz = await create.json();
  const play = await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(play.status()).toBe(200);
  const room: RoomAccess = await play.json();
  const contexts: BrowserContext[] = [];
  let nextSaved: SavedQuiz | undefined;
  let nextRoom: RoomAccess | undefined;
  const makePage = async (preference: 'nl' | 'en' | 'es') => {
    const context = await browser.newContext({ baseURL });
    contexts.push(context);
    await context.addInitScript(value => {
      if (localStorage.getItem('friendsquiz:language') === null) localStorage.setItem('friendsquiz:language', value);
    }, preference);
    return context.newPage();
  };
  const url = `/api/rooms/${room.code}`;
  const command = async (action: string) =>
    expect((await page.request.post(`${url}/control`, { headers: roomHeaders(room.hostToken), data: { action } })).status()).toBe(204);
  try {
    const tv = await makePage('en');
    const board = await makePage('nl');
    const player = await makePage('nl');
    const second = await makePage('en');
    const cast = await makePage('en');
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await board.goto(`/?scoreboard=${room.code}#${room.screenToken}`);
    await player.goto(`/?room=${room.code}`);
    await player.getByLabel('Je naam', { exact: true }).fill('Anna');
    await player.getByRole('button', { name: 'Meedoen', exact: true }).click();
    await second.goto(`/?room=${room.code}`);
    await second.getByLabel('Your name', { exact: true }).fill('Ben');
    await second.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(tv.locator('html')).toHaveAttribute('lang', 'es');
    await expect(tv.getByText('2 participantes en la sala de espera')).toBeVisible();
    await expect(board.locator('html')).toHaveAttribute('lang', 'es');
    await expect(board.getByRole('heading', { name: 'Marcador', exact: true })).toBeVisible();
    await expect(player.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(second.locator('html')).toHaveAttribute('lang', 'en');
    for (const [joined, group] of [[player, 'Taal kiezen'], [second, 'Choose language']] as const) {
      await openMenu(joined);
      await expect(joined.getByRole('group', { name: group })).toBeVisible();
      await joined.keyboard.press('Escape');
      await expect(joined.getByRole('dialog')).toBeHidden();
    }
    await expect(tv.locator('.language-selector')).toHaveCount(0);
    await expect(board.locator('.language-selector')).toHaveCount(0);
    expect(await tv.evaluate(() => localStorage.getItem('friendsquiz:language'))).toBe('en');
    expect(await board.evaluate(() => localStorage.getItem('friendsquiz:language'))).toBe('nl');

    await cast.goto('/cast-receiver/?test=1');
    const pairing = await page.request.post(`${url}/screen-code`, { headers: roomHeaders(room.hostToken), data: {} });
    expect(pairing.status()).toBe(200);
    const { pairingCode } = await pairing.json();
    expect(await cast.evaluate(({ code, pairingCode }) =>
      window.__roundmatesCastPair!({ room: code, code: pairingCode }), { code: room.code, pairingCode })).toBe(true);
    await expect(cast.locator('html')).toHaveAttribute('lang', 'es');
    await expect(cast.getByText('2 participantes en la sala de espera')).toBeVisible();
    expect(await cast.evaluate(() => localStorage.getItem('friendsquiz:language'))).toBe('en');
    await openMenu(player);
    await player.getByRole('button', { name: 'English', exact: true }).click({ timeout: 10_000 });
    await expect(player.locator('html')).toHaveAttribute('lang', 'en');
    await expect(player.getByText('You’re at the table.', { exact: true })).toBeVisible();
    await expect(tv.locator('html')).toHaveAttribute('lang', 'es');
    await expect(second.locator('html')).toHaveAttribute('lang', 'en');
    await command('start');
    await command('open');
    await expect(tv.getByRole('heading', { name: '¿Qué comida?' })).toBeVisible();
    await expect(player.getByRole('heading', { name: '¿Qué comida?' })).toBeVisible();
    await player.getByRole('button', { name: 'Paella', exact: true }).click();
    await second.getByRole('button', { name: 'Tortilla', exact: true }).click();
    await command('close');
    await command('reveal');
    await expect(tv.getByText('Respuesta correcta', { exact: false }).first()).toBeVisible();
    await expect(player.getByText('Results', { exact: false }).first()).toBeVisible();
    await expect(board.getByRole('heading', { name: 'Clasificación individual' })).toBeVisible();
    await tv.reload();
    await board.reload();
    await expect(tv.locator('html')).toHaveAttribute('lang', 'es');
    await expect(board.locator('html')).toHaveAttribute('lang', 'es');
    await expect(player.locator('html')).toHaveAttribute('lang', 'en');

    const nextQuiz = await page.request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, title: 'Volgende quiz', language: 'nl' } });
    expect(nextQuiz.status()).toBe(200);
    nextSaved = await nextQuiz.json() as SavedQuiz;
    const nextPlay = await page.request.post(`/api/host/quizzes/${nextSaved.id}/play`, { headers: csrf });
    expect(nextPlay.status()).toBe(200);
    nextRoom = await nextPlay.json() as RoomAccess;
    const nextPairing = await page.request.post(`/api/rooms/${nextRoom.code}/screen-code`, { headers: roomHeaders(nextRoom.hostToken), data: {} });
    expect(nextPairing.status()).toBe(200);
    const nextCode = (await nextPairing.json()).pairingCode as string;
    expect(await cast.evaluate(({ code, pairingCode }) =>
      window.__roundmatesCastPair!({ room: code, code: pairingCode }), { code: nextRoom.code, pairingCode: nextCode })).toBe(true);
    await expect(cast.locator('.room-code')).toHaveText(nextRoom.code);
    await expect(cast.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(tv.locator('html')).toHaveAttribute('lang', 'es');
    expect(await cast.evaluate(() => localStorage.getItem('friendsquiz:language'))).toBe('en');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    if (nextRoom) await page.request.delete(`/api/host/sessions/${nextRoom.code}`, { headers: csrf });
    if (nextSaved) await page.request.delete(`/api/host/quizzes/${nextSaved.id}`, { headers: csrf });
    await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});

test('quiz language is editable and persists; old quizzes default to Dutch and invalid values are rejected', async ({ page }) => {
  expect((await page.request.post('/api/host/login', {
    headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
  const quiz: Quiz = { title: 'Eigen quiz', theme: 'party', draft: true, anonymous: true, hostVotes: false,
    doubleFinale: false, rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{
      text: 'Eigen vraag', answers: [], seconds: 30, doublePoints: false, unanimityBonus: false, excludedNames: [],
    }] }] };
  const invalid = await page.request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, language: 'fr' } });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toMatchObject({ title: 'Kies een geldige taal.' });
  const response = await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(response.status()).toBe(200);
  const saved: SavedQuiz = await response.json();
  try {
    expect(saved.quiz.language).toBe('nl');
    await page.goto('/?host=dashboard');
    await page.locator('.library-list > li').filter({ has: page.getByRole('heading', { name: quiz.title, exact: true }) })
      .getByRole('button', { name: 'Bewerken', exact: true }).click();
    const selector = page.getByLabel('Quiztaal voor tv en scorebord');
    await expect(selector).toHaveValue('nl');
    await selector.selectOption('es');
    await page.getByRole('button', { name: 'Concept opslaan', exact: true }).click();
    await expect.poll(async () => {
      const quizzes: SavedQuiz[] = await (await page.request.get('/api/host/quizzes')).json();
      return quizzes.find(item => item.id === saved.id)?.quiz.language;
    }).toBe('es');
    const quizzes: SavedQuiz[] = await (await page.request.get('/api/host/quizzes')).json();
    expect(quizzes.find(item => item.id === saved.id)?.quiz.rounds).toEqual(saved.quiz.rounds);
  } finally {
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});
