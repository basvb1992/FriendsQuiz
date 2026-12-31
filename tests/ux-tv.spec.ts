import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page, type WebSocketRoute } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const hostHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const viewports = [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }];

const question = (text: string, extra: Record<string, unknown> = {}) =>
  ({ text, seconds: 60, doublePoints: false, unanimityBonus: false, answers: ['Pizza', 'Sushi'], excludedNames: [], ...extra });
const quizOf = (title: string, extra: Partial<Quiz>, ...questions: ReturnType<typeof question>[]) => ({
  title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, ...extra,
  rounds: questions.map((item, index) => ({ name: `Ronde ${index + 1}`, description: '', multiplier: 1, questions: [item] })),
}) as Quiz;

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
}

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
  const state = async (): Promise<Game> => (await anonymous.get(url, { headers: hostHeader(room.screenToken) })).json();
  const command = async (action: string) =>
    expect((await request.post(`${url}/control`, { headers: hostHeader(room.hostToken), data: { action } })).status()).toBe(204);
  const vote = async (token: string, answerId: string) =>
    expect((await anonymous.post(`${url}/vote`, { headers: hostHeader(token), data: { answerId } })).status()).toBe(204);
  return { saved, room, tokens, state, command, vote, url, tv: `/?screen=${room.code}#${room.screenToken}` };
}

async function remove(request: APIRequestContext, saved?: SavedQuiz) {
  if (saved) expect((await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
}

const longAnswers = ['Het Rijksmuseum in Amsterdam', 'Museum Boijmans in Rotterdam', 'Het Mauritshuis in Den Haag',
  'Het Stedelijk Museum Amsterdam', 'Het Van Gogh Museum in Amsterdam', 'Het Kröller-Müller Museum in Otterlo'];

async function within(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  const size = page.viewportSize()!;
  expect(box, selector).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
  expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
}

for (const viewport of viewports) {
  test(`long answers with race and podium reveals keep the correct answer on screen at ${viewport.width}x${viewport.height}`,
    async ({ page, request, playwright, baseURL }) => {
      test.setTimeout(120_000);
      const anonymous = await playwright.request.newContext({ baseURL });
      let saved: SavedQuiz | undefined;
      try {
        await login(request);
        const trivia = (text: string, revealStyle: string) => question(text, { mode: 'trivia', answers: longAnswers, correctAnswer: longAnswers[1], revealStyle });
        const room = await openRoom(request, anonymous, quizOf('Lange antwoorden', {}, trivia('Welk museum?', 'race'), trivia('Welk ander museum?', 'podium')), ['Noor', 'Sam']);
        saved = room.saved;
        await page.setViewportSize(viewport);
        await page.goto(room.tv);
        await room.command('start');
        for (const style of ['race', 'podium']) {
          if (style === 'podium') { await room.command('leaderboard'); await room.command('next'); }
          await room.command('open');
          const options = (await room.state()).answers;
          await room.vote(room.tokens[0], options.find(answer => answer.name === longAnswers[1])!.id);
          await room.vote(room.tokens[1], options[0].id);
          await room.command('close');
          await room.command('reveal');
          await expect(page.locator('.winner-line')).toHaveText(`Juist antwoord: ${longAnswers[1]}`);
          await expect(page.locator('.reveal-stage')).toHaveCount(0);
          await within(page, '.winner-line');
          await within(page, '.results .leaderboard li');
        }
      } finally {
        await anonymous.dispose();
        await remove(request, saved);
      }
    });
}

test('OK on the TV remote skips the reveal animation', async ({ page, request, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const room = await openRoom(request, anonymous,
      quizOf('Overslaan', {}, question('Pizza of sushi?', { mode: 'trivia', correctAnswer: 'Pizza', revealStyle: 'drumroll' })), ['Noor', 'Sam']);
    saved = room.saved;
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    await room.vote(room.tokens[0], (await room.state()).answers[0].id);
    await room.command('close');
    await room.command('reveal');
    await expect(page.locator('.results[data-playing]')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('.winner-line')).toBeVisible();
    await expect(page.locator('.reveal-stage')).toHaveCount(0);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('pausing or closing the vote floats the banner above the stage without moving the answers', async ({ page, request, playwright, baseURL }) => {
  test.setTimeout(90_000);
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const room = await openRoom(request, anonymous,
      quizOf('Pauze', {}, question('Welk museum?', { mode: 'trivia', answers: longAnswers.slice(0, 4), correctAnswer: longAnswers[0] })), ['Noor', 'Sam']);
    saved = room.saved;
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    const answers = page.locator('ul.answer-static');
    await expect(answers).toBeVisible();
    const before = await answers.boundingBox();
    await room.command('pause');
    const banner = page.getByText('De vraag is gepauzeerd.');
    await expect(banner).toBeVisible();
    expect(await banner.evaluate(node => getComputedStyle(node).position)).toBe('fixed');
    expect(await answers.boundingBox()).toEqual(before);
    await room.command('resume');
    await room.command('close');
    const closed = page.getByText('Stemmen gesloten. Wacht op de uitslag.');
    await expect(closed).toBeVisible();
    expect(await closed.evaluate(node => getComputedStyle(node).position)).toBe('fixed');
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('the TV shows a corner badge in TV wording when the socket drops or the API fails, without moving the screen', async ({ page, request, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  try {
    await login(request);
    const room = await openRoom(request, anonymous, quizOf('Verbinding', {}, question('Pizza of sushi?')), ['Noor', 'Sam']);
    saved = room.saved;
    const sockets: WebSocketRoute[] = [];
    let drop = false;
    await page.routeWebSocket(/\/live/, socket => {
      if (drop) { void socket.close(); return; }
      socket.connectToServer();
      sockets.push(socket);
    });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    const answers = page.locator('ul.answer-static');
    await expect(answers).toBeVisible();
    const badge = page.locator('.tv-link');
    await expect(badge).toHaveCount(0);
    const before = await answers.boundingBox();

    drop = true;
    for (const socket of sockets) void socket.close();
    await expect(badge).toBeVisible({ timeout: 15_000 });
    await expect(badge).toHaveText('Verbinding wordt hersteld…');
    expect(await badge.evaluate(node => getComputedStyle(node).position)).toBe('fixed');
    expect(await answers.boundingBox()).toEqual(before);
    drop = false;

    await page.unroute(/\/live/).catch(() => undefined);
    let failing = true;
    await page.route(`**/api/rooms/${room.room.code}`, route => failing ? route.abort() : route.continue());
    await room.command('pause');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(/zodra je weer online/)).toHaveCount(0);
    await expect(badge).toBeVisible();
    expect(await answers.boundingBox()).toEqual(before);
    failing = false;
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('the TV scoreboard shows avatars and full names, answer cards carry no random faces, and the ranking order keeps its numbers',
  async ({ page, request, playwright, baseURL }) => {
    test.setTimeout(90_000);
    const anonymous = await playwright.request.newContext({ baseURL });
    let saved: SavedQuiz | undefined;
    try {
      await login(request);
      const room = await openRoom(request, anonymous, quizOf('Scorebord', { anonymous: false },
        question('Welk museum?', { mode: 'trivia', answers: ['Rijksmuseum', 'Mauritshuis'], correctAnswer: 'Rijksmuseum' }),
        question('Een twee drie', { mode: 'ranking', answers: ['Een', 'Twee', 'Drie'] })), ['Alexandra van Hoogenhuiz', 'Sam']);
      saved = room.saved;
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto(room.tv);
      await room.command('start');
      await room.command('open');
      await expect(page.locator('ul.answer-static li.answer')).toHaveCount(2);
      await expect(page.locator('ul.answer-static .avatar')).toHaveCount(0);
      const options = (await room.state()).answers;
      await room.vote(room.tokens[0], options[0].id);
      await room.vote(room.tokens[1], options[1].id);
      await room.command('close');
      await room.command('reveal');
      const rows = page.locator('.results .leaderboard li');
      await expect(rows).toHaveCount(2);
      await expect(rows.locator('.avatar')).toHaveCount(2);
      const name = rows.first().locator('.who-text');
      await expect(name).toContainText('Alexandra van Hoogenhuiz');
      expect(await name.evaluate(node => node.scrollWidth <= node.clientWidth + 1 || node.scrollHeight <= node.clientHeight + 1)).toBe(true);

      await room.command('leaderboard');
      await room.command('next');
      await room.command('open');
      const order = (await room.state()).answers;
      for (const token of room.tokens) {
        expect((await anonymous.post(`${room.url}/vote`, { headers: hostHeader(token), data: { order: order.map(answer => answer.id) } })).status()).toBe(204);
      }
      await room.command('close');
      await room.command('reveal');
      const list = page.locator('ol.reveal-cascade, ol.list-decimal').first();
      await expect(list).toBeVisible();
      expect(await list.evaluate(node => getComputedStyle(node).listStylePosition)).toBe('inside');
    } finally {
      await anonymous.dispose();
      await remove(request, saved);
    }
  });

test('the TV panel QR is at least 260px, the contrast frame keeps its content inside, and the Cast lobby drops the keyboard hints',
  async ({ page, request, playwright, baseURL }) => {
    test.setTimeout(90_000);
    const anonymous = await playwright.request.newContext({ baseURL });
    let saved: SavedQuiz | undefined;
    try {
      await login(request);
      const room = await openRoom(request, anonymous, quizOf('Paneel', { theme: 'contrast' }, question('Pizza of sushi?')), ['Noor', 'Sam']);
      saved = room.saved;
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto(room.tv);
      await expect(page.locator('.tv-hint')).toBeVisible();
      await page.addStyleTag({ path: 'client/src/cast-receiver.css' });
      await page.evaluate(() => document.getElementById('root')!.classList.add('cast-live'));
      await expect(page.locator('.tv-hint')).toBeHidden();
      await expect(page.locator('.tv-effects')).toBeHidden();
      await expect(page.locator('.tv-music')).toBeHidden();

      await room.command('start');
      await room.command('open');
      await expect(page.locator('ul.answer-static')).toBeVisible();
      expect(await page.locator('.tv-stage .panel').first().evaluate(node => parseFloat(getComputedStyle(node).paddingLeft))).toBeGreaterThan(10);
      expect(await page.locator('.tv-stage .panel').first().evaluate(node => parseFloat(getComputedStyle(node).borderLeftWidth))).toBeGreaterThan(0);

      await room.command('showTvPanel');
      await expect(page.locator('.tv-qr svg')).toBeVisible();
      const qr = await page.locator('.tv-qr svg').boundingBox();
      expect(qr!.width).toBeGreaterThanOrEqual(260);
    } finally {
      await anonymous.dispose();
      await remove(request, saved);
    }
  });

test('a crowded TV shows every answer and every player without cutting anything off', async ({ page, request, playwright, baseURL }) => {
  test.setTimeout(150_000);
  const anonymous = await playwright.request.newContext({ baseURL });
  let saved: SavedQuiz | undefined;
  const offScreen = (selector: string) => page.locator(selector).evaluateAll(nodes => nodes.filter(node => {
    const box = node.getBoundingClientRect();
    return box.top < 0 || box.left < 0 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1;
  }).length);
  const overflow = () => page.locator('.tv-main').evaluate(node => node.scrollHeight - node.clientHeight);
  try {
    await login(request);
    const answers = Array.from({ length: 12 }, (_, index) => `Antwoord ${index + 1}: het allerlangste museum van het land`.slice(0, 50));
    const names = Array.from({ length: 14 }, (_, index) => `Speler ${index + 1} van der Lange`.slice(0, 24));
    const room = await openRoom(request, anonymous, quizOf('Vol huis', { anonymous: false },
      question('Welk van deze twaalf musea heeft de allerlangste naam en staat bovendien in een stad met een haven?',
        { mode: 'trivia', answers, correctAnswer: answers[0] })), names);
    saved = room.saved;
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(room.tv);
    await room.command('start');
    await room.command('open');
    await expect(page.locator('ul.answer-static li.answer')).toHaveCount(12);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await expect.poll(() => offScreen('ul.answer-static li.answer')).toBe(0);

    const options = (await room.state()).answers;
    for (const token of room.tokens) await room.vote(token, options[0].id);
    await room.command('close');
    await room.command('reveal');
    await room.command('leaderboard');
    const rows = page.locator('.tv-stage .leaderboard li');
    await expect(rows).toHaveCount(14);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await expect.poll(() => offScreen('.tv-stage .leaderboard li')).toBe(0);
  } finally {
    await anonymous.dispose();
    await remove(request, saved);
  }
});

test('tied winners are labelled clearly and centred, and open results expose their faces with a proper name and no axe violations',
  async ({ page, request, playwright, baseURL }) => {
    test.setTimeout(120_000);
    const anonymous = await playwright.request.newContext({ baseURL });
    let saved: SavedQuiz | undefined;
    try {
      await login(request);
      const names = ['Noor', 'Sam', 'Mila', 'Bram', 'Lotte', 'Daan'];
      const room = await openRoom(request, anonymous, quizOf('Gelijkspel', { anonymous: false },
        question('Welk museum?', { mode: 'trivia', answers: ['Rijksmuseum', 'Mauritshuis'], correctAnswer: 'Rijksmuseum' })), names);
      saved = room.saved;
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto(room.tv);
      await room.command('start');
      await room.command('open');
      const options = (await room.state()).answers;
      const right = options.find(answer => answer.name === 'Rijksmuseum')!;
      for (const token of room.tokens) await room.vote(token, right.id);
      await room.command('close');
      await room.command('reveal');
      const faces = page.locator('.faces').first();
      await expect(faces).toBeVisible();
      await expect(faces).toHaveAttribute('role', 'img');
      const reveal = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(reveal.violations.filter(item => ['serious', 'critical'].includes(item.impact ?? '') && item.id !== 'color-contrast').map(item => item.id)).toEqual([]);

      await room.command('finish');
      await expect(page.locator('.podium-stage')).toBeVisible({ timeout: 15_000 });
      // A shared place is one step with everyone who shares it standing inside it.
      await expect(page.locator('.podium-stage > li')).toHaveCount(1);
      await expect(page.locator('.podium-step .podium-person')).toHaveCount(6);
      await expect(page.locator('.podium-more')).toHaveCount(0);
      await expect(page.getByText(/en nog \d+ andere/)).toHaveCount(0);
      const stage = await page.locator('.podium-stage').boundingBox();
      const step = await page.locator('.podium-step').first().boundingBox();
      expect(Math.abs((step!.x + step!.width / 2) - (stage!.x + stage!.width / 2))).toBeLessThan(4);
      expect(step!.width).toBeLessThan(stage!.width * .7);
    } finally {
      await anonymous.dispose();
      await remove(request, saved);
    }
  });
