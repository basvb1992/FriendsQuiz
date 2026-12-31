import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const hostHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const question = (text: string, extra: Record<string, unknown> = {}) =>
  ({ text, seconds: 60, doublePoints: false, unanimityBonus: false, answers: ['Pizza', 'Sushi'], excludedNames: [], ...extra });
const quizOf = (title: string, extra: Partial<Quiz>, ...questions: ReturnType<typeof question>[]) => ({
  title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, ...extra,
  rounds: questions.map((item, index) => ({ name: `Ronde ${index + 1}`, description: '', multiplier: 1, questions: [item] })),
}) as Quiz;

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
}

// Creates a published quiz, opens a room and joins players over the API; returns helpers to drive the game.
async function openRoom(request: APIRequestContext, anonymous: APIRequestContext, quiz: Quiz, names: string[]) {
  const created = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(created.status()).toBe(200);
  const saved: SavedQuiz = await created.json();
  const room: RoomAccess = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const tokens: string[] = [];
  for (const name of names) {
    const joined = await anonymous.post(`${url}/join`, { data: { name, avatar: 'bolt' } });
    expect(joined.status()).toBe(200);
    tokens.push((await joined.json()).token);
  }
  const state = async (token = room.screenToken): Promise<Game> => (await anonymous.get(url, { headers: hostHeader(token) })).json();
  const command = async (action: string) =>
    expect((await request.post(`${url}/control`, { headers: hostHeader(room.hostToken), data: { action } })).status()).toBe(204);
  const vote = async (token: string, answerId: string) =>
    expect((await anonymous.post(`${url}/vote`, { headers: hostHeader(token), data: { answerId } })).status()).toBe(204);
  const nextQuestion = async () => { await command('leaderboard'); await command('next'); await command('open'); };
  return { saved, room, tokens, state, command, vote, nextQuestion, tv: `/?screen=${room.code}#${room.screenToken}` };
}

async function remove(request: APIRequestContext, saved?: SavedQuiz) {
  if (saved) expect((await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
}

test('presentation styles are validated, inherited per question and resolved by the server', async ({ request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const base = quizOf('Stijlcheck', { answerStyle: 'gameshow', revealStyle: 'drumroll' }, question('Eerst'));
    for (const bad of [{ answerStyle: 'blink' }, { revealStyle: 'explosion' }]) {
      const rejected = await request.post('/api/host/quizzes', { headers: csrf, data: { ...base, ...bad } });
      expect(rejected.status()).toBe(400);
    }
    const badQuestion = quizOf('Stijlcheck', {}, question('Fout', { answerStyle: '<b>x</b>' }));
    expect((await request.post('/api/host/quizzes', { headers: csrf, data: badQuestion })).status()).toBe(400);

    const quiz = quizOf('Stijlcheck', { answerStyle: 'gameshow', revealStyle: 'drumroll' },
      question('Erft de quizstandaard'),
      question('Eigen stijl', { answerStyle: 'wanted', revealStyle: 'race' }),
      question('Verrassing', { answerStyle: 'surprise', revealStyle: 'surprise' }),
      question('Terug naar standaard', { answerStyle: null, revealStyle: null }));
    const room = await openRoom(request, anonymous, quiz, ['Noor', 'Sam']);
    saved = room.saved;
    expect(saved.quiz).toMatchObject({ answerStyle: 'gameshow', revealStyle: 'drumroll' });
    await room.command('start');
    await room.command('open');
    expect(await room.state()).toMatchObject({ answerStyle: 'gameshow', revealStyle: 'drumroll' });
    await room.command('close');
    await room.command('reveal');
    await room.nextQuestion();
    expect(await room.state()).toMatchObject({ answerStyle: 'wanted', revealStyle: 'race' });
    await room.command('close');
    await room.command('reveal');
    await room.nextQuestion();
    const surprise = await room.state();
    expect(['gameshow', 'bubbles', 'wanted', 'arcade']).toContain(surprise.answerStyle);
    expect(['drumroll', 'race', 'podium', 'flip', 'slots']).toContain(surprise.revealStyle);
    expect(await room.state(room.tokens[0])).toMatchObject({ answerStyle: surprise.answerStyle, revealStyle: surprise.revealStyle });
    await room.command('close');
    await room.command('reveal');
    await room.nextQuestion();
    expect(await room.state()).toMatchObject({ answerStyle: 'gameshow', revealStyle: 'drumroll' });
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('quizzes without presentation styles keep the classic look and plain results', async ({ page, request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const room = await openRoom(request, anonymous, quizOf('Zonder stijl', {}, question('Pizza of sushi?')), ['Noor', 'Sam']);
    saved = room.saved;
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    const options = (await room.state()).answers;
    expect(await room.state()).toMatchObject({ answerStyle: 'classic', revealStyle: 'bars' });
    await expect(page.locator('.answer-static.answer-classic')).toBeVisible();
    await expect(page.locator('.answer-static:not(.answer-classic)')).toHaveCount(0);
    for (const token of room.tokens) await room.vote(token, options[0].id);
    await room.command('close');
    await room.command('reveal');
    await expect(page.getByText('Winnaar: Pizza')).toBeVisible();
    await expect(page.locator('.reveal-stage')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Animatie overslaan' })).toHaveCount(0);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('answer styles reach players and the TV, and reveal animations delay the written result until they finish or are skipped',
  async ({ page, browser, request, playwright, baseURL }) => {
    test.setTimeout(120_000);
    const anonymous = await playwright.request.newContext({ baseURL });
    const playerContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    let saved: SavedQuiz | undefined;
    try {
      await login(request);
      const quiz = quizOf('Showtime', { answerStyle: 'gameshow', revealStyle: 'drumroll' },
        question('Eerste keuze'), question('Tweede keuze', { answerStyle: 'wanted', revealStyle: 'podium' }));
      const room = await openRoom(request, anonymous, quiz, ['Noor']);
      saved = room.saved;
      const player = await playerContext.newPage();
      await player.goto(`/?room=${room.room.code}`);
      await player.getByLabel('Je naam').fill('Mila');
      await player.getByRole('button', { name: 'Meedoen', exact: true }).click();
      await expect(player.getByRole('heading', { name: 'Je zit aan tafel', exact: false })).toBeVisible();
      const playerToken = await player.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`)!, room.room.code);
      await page.goto(room.tv);
      await room.command('start');
      await room.command('open');

      await expect(player.locator('.answer-gameshow button.answer')).toHaveCount(2);
      await expect(player.locator('.answer-gameshow .answer-glyph').first()).toHaveText('A');
      await expect(page.locator('ul.answer-static.answer-gameshow li.answer')).toHaveCount(2);
      await expect(page.locator('.answer-static button')).toHaveCount(0);
      const first = await room.state();
      await player.getByRole('button', { name: /Pizza/ }).click();
      await room.vote(room.tokens[0], first.answers[0].id);
      expect(await room.state(playerToken)).toMatchObject({ myVote: first.answers[0].id });
      await room.command('close');
      await room.command('reveal');

      for (const view of [page, player]) {
        await expect(view.locator('.reveal-stage.reveal-drumroll')).toBeVisible();
        await expect(view.getByText('Winnaar: Pizza')).toHaveCount(0);
        await expect(view.getByRole('heading', { name: 'Scorebord' })).toBeHidden();
      }
      await expect(player.getByRole('button', { name: 'Animatie overslaan' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Animatie overslaan' })).toHaveCount(0);
      await expect(page.getByText('Winnaar: Pizza')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('heading', { name: 'Scorebord' })).toBeVisible();
      await expect(page.locator('.reveal-stage')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Animatie overslaan' })).toHaveCount(0);
      await expect(player.getByText('Winnaar: Pizza')).toBeVisible({ timeout: 10_000 });

      await room.nextQuestion();
      await expect(player.locator('.answer-wanted button.answer')).toHaveCount(2);
      await expect(player.locator('.answer-wanted .answer-tag').first()).toBeVisible();
      await expect(page.locator('ul.answer-static.answer-wanted li.answer')).toHaveCount(2);
      const second = await room.state();
      await player.getByRole('button', { name: /Sushi/ }).click();
      await room.vote(room.tokens[0], second.answers[1].id);
      await room.command('close');
      await room.command('reveal');
      await expect(page.locator('.reveal-stage.reveal-podium')).toBeVisible();
      await expect(page.getByText('Winnaar: Sushi')).toHaveCount(0);
      await player.getByRole('button', { name: 'Animatie overslaan' }).click();
      await expect(player.getByText('Winnaar: Sushi')).toBeVisible();
      await expect(player.locator('.reveal-stage')).toHaveCount(0);
      await expect(page.getByText('Winnaar: Sushi')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('heading', { name: 'Scorebord' })).toBeVisible();
    } finally {
      await playerContext.close();
      await anonymous.dispose();
      await remove(request, saved);
    }
  });

test('every reveal animation ends with the written result, and reduced motion skips them', async ({ page, request, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const styles = ['race', 'podium', 'flip', 'slots'] as const;
    const room = await openRoom(request, anonymous,
      quizOf('Alle onthullingen', { answerStyle: 'arcade' }, ...styles.map(style => question(`Vraag ${style}`, { revealStyle: style }))),
      ['Noor', 'Sam', 'Mila']);
    saved = room.saved;
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    for (const [index, style] of styles.entries()) {
      const options = (await room.state()).answers;
      await expect(page.locator('ul.answer-static.answer-arcade li.answer')).toHaveCount(2);
      await expect(page.locator('.answer-arcade .answer-glyph').first()).toHaveText('01');
      await room.vote(room.tokens[0], options[0].id);
      await room.vote(room.tokens[1], options[0].id);
      await room.vote(room.tokens[2], options[1].id);
      await room.command('close');
      await room.command('reveal');
      await expect(page.locator(`.reveal-stage.reveal-${style}`)).toBeVisible();
      await expect(page.getByText('Winnaar: Pizza')).toHaveCount(0);
      await expect(page.getByText('Winnaar: Pizza')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('list', { name: 'Stemverdeling' }).getByRole('listitem')).toHaveCount(2);
      if (index < styles.length - 1) await room.nextQuestion();
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByText('Winnaar: Pizza')).toBeVisible();
    await expect(page.locator('.reveal-stage')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Animatie overslaan' })).toHaveCount(0);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('a ranking question still shows its correct order with a configured reveal', async ({ page, request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const room = await openRoom(request, anonymous,
      quizOf('Volgorde', { revealStyle: 'flip' }, question('Een twee drie', { mode: 'ranking', answers: ['Een', 'Twee', 'Drie'] })),
      ['Noor', 'Sam']);
    saved = room.saved;
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    const options = (await room.state()).answers;
    for (const token of room.tokens) {
      expect((await anonymous.post(`/api/rooms/${room.room.code}/vote`, { headers: hostHeader(token), data: { order: options.map(answer => answer.id) } })).status())
        .toBe(204);
    }
    await room.command('close');
    await room.command('reveal');
    await expect(page.getByRole('heading', { name: 'Juiste volgorde' })).toBeVisible();
    await expect(page.locator('.reveal-stage')).toHaveCount(0);
    await expect(page.locator('ol.reveal-cascade li')).toHaveText(['Een', 'Twee', 'Drie']);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

async function pickStyles(page: Page, answer: string, reveal: string) {
  await page.getByLabel('Antwoordweergave').first().selectOption(answer);
  await page.getByLabel('Onthulanimatie').first().selectOption(reveal);
}

test('quizmasters pick, preview and save presentation styles per quiz and per question', async ({ page, request }) => {
  await login(request);
  const title = `Stijlstudio ${Date.now()}`;
  await page.goto('/?host=dashboard');
  await page.getByText('Ik ben de beheerder').click();
  await page.getByLabel('Beheerderssleutel').fill(key);
  await page.getByRole('button', { name: 'Aanmelden als beheerder' }).click();
  await page.getByRole('button', { name: 'Nieuwe quiz' }).click();
  await page.getByLabel('Quiztitel').fill(title);
  const pageBackground = await page.locator('body').evaluate(element => getComputedStyle(element).backgroundColor);
  await page.getByRole('button', { name: /^Late night/ }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', pageBackground);
  const presetPreview = page.getByRole('region', { name: 'Voorbeeld op telefoon en tv' });
  await expect(presetPreview.locator('.preset-device[data-device=phone][data-theme=neon] .answer-arcade')).toBeVisible();
  await expect(presetPreview.locator('.preset-device[data-device=tv][data-theme=neon] .answer-arcade')).toBeVisible();
  await page.getByRole('button', { name: 'Pas stijl toe op deze quiz' }).click();
  await expect(page.getByLabel(/^Thema/)).toHaveValue('neon');
  await expect(page.getByLabel('Antwoordweergave').first()).toHaveValue('arcade');
  await expect(page.getByLabel('Onthulanimatie').first()).toHaveValue('slots');
  await pickStyles(page, 'gameshow', 'podium');
  await page.locator('.style-live-slot').first().scrollIntoViewIfNeeded();
  const live = page.locator('.style-live').first();
  const liveTv = live.frameLocator('iframe[title^="Voorbeeld van het tv"]');
  await live.getByRole('button', { name: 'Toon vraag' }).click();
  await expect(liveTv.locator('ul.answer-static.answer-gameshow li.answer')).toHaveCount(4);
  await live.getByRole('button', { name: 'Speel onthulling af' }).click();
  await expect(liveTv.locator('.reveal-stage.reveal-podium')).toBeVisible();
  await page.getByLabel('Vraag 1', { exact: true }).fill('Wat eten we?');
  await page.locator('details.q-advanced > summary').first().click();
  await page.getByRole('checkbox', { name: 'Geen persoonlijke uitlichting bij deze vraag', exact: true }).check();
  await page.getByText('Weergave en onthulling van deze vraag').click();
  await page.getByLabel('Antwoordweergave').nth(1).selectOption('bubbles');
  await page.getByLabel('Onthulanimatie').nth(1).selectOption('surprise');
  await page.getByLabel('Vraagtype').first().selectOption('minigame');
  await expect(page.getByText('Weergave en onthulling van deze vraag')).toHaveCount(0);
  await page.getByLabel('Vraagtype').first().selectOption('majority');
  await page.getByText('Weergave en onthulling van deze vraag').click();
  await expect(page.getByLabel('Antwoordweergave').nth(1)).toHaveValue('');
  await page.getByLabel('Antwoordweergave').nth(1).selectOption('wanted');
  await page.getByRole('button', { name: /^Huisfeest/ }).click();
  await expect(presetPreview.locator('.preset-device[data-device=phone][data-theme=party] .answer-bubbles')).toBeVisible();
  await expect(presetPreview.locator('.preset-device[data-device=tv][data-theme=party] .answer-bubbles')).toBeVisible();
  await page.getByRole('button', { name: 'Pas stijl toe op deze quiz' }).click();
  await expect(page.getByLabel(/^Thema/)).toHaveValue('party');
  await expect(page.getByLabel('Antwoordweergave').first()).toHaveValue('bubbles');
  await expect(page.getByLabel('Onthulanimatie').first()).toHaveValue('drumroll');
  await expect(page.getByLabel('Antwoordweergave').nth(1)).toHaveValue('wanted');
  await pickStyles(page, 'gameshow', 'podium');
  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  const quizzes: SavedQuiz[] = await (await page.request.get('/api/host/quizzes')).json();
  const stored = quizzes.find(item => item.quiz.title === title);
  try {
    expect(stored?.quiz).toMatchObject({ theme: 'party', answerStyle: 'gameshow', revealStyle: 'podium' });
    expect(stored?.quiz.rounds[0].questions[0]).toMatchObject({ answerStyle: 'wanted' });
    expect(stored?.quiz.rounds[0].questions[0].anonymousResults).toBe(true);
    expect(stored?.quiz.rounds[0].questions[0].revealStyle ?? null).toBeNull();
  } finally {
    if (stored) await remove(request, stored);
  }
});
