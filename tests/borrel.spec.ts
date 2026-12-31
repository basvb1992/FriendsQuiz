import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, RoomAccess, SavedQuiz } from '../client/src/api';
import { quizTemplates } from '../client/src/quizTemplates';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const template = () => quizTemplates.find(entry => entry.create().socialMode)!.create();
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
}

for (const lang of ['nl', 'en'] as const) {
  test(`eight optional social rituals reach phone and TV without votes in ${lang}`, async ({ page, browser, baseURL }) => {
    await login(page.request);
    const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', {
      headers: csrf, data: { ...template(), language: lang, draft: false },
    })).json();
    const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
    const playerContext = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const url = `/api/rooms/${room.code}`;
    const read = async (token: string): Promise<Game> => (await page.request.get(url, { headers: roomHeaders(token) })).json();
    const control = (action: string, name?: string, token = room.hostToken) =>
      page.request.post(`${url}/control`, { headers: roomHeaders(token), data: { action, name } });
    try {
      const tokens: string[] = [];
      for (const name of ['Anna', 'Bo']) tokens.push((await (await page.request.post(`${url}/join`, { data: { name } })).json()).token);
      const player = await playerContext.newPage(), tv = await tvContext.newPage();
      await page.addInitScript(({ code, token, lang }) => {
        localStorage.setItem(`friendsquiz:host:${code}`, token);
        localStorage.setItem('friendsquiz:language', lang);
      }, { code: room.code, token: room.hostToken, lang });
      await player.addInitScript(({ code, token, lang }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        localStorage.setItem('friendsquiz:language', lang);
      }, { code: room.code, token: tokens[0], lang });
      await tv.addInitScript(lang => localStorage.setItem('friendsquiz:language', lang), lang);
      await page.goto(`/?host=${room.code}`);
      await player.goto(`/?room=${room.code}`);
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      await page.getByRole('button', { name: lang === 'nl' ? 'Meer opties' : 'More options' }).click();
      await page.getByText(lang === 'nl' ? 'Borrelrituelen (18+)' : 'Social rituals (18+)', { exact: true }).click();
      const prompts = (await read(room.hostToken)).conversationPrompts!.filter(prompt => prompt.kind === 'social');
      expect(prompts).toHaveLength(8);
      expect(prompts.every(prompt => (prompt.level ?? 1) === 1)).toBe(true);
      expect(prompts.every(prompt => prompt.spanish?.trim())).toBe(true);
      expect((await control('conversation', prompts[0].id, tokens[0])).status()).toBe(403);
      for (const prompt of prompts) {
        await page.getByLabel(lang === 'nl' ? 'Kies een borrelritueel' : 'Choose a social ritual').selectOption(prompt.id);
        for (const screen of [player, tv]) {
          await expect(screen.getByRole('heading', { name: lang === 'nl' ? prompt.dutch : prompt.english, exact: true })).toBeVisible();
          expect(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        }
        expect(await tv.locator('.tv-main').evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
        const state = await read(tokens[0]);
        expect(state.conversation?.spanish).toBe(prompt.spanish);
        expect(state.conversationPrompts).toBeNull();
        expect(state.voteCount).toBe(0);
        expect(state.myPoints).toBe(0);
        expect(state.result).toBeNull();
      }
      await player.reload();
      await expect(player.locator('.conversation-stage')).toContainText(lang === 'nl' ? 'Veilig thuis' : 'Home safe');
      expect((await control('start')).status()).toBe(204);
      expect((await control('open')).status()).toBe(204);
      expect((await read(tokens[0])).conversation).toBeNull();
      expect((await control('conversation', prompts[0].id)).status()).toBe(409);
      expect((await control('finish')).status()).toBe(204);
      expect((await read(tokens[0])).leaderboard?.every(entry => entry.score === 0)).toBe(true);
    } finally {
      await playerContext.close(); await tvContext.close();
      await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
      await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    }
  });
}

test('the social option and Lounge theme are independent, persist and survive template import and duplication', async ({ page }) => {
  await login(page.request);
  await page.goto('/?host=dashboard');
  await page.getByText('Kies een quizsjabloon', { exact: true }).click();
  await page.getByRole('button', { name: 'Alle sjablonen tonen', exact: true }).click();
  await page.getByRole('button', { name: 'Gebruik Borrelavond (18+)', exact: true }).click();
  await expect(page.getByLabel('Borrelspel (18+)', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Anoniem stemmen', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Thema')).toHaveValue('lounge');
  await expect(page.getByLabel('Vraagtype')).toHaveCount(12);
  await expect(page.getByRole('complementary', { name: 'Afspraken voor de borrelquiz' })).toContainText('geen drinkstraffen');
  await page.getByLabel('Thema').selectOption('contrast');
  await expect(page.getByLabel('Borrelspel (18+)', { exact: true })).toBeChecked();
  await page.getByLabel('Borrelspel (18+)', { exact: true }).uncheck();
  await page.getByLabel('Anoniem stemmen', { exact: true }).uncheck();
  await page.getByLabel('Borrelspel (18+)', { exact: true }).check();
  await expect(page.getByLabel('Anoniem stemmen', { exact: true })).toBeChecked();
  await page.getByLabel('Thema').selectOption('lounge');
  const title = 'Borrelvariant opslagtest';
  await page.getByLabel('Quiztitel', { exact: true }).fill(title);
  const savedResponse = page.waitForResponse(response =>
    response.url().endsWith('/api/host/quizzes') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
  const saved: SavedQuiz = await (await savedResponse).json();
  const ids = [saved.id];
  try {
    expect(saved.quiz.socialMode).toBe(true);
    expect(saved.quiz.theme).toBe('lounge');
    await page.reload();
    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await row.getByRole('button', { name: 'Bewerken', exact: true }).click();
    await expect(page.getByLabel('Borrelspel (18+)', { exact: true })).toBeChecked();
    await expect(page.getByLabel('Thema')).toHaveValue('lounge');
    const duplicateResponse = await page.request.post(`/api/host/quizzes/${saved.id}/duplicate`, { headers: csrf });
    expect(duplicateResponse.status()).toBe(200);
    const duplicate: SavedQuiz = await duplicateResponse.json();
    ids.push(duplicate.id);
    expect(duplicate.quiz.socialMode).toBe(true);
    const importedResponse = await page.request.post('/api/host/quizzes/import', {
      headers: csrf, data: { version: 1, quiz: saved.quiz },
    });
    expect(importedResponse.status()).toBe(200);
    const imported: SavedQuiz = await importedResponse.json();
    ids.push(imported.id);
    expect(imported.quiz).toMatchObject({ socialMode: true, theme: 'lounge', draft: true, anonymous: true });
    const { socialMode: _mode, ...legacy } = saved.quiz;
    const legacyResponse = await page.request.post('/api/host/quizzes', { headers: csrf, data: { ...legacy, theme: 'party' } });
    expect(legacyResponse.status()).toBe(200);
    const old: SavedQuiz = await legacyResponse.json();
    ids.push(old.id);
    expect(old.quiz.socialMode).toBe(false);
    expect((await page.request.post('/api/host/quizzes', {
      headers: csrf, data: { ...legacy, theme: 'unknown-theme' },
    })).status()).toBe(400);
    expect((await page.request.post('/api/host/quizzes', {
      headers: csrf, data: { ...legacy, socialMode: 'true' },
    })).status()).toBe(400);
    await page.getByLabel('Borrelspel (18+)', { exact: true }).uncheck();
    await expect(page.getByLabel('Thema')).toHaveValue('lounge');
  } finally {
    for (const id of ids) expect((await page.request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('ten separate player windows complete all twelve social questions with normal points, anonymity, skipping and TV recap', async ({ browser, page, baseURL }, testInfo) => {
  test.setTimeout(180_000);
  await login(page.request);
  const savedResponse = await page.request.post('/api/host/quizzes', {
    headers: csrf, data: { ...template(), draft: false, revealStyle: 'bars' },
  });
  expect(savedResponse.status()).toBe(200);
  const saved: SavedQuiz = await savedResponse.json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const contexts = await Promise.all(Array.from({ length: 10 }, () =>
    browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })));
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  const url = `/api/rooms/${room.code}`;
  const read = async (token: string): Promise<Game> => (await page.request.get(url, { headers: roomHeaders(token) })).json();
  const control = async (action: string) => {
    expect((await page.request.post(`${url}/control`, { headers: roomHeaders(room.hostToken), data: { action } })).status()).toBe(204);
  };
  try {
    const players = await Promise.all(contexts.map(context => context.newPage()));
    const tv = await tvContext.newPage();
    const windowIds = await Promise.all([...players, page, tv].map(async window => {
      const session = await window.context().newCDPSession(window);
      try { return (await session.send('Browser.getWindowForTarget')).windowId; }
      finally { await session.detach(); }
    }));
    expect(new Set(windowIds).size).toBe(12);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await Promise.all(players.map(async (player, index) => {
      await player.goto(`/?room=${room.code}`);
      await player.getByLabel('Je naam', { exact: true }).fill(`Borrel${index}`);
      await player.getByRole('button', { name: 'Meedoen', exact: true }).click();
      await expect(player.getByRole('heading', { name: 'Je zit aan tafel.', exact: true })).toBeVisible();
    }));
    const tokens = await Promise.all(players.map(player =>
      player.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`)!, room.code)));
    await page.goto('/');
    await page.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code: room.code, token: room.hostToken });
    await page.goto(`/?host=${room.code}`);
    for (const window of [players[0], page, tv]) {
      await expect(window.locator('.shell')).toHaveAttribute('data-theme', 'lounge');
      await expect(window.getByRole('complementary', { name: 'Afspraken voor de borrelquiz' })).toContainText('geen drinkstraffen');
    }
    await expect(tv.getByText('10 spelers in de lobby')).toBeVisible();
    await tv.evaluate(() => document.fonts.ready);
    const tvShot = testInfo.outputPath('lounge-tv-lobby.png');
    await tv.screenshot({ path: tvShot });
    await testInfo.attach('lounge-tv-lobby', { path: tvShot, contentType: 'image/png' });
    expect(await tv.evaluate(() => {
      const main = document.querySelector('.tv-main')!;
      return main.scrollHeight <= main.clientHeight + 1;
    })).toBe(true);
    await Promise.all(tokens.map(async token => {
      expect((await page.request.post(`${url}/ready`, {
        headers: roomHeaders(token), data: { ready: true },
      })).status()).toBe(204);
    }));
    await control('lockJoining');
    await expect(tv.getByRole('status').filter({ hasText: '10/10 klaar' })).toContainText('Nieuwe deelnemers geblokkeerd');
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
      await tv.setViewportSize(viewport);
      expect(await tv.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1)).toBe(true);
    }
    const readyShot = testInfo.outputPath('lounge-tv-ready.png');
    await tv.screenshot({ path: readyShot });
    await testInfo.attach('lounge-tv-ready', { path: readyShot, contentType: 'image/png' });
    await tv.setViewportSize({ width: 1920, height: 1080 });
    const contrast = await players[0].locator('section.panel').filter({
      has: players[0].getByRole('heading', { name: 'Je zit aan tafel.', exact: true }),
    }).evaluate(panel => {
      const style = getComputedStyle(panel);
      const luminance = (rgb: string) => {
        const values = rgb.startsWith('#') ? [1, 3, 5].map(start => parseInt(rgb.slice(start, start + 2), 16))
          : rgb.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const channels = values.map(value => {
          const scaled = value / 255;
          return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
        });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const ratio = (a: string, b: string) => {
        const fg = luminance(a), bg = luminance(b);
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      };
      return {
        text: ratio(style.color, style.backgroundColor),
        winner: ratio(style.getPropertyValue('--cp-accent').trim(), style.getPropertyValue('--cp-runner').trim()),
      };
    });
    expect(contrast.text).toBeGreaterThanOrEqual(4.5);
    expect(contrast.winner).toBeGreaterThanOrEqual(3);
    await control('start');
    const totals = Array<number>(10).fill(0);
    const questions = saved.quiz.rounds.flatMap(round => round.questions);
    for (const [index, question] of questions.entries()) {
      await control('open');
      if (question.mode === 'open') {
        await Promise.all(players.map(async (player, i) => {
          await player.getByLabel('Jouw anonieme antwoord').fill(i < 6 ? 'Op mooie verhalen' : 'Op onze plannen');
          await player.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
        }));
        await control('review');
        await control('open');
      }
      const state = await read(room.hostToken);
      expect(state.socialMode).toBe(true);
      const winners = (i: number) => index % 2 === 0 ? i < 6 : i >= 4;
      if (question.mode === 'herd') {
        await Promise.all(players.map(async (player, i) => {
          await player.getByLabel('Jouw antwoord').fill(winners(i) ? 'Bitterballen' : 'Kaasblokjes');
          await player.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
        }));
      } else {
        const winner = state.answers[0];
        const other = state.answers[1];
        await Promise.all(players.map(async (player, i) => {
          if (index === 2 && i === 9) return;
          await player.getByRole('button', { name: winners(i) ? winner.name : other.name, exact: true }).click();
        }));
      }
      await expect.poll(async () => (await read(room.hostToken)).voteCount).toBe(index === 2 ? 9 : 10);
      expect((await read(tokens[0])).result).toBeNull();
      await control('close');
      await control('reveal');
      const states = await Promise.all(tokens.map(read));
      states.forEach((game, i) => {
        const earned = winners(i) ? 1 : 0;
        expect(game.myPoints, `question ${index + 1}, player ${i}`).toBe(earned);
        totals[i] += earned;
        expect(game.result!.leaderboard.find(entry => entry.playerId === game.myPlayerId)!.score).toBe(totals[i]);
        expect(game.result!.individualVotes).toBeNull();
        expect(game.result!.lonePick).toBeNull();
      });
      await expect(tv.getByLabel(question.mode === 'herd' ? 'Antwoordverdeling' : 'Stemverdeling')).toBeVisible();
      await control('leaderboard');
      if (index < questions.length - 1) await control('next');
    }
    await control('finish');
    expect(totals).toEqual([6, 6, 6, 6, 12, 12, 6, 6, 6, 6]);
    const final = await read(tokens[9]);
    expect(final.evening!.points).toBe(72);
    expect(final.answerHistory).toHaveLength(12);
    expect(final.answerHistory!.every(answer => answer.individualVotes === null)).toBe(true);
    await expect(tv.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible();
    expect(await tv.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    const phoneShot = testInfo.outputPath('lounge-phone-podium.png');
    await players[9].screenshot({ path: phoneShot });
    await testInfo.attach('lounge-phone-podium', { path: phoneShot, contentType: 'image/png' });
    await players[9].reload();
    await expect(players[9].getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible();
    expect((await read(tokens[9])).socialMode).toBe(true);
    await control('highlights');
    await expect(tv.getByText('Wat jullie onthouden', { exact: false })).toBeVisible();
    await testInfo.attach('social-score-check', { body: JSON.stringify({ windows: 12, questions: 12, scores: totals, total: 72 }), contentType: 'application/json' });
  } finally {
    await Promise.all([...contexts, tvContext].map(context => context.close()));
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('the social guide lives on its own page, reachable from the regular page, and host house rules are available in English', async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  await login(page.request);
  await page.goto('/ontdek/');
  const pointer = page.getByText('Is there a social quiz edition?', { exact: true });
  await pointer.click();
  await expect(pointer.locator('..')).toContainText('/borrel/');
  await expect(pointer.locator('..')).not.toContainText('Alcohol-free works exactly the same');
  await page.goto('/borrel/');
  const faq = page.getByText('Is alcohol needed?', { exact: true });
  await faq.click();
  await expect(faq.locator('..')).toContainText('Alcohol-free works exactly the same');
  await page.goto('/?host=dashboard');
  await page.getByText('Choose a quiz template', { exact: true }).click();
  await page.locator('#quiz-templates').getByRole('combobox', { name: 'Topic', exact: true }).selectOption('social');
  await page.locator('#quiz-templates').getByRole('button', { name: /^Use / }).first().click();
  await expect(page.getByLabel('Social edition (18+)', { exact: true })).toBeChecked();
  await expect(page.getByRole('complementary', { name: 'Social quiz house rules' })).toContainText('no drinking penalties');
});
