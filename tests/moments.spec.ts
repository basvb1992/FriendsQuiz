import { expect, test, type Browser, type PlaywrightWorkerArgs } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

type Playwright = PlaywrightWorkerArgs['playwright'];

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });

async function phone(browser: Browser, baseURL: string, code: string, token: string) {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code, token });
  const page = await context.newPage();
  await page.goto(`/?room=${code}`);
  return { page, context };
}

async function setup(playwright: Playwright, baseURL: string, names: string[], anonymous: boolean, rounds: [string, number][],
  comebackSpotlight = false, anonymousResults = false, answers = ['Strand', 'Bos'], questionText?: string) {
  const editor = await playwright.request.newContext({ baseURL });
  expect((await editor.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const quiz: Quiz = { title: 'Momenten', theme: 'party', draft: false, anonymous, hostVotes: false, doubleFinale: false,
    revealStyle: 'bars', comebackSpotlight,
    rounds: rounds.map(([name, count]) => ({ name, description: '', multiplier: 1, questions: Array.from({ length: count }, (_, index) =>
      ({ text: questionText ?? `${name} ${index + 1}`, seconds: 120, doublePoints: false, unanimityBonus: false, answers, excludedNames: [],
        anonymousResults: anonymousResults && index === 0 })) })) };
  const saved: SavedQuiz = await (await editor.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await editor.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const players = await playwright.request.newContext({ baseURL });
  const url = `/api/rooms/${room.code}`;
  const tokens: string[] = [];
  for (const name of names) {
    const response = await players.post(`${url}/join`, { data: { name, avatar: `mate-0${tokens.length + 1}` } });
    expect(response.status()).toBe(200);
    tokens.push((await response.json()).token);
  }
  const state = async (token = room.screenToken): Promise<Game> => {
    const response = await (token === room.hostToken ? editor : players).get(url, { headers: roomHeader(token) });
    expect(response.status()).toBe(200);
    return response.json();
  };
  const command = async (action: string) => expect((await editor.post(`${url}/control`, { headers: roomHeader(room.hostToken), data: { action } })).status()).toBe(204);
  // `picks` holds one answer index per player; the question is opened, voted, closed and revealed.
  const ask = async (picks: number[], first = false) => {
    await command(first ? 'start' : 'next');
    await command('open');
    const open = await state();
    for (const [index, token] of tokens.entries())
      expect((await players.post(`${url}/vote`, { headers: roomHeader(token), data: { answerId: open.answers[picks[index]].id } })).status()).toBe(204);
    await command('close');
    await command('reveal');
  };
  return { room, tokens, state, command, ask, dispose: async () => {
    await editor.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    await editor.dispose();
    await players.dispose();
  } };
}

test('host revisits revealed answers on TV and controls highlights without exposing private votes', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato'], false, [['Bespreek', 2]], false, true,
    ['Strand', 'Bos', 'Bergen', 'Stad', 'Eiland', 'Thuis']);
  const hostContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const host = await hostContext.newPage();
  const tv = await tvContext.newPage();
  const scoreboard = await tvContext.newPage();
  const url = `/api/rooms/${game.room.code}`;
  const command = (action: string, name?: string, token = game.room.hostToken) =>
    host.request.post(`${url}/control`, { headers: roomHeader(token), data: { action, name } });
  try {
    expect((await host.request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    await hostContext.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code: game.room.code, token: game.room.hostToken });
    await host.goto(`/?host=${game.room.code}`);
    await tv.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
    expect((await command('showAnswerReview', '1')).status()).toBe(409);
    await game.ask([0, 0, 4], true);
    await scoreboard.goto(`/?scoreboard=${game.room.code}#${game.room.screenToken}`);
    expect((await command('showAnswerReview', '1', game.tokens[0])).status()).toBe(403);
    expect((await command('showAnswerReview', '2')).status()).toBe(400);
    await host.getByText('Eerdere uitslagen', { exact: true }).click();
    await host.locator('.history-q').first().locator('summary').click();
    await host.getByRole('button', { name: 'Bespreek op tv' }).click();
    await expect(tv.getByRole('heading', { name: 'Bespreek 1' })).toBeVisible();
    await expect(scoreboard.getByRole('heading', { name: 'Samen terugkijken · 1' })).toBeVisible();
    await expect(tv.locator('.shared-chart')).toContainText('Strand');
    await expect(tv.locator('.shared-chart')).not.toContainText('Thuis');
    const privateReview = (await game.state()).reviewAnswer!;
    expect(privateReview.individualVotes).toBeNull();
    expect(privateReview.distribution).toHaveLength(6);
    await host.getByRole('button', { name: 'Volgende antwoorden' }).click();
    await expect(tv.locator('.shared-chart')).toContainText('Stad');
    await expect(tv.locator('.shared-chart')).toContainText('Thuis');
    await expect(scoreboard.locator('.shared-chart')).toContainText('Thuis');
    expect((await command('reviewNextPage')).status()).toBe(409);
    await tv.reload();
    await expect(tv.locator('.shared-chart')).toContainText('Stad');
    await host.getByRole('button', { name: 'Vorige antwoorden' }).click();
    await expect(tv.locator('.shared-chart')).toContainText('Strand');
    await host.getByRole('button', { name: 'Sluit terugblik' }).click();
    await expect(tv.locator('.shared-review')).toHaveCount(0);
    await expect(scoreboard.getByRole('heading', { name: 'Laatst onthuld · 1' })).toBeVisible();
    await game.command('next');
    await game.command('open');
    expect((await command('showAnswerReview', '1')).status()).toBe(409);
    expect((await game.state()).reviewAnswer).toBeNull();
    const active = await game.state();
    for (const [index, token] of game.tokens.entries())
      expect((await host.request.post(`${url}/vote`, {
        headers: roomHeader(token), data: { answerId: active.answers[index === 2 ? 4 : 1].id },
      })).status()).toBe(204);
    await game.command('close');
    await game.command('reveal');
    expect((await command('showAnswerReview', '2')).status()).toBe(204);
    const openQuestion = await game.state(game.room.hostToken);
    expect(openQuestion.answerHistory![1].individualVotes).toHaveLength(3);
    expect(openQuestion.reviewAnswer!.individualVotes).toBeNull();
    expect((await game.state(game.tokens[0])).reviewAnswer).toBeNull();
    await host.getByRole('button', { name: 'Sluit terugblik' }).click();
    await game.command('finish');
    await game.command('highlights');
    await expect(tv.getByRole('heading', { name: 'Meeste overeenstemming' })).toBeVisible();
    await expect(tv.locator('.shared-chart')).toContainText('Strand');
    await expect(tv.locator('.recap-explanation')).toContainText('populairste antwoord');
    await tv.waitForTimeout(8500);
    await expect(tv.getByRole('heading', { name: 'Meeste overeenstemming' })).toBeVisible();
    await host.getByRole('button', { name: 'Volgend hoogtepunt' }).click();
    await expect(tv.getByRole('heading', { name: 'Meeste verdeeldheid' })).toBeVisible();
    await host.getByRole('button', { name: 'Vorig hoogtepunt' }).click();
    await host.getByRole('button', { name: 'Bespreek deze vraag op tv' }).click();
    await expect(tv.locator('.shared-review')).toBeVisible();
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
      await tv.setViewportSize(viewport);
      expect(await tv.locator('.shared-review').evaluate(element => {
        const bounds = element.getBoundingClientRect();
        return bounds.bottom <= innerHeight && bounds.right <= innerWidth;
      })).toBe(true);
    }
    await host.getByRole('button', { name: 'Sluit terugblik' }).click();
    await expect(tv.getByRole('heading', { name: 'Meeste overeenstemming' })).toBeVisible();
    await game.command('podium');
    expect((await game.state()).reviewAnswer).toBeNull();
  } finally {
    await hostContext.close(); await tvContext.close(); await game.dispose();
  }
});

test('long revealed answers remain readable over every TV review page', async ({ browser, playwright, baseURL }) => {
  const answers = Array.from({ length: 12 }, (_, index) => `Antwoord ${index + 1} ${'lang '.repeat(7).trim()}`);
  const question = 'Welke van deze heel uitgebreide antwoorden past volgens jullie het beste bij deze bijzondere avond samen aan tafel met alle vrienden en waarom eigenlijk?';
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram'], true, [['Ronde', 1]], false, false, answers, question);
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  const tv = await context.newPage();
  const admin = await playwright.request.newContext({ baseURL });
  try {
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    await tv.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
    await game.ask([0, 1], true);
    expect((await admin.post(`/api/rooms/${game.room.code}/control`, {
      headers: roomHeader(game.room.hostToken), data: { action: 'showAnswerReview', name: '1' },
    })).status()).toBe(204);
    const seen: string[] = [];
    for (let page = 0; page < 3; page++) {
      await expect(tv.locator('.shared-chart li')).toHaveCount(4);
      seen.push(...await tv.locator('.shared-chart li strong').allTextContents());
      for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
        await tv.setViewportSize(viewport);
        expect(await tv.locator('.shared-review').evaluate(element => {
          const box = element.getBoundingClientRect();
          const main = element.closest('.tv-main')!.getBoundingClientRect();
          return box.bottom <= main.bottom + 1 && box.right <= main.right + 1;
        })).toBe(true);
      }
      if (page < 2) {
        expect((await admin.post(`/api/rooms/${game.room.code}/control`, {
          headers: roomHeader(game.room.hostToken), data: { action: 'reviewNextPage' },
        })).status()).toBe(204);
        await expect(tv.locator('.shared-answer-summary > p')).toContainText(`${(page + 1) * 4 + 1}–`);
      }
    }
    expect(seen.sort()).toEqual(answers.sort());
    for (const action of ['closeAnswerReview', 'finish', 'highlights'])
      expect((await admin.post(`/api/rooms/${game.room.code}/control`, {
        headers: roomHeader(game.room.hostToken), data: { action },
      })).status()).toBe(204);
    await expect(tv.locator('.recap-slide .shared-chart')).toBeVisible();
    for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
      await tv.setViewportSize(viewport);
      expect(await tv.locator('.recap-slide').evaluate(element => {
        const box = element.getBoundingClientRect();
        const main = element.closest('.tv-main')!.getBoundingClientRect();
        return box.bottom <= main.bottom + 1 && box.right <= main.right + 1;
      })).toBe(true);
    }
  } finally {
    await admin.dispose(); await context.close(); await game.dispose();
  }
});

test('a tied comeback includes every player with the largest rise', async ({ browser, playwright, baseURL }) => {
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato', 'Daan', 'Eva'], true, [['Ronde', 3]], true);
  const player = await phone(browser, baseURL!, game.room.code, game.tokens[3]);
  try {
    await game.ask([0, 0, 0, 0, 0], true);
    await game.ask([0, 0, 0, 1, 1]);
    await game.ask([0, 0, 1, 0, 0]);
    await game.command('finish');
    await expect(player.page.locator('.comeback-spotlight')).toContainText('Daan, Eva');
    await expect(player.page.locator('.comeback-spotlight')).toContainText('1 plaats gestegen');
  } finally {
    await player.context.close();
    await game.dispose();
  }
});

test('per-question privacy hides voter identities and the finale card shares only group totals', async ({ browser, playwright, baseURL }) => {
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato'], false, [['Privévraag', 2]], false, true);
  const player = await phone(browser, baseURL!, game.room.code, game.tokens[2]);
  try {
    await game.ask([0, 0, 1], true);
    for (const token of [...game.tokens, game.room.hostToken, game.room.screenToken]) {
      const state = await game.state(token);
      expect(state.anonymous).toBe(false);
      expect(state.anonymousResults).toBe(true);
      expect(state.result!.individualVotes).toBeNull();
      expect(state.result!.lonePick).toBeNull();
      expect(state.result!.leaderboard.map(entry => entry.score)).toEqual([1, 1, 0]);
    }
    await expect(player.page.locator('.scoring-chips')).toContainText('Anoniem');
    await expect(player.page.locator('.callout')).toHaveCount(0);
    await expect(player.page.locator('.faces')).toHaveCount(0);
    await game.ask([0, 0, 1]);
    const second = await game.state();
    expect(second.anonymousResults).toBe(false);
    expect(second.result!.individualVotes).toHaveLength(3);
    expect(second.result!.lonePick?.player).toBe('Cato');
    await game.command('finish');
    const final = await game.state();
    expect(final.answerHistory![0].individualVotes).toBeNull();
    expect(final.answerHistory![1].individualVotes).toHaveLength(3);
    await expect(player.page.getByText('Anonieme avondkaart', { exact: true })).toBeVisible();
    await player.page.getByText('Anonieme avondkaart', { exact: true }).click();
    const preview = player.page.getByLabel('Voorbeeld van de avondkaart');
    await expect(preview).toContainText('3 spelers · 2 gespeelde vragen en spellen · 4 punten samen');
    const text = await preview.innerText();
    for (const secret of ['Anna', 'Bram', 'Cato', 'Momenten', 'Strand', 'Bos', game.room.code, game.room.hostToken, game.room.screenToken, '?', '#'])
      expect(text).not.toContain(secret);
    await player.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: (text: string) => { document.documentElement.dataset.copiedCard = text; return Promise.resolve(); },
    } }));
    await player.page.getByRole('button', { name: 'Kopieer avondkaart', exact: true }).click();
    await expect(player.page.getByText('Avondkaart gekopieerd.', { exact: false })).toBeVisible();
    expect(await player.page.locator('html').getAttribute('data-copied-card')).toBe(text);
    await player.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: () => Promise.reject(new Error('Clipboard denied')),
    } }));
    await player.page.getByRole('button', { name: 'Kopieer avondkaart', exact: true }).click();
    await expect(player.page.getByRole('alert')).toContainText('Kopiëren is niet gelukt.');
    expect(await player.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await player.context.close();
    await game.dispose();
  }
});

test('the optional comeback spotlight celebrates the largest rise on the final podium', async ({ browser, playwright, baseURL }) => {
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato'], true, [['Ronde', 3]], true);
  const player = await phone(browser, baseURL!, game.room.code, game.tokens[2]);
  const tv = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const screen = await tv.newPage();
  try {
    await screen.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
    await game.ask([0, 0, 1], true);
    await game.ask([1, 0, 0]);
    await game.ask([0, 1, 0]);
    await game.command('finish');
    await expect(player.page.locator('.comeback-spotlight')).toContainText('Cato');
    await expect(player.page.locator('.comeback-spotlight')).toContainText('2 plaatsen gestegen');
    await expect(screen.locator('.comeback-spotlight')).toContainText('Cato');
    expect(await screen.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1)).toBe(true);
  } finally {
    await player.context.close();
    await tv.close();
    await game.dispose();
  }
});

test('one voter against the room is called out, named at most twice, and never in an anonymous room', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato', 'Daan'], false, [['Eerste ronde', 2], ['Bonus', 2]]);
  const tv = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const tvPage = await tv.newPage();
  const daan = await phone(browser, baseURL!, game.room.code, game.tokens[3]);
  const anna = await phone(browser, baseURL!, game.room.code, game.tokens[0]);
  try {
    await tvPage.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
    // Q1: Anna, Bram and Cato say Strand; Daan alone says Bos.
    await game.ask([0, 0, 0, 1], true);
    expect((await game.state()).result?.lonePick).toMatchObject({ answer: 'Bos', player: 'Daan' });
    await expect(tvPage.locator('.callout')).toHaveText('Eigenwijs! Daan koos als enige Bos.');
    await expect(daan.page.locator('.callout')).toHaveText('Eigenwijs! Jij koos als enige Bos.');
    await expect(daan.page.locator('.versus')).toHaveCount(0);
    await expect(anna.page.locator('.callout')).toHaveText('Eigenwijs! Daan koos als enige Bos.');
    await expect(anna.page.locator('.versus')).toContainText('Met de groep');
    await expect(anna.page.locator('.versus')).toContainText('3 van 4 stemmen gingen naar Strand');
    // The room votes openly, so the bars carry faces.
    await expect(tvPage.locator('.chart .faces').first()).toBeVisible();
    await expect(tvPage.locator('.chart .faces .avatar')).toHaveCount(4);
    // 3 players on 1 point and Daan on 0: a shared first place, and Daan is fourth.
    await expect(anna.page.locator('.leaderboard li[data-you]')).toContainText('gedeeld 1e');
    await expect(anna.page.locator('.leaderboard li[data-leader]')).toHaveCount(3);
    await expect(tvPage.locator('.leaderboard .rank-move')).toHaveCount(0);

    // Q2: Bram, Cato and Daan say Bos; Anna alone says Strand. Anna drops from first to third, Daan rises from fourth to third.
    await game.command('leaderboard');
    await game.ask([0, 1, 1, 1]);
    await expect(tvPage.locator('.callout')).toHaveText('Eigenwijs! Anna koos als enige Strand.');
    await expect(anna.page.locator('.leaderboard li[data-you] .rank-move')).toContainText('2 plaatsen omlaag');
    await expect(daan.page.locator('.leaderboard li[data-you] .rank-move')).toContainText('1 plaats omhoog');
    await expect(anna.page.locator('.leaderboard li[data-rank="1"]')).toHaveCount(2);
    await game.command('leaderboard');
    // The last question of the round: the TV announces what comes next, never a question.
    await expect(tvPage.getByRole('heading', { name: 'Zo staat het ervoor' })).toBeVisible();
    await expect(tvPage.locator('.next-up')).toHaveText('StraksBonus');
    expect((await game.state()).nextRoundName).toBe('Bonus');

    // Q3 and Q4: Daan is alone again. The second time he is still named, the third time he is not.
    await game.ask([0, 0, 0, 1]);
    expect((await game.state()).result?.lonePick).toMatchObject({ player: 'Daan' });
    await game.command('leaderboard');
    await expect(tvPage.getByRole('heading', { name: 'Zo staat het ervoor' })).toBeVisible();
    await expect(tvPage.locator('.next-up')).toHaveCount(0);
    await game.ask([0, 0, 0, 1]);
    const capped = (await game.state()).result?.lonePick;
    expect(capped).toMatchObject({ answer: 'Bos', player: null });
    await expect(tvPage.locator('.callout')).toHaveText('Eén van jullie koos Bos.');
    await expect(daan.page.locator('.callout')).toContainText('Dat was jij.');
    await expect(anna.page.locator('.callout')).not.toContainText('Daan');

    // The finale: a personal card on the phone, shared places on one podium step on the TV.
    await game.command('finish');
    await expect(daan.page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible();
    await expect(daan.page.locator('.my-night')).toContainText('Plek');
    await expect(daan.page.locator('.my-night')).toContainText('Met de groep25%');
    await expect(daan.page.locator('.my-night')).toContainText('Eigenwijs3×');
    await expect(tvPage.getByRole('heading', { name: 'Jullie podium' })).toBeVisible();
    await expect(tvPage.locator('.my-night')).toHaveCount(0);
    // Final scores: Bram 4, Cato 4, Anna 3, Daan 1. Shared first place stands on one step; the next rank is 3, not 2.
    await expect(tvPage.locator('.podium-stage > li')).toHaveCount(2);
    await expect(tvPage.locator('.podium-stage > li[data-rank="1"] .podium-person')).toHaveCount(2);
    await expect(tvPage.locator('.podium-stage > li[data-rank="3"]')).toContainText('Anna');
  } finally {
    await tv.close();
    await daan.context.close();
    await anna.context.close();
    await game.dispose();
  }
});

test('an anonymous room never names the lone voter and shows no faces', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato', 'Daan'], true, [['Ronde', 1]]);
  const daan = await phone(browser, baseURL!, game.room.code, game.tokens[3]);
  const anna = await phone(browser, baseURL!, game.room.code, game.tokens[0]);
  try {
    await game.ask([0, 0, 0, 1], true);
    expect((await game.state()).result?.lonePick).toMatchObject({ answer: 'Bos', player: null, mine: false });
    const own = (await game.state(game.tokens[3])).result?.lonePick as unknown as Record<string, unknown>;
    expect(own).toMatchObject({ mine: true });
    expect(own.voterId ?? null).toBeNull();
    await expect(anna.page.locator('.callout')).toHaveText('Eén van jullie koos Bos.');
    await expect(daan.page.locator('.callout')).toContainText('Dat was jij.');
    await expect(anna.page.locator('.chart .faces')).toHaveCount(0);
  } finally {
    await daan.context.close();
    await anna.context.close();
    await game.dispose();
  }
});
