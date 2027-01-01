import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect,test,type Page } from '@playwright/test';
import type { Game,MiniGameDefinition,MiniGameDifficulty,Quiz,RoomAccess,SavedQuiz,Theme } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';

const csrf={ 'X-FriendsQuiz-Request': '1' };
const headers=(token: string) => ({ ...csrf,'X-FriendsQuiz-Room': token });

test('mini-game engine handles pause, persistence, exact deadlines and private scoring',() => {
  test.setTimeout(120_000);
  const output=execFileSync('dotnet',['run','--project',path.join('tests','engine'),
    '--artifacts-path',path.join('.artifacts','engine')],{ encoding: 'utf8' });
  expect(output).toContain('Engine checks passed:');
});

async function signIn(page: Page) {
  expect((await page.request.post('/api/host/login',{
    headers: csrf,data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
}

const priceCases: { theme: Theme; level: MiniGameDifficulty; language: 'nl' | 'en' | 'es'; example: string;
  start: string; input: string; send: string; title: string; plus: string; minus: string; total: string; correct: string }[] = [
  { theme: 'party', level: 'easy', language: 'nl', example: 'Bijvoorbeeld: €20 + €5 − €3 = €22.',
    start: 'Start mijn spel', input: 'Jouw schatting in euro’s', send: 'Prijs insturen', title: 'Bereken het totaal',
    plus: 'Extra kosten erbij', minus: 'Korting eraf', total: 'Totaal', correct: 'Precies goed!' },
  { theme: 'neon', level: 'medium', language: 'en', example: 'For example: €20 + €5 − €3 = €22.',
    start: 'Start my game', input: 'Your estimate in euros', send: 'Submit estimate', title: 'Work out the total',
    plus: 'Add extra charge', minus: 'Subtract discount', total: 'Total', correct: 'Exactly right!' },
  { theme: 'classic', level: 'hard', language: 'es', example: 'Por ejemplo: 20 € + 5 € − 3 € = 22 €.',
    start: 'Empezar mi juego', input: 'Tu estimación en euros', send: 'Enviar estimación', title: 'Calcula el total',
    plus: 'Sumar suplemento', minus: 'Restar descuento', total: 'Total', correct: '¡Exactamente!' },
  { theme: 'contrast', level: 'hard', language: 'nl', example: 'Bijvoorbeeld: €20 + €5 − €3 = €22.',
    start: 'Start mijn spel', input: 'Jouw schatting in euro’s', send: 'Prijs insturen', title: 'Bereken het totaal',
    plus: 'Extra kosten erbij', minus: 'Korting eraf', total: 'Totaal', correct: 'Precies goed!' },
  { theme: 'lounge', level: 'medium', language: 'en', example: 'For example: €20 + €5 − €3 = €22.',
    start: 'Start my game', input: 'Your estimate in euros', send: 'Submit estimate', title: 'Work out the total',
    plus: 'Add extra charge', minus: 'Subtract discount', total: 'Total', correct: 'Exactly right!' },
];
for (const scenario of priceCases) {
  test(`price receipt explains the calculation: ${scenario.theme}, ${scenario.level}, ${scenario.language}`, async ({ page, browser, baseURL }, info) => {
    test.setTimeout(120_000);
    await signIn(page);
    const quiz: Quiz = {
      title: 'Price rehearsal', theme: scenario.theme, language: scenario.language, draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Games', description: '', multiplier: 1, questions: [{
        text: 'Prijsgevoel', mode: 'minigame', miniGame: 'price', miniGameDifficulty: scenario.level, seconds: 180,
        doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
      }] }],
    };
    const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const display = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const audit = new ContrastAudit(info);
    try {
      const player = await mobile.newPage();
      const tv = await display.newPage();
      const url = `/api/rooms/${room.code}`;
      const { token } = await (await player.request.post(`${url}/join`, { data: { name: 'Alex' } })).json();
      const { token: other } = await (await page.request.post(`${url}/join`, { data: { name: 'Robin' } })).json();
      await mobile.addInitScript(({ code, token, language }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        localStorage.setItem('friendsquiz:language', language);
      }, { code: room.code, token, language: scenario.language });
      await player.goto(`/?room=${room.code}`);
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
        headers: headers(room.hostToken), data: { action },
      })).status()).toBe(204);
      const read = async (access = token): Promise<Game> => (await page.request.get(url, { headers: headers(access) })).json();
      await control('start'); await control('open');
      for (const screen of [player, tv]) await expect(screen.locator('.mini-round')).toContainText(scenario.example);
      expect(await tv.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1)).toBe(true);
      await audit.check(tv, `${scenario.theme}/price/TV-briefing`);
      await control('resume');
      await player.getByRole('button', { name: scenario.start, exact: true }).click();
      const initial = (await read()).miniGame!;
      expect(initial.target).toBeNull();
      const [base, extra, discount] = initial.tiles!;
      const target = base + extra - discount;
      const receipt = player.locator('.mini-price-receipt');
      await expect(receipt).toContainText(scenario.title);
      await expect(receipt).toContainText(scenario.plus);
      await expect(receipt).toContainText(scenario.minus);
      await expect(receipt.locator('.mini-price-clues > div').nth(0)).toContainText(`€${base}`);
      await expect(receipt.locator('.mini-price-clues > div').nth(1)).toContainText(`€${extra}`);
      await expect(receipt.locator('.mini-price-clues > div').nth(2)).toContainText(`€${discount}`);
      await expect(receipt.locator('.mini-price-total')).toContainText(scenario.total);
      await expect(receipt.locator('.mini-price-total dd')).toHaveText('€ ?');
      const input = player.getByLabel(scenario.input, { exact: true });
      await expect(input).toHaveAttribute('aria-describedby', 'mini-price-help');
      for (const invalid of ['0', '501', '1.5']) {
        await input.fill(invalid);
        expect(await input.evaluate((element: HTMLInputElement) => element.checkValidity())).toBe(false);
      }
      for (const invalid of [0, 501]) expect((await player.request.post(`${url}/minigame`, {
        headers: headers(token), data: { questionNumber: 1, step: 1, action: 'estimate', choice: invalid },
      })).status()).toBe(400);
      expect((await read()).miniGame!.stage).toBe('playing');
      expect(await player.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await audit.check(player, `${scenario.theme}/price/mobile-receipt`);
      expect((await read(room.screenToken)).miniGame).toMatchObject({ tiles: null, target: null, estimate: null });
      expect((await read(other)).miniGame).toMatchObject({ tiles: null, target: null, estimate: null });
      await expect(tv.locator('.mini-price-receipt')).toHaveCount(0);
      await input.clear();
      if (scenario.theme === 'party') await player.locator('.mini-price').screenshot({ path: info.outputPath('price-mobile.png') });
      const answer = scenario.theme === 'contrast' ? target + 1 : target;
      await input.fill(String(answer));
      await player.getByRole('button', { name: scenario.send, exact: true }).click();
      await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'done');
      expect((await read()).miniGame).toMatchObject({ target: null, estimate: null });
      expect((await player.request.post(`${url}/minigame`, {
        headers: headers(token), data: { questionNumber: 1, step: 1, action: 'estimate', choice: answer },
      })).status()).toBe(409);
      await control('close'); await control('reveal');
      await expect(player.locator('.mini-price-result')).toContainText(`€${target}`);
      await expect(player.locator('.mini-price-result')).toContainText(`€${answer}`);
      await expect(player.locator('.mini-price-result')).toContainText(scenario.theme === 'contrast' ? 'Je zat er €1 naast.' : scenario.correct);
      const expectedPoints = scenario.theme !== 'contrast' || 100 <= target * 5 ? 3 : 100 <= target * 15 ? 2 : 100 <= target * 30 ? 1 : 0;
      expect((await read()).myPoints).toBe(expectedPoints);
      for (const access of [room.hostToken, room.screenToken])
        expect((await read(access)).miniGame).toMatchObject({ target: null, estimate: null });
      await expect(tv.locator('.mini-price-result')).toHaveCount(0);
      await audit.check(player, `${scenario.theme}/price/mobile-result`);
      await audit.finish();
    } finally {
      await mobile.close(); await display.close();
      expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
    }
  });
}

const luggageCases: { theme: Theme; level: MiniGameDifficulty; count: number; language: 'nl' | 'en' | 'es' }[] = [
  { theme: 'party', level: 'easy', count: 5, language: 'nl' },
  { theme: 'neon', level: 'medium', count: 8, language: 'en' },
  { theme: 'classic', level: 'hard', count: 10, language: 'es' },
  { theme: 'contrast', level: 'hard', count: 10, language: 'nl' },
  { theme: 'lounge', level: 'medium', count: 8, language: 'en' },
];
for (const { theme, level, count, language } of luggageCases) {
  test(`illustrated luggage belt: ${theme}, ${level}, ${language}`, async ({ page, browser, baseURL }, info) => {
    test.setTimeout(120_000);
    await signIn(page);
    const quiz: Quiz = {
      title: 'Suitcase rehearsal', theme, language: 'nl', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Bagage', description: '', multiplier: 1, questions: [{
        text: 'Kofferkomedie', mode: 'minigame', miniGame: 'luggage', miniGameDifficulty: level, seconds: 180,
        doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
      }] }],
    };
    const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const display = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const audit = new ContrastAudit(info);
    try {
      const player = await mobile.newPage();
      const tv = await display.newPage();
      const url = `/api/rooms/${room.code}`;
      const { token } = await (await player.request.post(`${url}/join`, { data: { name: 'Alex' } })).json();
      await page.request.post(`${url}/join`, { data: { name: 'Robin' } });
      await mobile.addInitScript(({ code, token, language }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        localStorage.setItem('friendsquiz:language', language);
        localStorage.setItem('roundmates:screen-transitions', '1');
      }, { code: room.code, token, language });
      await player.goto(`/?room=${room.code}`);
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
        headers: headers(room.hostToken), data: { action },
      })).status()).toBe(204);
      const read = async (access = token): Promise<Game> => (await page.request.get(url, { headers: headers(access) })).json();
      const up = (weight: number) => language === 'es' ? `Subir maleta ${weight}` : language === 'en' ? `Move suitcase ${weight} up` : `Koffer ${weight} omhoog`;
      const down = (weight: number) => language === 'es' ? `Bajar maleta ${weight}` : language === 'en' ? `Move suitcase ${weight} down` : `Koffer ${weight} omlaag`;
      await control('start'); await control('open');
      await expect(player.locator('.mini-example[data-example="luggage"]')).toBeVisible();
      await expect(tv.locator('.mini-example[data-example="luggage"]')).toBeVisible();
      await expect(tv.locator('.tv-stage .mini-round')).toBeInViewport({ ratio: 1 });
      await audit.check(tv, `${theme}/luggage/TV-briefing`);
      await control('resume');
      await expect(player.locator('.mini-baggage-scene .mini-case')).toHaveCount(3);
      await expect(player.locator('.mini-baggage-scene')).toBeVisible();
      await player.getByRole('button', { name: language === 'es' ? 'Empezar mi juego' : language === 'en' ? 'Start my game' : 'Start mijn spel', exact: true }).click();
      await expect(player.locator('.mini-conveyor .mini-case')).toHaveCount(count);
      await expect(player.locator('.room-phase')).toHaveAttribute('data-transitions', 'on');
      await expect(player.locator('.mini-conveyor .mini-case-handle')).toHaveCount(count);
      await expect(player.locator('.mini-conveyor .mini-case-wheel')).toHaveCount(count * 2);
      await expect(player.locator('.mini-baggage-heading')).toContainText(language === 'es' ? 'Cinta de equipaje' : language === 'en' ? 'Baggage belt' : 'Bagageband');
      expect(await player.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      expect(await player.locator('.mini-conveyor button').evaluateAll(buttons => buttons.every(button => {
        const box = button.getBoundingClientRect();
        return box.width >= 44 && box.height >= 44;
      }))).toBe(true);
      const initial = (await read()).miniGame!.tiles!;
      expect(await player.locator('.mini-conveyor .mini-weight b').allTextContents()).toEqual(initial.map(String));
      await expect(player.getByRole('button', { name: up(initial[0]), exact: true })).toBeDisabled();
      await expect(player.getByRole('button', { name: down(initial[count - 1]), exact: true })).toBeDisabled();
      const suitcase = player.locator('.mini-conveyor li').filter({ has: player.getByRole('button', { name: up(initial[2]), exact: true }) });
      const variant = await suitcase.locator('.mini-case').getAttribute('data-variant');
      await player.getByRole('button', { name: up(initial[2]), exact: true }).focus();
      await player.keyboard.press('Enter');
      await expect(player.locator('.mini-conveyor li').nth(1).locator('.mini-weight b')).toHaveText(String(initial[2]));
      await expect(suitcase.locator('.mini-case')).toHaveAttribute('data-variant', variant!);
      await expect(player.getByRole('button', { name: up(initial[2]), exact: true })).toBeFocused();
      await expect(player.locator('.mini-baggage-feedback')).toContainText(language === 'es' ? 'posición 2' : language === 'en' ? 'position 2' : 'plek 2');
      expect(await suitcase.locator('.mini-case').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
      await player.getByRole('button', { name: down(initial[2]), exact: true }).click();
      if (theme === 'neon') {
        await player.emulateMedia({ reducedMotion: 'no-preference' });
        await player.getByRole('button', { name: up(initial[2]), exact: true }).click();
        expect(await suitcase.locator('.mini-case').evaluate(element => getComputedStyle(element).animationName)).toBe('mini-case-settle');
        await player.emulateMedia({ reducedMotion: 'reduce' });
        await player.getByRole('button', { name: down(initial[2]), exact: true }).click();
      }
      await audit.check(player, `${theme}/luggage/mobile-reordered`);
      await audit.check(tv, `${theme}/luggage/TV-playing`);
      await expect(tv.locator('.mini-conveyor, .mini-case-tag b')).toHaveCount(0);
      expect((await read(room.screenToken)).miniGame!.tiles).toBeNull();
      if (theme === 'party') {
        await player.locator('.mini-baggage-board').screenshot({ path: info.outputPath('luggage-mobile.png') });
        await tv.locator('.tv-stage').screenshot({ path: info.outputPath('luggage-TV.png') });
      }
      const sorted = [...initial].sort((a, b) => a - b);
      for (const [position, weight] of sorted.entries()) {
        const expected = player.locator('.mini-conveyor li').nth(position).getByRole('button', { name: up(weight), exact: true });
        for (let moves = 0; moves < count && await expected.count() === 0; moves++)
          await player.getByRole('button', { name: up(weight), exact: true }).click();
        await expect(expected).toHaveCount(1);
      }
      expect(await player.locator('.mini-conveyor .mini-weight b').allTextContents()).toEqual(sorted.map(String));
      await player.getByRole('button', { name: language === 'es' ? 'Enviar maletas' : language === 'en' ? 'Submit suitcases' : 'Koffers insturen', exact: true }).click();
      await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'done');
      expect((await read()).myPoints).toBe(0);
      await control('close'); await control('reveal');
      expect((await read()).myPoints).toBe(3);
      await audit.finish();
    } finally {
      await mobile.close(); await display.close();
      expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
    }
  });
}

test('duck moves on its own on a mobile hard-mode 5x5 board and freezes while paused', async ({ page, browser, baseURL }) => {
  await signIn(page);
  const quiz: Quiz = {
    title: 'Moving duck', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Games', description: '', multiplier: 1, questions: [{
      text: 'Eend meppen', mode: 'minigame', miniGame: 'mole', miniGameDifficulty: 'hard', seconds: 120,
      doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
    }] }],
  };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    const player = await context.newPage();
    const url = `/api/rooms/${room.code}`;
    const { token } = await (await player.request.post(`${url}/join`, { data: { name: 'Alex' } })).json();
    await page.request.post(`${url}/join`, { data: { name: 'Robin' } });
    await player.goto('/?join=1');
    await player.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token });
    await player.goto(`/?room=${room.code}`);
    const read = async (): Promise<Game> => (await page.request.get(url, { headers: headers(token) })).json();
    const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
      headers: headers(room.hostToken), data: { action },
    })).status()).toBe(204);
    await control('start'); await control('open'); await control('resume');
    await player.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
    await expect(player.locator('.mini-round')).toHaveAttribute('data-difficulty', 'hard');
    const tiles = player.locator('.mini-grid.mole .mini-tile');
    await expect(tiles).toHaveCount(25);
    expect(await tiles.evaluateAll(elements => elements.every(element => {
      const bounds = element.getBoundingClientRect();
      return bounds.width >= 44 && bounds.height >= 44;
    }))).toBe(true);
    expect(await player.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const duck = tiles.filter({ has: player.locator('[data-icon="duck"]') });
    const first = await duck.getAttribute('aria-label');
    expect(first).toBeTruthy();
    await expect.poll(async () => duck.getAttribute('aria-label'), { timeout: 8_000 })
      .not.toBe(first);
    await control('pause');
    const frozen = (await read()).miniGame!;
    await player.waitForTimeout(1_200);
    expect((await read()).miniGame!.tiles).toEqual(frozen.tiles);
    await control('resume');
    await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'playing');
    await duck.click();
    await expect.poll(async () => (await read()).miniGame!.progress).toBe(1);
    expect((await read()).miniGame!.correct).toBe(1);
  } finally {
    await context.close();
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('the new game pack has English controls, private feedback and an anonymous finale card', async ({ page, browser, baseURL }) => {
  await signIn(page);
  const quiz: Quiz = {
    title: 'English game pack', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Games', description: '', multiplier: 1, questions: ['price', 'blitz'].map(miniGame => ({
      text: miniGame === 'price' ? 'Price sense' : 'Lightning timeline', mode: 'minigame',
      miniGame, seconds: 120, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
    })) }],
  };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await context.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
    const player = await context.newPage();
    const url = `/api/rooms/${room.code}`;
    const { token } = await (await player.request.post(`${url}/join`, { data: { name: 'Alex' } })).json();
    const { token: other } = await (await page.request.post(`${url}/join`, { data: { name: 'Robin' } })).json();
    await player.goto('/?join=1');
    await player.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token });
    await player.goto(`/?room=${room.code}`);
    const read = async (access = token): Promise<Game> => (await page.request.get(url, { headers: headers(access) })).json();
    const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
      headers: headers(room.hostToken), data: { action },
    })).status()).toBe(204);
    await control('start');
    for (const [index, id] of ['price', 'blitz'].entries()) {
      await control('open');
      await control('resume');
      await player.getByRole('button', { name: 'Start my game', exact: true }).click();
      await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'playing');
      const initial = (await read()).miniGame!;
      await expect(player.locator(id === 'price' ? '.mini-price-item' : '.mini-timeline')).toContainText(initial.clues![0].english);
      if (id === 'price') {
        await player.getByLabel('Your estimate in euros').fill(String(initial.tiles![0] + initial.tiles![1] - initial.tiles![2]));
        await player.getByRole('button', { name: 'Submit estimate', exact: true }).click();
      } else {
        const row = player.locator('.mini-timeline li').nth(1);
        const moved = await row.locator('.mini-weight').innerText();
        await row.getByRole('button', { name: `Move ${moved} up`, exact: true }).click();
        await expect(player.locator('.mini-timeline li').first()).toContainText(moved);
        await player.getByRole('button', { name: 'Submit timeline', exact: true }).click();
      }
      await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'done');
      expect((await read()).miniGame).toMatchObject({ target: null, correctOrder: null });
      expect((await page.request.post(`${url}/minigame`, {
        headers: headers(other), data: { questionNumber: index + 1, step: 0, action: 'start' },
      })).status()).toBe(204);
      expect((await page.request.post(`${url}/minigame`, {
        headers: headers(other), data: { questionNumber: index + 1, step: 1, action: 'finish' },
      })).status()).toBe(204);
      await control('close'); await control('reveal');
      await expect(player.getByText(id === 'price' ? 'Fictional price' : 'Correct timeline', { exact: id !== 'price' })).toBeVisible();
      for (const access of [other, room.hostToken, room.screenToken]) {
        const view = (await read(access)).miniGame!;
        if (access === other) expect(view.estimate).toBeNull();
        else expect(view).toMatchObject({ target: null, correctOrder: null });
      }
      expect(await player.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await control('leaderboard');
      if (index === 0) {
        await control('next');
        expect((await read()).miniGame).toBeNull();
      }
    }
    await control('finish');
    const recap = await read(room.screenToken);
    expect(recap.highlights).toContainEqual({ key: 'groupScore', value: 'Price sense', count: 3, questionNumber: 1 });
    expect(recap.highlights).toContainEqual({ key: 'miniCompleted', value: 'Price sense', count: 2, questionNumber: 1 });
    await player.getByText('Anonymous night card', { exact: true }).click();
    await expect(player.getByLabel('Night card preview')).toContainText('2 players · 2 questions and games played');
    await player.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
    await player.getByRole('button', { name: 'Copy night card', exact: true }).click();
    await expect(player.getByRole('alert')).toContainText('Copying is unavailable.');
  } finally {
    await context.close();
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('the mini-game catalogue exposes Spanish descriptions', async ({ page }) => {
  await signIn(page);
  const response = await page.request.get('/api/host/minigames');
  expect(response.ok()).toBe(true);
  const catalog: MiniGameDefinition[] = await response.json();
  expect(catalog).toHaveLength(12);
  for (const game of catalog) {
    expect(game.spanishName?.trim()).toBeTruthy();
    expect(game.spanishDescription?.trim()).toBeTruthy();
  }
  expect(catalog.find(game => game.id === 'banana')?.spanishName).toBe('Reflejos de plátano');
});

for (const scenario of [
  { level: 'easy', theme: 'party', quizLanguage: 'nl', playerLanguage: 'es', example: 'Voorbeeld — niet het echte spel', playerStart: 'Empezar mi juego' },
  { level: 'medium', theme: 'neon', quizLanguage: 'en', playerLanguage: 'nl', example: 'Example — not the real game', playerStart: 'Start mijn spel' },
  { level: 'hard', theme: 'contrast', quizLanguage: 'es', playerLanguage: 'en', example: 'Ejemplo — no es el juego real', playerStart: 'Start my game' },
] as const) {
  test(`TV examples precede all games: ${scenario.level}, ${scenario.quizLanguage}`, async ({ page, browser, baseURL }, info) => {
    test.setTimeout(180_000);
    await signIn(page);
    const catalog: MiniGameDefinition[] = await (await page.request.get('/api/host/minigames')).json();
    expect(catalog).toHaveLength(12);
    const quiz: Quiz = {
      title: 'Examples rehearsal', theme: scenario.theme, language: scenario.quizLanguage, draft: false,
      anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Games', description: '', multiplier: 1, questions: catalog.map(definition => ({
        text: definition.name, mode: 'minigame', miniGame: definition.id, miniGameDifficulty: scenario.level,
        seconds: 120, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
      })) }],
    };
    const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
    const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const display = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const audit = new ContrastAudit(info);
    try {
      const player = await mobile.newPage();
      const tv = await display.newPage();
      const url = `/api/rooms/${room.code}`;
      const { token } = await (await player.request.post(`${url}/join`, { data: { name: 'Alex' } })).json();
      expect((await page.request.post(`${url}/join`, { data: { name: 'Robin' } })).status()).toBe(200);
      await mobile.addInitScript(({ code, token, language }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        localStorage.setItem('friendsquiz:language', language);
      }, { code: room.code, token, language: scenario.playerLanguage });
      await page.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
        { code: room.code, token: room.hostToken });
      await player.goto(`/?room=${room.code}`);
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      await page.goto(`/?host=${room.code}`);
      const read = async (access = token): Promise<Game> => (await page.request.get(url, { headers: headers(access) })).json();
      const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
        headers: headers(room.hostToken), data: { action },
      })).status()).toBe(204);
      await control('start');
      for (const [index, definition] of catalog.entries()) {
        await control('open');
        const briefing = await read();
        expect(briefing).toMatchObject({ phase: 'Paused', miniGameBriefing: true, deadlineUtc: null });
        expect(briefing.miniGame).toMatchObject({ stage: 'ready', tiles: null, sequence: null, target: null });
        await expect(player.locator('.mini-round')).toHaveAttribute('data-game', definition.id);
        const description = scenario.playerLanguage === 'es' ? definition.spanishDescription! :
          scenario.playerLanguage === 'en' ? definition.englishDescription : definition.description;
        await expect.poll(async () => (await player.locator('.mini-briefing-text .mini-rule').allTextContents()).join(' ')).toBe(description);
        await expect(player.locator('.mini-level-note')).toBeVisible();
        await expect(player.getByRole('button', { name: scenario.playerStart, exact: true })).toBeDisabled();
        await expect(player.locator('.mini-example')).toHaveAttribute('data-example', definition.id);
        await expect(page.locator('.mini-example')).toHaveCount(0);
        await expect(tv.locator('.mini-example')).toHaveAttribute('data-example', definition.id);
        await expect(tv.locator('.mini-example-label')).toHaveText(scenario.example);
        await expect(tv.locator('.mini-example-explanation')).not.toBeEmpty();
        await expect(tv.locator('.mini-example-visual')).toBeVisible();
        expect((await read(room.screenToken)).miniGame).toMatchObject({ stage: 'watch', tiles: null, sequence: null, target: null });
        expect((await player.request.post(`${url}/minigame`, { headers: headers(token),
          data: { questionNumber: index + 1, step: 0, action: 'start' } })).status()).toBe(409);
        for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
          await tv.setViewportSize(viewport);
          await expect(tv.locator('.mini-example')).toBeInViewport({ ratio: 1 });
          expect(await tv.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1),
            `${definition.id} ${scenario.quizLanguage} at ${viewport.width}x${viewport.height}`).toBe(true);
          expect(await tv.locator('.mini-example').evaluate(example => {
            const outer = example.closest('.tv-main')!.getBoundingClientRect();
            const inner = example.getBoundingClientRect();
            return inner.top >= outer.top && inner.bottom <= outer.bottom && inner.left >= outer.left && inner.right <= outer.right;
          }), `${definition.id} example fits inside the TV stage`).toBe(true);
          expect(await tv.locator('.mini-round').evaluate(panel => panel.scrollWidth <= panel.clientWidth + 1)).toBe(true);
        }
        if (scenario.level === 'easy') {
          await audit.check(tv, `example/${definition.id}`);
          if (['odd', 'price', 'clock', 'luggage'].includes(definition.id))
            await tv.locator('.tv-stage').screenshot({ path: info.outputPath(`${definition.id}-briefing.png`) });
        }
        if (index === 0) {
          await player.reload(); await tv.reload();
          await expect(player.getByRole('button', { name: scenario.playerStart, exact: true })).toBeDisabled();
          await expect(tv.locator('.mini-example')).toHaveAttribute('data-example', definition.id);
          expect((await read()).deadlineUtc).toBeNull();
        }
        await control('resume');
        await expect(tv.locator('.mini-example')).toHaveCount(0);
        await expect(player.getByRole('button', { name: scenario.playerStart, exact: true })).toBeEnabled();
        expect((await read()).miniGame).toMatchObject({ stage: 'ready', tiles: null, sequence: null });
        await player.getByRole('button', { name: scenario.playerStart, exact: true }).click();
        await expect(player.locator('.mini-round')).not.toHaveAttribute('data-stage', 'ready');
        if (index === 0) {
          await control('pause');
          await expect(tv.locator('.mini-example')).toHaveCount(0);
          expect((await read()).miniGameBriefing).toBe(false);
          await control('resume');
        }
        const current = (await read()).miniGame!;
        expect((await player.request.post(`${url}/minigame`, { headers: headers(token),
          data: { questionNumber: index + 1, step: current.step, action: 'finish' } })).status()).toBe(204);
        await control('close'); await control('reveal'); await control('leaderboard');
        if (index < catalog.length - 1) await control('next');
      }
      if (scenario.level === 'easy') await audit.finish();
    } finally {
      await mobile.close(); await display.close();
      expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
    }
  });
}

test('host explains each mini-game before starting and the zen timer stays hidden on every screen', async ({ page, browser, baseURL }) => {
  await signIn(page);
  const quiz: Quiz = {
    title: 'Briefing rehearsal', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Games', description: '', multiplier: 1, questions: ['clock', 'banana'].map(miniGame => ({
      text: miniGame === 'clock' ? 'Zeven seconden zen' : 'Banaanreflex', mode: 'minigame',
      miniGame, seconds: 60, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
    })) }],
  };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const playerContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  try {
    const player = await playerContext.newPage();
    const tv = await tvContext.newPage();
    const token = (await (await player.request.post(`${url}/join`, { data: { name: 'Anna' } })).json()).token as string;
    expect((await page.request.post(`${url}/join`, { data: { name: 'Bo' } })).status()).toBe(200);
    await page.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code: room.code, token: room.hostToken });
    await playerContext.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token),
      { code: room.code, token });
    await page.goto(`/?host=${room.code}`);
    await player.goto(`/?room=${room.code}`);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await page.getByRole('button', { name: 'Start quiz', exact: true }).click();
    await page.getByRole('button', { name: 'Open minigame', exact: true }).click();
    for (const screen of [page, player, tv]) {
      await expect(screen.getByText('De quizmaster legt het spel uit.', { exact: false })).toBeVisible();
      await expect(screen.locator('.mini-round')).toContainText('Geen klok om op te spieken.');
      await expect(screen.locator('.mini-round .countdown, .mini-round .timer-bar')).toHaveCount(0);
    }
    await expect(player.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeDisabled();
    await player.reload();
    await expect(player.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Start minigame', exact: true }).click();
    await player.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
    await expect(player.getByRole('button', { name: 'STOP — zeven seconden?', exact: true })).toBeVisible();
    for (const screen of [page, player, tv])
      await expect(screen.locator('.mini-round .countdown, .mini-round .timer-bar')).toHaveCount(0);
    await page.getByRole('button', { name: 'Pauzeren' }).click();
    await expect(player.getByText('De quizmaster heeft gepauzeerd.', { exact: false })).toBeVisible();
    for (const screen of [page, player, tv])
      await expect(screen.locator('.mini-round .countdown, .mini-round .timer-bar')).toHaveCount(0);
    await page.getByRole('button', { name: 'Verder spelen', exact: true }).click();
    await player.getByRole('button', { name: 'STOP — zeven seconden?', exact: true }).click();
    await page.getByRole('button', { name: 'Spel sluiten', exact: true }).click();
    await page.getByRole('button', { name: 'Onthul de uitslag', exact: true }).click();
    await page.getByRole('button', { name: 'Toon scorebord', exact: true }).click();
    await page.getByRole('button', { name: 'Volgende vraag', exact: true }).click();
    await page.getByRole('button', { name: 'Open minigame', exact: true }).click();
    await expect(player.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Start minigame', exact: true }).click();
    await expect(player.locator('.mini-round .countdown')).toBeVisible();
  } finally {
    await playerContext.close();
    await tvContext.close();
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('all twelve mini-games are playable on mobile and combine with questions, teams and jokers',async ({ page,browser,baseURL },testInfo) => {
  test.setTimeout(180_000);
  await signIn(page);
  const catalogResponse=await page.request.get('/api/host/minigames');
  expect(catalogResponse.ok()).toBe(true);
  const catalog: MiniGameDefinition[]=await catalogResponse.json();
  expect(catalog).toHaveLength(12);
  const quiz: Quiz={
    title: 'Roundmates mixed rehearsal',theme: 'neon',draft: false,anonymous: true,hostVotes: false,
    doubleFinale: true,jokers: true,teams: ['A','B'],rounds: [{
      name: 'Party',description: '',multiplier: 2,
      questions: [...catalog.map(game => ({
        text: game.name,mode: 'minigame' as const,miniGame: game.id,
        seconds: 120,doublePoints: false,unanimityBonus: false,answers: [],excludedNames: []
      })),
      {
        text: 'Echte vraag',mode: 'trivia',correctAnswer: 'A',seconds: 120,doublePoints: false,
        unanimityBonus: false,answers: ['A','B'],excludedNames: []
      }],
    }],
  };
  const savedResponse=await page.request.post('/api/host/quizzes',{ headers: csrf,data: quiz });
  expect(savedResponse.ok()).toBe(true);
  const saved: SavedQuiz=await savedResponse.json();
  const room: RoomAccess=await (await page.request.post(`/api/host/quizzes/${saved.id}/play`,{ headers: csrf })).json();
  const contexts=await Promise.all(Array.from({ length: 2 },(_,index) => browser.newContext({
    baseURL,viewport: { width: index === 0 ? 320 : 390,height: index === 0 ? 568 : 844 },isMobile: true,hasTouch: true,
  })));
  const tvContext=await browser.newContext({
    baseURL,viewport: { width: 1920,height: 1080 },reducedMotion: 'reduce',
  });
  try {
    const players=await Promise.all(contexts.map(context => context.newPage()));
    const tvPage=await tvContext.newPage();
    await tvPage.goto(`/?screen=${room.code}#${room.screenToken}`);
    const tokens: string[] = [];
    for(const [index,player] of players.entries()) {
      const response=await player.request.post(`/api/rooms/${room.code}/join`,{ data: { name: index? 'Bram':'Anna' } });
      const { token }=await response.json();
      await player.goto('/?join=1');
      await player.evaluate(({ code,token }) => localStorage.setItem(`friendsquiz:player:${code}`,token),{ code: room.code,token });
      await player.goto(`/?room=${room.code}`);
      await expect(player.getByRole('heading',{ name: 'Je zit aan tafel',exact: false })).toBeVisible();
      tokens.push(token as string);
    }
    const url=`/api/rooms/${room.code}`;
    const read=async (token: string): Promise<Game> => (await page.request.get(url,{ headers: headers(token) })).json();
    const command=async (action: string) => expect((await page.request.post(`${url}/control`,{
      headers: headers(room.hostToken),data: { action },
    })).status()).toBe(204);
    const start=(questionNumber: number) => ({ questionNumber,step: 0,action: 'start' });
    const choose=async (choice: number) => {
      const game=await read(tokens[0]);
      await players[0].locator('.mini-grid .mini-tile').nth(choice).click();
      await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(game.miniGame!.step+1);
    };
    await command('start');
    let total=0;
    for(const [index,definition] of catalog.entries()) {
      await command('open');
      expect((await read(tokens[0]))).toMatchObject({ phase: 'Paused', miniGameBriefing: true, deadlineUtc: null });
      await expect(players[0].getByRole('button',{ name: 'Start mijn spel',exact: true })).toBeDisabled();
      await expect(tvPage.locator('.mini-round')).toHaveAttribute('data-game', definition.id);
      await expect(tvPage.locator('.mini-round')).toHaveAttribute('data-briefing', 'true');
      const mark = players[0].locator('img.mini-mark');
      await expect(mark).toHaveAttribute('src', new RegExp(`/brand/game-${definition.id}-sm\\.webp`));
      await expect(mark).toHaveAttribute('alt', '');
      await expect(mark).toHaveAttribute('aria-hidden', 'true');
      await expect.poll(() => mark.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      if (definition.id === 'banana') {
        await players[0].route('**/brand/game-banana-sm.webp*', route => route.abort());
        await players[0].reload();
        await expect(players[0].locator('svg.mini-mark[aria-hidden="true"]')).toBeVisible();
        await players[0].unroute('**/brand/game-banana-sm.webp*');
        await players[0].reload();
        await expect.poll(() => mark.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      }
      for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
        await tvPage.setViewportSize(viewport);
        expect(await tvPage.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1),
          `${definition.id} briefing at ${viewport.width}x${viewport.height}`).toBe(true);
      }
      expect((await players[0].request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: start(index+1),
      })).status()).toBe(409);
      await command('resume');
      const tv=await read(room.screenToken);
      expect(tv.miniGame).toMatchObject({ stage: 'watch',tiles: null,sequence: null,correct: 0 });
      expect(tv.result).toBeNull();
      expect((await page.request.post(`${url}/minigame`,{
        headers: headers(room.screenToken),data: start(index+1),
      })).status()).toBe(403);
      if(index===0) await players[0].getByRole('checkbox',{ name: /Zet mijn joker in/ }).check();
      const attemptStarted = Date.now();
      await players[0].getByRole('button',{ name: 'Start mijn spel',exact: true }).click();
      await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(1);
      const initial=(await read(tokens[0])).miniGame!;
      await expect(tvPage.locator('.mini-round')).toHaveAttribute('data-game',definition.id);
      await expect(players[0].locator('.mini-hint')).toBeVisible();
      if (definition.id === 'banana')
        await players[0].getByRole('button',{ name: 'TIK!',exact: true }).click();
      await expect(tvPage.locator(definition.id === 'luggage' ? '.mini-baggage-scene' : '.mini-stage-art')).toBeVisible();
      if (definition.id !== 'luggage') {
        const art = tvPage.locator('img.mini-stage-art');
        await expect(art).toHaveAttribute('src', new RegExp(`/brand/game-${definition.id}\\.webp`));
        await expect.poll(() => art.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      }
      await expect(tvPage.locator('.mini-grid')).toHaveCount(0);
      expect(await tvPage.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1),definition.id).toBe(true);
      expect(await players[0].evaluate(() => {
        const header=document.querySelector('.brand')!.getBoundingClientRect();
        const panel=document.querySelector('.mini-round')!.getBoundingClientRect();
        return header.bottom <= panel.top;
      }),definition.id).toBe(true);
      const tiles=players[0].locator('.mini-tile');
      if(await tiles.count()) {
        const bounds=await tiles.evaluateAll(elements => elements.map(element => {
          const box=element.getBoundingClientRect();
          const board=element.closest('.mini-grid')!.getBoundingClientRect();
          return { width: box.width,height: box.height,left: box.left,right: box.right,boardLeft: board.left,boardRight: board.right };
        }));
        for(const box of bounds) {
          expect(box.width,definition.id).toBeGreaterThanOrEqual(44);
          expect(box.height,definition.id).toBeGreaterThanOrEqual(44);
          expect(box.left,definition.id).toBeGreaterThanOrEqual(box.boardLeft - 1);
          expect(box.right,definition.id).toBeLessThanOrEqual(box.boardRight + 1);
        }
      }
      if(definition.id==='sandwich') {
        expect(await tiles.evaluateAll(elements => {
          const firstRow=elements.slice(0,4).map(element => element.getBoundingClientRect());
          return firstRow.slice(1).every((box,index) => box.left-firstRow[index].right >= 4)
            && elements.every(element => {
              const label=element.querySelector('small')!;
              return label.getBoundingClientRect().right <= element.getBoundingClientRect().right;
            });
        })).toBe(true);
      }
      if(process.env.MINIGAME_VISUAL_CAPTURE) {
        await players[0].screenshot({ path: testInfo.outputPath(`${definition.id}-phone.png`),fullPage: true });
        await tvPage.screenshot({ path: testInfo.outputPath(`${definition.id}-tv.png`) });
      }
      expect((await read(tokens[1])).miniGame).toMatchObject({ stage: 'ready',tiles: null,sequence: null });
      await players[1].getByRole('button',{ name: 'Start mijn spel',exact: true }).click();
      await expect.poll(async () => (await read(tokens[1])).miniGame!.step).toBe(1);
      const fail=definition.id==='banana'||definition.id==='clock'? 'tap':'finish';
      expect((await players[1].request.post(`${url}/minigame`,{
        headers: headers(tokens[1]),data: { questionNumber: index+1,step: 1,action: fail },
      })).status()).toBe(204);
      expect((await players[0].request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: start(index+1),
      })).status()).toBe(409);
      expect((await players[0].request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: { questionNumber: index+2,step: 1,action: 'finish' },
      })).status()).toBe(409);
      if(definition.id==='clock') {
        expect(initial.signalUtc).toBeNull();
        await players[0].reload();
        await expect(players[0].getByRole('button',{ name: 'STOP — zeven seconden?',exact: true })).toBeVisible();
        for (const view of [players[0], tvPage]) {
          await expect(view.locator('.mini-round .countdown, .mini-round .timer-bar')).toHaveCount(0);
        }
        await players[0].waitForTimeout(Math.max(0,attemptStarted + 7000 - Date.now()));
        await players[0].getByRole('button',{ name: 'STOP — zeven seconden?',exact: true }).click();
      } else if(definition.id==='parade') {
        const sequence=initial.sequence!;
        expect(sequence).toHaveLength(6);
        await players[0].waitForTimeout(Math.max(0,Date.parse(initial.signalUtc!)-Date.now())+50);
        expect((await read(tokens[0])).miniGame!.sequence).toBeNull();
        await expect(players[0].locator('.mini-grid .mini-tile')).toHaveCount(10);
        expect(await players[0].locator('.mini-grid').evaluate(board => {
          const bounds=board.getBoundingClientRect();
          return board.scrollWidth <= board.clientWidth+1 && [...board.querySelectorAll('.mini-tile')].every(tile => {
            const rect=tile.getBoundingClientRect();
            return rect.width >= 44 && rect.height >= 44 && rect.left >= bounds.left && rect.right <= bounds.right;
          });
        })).toBe(true);
        for(const value of sequence) await choose(value);
      } else if(definition.id==='color') {
        for(let step=0;step<definition.goal;step++) await choose((await read(tokens[0])).miniGame!.ink!);
      } else if(definition.id==='odd'||definition.id==='mole') {
        const visualVariants=new Set<number>();
        for(let step=0;step<definition.goal;step++) {
          const view=(await read(tokens[0])).miniGame!;
          const tiles=view.tiles!;
          let target: number;
          if(definition.id==='odd') {
            expect(tiles).toHaveLength(16);
            expect(new Set(tiles).size).toBe(1);
            expect(view.visualVariant).toBeGreaterThanOrEqual(0);
            expect(view.visualVariant).toBeLessThan(10);
            expect(view.oddTile).toBeGreaterThanOrEqual(0);
            expect(view.oddTile).toBeLessThan(16);
            visualVariants.add(view.visualVariant!);
            await expect(players[0].locator('.mini-grid.odd .mini-tile')).toHaveCount(16);
            await expect(players[0].locator('.mini-grid.odd')).toHaveAttribute('data-visual-variant', String(view.visualVariant));
            await expect(players[0].locator('.mini-grid.odd [data-odd="true"]')).toHaveCount(1);
            target=view.oddTile!;
          } else {
            expect(tiles).toHaveLength(16);
            expect(tiles.filter(value => value === 3)).toHaveLength(1);
            await expect(players[0].locator('.mini-grid.mole .mini-tile')).toHaveCount(16);
            target=tiles.findIndex(value => value>=0);
          }
          await choose(target);
        }
        if(definition.id==='odd') expect(visualVariants).toEqual(new Set(Array.from({ length:10 },(_,variant)=>variant)));
      } else if(definition.id==='socks') {
        const seen=new Map<number,number[]>();
        for(let tile=0;tile<12;tile++) {
          await choose(tile);
          const state=(await read(tokens[0])).miniGame!;
          if(state.stage==='done') break;
          const value=state.tiles![tile];
          seen.set(value,[...seen.get(value)??[],tile]);
          if(state.stage==='cover') await players[0].waitForTimeout(1250);
        }
        for(const [first,second] of seen.values()) {
          const state=(await read(tokens[0])).miniGame!;
          if(state.stage==='done') break;
          if(!state.matched!.includes(first)) { await choose(first); await choose(second); }
        }
      } else if(definition.id==='maze') {
        expect(await players[0].locator('.mini-directions .button').evaluateAll(buttons =>
          buttons.every(button => button.scrollWidth <= button.clientWidth + 1))).toBe(true);
        const directions=mazeRoute(initial.tiles!);
        for(const direction of directions) {
          const step=(await read(tokens[0])).miniGame!.step;
          await players[0].getByRole('button',{ name: ['↑ Omhoog','→ Rechts','↓ Omlaag','← Links'][direction],exact: true }).click();
          await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(step+1);
        }
      } else if(definition.id==='luggage') {
        const sorted=[...initial.tiles!].sort((a,b) => a-b);
        for(const [position,weight] of sorted.entries()) {
          const expected = players[0].locator('.mini-luggage li').nth(position)
            .getByRole('button',{ name: `Koffer ${weight} omhoog`,exact: true });
          for(let moves=0; moves<initial.tiles!.length && await expected.count()===0; moves++)
            await players[0].getByRole('button',{ name: `Koffer ${weight} omhoog`,exact: true }).click();
          await expect(expected).toHaveCount(1);
        }
        await players[0].getByRole('button',{ name: 'Koffers insturen',exact: true }).click();
      } else if(definition.id==='sandwich') {
        for(const value of initial.sequence!) await choose(value);
      } else if(definition.id==='price'||definition.id==='blitz') {
        await command('pause');
        await players[0].reload();
        await expect(players[0].getByText('De quizmaster heeft gepauzeerd.',{ exact: false })).toBeVisible();
        const paused = await read(tokens[0]);
        expect((await players[0].request.post(`${url}/minigame`, {
          headers: headers(tokens[0]), data: { questionNumber: index+1,step: paused.miniGame!.step,
            action: definition.id==='price' ? 'estimate' : 'order',choice: definition.id==='price' ? 1 : undefined,
            order: definition.id==='blitz' ? [0,1,2] : undefined },
        })).status()).toBe(409);
        await command('resume');
        // The board stays unmounted until the phone has heard about the resume.
        await expect(players[0].getByText('De quizmaster heeft gepauzeerd.',{ exact: false })).toBeHidden();
        await expect(players[0].locator('.mini-round')).toHaveAttribute('data-stage', 'playing');
        if(definition.id==='price') {
          const target = initial.tiles![0]+initial.tiles![1]-initial.tiles![2];
          await players[0].getByLabel('Jouw schatting in euro’s').fill(String(target));
          await players[0].getByRole('button',{ name: 'Prijs insturen',exact: true }).click();
        } else {
          const years: Record<string, number> = {
            'Eerste bemande maanlanding':1969,'Eerste moderne Olympische Spelen':1896,
            'Eerste iPhone verschijnt':2007,'Berlijnse Muur valt':1989,
            'Eerste publieke spoorlijn met stoomtreinen':1825,'Eerste aangedreven vlucht van de Wrights':1903,
            'Eerste mens in de ruimte':1961,'Eerste Harry Potter-boek verschijnt':1997,
          };
          const sorted = [...initial.clues!].sort((a,b) => years[a.dutch]-years[b.dutch]);
          for(const [position, clue] of sorted.entries()) {
            const expected = players[0].locator('.mini-timeline li').nth(position).getByRole('button',{ name: `${clue.dutch} omhoog`,exact: true });
            for(let moves=0;moves<3 && await expected.count()===0;moves++)
              await players[0].getByRole('button',{ name: `${clue.dutch} omhoog`,exact: true }).click({ timeout: 5_000 });
            await expect(expected).toHaveCount(1);
          }
          await players[0].getByRole('button',{ name: 'Tijdlijn insturen',exact: true }).click({ timeout: 5_000 });
        }
      }
      await expect.poll(async () => (await read(tokens[0])).miniGame!.stage).toBe('done');
      if(definition.id==='price'||definition.id==='blitz') {
        expect((await read(tokens[0])).miniGame!.target).toBeNull();
        expect((await read(tokens[0])).miniGame!.correctOrder).toBeNull();
        await players[0].reload();
        await expect(players[0].getByText('Klaar! Je poging is opgeslagen.',{ exact: false })).toBeVisible();
      }
      expect((await page.request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: { questionNumber: index+1,step: 1,action: 'finish' },
      })).status()).toBe(409);
      expect(await players[0].evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      expect((await read(room.hostToken)).voteCount).toBe(2);
      await command('close'); await command('reveal');
      const game=await read(tokens[0]);
      const points=index===0? 12:6;
      expect(game.myPoints,definition.id).toBe(points);
      total+=points;
      expect(game.result!.leaderboard.find(row => row.name==='Anna')!.score).toBe(total);
      expect(game.result!.leaderboard.find(row => row.name==='Bram')!.score).toBe(0);
      expect(game.result!.miniGame).toEqual({ participants: 2,completed: 2,points });
      if(definition.id==='price') {
        expect(game.miniGame!.target).toBe(initial.tiles![0]+initial.tiles![1]-initial.tiles![2]);
        expect((await read(room.screenToken)).miniGame!.target).toBeNull();
        await expect(players[0].getByText('Fictieve prijs',{ exact:false })).toBeVisible();
      }
      if(definition.id==='blitz') {
        expect(game.miniGame!.correctOrder).toHaveLength(3);
        expect((await read(room.screenToken)).miniGame!.correctOrder).toBeNull();
        await expect(players[0].getByText('Juiste tijdlijn',{ exact:true })).toBeVisible();
      }
      expect((await page.request.post(`${url}/control`,{ headers: headers(room.hostToken),data: { action: 'reveal' } })).status()).toBe(409);
      await command('leaderboard'); await command('next');
    }
    await command('open');
    const trivia=await read(tokens[0]);
    expect((await players[0].request.post(`${url}/vote`,{ headers: headers(tokens[0]),data: { answerId: trivia.answers[0].id } })).status()).toBe(204);
    await command('close'); await command('reveal'); await command('leaderboard'); await command('finish');
    const final=await read(tokens[0]);
    expect(total).toBe(78);
    expect(final.leaderboard!.find(row => row.name==='Anna')!.score).toBe(82);
    expect(final.teamLeaderboard!.find(row => row.name==='A')!.score).toBe(82);
    expect(final.evening).toMatchObject({ questions: 13,votes: 1,points: 82,jokers: 1 });
    expect(final.answerHistory!.filter(question => question.miniGame)).toHaveLength(12);
    // The finished game removes the back guard with history.back(), which would abort a reload still in flight.
    await expect(players[0].getByText('Alle antwoorden terugkijken',{ exact: true })).toBeVisible();
    await expect.poll(() => players[0].evaluate(() => Boolean(history.state?.roundmatesBack))).toBe(false);
    await players[0].reload();
    await players[0].getByText('Alle antwoorden terugkijken',{ exact: true }).click();
    await players[0].getByText('1. Banaanreflex',{ exact: true }).click();
    await expect(players[0].getByText('1. Banaanreflex',{ exact: true }).locator('..')).toContainText('12 punten verdiend');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await tvContext.close();
    expect((await page.request.delete(`/api/host/sessions/${room.code}`,{ headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`,{ headers: csrf })).status()).toBe(204);
  }
});

function mazeRoute(walls: number[]): number[] {
  const queue=[{ cell: 0,path: [] as number[] }];
  const visited=new Set([0]);
  while(queue.length) {
    const current=queue.shift()!;
    if(current.cell===24) return current.path;
    for(const [direction,offset] of [-5,1,5,-1].entries()) {
      const next=current.cell+offset;
      if(!(walls[current.cell]&(1<<direction))&&!visited.has(next)) {
        visited.add(next); queue.push({ cell: next,path: [...current.path,direction] });
      }
    }
  }
  throw new Error('Maze has no exit');
}

test('game instructions remain readable and card controls fit across all quiz themes',async ({ page,browser,baseURL }) => {
  test.setTimeout(120_000);
  await signIn(page);
  for(const theme of ['party','neon','classic','contrast','lounge'] as const) {
    const quiz: Quiz={ title: `Mini visual ${theme}`,theme,draft: false,anonymous: true,hostVotes: false,doubleFinale: false,
      rounds: [{ name: 'Spelen',description: '',multiplier: 1,questions: [{
        text: 'Sokkenchaos',mode: 'minigame',miniGame: 'socks',seconds: 120,doublePoints: false,
        unanimityBonus: false,answers: [],excludedNames: [],
      }] }] };
    const savedResponse=await page.request.post('/api/host/quizzes',{ headers: csrf,data: quiz });
    expect(savedResponse.status()).toBe(200);
    const saved: SavedQuiz=await savedResponse.json();
    const room: RoomAccess=await (await page.request.post(`/api/host/quizzes/${saved.id}/play`,{ headers: csrf })).json();
    const en=theme==='contrast';
    const context=await browser.newContext({ baseURL,viewport: { width: 320,height: 568 },isMobile: true,hasTouch: true,reducedMotion: 'reduce' });
    try {
      const player=await context.newPage();
      const join=async (name: string) => {
        const response=await player.request.post(`/api/rooms/${room.code}/join`,{ data: { name } });
        expect(response.status()).toBe(200);
        return response.json();
      };
      const { token }=await join('Robin');
      await join('Sam');
      const control=async (action: string) => expect((await page.request.post(`/api/rooms/${room.code}/control`,{
        headers: headers(room.hostToken),data: { action },
      })).status()).toBe(204);
      await control('start'); await control('open'); await control('resume');
      await player.goto('/?join=1');
      await player.evaluate(({ code,token,en }) => {
        localStorage.setItem(`friendsquiz:player:${code}`,token);
        if(en) localStorage.setItem('friendsquiz:language','en');
      },{ code: room.code,token,en });
      await player.goto(`/?room=${room.code}`);
      await player.getByRole('button',{ name: en ? 'Start my game' : 'Start mijn spel',exact: true }).click();
      const hint=player.locator('.mini-hint');
      await expect(hint).toHaveText(en ? 'Tap two cards. Two matching ones make a pair.' : 'Tik twee kaartjes. Twee dezelfde vormen een paar.');
      const ratio=await hint.evaluate(element => {
        const canvas=document.createElement('canvas');
        canvas.width=1; canvas.height=1;
        const context=canvas.getContext('2d')!;
        const rgb=(color: string) => {
          context.clearRect(0,0,1,1); context.fillStyle=color; context.fillRect(0,0,1,1);
          return [...context.getImageData(0,0,1,1).data].slice(0,3).map(value => {
            const v=value/255;
            return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
          }).reduce((sum,value,index) => sum+value*[.2126,.7152,.0722][index],0);
        };
        const style=getComputedStyle(element), a=rgb(style.color), b=rgb(style.backgroundColor);
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      });
      expect(ratio,theme).toBeGreaterThanOrEqual(4.5);
      const board=player.locator('.mini-grid');
      await expect(board.locator('.mini-tile')).toHaveCount(12);
      expect(await board.evaluate(element => element.scrollWidth <= element.clientWidth+1),theme).toBe(true);
      expect(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth),theme).toBe(true);
      const first=board.locator('.mini-tile').first();
      await expect(first).toHaveAttribute('aria-label',en ? 'Card 1' : 'Kaart 1');
      await first.focus();
      await expect(first).toBeFocused();
      await first.press('Enter');
      await expect(first).toHaveAttribute('aria-label',en ? /^Card 1: / : /^Kaart 1: /);
    } finally {
      await context.close();
      expect((await page.request.delete(`/api/host/sessions/${room.code}`,{ headers: csrf })).status()).toBe(204);
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`,{ headers: csrf })).status()).toBe(204);
    }
  }
});

test('hosts insert and reorder all twelve games, and stored templates preserve placement',async ({ page }) => {
  await signIn(page);
  await page.goto('/?host=dashboard');
  await page.getByRole('button',{ name: 'Nieuwe quiz',exact: true }).click();
  await page.getByLabel('Quiztitel',{ exact: true }).fill('Mini-game authoring');
  await page.getByLabel('Rondenaam',{ exact: true }).fill('Onze ronde');
  await page.getByLabel('Vraag 1',{ exact: true }).fill('Wie kent ons?');
  const catalog: MiniGameDefinition[]=await (await page.request.get('/api/host/minigames')).json();
  for (const definition of catalog)
    expect(definition.levels.map(level => level.id)).toEqual(['easy', 'medium', 'hard']);
  await page.getByText('Minigame toevoegen · 12',{ exact: true }).click();
  for(const [index,game] of catalog.entries()) {
    await page.getByRole('combobox', { name: 'Spel uit de bibliotheek', exact: true }).selectOption(game.id);
    await page.getByRole('combobox', { name: 'Invoegen op positie', exact: true }).selectOption(index===0? '0':'end');
    await page.getByRole('button',{ name: 'Voeg dit spel toe',exact: true }).click();
  }
  await page.getByRole('button',{ name: 'Vraag omlaag 1',exact: true }).click();
  await expect(page.getByLabel('Vraag 1',{ exact: true })).toHaveValue('Wie kent ons?');
  await expect(page.getByLabel('Vraag 2',{ exact: true })).toHaveValue('Banaanreflex');
  await expect(page.getByRole('combobox', { name: 'Minigame kiezen', exact: true })).toHaveCount(12);
  const difficulties = page.getByRole('combobox', { name: 'Moeilijkheidsgraad', exact: true });
  await expect(difficulties).toHaveCount(12);
  const chosenLevels = Array.from({ length: 12 }, (_, index) => ['easy', 'medium', 'hard'][index % 3]);
  chosenLevels[4] = 'hard';
  for (const [index, level] of chosenLevels.entries()) await difficulties.nth(index).selectOption(level);
  await expect(page.locator('.mini-difficulty-description').nth(4)).toContainText('5×5');
  await page.getByRole('button',{ name: 'Publiceren',exact: true }).click();
  let saved: SavedQuiz|undefined;
  const copies: string[]=[];
  try {
    await expect.poll(async () => {
      const quizzes: SavedQuiz[]=await (await page.request.get('/api/host/quizzes')).json();
      saved=quizzes.find(quiz => quiz.quiz.title==='Mini-game authoring');
      return saved?.quiz.draft;
    }).toBe(false);
    expect(saved!.quiz.rounds[0].questions.map(question => question.miniGame??null)).toEqual([null,...catalog.map(game => game.id)]);
    expect(saved!.quiz.rounds[0].questions.slice(1).map(question => question.miniGameDifficulty))
      .toEqual(chosenLevels);
    for(const endpoint of [`/api/host/quizzes/${saved!.id}/duplicate`,'/api/host/quizzes/import']) {
      const response=await page.request.post(endpoint,{
        headers: csrf,
        ...(endpoint.endsWith('import')? { data: { version: 1,quiz: saved!.quiz } }:{})
      });
      expect(response.ok()).toBe(true);
      const copy: SavedQuiz=await response.json();
      copies.push(copy.id);
      expect(copy.quiz.rounds[0].questions).toEqual(saved!.quiz.rounds[0].questions);
    }
    const question=saved!.quiz.rounds[0].questions[1];
    for(const invalid of [{ ...question,miniGame: 'not-a-game' },{ ...question,miniGame: null },
    { ...question,seconds: 181 },{ ...question,answers: ['A','B'] },
    { ...question,miniGame: 'clock',seconds: 5 },{ ...question,unanimityBonus: true }]) {
      const response=await page.request.post('/api/host/quizzes',{
        headers: csrf,data: {
          ...saved!.quiz,rounds: [{ ...saved!.quiz.rounds[0],questions: [invalid] }],
        }
      });
      expect(response.status()).toBe(400);
    }
    for (const invalid of [
      { ...question, miniGameDifficulty: 'expert' },
      { ...saved!.quiz.rounds[0].questions[0], miniGameDifficulty: 'hard' },
    ]) {
      const response=await page.request.post('/api/host/quizzes', {
        headers: csrf, data: { ...saved!.quiz, rounds: [{ ...saved!.quiz.rounds[0], questions: [invalid] }] },
      });
      expect(response.status()).toBe(400);
    }
    await page.getByRole('button',{ name: 'Samenvatting',exact: true }).click();
    await expect(page.getByRole('region',{ name: 'Quizvoorbeeld' })).toContainText('Broodje bizar');
  } finally {
    for(const id of [...copies,...(saved? [saved.id]:[])])
      expect((await page.request.delete(`/api/host/quizzes/${id}`,{ headers: csrf })).status()).toBe(204);
  }
});

test('ten concurrent players score mini-games atomically without replay or private-board leaks',async ({ page,playwright,baseURL }) => {
  await signIn(page);
  const clients=await Promise.all(Array.from({ length: 10 },() => playwright.request.newContext({ baseURL })));
  const quiz: Quiz={
    title: 'Ten mini-game players',theme: 'party',draft: false,anonymous: true,
    hostVotes: false,doubleFinale: false,jokers: true,teams: ['A','B'],rounds: [
      {
        name: 'Vraag',description: '',multiplier: 1,questions: [
          { text: 'Samen A',mode: 'poll',answers: ['A','B'],excludedNames: [],seconds: 120,doublePoints: false,unanimityBonus: false },
        ]
      },
      {
        name: 'Spel',description: '',multiplier: 2,questions: [
          { text: 'Eend meppen',mode: 'minigame',miniGame: 'mole',answers: [],excludedNames: [],seconds: 120,doublePoints: false,unanimityBonus: false },
        ]
      },
    ]
  };
  const saved: SavedQuiz=await (await page.request.post('/api/host/quizzes',{ headers: csrf,data: quiz })).json();
  const room: RoomAccess=await (await page.request.post(`/api/host/quizzes/${saved.id}/play`,{ headers: csrf })).json();
  const url=`/api/rooms/${room.code}`;
  try {
    const tokens=await Promise.all(clients.map(async (client,index) =>
      (await (await client.post(`${url}/join`,{ data: { name: `Mini${index}` } })).json()).token as string));
    const read=async (token: string): Promise<Game> => (await page.request.get(url,{ headers: headers(token) })).json();
    const command=async (action: string) => expect((await page.request.post(`${url}/control`,{
      headers: headers(room.hostToken),data: { action },
    })).status()).toBe(204);
    expect((await clients[0].get('/api/host/minigames')).status()).toBe(401);
    await command('start'); await command('open');
    const answerId=(await read(tokens[0])).answers[0].id;
    await Promise.all(clients.map(async (client,index) => expect((await client.post(`${url}/vote`,{
      headers: headers(tokens[index]),data: { answerId },
    })).status()).toBe(204)));
    await command('close'); await command('reveal'); await command('leaderboard'); await command('next'); await command('open'); await command('resume');
    await Promise.all(clients.map(async (client,index) => {
      const send=() => client.post(`${url}/minigame`,{
        headers: headers(tokens[index]),
        data: { questionNumber: 2,step: 0,action: 'start',joker: index===0 }
      });
      if(index===0) {
        const statuses=await Promise.all([send(),send()].map(async promise => (await promise).status()));
        expect(statuses.sort()).toEqual([204,409]);
      } else expect((await send()).status()).toBe(204);
    }));
    await Promise.all(clients.map(async (client,index) => {
      while(true) {
        const game=await read(tokens[index]);
        expect(game.result).toBeNull();
        expect(game.myPoints).toBe(0);
        expect('points' in game.miniGame!).toBe(false);
        if(game.miniGame!.stage==='done') break;
        const response=await client.post(`${url}/minigame`,{
          headers: headers(tokens[index]),data: {
            questionNumber: 2,step: game.miniGame!.step,action: 'choose',
            choice: game.miniGame!.tiles!.findIndex(tile => tile>=0),signalUtc: game.miniGame!.signalUtc,
          }
        });
        expect([204,409]).toContain(response.status());
      }
    }));
    const tv=await read(room.screenToken);
    expect(tv.voteCount).toBe(10);
    expect(tv.miniGame).toMatchObject({ stage: 'watch',tiles: null,sequence: null,correct: 0 });
    await command('close'); await command('reveal');
    const results=await Promise.all(tokens.map(read));
    results.forEach((game,index) => expect(game.myPoints).toBe(index===0? 12:6));
    expect(results[0].result!.miniGame).toEqual({ participants: 10,completed: 10,points: 66 });
    await command('leaderboard'); await command('finish');
    const final=await read(tokens[0]);
    expect(final.evening).toMatchObject({ points: 76,votes: 10,questions: 2 });
    expect(final.leaderboard!.find(player => player.name==='Mini0')!.score).toBe(13);
    expect(final.teamLeaderboard!.reduce((total,team) => total+team.score,0)).toBe(76);
  } finally {
    await Promise.all(clients.map(client => client.dispose()));
    expect((await page.request.delete(`/api/host/sessions/${room.code}`,{ headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`,{ headers: csrf })).status()).toBe(204);
  }
});
