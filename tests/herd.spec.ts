import { expect, test, type Browser, type PlaywrightWorkerArgs } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Game, Quiz, QuizQuestion, RoomAccess, SavedQuiz } from '../client/src/api';
import type { Language } from '../client/src/language';
import { answerConfirm } from './support/confirm';

type Playwright = PlaywrightWorkerArgs['playwright'];

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const unique = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

const herd = (text: string, extra: Partial<QuizQuestion> = {}): QuizQuestion =>
  ({ text, seconds: 120, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [], mode: 'herd', ...extra });
const poll = (text: string): QuizQuestion =>
  ({ text, seconds: 120, doublePoints: false, unanimityBonus: false, answers: ['Strand', 'Bos'], excludedNames: [], mode: 'poll' });
const groups = (game: Game) => (game.result?.distribution ?? []).map(({ name, votes, winner }) => ({ name, votes, winner }));
const scores = (game: Game) => Object.fromEntries((game.result?.leaderboard ?? []).map(entry => [entry.name, entry.score]));
const namedAnswers = (game: Game) => [...(game.result?.individualVotes ?? [])].sort((a, b) => a.player.localeCompare(b.player));

async function phone(browser: Browser, baseURL: string, code: string, token: string, language: Language = 'nl') {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.addInitScript(({ code, token, language }) => {
    localStorage.setItem(`friendsquiz:player:${code}`, token);
    localStorage.setItem('friendsquiz:language', language);
  }, { code, token, language });
  const page = await context.newPage();
  await page.goto(`/?room=${code}`);
  return { page, context };
}

async function setup(playwright: Playwright, baseURL: string, names: string[], questions: QuizQuestion[],
  { anonymous = false, language = 'nl', jokers = false }: { anonymous?: boolean; language?: Language; jokers?: boolean } = {}) {
  const editor = await playwright.request.newContext({ baseURL });
  expect((await editor.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  const quiz: Quiz = { title: unique('Zelfde antwoord'), theme: 'party', draft: false, anonymous, hostVotes: false, doubleFinale: false,
    jokers, revealStyle: 'bars', language, rounds: [{ name: 'Herd', description: '', multiplier: 1, questions }] };
  const created = await editor.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(created.status()).toBe(200);
  const saved: SavedQuiz = await created.json();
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
  const send = (token: string, path: string, data: unknown) =>
    (token === room.hostToken ? editor : players).post(`${url}/${path}`, { headers: roomHeader(token), data });
  const command = async (action: string) => expect((await send(room.hostToken, 'control', { action })).status()).toBe(204);
  const vote = async (token: string, text: string, extra: object = {}) => (await send(token, 'vote', { text, ...extra })).status();
  // One entry per player, in join order; null leaves that player without an answer.
  const typeAll = async (answers: (string | null)[]) => {
    for (const [index, text] of answers.entries())
      if (text !== null) expect(await vote(tokens[index], text)).toBe(204);
  };
  const begin = async (first = false) => {
    await command(first ? 'start' : 'next');
    await command('open');
  };
  const reveal = async () => {
    await command('close');
    await command('reveal');
    return state(room.hostToken);
  };
  return { room, tokens, state, send, command, vote, typeAll, begin, reveal, dispose: async () => {
    await editor.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    await editor.dispose();
    await players.dispose();
  } };
}

test('the biggest group of identical typed answers scores, ties share the win and answers stay private until the reveal', async ({ playwright, baseURL }) => {
  test.setTimeout(120_000);
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato', 'Dana', 'Eva'], [
    herd('Noem een kleur van de regenboog'), herd('Noem een fruitsoort'), herd('Noem een getal van 1 tot 100'),
    herd('Noem een zomeractiviteit'), herd('Noem een hoofdstad', { unanimityBonus: true }), poll('Strand of bos?'),
  ]);
  const { room, tokens: [anna, bram, cato, dana, eva] } = game;
  const host = room.hostToken;
  try {
    await game.command('start');
    expect(await game.vote(anna, 'Kersenrood')).toBe(409);
    await game.command('open');
    expect(await game.state(host)).toMatchObject({ phase: 'QuestionActive', questionMode: 'herd', answers: [], voteCount: 0, eligibleCount: 5 });
    expect(await game.vote(host, 'Kersenrood')).toBe(403);
    expect(await game.vote(room.screenToken, 'Kersenrood')).toBe(403);

    expect(await game.vote(anna, 'Kersenrood')).toBe(204);
    expect(await game.vote(bram, ' kersenrood! ')).toBe(204);
    expect(await game.vote(cato, 'KERSENROOD')).toBe(204);
    expect(await game.vote(dana, 'Marineblauw')).toBe(204);
    // Sending again while voting is open replaces the answer; it does not add a second one.
    expect(await game.vote(anna, 'Kersenrood')).toBe(204);
    for (const attempt of [{ text: '' }, { text: 'x'.repeat(51) }, { text: 'Bad\u0007' }, {}, { text: 'Mosgroen', answerId: randomUUID() }])
      expect((await game.send(eva, 'vote', attempt)).status()).toBe(400);
    expect((await game.state(eva)).myAnswer ?? null).toBeNull();
    expect(await game.vote(eva, 'Mosgroen')).toBe(204);

    const secrets = ['kersenrood', 'marineblauw', 'mosgroen'];
    const exposed = async (token: string) => {
      const json = JSON.stringify(await game.state(token)).toLowerCase();
      return secrets.filter(secret => json.includes(secret));
    };
    expect(await exposed(host)).toEqual([]);
    expect(await exposed(room.screenToken)).toEqual([]);
    expect(await exposed(anna)).toEqual(['kersenrood']);
    expect(await exposed(bram)).toEqual(['kersenrood']);
    expect(await exposed(dana)).toEqual(['marineblauw']);
    expect(await exposed(eva)).toEqual(['mosgroen']);
    expect(await game.state(host)).toMatchObject({ voteCount: 5, answers: [] });
    expect(await game.state(anna)).toMatchObject({ myAnswer: 'Kersenrood', answers: [] });
    expect((await game.state(bram)).myAnswer).toBe('kersenrood!');
    expect((await game.state(anna)).myVote ?? null).toBeNull();

    const first = await game.reveal();
    expect(first.phase).toBe('ResultsRevealed');
    expect(groups(first)).toEqual([
      { name: 'Kersenrood', votes: 3, winner: true }, { name: 'Marineblauw', votes: 1, winner: false }, { name: 'Mosgroen', votes: 1, winner: false },
    ]);
    expect(scores(first)).toEqual({ Anna: 1, Bram: 1, Cato: 1, Dana: 0, Eva: 0 });
    expect(first).toMatchObject({ voteCount: 5, result: { unanimous: false } });
    expect(namedAnswers(first)).toEqual([
      { player: 'Anna', answer: 'Kersenrood' }, { player: 'Bram', answer: 'Kersenrood' }, { player: 'Cato', answer: 'Kersenrood' },
      { player: 'Dana', answer: 'Marineblauw' }, { player: 'Eva', answer: 'Mosgroen' },
    ]);
    expect(first.answerHistory![0]).toMatchObject({ number: 1, mode: 'herd', total: 5, winners: ['Kersenrood'] });
    const annaRevealed = await game.state(anna);
    expect(annaRevealed).toMatchObject({ myPoints: 1, myAnswer: 'Kersenrood' });
    expect(namedAnswers(annaRevealed)).toEqual(namedAnswers(first));
    expect(annaRevealed.answerHistory ?? null).toBeNull();
    expect((await game.state(dana)).myPoints).toBe(0);

    await game.begin();
    expect(await game.state(host)).toMatchObject({ phase: 'QuestionActive', voteCount: 0 });
    expect((await game.state(anna)).myAnswer ?? null).toBeNull();
    await game.typeAll(['Appel', 'appel', 'Peer', 'de peer', 'Kiwi']);
    const tie = await game.reveal();
    expect(groups(tie)).toEqual([
      { name: 'Appel', votes: 2, winner: true }, { name: 'Peer', votes: 2, winner: true }, { name: 'Kiwi', votes: 1, winner: false },
    ]);
    expect(scores(tie)).toEqual({ Anna: 2, Bram: 2, Cato: 2, Dana: 1, Eva: 0 });
    expect(tie.answerHistory![1].winners).toEqual(['Appel', 'Peer']);

    await game.begin();
    await game.typeAll(['7', '13', '42', '66', '99']);
    const spread = await game.reveal();
    expect(spread.result!.distribution).toHaveLength(5);
    expect(spread.result!.distribution.some(entry => entry.winner)).toBe(false);
    expect(scores(spread)).toEqual({ Anna: 2, Bram: 2, Cato: 2, Dana: 1, Eva: 0 });

    await game.begin();
    expect(await game.vote(anna, 'Zwemmen')).toBe(204);
    await game.command('close');
    expect(await game.vote(bram, 'Zwemmen')).toBe(409);
    await game.command('reveal');
    const single = await game.state(host);
    expect(single.voteCount).toBe(1);
    expect(groups(single)).toEqual([{ name: 'Zwemmen', votes: 1, winner: false }]);
    expect(scores(single)).toEqual({ Anna: 2, Bram: 2, Cato: 2, Dana: 1, Eva: 0 });
    expect(single.result!.lonePick ?? null).toBeNull();

    await game.begin();
    await game.typeAll(['Amsterdam', 'amsterdam', 'Amsterdam!', ' AMSTERDAM ', 'de amsterdam']);
    const unanimous = await game.reveal();
    expect(unanimous.result!.unanimous).toBe(true);
    expect(groups(unanimous)).toEqual([{ name: 'Amsterdam', votes: 5, winner: true }]);
    expect(scores(unanimous)).toEqual({ Anna: 4, Bram: 4, Cato: 4, Dana: 3, Eva: 2 });

    await game.begin();
    expect(await game.vote(anna, 'Strand')).toBe(400);
    const open = await game.state(host);
    expect(open.questionMode).toBe('poll');
    expect(open.answers).toHaveLength(2);
    expect((await game.send(anna, 'vote', { answerId: open.answers[0].id })).status()).toBe(204);
    expect((await game.state(anna)).myAnswer ?? null).toBeNull();
  } finally {
    await game.dispose();
  }
});

test('double points and a joker multiply what the biggest group earns', async ({ playwright, baseURL }) => {
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato'],
    [herd('Noem een dier', { doublePoints: true }), herd('Noem een stad')], { jokers: true });
  const [anna, bram, cato] = game.tokens;
  try {
    await game.begin(true);
    expect((await game.state(anna)).canUseJoker).toBe(true);
    expect(await game.vote(anna, 'Hond', { joker: true })).toBe(204);
    expect(await game.vote(bram, 'hond')).toBe(204);
    expect(await game.vote(cato, 'Kat')).toBe(204);
    expect(scores(await game.reveal())).toEqual({ Anna: 4, Bram: 2, Cato: 0 });

    await game.begin();
    expect((await game.state(anna)).canUseJoker).toBe(false);
    expect(await game.vote(anna, 'Parijs', { joker: true })).toBe(409);
    expect((await game.state(anna)).myAnswer ?? null).toBeNull();
    expect(await game.vote(anna, 'Parijs')).toBe(204);
  } finally {
    await game.dispose();
  }
});

test('an anonymous quiz forgets who typed what once the answers are revealed', async ({ playwright, baseURL }) => {
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato'], [herd('Noem een fruitsoort')], { anonymous: true });
  const [anna, bram, cato] = game.tokens;
  try {
    await game.begin(true);
    await game.typeAll(['Appel', 'appel', 'Peer']);
    expect((await game.state(anna)).myAnswer).toBe('Appel');
    const revealed = await game.reveal();
    expect(groups(revealed)).toEqual([{ name: 'Appel', votes: 2, winner: true }, { name: 'Peer', votes: 1, winner: false }]);
    expect(scores(revealed)).toEqual({ Anna: 1, Bram: 1, Cato: 0 });
    expect(revealed.answerHistory![0].individualVotes ?? null).toBeNull();
    for (const token of [anna, bram, cato, game.room.screenToken, game.room.hostToken]) {
      const view = await game.state(token);
      expect(view.myAnswer ?? null).toBeNull();
      expect(view.result!.individualVotes ?? null).toBeNull();
    }
    expect((await game.state(anna)).myPoints).toBe(1);
    expect((await game.state(cato)).myPoints).toBe(0);
  } finally {
    await game.dispose();
  }
});

test('the quiz library only accepts same-answer questions without prepared answers', async ({ playwright, baseURL }) => {
  const editor = await playwright.request.newContext({ baseURL });
  const title = unique('Zelfde antwoord-validatie');
  const quiz = (question: QuizQuestion, draft = false): Quiz => ({ title, theme: 'party', draft, anonymous: false, hostVotes: false,
    doubleFinale: false, rounds: [{ name: 'Herd', description: '', multiplier: 1, questions: [question] }] });
  const save = (question: QuizQuestion, draft = false) => editor.post('/api/host/quizzes', { headers: csrf, data: quiz(question, draft) });
  try {
    expect((await editor.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    for (const draft of [false, true]) {
      const rejected = await save(herd('Noem een kleur', { answers: ['Rood', 'Blauw'] }), draft);
      expect(rejected.status()).toBe(400);
      expect(await rejected.text()).toContain('voeg geen antwoorden toe');
    }
    expect((await save(herd('Noem een kleur', { excludedNames: ['Anna'] }))).status()).toBe(400);
    const accepted = await save(herd('Noem een kleur', { unanimityBonus: true, doublePoints: true, answerStyle: 'wanted' }));
    expect(accepted.status()).toBe(200);
    const question = ((await accepted.json()) as SavedQuiz).quiz.rounds[0].questions[0];
    expect(question).toMatchObject({ mode: 'herd', answers: [], excludedNames: [], unanimityBonus: true, doublePoints: true });
    expect(question.answerStyle ?? null).toBeNull();
  } finally {
    for (const saved of (await (await editor.get('/api/host/quizzes')).json() as SavedQuiz[]).filter(item => item.quiz.title === title))
      await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    await editor.dispose();
  }
});

test('players type their own answer on their phone and the biggest group is shown to everyone', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato', 'Dana'], [herd('Noem een kleur van de regenboog')]);
  const [anna, bram, cato, dana] = game.tokens;
  const code = game.room.code;
  const annaPhone = await phone(browser, baseURL!, code, anna);
  const catoPhone = await phone(browser, baseURL!, code, cato);
  const hostContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const host = await hostContext.newPage();
  const tv = await tvContext.newPage();
  const scoreboard = await tvContext.newPage();
  try {
    expect((await host.request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    await hostContext.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code, token: game.room.hostToken });
    await host.goto(`/?host=${code}`);
    await tv.goto(`/?screen=${code}#${game.room.screenToken}`);
    await game.begin(true);

    const annaForm = annaPhone.page.getByLabel('Jouw antwoord', { exact: true });
    await expect(annaForm).toBeVisible();
    await expect(annaPhone.page.locator('.scoring-chips')).toContainText('Meest gegeven antwoord scoort');
    await expect(tv.getByText('Typ op je telefoon een kort antwoord.')).toBeVisible();
    await annaForm.fill('Kersenrood');
    await annaPhone.page.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
    await expect(annaPhone.page.getByText('Je antwoord: Kersenrood ✓')).toBeVisible();
    await expect(annaForm).toHaveCount(0);
    // While answers are open a player can rewrite theirs; the count does not grow.
    for (const [before, after] of [['Kersenrood', 'Scharlaken'], ['Scharlaken', 'Kersenrood']]) {
      await annaPhone.page.getByRole('button', { name: 'Wijzig antwoord' }).click();
      await expect(annaForm).toHaveValue(before);
      await annaForm.fill(after);
      await annaPhone.page.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
      await expect(annaPhone.page.getByText(`Je antwoord: ${after} ✓`)).toBeVisible();
      await expect(annaForm).toHaveCount(0);
    }
    await catoPhone.page.getByLabel('Jouw antwoord', { exact: true }).fill('Marineblauw');
    await catoPhone.page.getByRole('button', { name: 'Antwoord insturen', exact: true }).click();
    await expect(catoPhone.page.getByText('Je antwoord: Marineblauw ✓')).toBeVisible();
    expect(await game.vote(bram, 'kersenrood')).toBe(204);
    expect(await game.vote(dana, 'Kersenrood.')).toBe(204);

    await expect(host.getByText('4 van 4 antwoorden binnen')).toBeVisible();
    await expect(tv.getByText('4 van 4 antwoorden binnen')).toBeVisible();
    for (const secret of ['Kersenrood', 'Marineblauw']) {
      await expect(tv.locator('body')).not.toContainText(secret, { ignoreCase: true });
      await expect(host.locator('body')).not.toContainText(secret, { ignoreCase: true });
    }

    await host.getByRole('button', { name: 'Antwoorden sluiten' }).click();
    await host.getByRole('button', { name: 'Onthul de uitslag' }).click();
    await expect(tv.getByRole('heading', { name: 'De uitslag' })).toBeVisible();
    const chart = tv.getByRole('list', { name: 'Antwoordverdeling' }).getByRole('listitem');
    await expect(chart).toHaveCount(2);
    await expect(chart.first()).toContainText('Kersenrood');
    await expect(chart.first().locator('strong')).toHaveText('3');
    await expect(chart.nth(1)).toContainText('Marineblauw');
    await expect(chart.nth(1).locator('strong')).toHaveText('1');
    await expect(tv.locator('.winner-line')).toContainText('Meest gegeven antwoord: Kersenrood');

    await expect(annaPhone.page.locator('.versus')).toContainText('Met de groep');
    await expect(annaPhone.page.locator('.versus')).toContainText('Jouw antwoord scoorde.');
    await expect(catoPhone.page.locator('.versus')).toContainText('Geen match');
    await expect(catoPhone.page.locator('.versus')).toContainText('Dit keer geen punten.');
    await annaPhone.page.getByText('Individuele stemmen', { exact: true }).click();
    await expect(annaPhone.page.getByText('Cato → Marineblauw')).toBeVisible();
    expect(await annaPhone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await scoreboard.goto(`/?scoreboard=${code}#${game.room.screenToken}`);
    await expect(scoreboard.getByText('Meest gegeven antwoord: Kersenrood')).toBeVisible();

    await host.getByText('Eerdere uitslagen', { exact: true }).click();
    const question = host.locator('.history-q').first();
    await question.locator('summary').click();
    await expect(question).toContainText('Meest gegeven antwoord');
    await expect(question.getByRole('list', { name: 'Individuele antwoorden' })).toContainText('Anna → Kersenrood');
    await expect(tv.locator('.shared-chart')).toHaveCount(0);
    await question.getByRole('button', { name: 'Bespreek op tv' }).click();
    await expect(tv.locator('.shared-chart')).toContainText('Kersenrood');
    await expect(tv.locator('.shared-chart')).toContainText('Marineblauw');
    await expect(tv.locator('.shared-chart li')).toHaveCount(2);
  } finally {
    await annaPhone.context.close(); await catoPhone.context.close(); await hostContext.close(); await tvContext.close();
    await game.dispose();
  }
});

const localized = [
  { language: 'en', question: 'Name a colour of the rainbow', label: 'Your answer', submit: 'Submit answer', chip: 'Most common answer scores',
    mine: 'Your answer: Red ✓', progress: '3 of 3 answers received', win: 'With the group', winDetail: 'Your answer scored.',
    miss: 'No match', missDetail: 'No points this time.', typed: ['Red', 'the red', 'Blue'], group: 'Red' },
  { language: 'es', question: 'Nombra un color del arcoíris', label: 'Tu respuesta', submit: 'Enviar respuesta', chip: 'Puntúa la respuesta más común',
    mine: 'Tu respuesta: Rojo ✓', progress: '3 de 3 respuestas recibidas', win: 'Con el grupo', winDetail: 'Tu respuesta puntuó.',
    miss: 'Sin coincidencia', missDetail: 'Sin puntos esta vez.', typed: ['Rojo', 'el rojo', 'Azul'], group: 'Rojo' },
] as const;

for (const item of localized) {
  test(`the same-answer question reads naturally in ${item.language === 'en' ? 'English' : 'Spanish'}`, async ({ browser, playwright, baseURL }) => {
    test.setTimeout(120_000);
    const game = await setup(playwright, baseURL!, ['Anna', 'Bram', 'Cato'], [herd(item.question)], { language: item.language });
    const [anna, bram, cato] = game.tokens;
    const annaPhone = await phone(browser, baseURL!, game.room.code, anna, item.language);
    const catoPhone = await phone(browser, baseURL!, game.room.code, cato, item.language);
    try {
      await game.begin(true);
      const form = annaPhone.page.getByLabel(item.label, { exact: true });
      await expect(form).toBeVisible();
      await expect(annaPhone.page.locator('.scoring-chips')).toContainText(item.chip);
      await form.fill(item.typed[0]);
      await annaPhone.page.getByRole('button', { name: item.submit, exact: true }).click();
      await expect(annaPhone.page.getByText(item.mine)).toBeVisible();
      expect(await game.vote(bram, item.typed[1])).toBe(204);
      await catoPhone.page.getByLabel(item.label, { exact: true }).fill(item.typed[2]);
      await catoPhone.page.getByRole('button', { name: item.submit, exact: true }).click();
      await expect(annaPhone.page.getByText(item.progress)).toBeVisible();

      await game.reveal();
      await expect(annaPhone.page.locator('.versus')).toContainText(item.win);
      await expect(annaPhone.page.locator('.versus')).toContainText(item.winDetail);
      await expect(catoPhone.page.locator('.versus')).toContainText(item.miss);
      await expect(catoPhone.page.locator('.versus')).toContainText(item.missDetail);
      await expect(annaPhone.page.locator('ul.chart li')).toHaveCount(2);
      await expect(annaPhone.page.locator('ul.chart li').first()).toContainText(item.group);
      await expect(annaPhone.page.locator('body')).not.toContainText(/Meest gegeven antwoord|Jouw antwoord|Antwoord insturen|antwoorden binnen|Geen match|Met de groep/);
    } finally {
      await annaPhone.context.close(); await catoPhone.context.close();
      await game.dispose();
    }
  });
}

test('the editor offers the same-answer type and drops the answers it cannot use', async ({ page }) => {
  const title = unique('Zelfde antwoord-editor');
  expect((await page.request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  try {
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
    await page.getByLabel('Quiztitel', { exact: true }).fill(title);
    await page.getByLabel('Rondenaam', { exact: true }).fill('Kleuren');
    await page.getByLabel('Vraag 1', { exact: true }).fill('Noem een kleur van de regenboog');
    const type = page.getByLabel('Vraagtype').first();
    await type.selectOption('poll');
    await page.getByLabel('Eigen antwoorden (één per regel)').fill('Rood\nBlauw');
    await type.selectOption('herd');
    await answerConfirm(page, true);
    await expect(page.getByLabel('Eigen antwoorden (één per regel)')).toHaveCount(0);
    await expect(page.getByText('Antwoorden aanpassen')).toHaveCount(0);
    await expect(page.getByText(/^Spelers typen zelf een kort antwoord\./)).toBeVisible();
    await expect(type.locator('option[value="herd"]')).toHaveText('Zelfde antwoord (spelers typen zelf)');
    await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
    await expect(page.getByText('Quiz gepubliceerd.')).toBeVisible();
    const saved = (await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[]).find(item => item.quiz.title === title);
    expect(saved?.quiz.draft).toBe(false);
    expect(saved?.quiz.rounds[0].questions[0]).toMatchObject({ mode: 'herd', answers: [], excludedNames: [] });
  } finally {
    for (const saved of (await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[]).filter(item => item.quiz.title === title))
      await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});
