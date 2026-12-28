import { expect, test, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { buildSecretFinale } from '../client/src/SecretFinale';
import { templatesPerLanguage } from '../client/src/templateCounts';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const selectSpanish = (page: Page) => page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'es'));
const expectFits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

test('flag language buttons are visible and usable at the top across personal screens', async ({ page }, info) => {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['/', '/ontdek/', '/borrel/', '/?join=1', '/?tv=1', '/?tv=check', '/?host=dashboard', '/?host=admin']) {
      await page.goto(path);
      const selector = page.getByRole('group', { name: 'Taal kiezen' });
      await expect(selector).toBeVisible();
      await expect(selector.locator('svg.language-flag')).toHaveCount(3);
      for (const name of ['Nederlands', 'English', 'Español']) {
        const button = selector.getByRole('button', { name, exact: true });
        await expect(button).toBeVisible();
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y + box.height).toBeLessThan(200);
      }
      await expect(selector.getByRole('button', { name: 'Nederlands' })).toHaveAttribute('aria-pressed', 'true');
      await expectFits(page);
      if (width === 320 && path === '/') await page.screenshot({ path: info.outputPath('language-home-mobile.png') });
    }
  }
  await page.goto('/?join=1');
  await page.getByRole('button', { name: 'Español' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Acércate a la mesa.' })).toBeVisible();
});

test('Spanish language selection persists across website, guides and joining and can return to English and Dutch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Español', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button', { name: 'Español', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('¿');
  await expect(page.locator('meta[name=description]')).not.toHaveAttribute('content', /De quiz|The quiz/);
  await expectFits(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await page.goto('/ontdek/#deelnemers');
  await expect(page.getByRole('button', { name: 'Español', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#deelnemers')).toContainText(/participante/i);
  await page.goto('/#quizmastergids');
  await expect(page.locator('#quizmastergids')).toContainText(/anfitrión/i);
  await page.goto('/?join=1');
  await expect(page.getByRole('heading', { name: 'Acércate a la mesa.' })).toBeVisible();
  await expect(page.getByLabel('Tu nombre', { exact: true })).toBeVisible();
  await expect(page.locator('.mates-grid')).toContainText('Guiño');
  await page.getByText('¿Qué pasa con mis datos?', { exact: true }).click();
  await expect(page.getByText('El anfitrión puede eliminar la sesión.', { exact: false })).toBeVisible();
  await expectFits(page);
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pull up a chair.' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Nederlands', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Schuif aan.' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
});

test('Spanish errors, TV setup and account request screens are localized', async ({ page }) => {
  await selectSpanish(page);
  await page.goto('/?join=1');
  await page.getByLabel('Código de sala', { exact: true }).fill('ZZZZZZ');
  await page.getByLabel('Tu nombre', { exact: true }).fill('Ana');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('No se encontró la sala.');
  await page.goto('/?tv=1');
  await expect(page.getByRole('heading', { name: 'Vincular pantalla de TV' })).toBeVisible();
  await page.getByText('Vincular manualmente con un código de TV', { exact: true }).click();
  await expect(page.getByLabel('Código de TV', { exact: true })).toBeVisible();
  await page.goto('/?host=dashboard');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('body')).toContainText(/contraseña|anfitrión/i);
  await expect(page.locator('body')).not.toContainText(/Quizbibliotheek|Wachtwoord|Sign in as/);
  await expectFits(page);
});

test(`all ${templatesPerLanguage} Spanish templates and the 50-question sample preserve playable questions and can be published`, async ({ page }) => {
  await selectSpanish(page);
  await page.goto('/');
  const templates: { topics: { id: string; label: string }[]; quizzes: { description: string; quiz: Quiz }[]; sample: Quiz } = await page.evaluate(async () => {
    const modulePath = '/src/quizTemplates.ts';
    const { quizTemplates, quizTemplateTopics } = await import(/* @vite-ignore */ modulePath);
    const samplePath = '/src/sample.ts';
    const { sampleQuiz } = await import(/* @vite-ignore */ samplePath);
    return {
      topics: quizTemplateTopics.map((topic: { id: string; label: string }) => ({ id: topic.id, label: topic.label })),
      quizzes: quizTemplates.map((template: { description: string; create: () => Quiz }) =>
        ({ description: template.description, quiz: template.create() })),
      sample: sampleQuiz(),
    };
  });
  expect(templates.quizzes).toHaveLength(templatesPerLanguage);
  expect(templates.topics).toHaveLength(5);
  expect(JSON.stringify(templates)).not.toMatch(/Wie zou|Voorspel|Welke|Vriendenavond|Wereldreis|Borrelavond|Aan tafel/);
  expect(templates.topics.map(topic => topic.label).join(' ')).toMatch(/amigos/i);
  expect((await page.request.post('/api/host/login', { headers: csrf,
    data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  expect(templates.sample.rounds).toHaveLength(5);
  expect(templates.sample.rounds.flatMap(round => round.questions)).toHaveLength(50);
  expect(templates.sample.rounds.every(round => round.questions.every(question => question.text.startsWith('¿Quién')))).toBe(true);
  for (const entry of templates.quizzes) expect(entry.quiz.rounds).toHaveLength(3);
  for (const quiz of [...templates.quizzes.map(entry => entry.quiz), templates.sample]) {
    for (const round of quiz.rounds) for (const question of round.questions) {
      expect(question.text.length).toBeLessThanOrEqual(160);
      if (question.mode === 'trivia') expect(question.answers).toContain(question.correctAnswer);
    }
    const created = await page.request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, draft: false } });
    expect(created.status(), await created.text()).toBe(200);
    const saved: SavedQuiz = await created.json();
    try {
      expect(saved.quiz.title).toBe(quiz.title);
      expect(saved.quiz.rounds).toHaveLength(quiz.rounds.length);
    } finally {
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
    }
  }
});

test('Spanish editor and administrator keep authored content unchanged', async ({ page }) => {
  await selectSpanish(page);
  expect((await page.request.post('/api/host/login', { headers: csrf,
    data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const quiz: Quiz = { title: 'Eigen Nederlandse quiz', theme: 'party', draft: true, anonymous: true,
    hostVotes: false, doubleFinale: false, rounds: [{ name: 'Mijn ronde', description: 'Eigen tekst.',
      multiplier: 1, questions: [{ text: 'Wie komt te laat?', mode: 'majority', answers: ['Eigen antwoord', 'Tweede'],
        seconds: 30, doublePoints: false, unanimityBonus: false, excludedNames: [] }] }] };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  try {
    await page.goto('/?host=dashboard');
    const row = page.locator('.library-list > li').filter({ has: page.getByRole('heading', { name: quiz.title, exact: true }) });
    await row.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(page.getByRole('button', { name: /Guardar borrador/i })).toBeVisible();
    expect(await page.locator('input, textarea').evaluateAll(elements =>
      elements.map(element => (element as HTMLInputElement).value))).toEqual(expect.arrayContaining([
        'Eigen Nederlandse quiz', 'Mijn ronde', 'Eigen tekst.', 'Wie komt te laat?',
      ]));
    const persisted: SavedQuiz[] = await (await page.request.get('/api/host/quizzes')).json();
    expect(persisted.find(item => item.id === saved.id)?.quiz.rounds).toEqual(saved.quiz.rounds);
    await page.goto('/?host=admin');
    await expect(page.locator('body')).toContainText(/administrador/i);
    await expect(page.locator('body')).not.toContainText(/Beheerdersoverzicht|Quizmasters beheren|New feedback/);
    await expectFits(page);
  } finally {
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});

test('ten Spanish player windows, host, TV and scoreboard share trivia, mini-games, recaps and reconnect', async ({ page, browser, baseURL }, testInfo) => {
  test.setTimeout(180_000);
  await selectSpanish(page);
  expect((await page.request.post('/api/host/login', { headers: csrf,
    data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const question = (text: string, mode: 'trivia' | 'minigame' | 'ranking', answers: string[]) =>
    ({ text, mode, answers, seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [] });
  const quiz: Quiz = { title: 'Noche española', theme: 'party', language: 'es', draft: false, anonymous: true, hostVotes: false,
    doubleFinale: false, socialMode: true, jokers: true, mascot: true, reactions: true, teams: ['Sol', 'Luna'],
    rounds: [{ name: 'Nuestra mesa', description: 'Jugamos juntos.', multiplier: 1, questions: [
      { ...question('Elige la paella', 'trivia', ['Paella', 'Tortilla']), correctAnswer: 'Paella' },
      { ...question('Prijsgevoel', 'minigame', []), miniGame: 'price' },
      question('Ordena de menor a mayor', 'ranking', ['Uno', 'Dos', 'Tres']),
    ] }] };
  const created = await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(created.status()).toBe(200);
  const saved: SavedQuiz = await created.json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const contexts = await Promise.all(Array.from({ length: 10 }, (_, index) => browser.newContext({
    baseURL, viewport: { width: index === 0 ? 320 : 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce',
  })));
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const scoreboardContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const url = `/api/rooms/${room.code}`;
  const read = async (token: string): Promise<Game> => (await page.request.get(url, { headers: roomHeaders(token) })).json();
  const command = async (action: string, target?: string, name?: string) => {
    const response = await page.request.post(`${url}/control`, { headers: roomHeaders(room.hostToken), data: { action, target, name } });
    expect(response.status(), await response.text()).toBe(204);
  };
  try {
    const players = await Promise.all(contexts.map(async (context, index) => {
      const player = await context.newPage();
      await selectSpanish(player);
      await player.goto(`/?room=${room.code}`);
      await player.getByLabel('Tu nombre', { exact: true }).fill(`Amigo${index}`);
      await player.getByRole('button', { name: 'Entrar', exact: true }).click();
      await expect(player.getByRole('heading', { name: 'Ya estás a la mesa.' })).toBeVisible();
      return player;
    }));
    const tokens = await Promise.all(players.map(player =>
      player.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`)!, room.code)));
    await page.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token),
      { code: room.code, token: room.hostToken });
    await page.goto(`/?host=${room.code}`);
    const tv = await tvContext.newPage(), scoreboard = await scoreboardContext.newPage();
    await selectSpanish(tv); await selectSpanish(scoreboard);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    await scoreboard.goto(`/?scoreboard=${room.code}#${room.screenToken}`);
    const windowIds = await Promise.all([...players, page, tv, scoreboard].map(async window => {
      const session = await window.context().newCDPSession(window);
      try { return (await session.send('Browser.getWindowForTarget')).windowId; }
      finally { await session.detach(); }
    }));
    expect(new Set(windowIds).size).toBe(13);
    await expect(tv.getByText('10 participantes en la sala de espera')).toBeVisible();
    await expect(scoreboard.getByRole('heading', { name: 'Marcador', exact: true })).toBeVisible();
    await players[0].getByRole('button', { name: 'Probar ronda de práctica', exact: true }).click();
    await players[0].getByRole('button', { name: 'Pato', exact: true }).click();
    await expect(players[0].getByRole('status').filter({ hasText: '¡Cuac!' })).toBeVisible();
    await players[0].getByRole('button', { name: 'Estoy listo', exact: true }).click();
    await expect.poll(async () => (await read(room.hostToken)).readyPlayers.length).toBe(1);
    await command('conversation', undefined, 'social-toast');
    await expect(tv.locator('.conversation-stage')).toContainText('Maestros del brindis');
    await expect(players[0].locator('.conversation-stage')).toContainText('Maestros del brindis');
    await players[0].reload();
    await expect(players[0].locator('.conversation-stage')).toContainText('Maestros del brindis');
    await command('start');
    await command('open');
    await expect(players[0].getByRole('heading', { name: 'Elige la paella' })).toBeVisible();
    await command('pause');
    await expect(players[0].getByText('La pregunta está en pausa.', { exact: true })).toBeVisible();
    await command('resume');
    await Promise.all(players.map((player, index) => player.getByRole('button', { name: index < 6 ? 'Paella' : 'Tortilla', exact: true }).click()));
    await expect.poll(async () => (await read(room.hostToken)).voteCount).toBe(10);
    expect((await read(tokens[0])).result).toBeNull();
    await command('close'); await command('reveal');
    await expect(players[0].getByRole('heading', { name: 'Resultados', exact: true })).toBeVisible();
    expect((await read(tokens[0])).myPoints).toBe(1);
    expect((await read(tokens[6])).myPoints).toBe(0);
    await command('showAnswerReview', undefined, '1');
    await expect(tv.locator('.shared-review')).toContainText('Paella');
    await expect(scoreboard.locator('.shared-answer-summary')).toContainText('Paella');
    await expect(tv.locator('.shared-review')).not.toContainText('Amigo0');
    await expectFits(tv); await expectFits(players[0]);
    await command('closeAnswerReview'); await command('leaderboard'); await command('next'); await command('open');
    await expect(players[0].getByRole('heading', { name: 'Adivina el precio', exact: true })).toBeVisible();
    await expect(players[0].getByText('El anfitrión está explicando el juego.', { exact: false })).toBeVisible();
    await command('resume');
    await Promise.all(players.map(player => player.getByRole('button', { name: 'Empezar mi juego', exact: true }).click()));
    await Promise.all(players.map(async (player, index) => {
      await expect(player.getByLabel('Tu estimación en euros', { exact: true })).toBeVisible();
      const view = (await read(tokens[index])).miniGame!;
      expect(view.target).toBeNull();
      expect(view.tiles).toHaveLength(3);
      const price = view.tiles![0] + view.tiles![1] - view.tiles![2];
      await player.getByLabel('Tu estimación en euros', { exact: true }).fill(String(price));
      await player.getByRole('button', { name: 'Enviar estimación', exact: true }).click();
    }));
    await expect.poll(async () => (await read(room.hostToken)).voteCount).toBe(10);
    await command('close'); await command('reveal');
    await expect(players[0].getByText('Precio ficticio', { exact: false })).toBeVisible();
    expect((await read(tokens[0])).myPoints).toBe(3);
    await command('leaderboard'); await command('next'); await command('open');
    const state = await read(tokens[0]);
    const order = ['Uno', 'Dos', 'Tres'].map(name => state.answers.find(answer => answer.name === name)!.id);
    await Promise.all(players.map(async (player, index) => {
      if (index === 0) {
        for (const name of ['Uno', 'Dos']) {
          const row = player.locator('.ranking-list li').filter({
            has: player.getByRole('button', { name: `Subir ${name}`, exact: true }),
          });
          for (let move = 0; move < 3 && await row.evaluate(element =>
            Array.from(element.parentElement!.children).indexOf(element)) > (name === 'Uno' ? 0 : 1); move++) {
            await player.getByRole('button', { name: `Subir ${name}`, exact: true }).click();
          }
        }
        await expect(player.locator('.ranking-list li')).toContainText(['Uno', 'Dos', 'Tres']);
        await player.getByRole('button', { name: 'Enviar orden', exact: true }).click();
      } else expect((await player.request.post(`${url}/vote`, { headers: roomHeaders(tokens[index]), data: { order } })).status()).toBe(204);
    }));
    await command('close'); await command('reveal');
    await expect(players[0].getByText('Orden correcto', { exact: true })).toBeVisible();
    await command('finish');
    await expect(players[0].locator('.final-stage')).toContainText('Tu noche');
    const final = await read(tokens[0]);
    expect(final.leaderboard!.find(entry => entry.playerId === final.myPlayerId)?.score).toBe(5);
    await command('highlights');
    await expect(page.locator('.eyebrow')).toContainText('Lo que recordaréis');
    await expectFits(tv);
    await testInfo.attach('spanish-tv', { body: await tv.screenshot(), contentType: 'image/png' });
    await testInfo.attach('spanish-phone', { body: await players[0].screenshot(), contentType: 'image/png' });
  } finally {
    await Promise.all([...contexts, tvContext, scoreboardContext].map(context => context.close()));
    await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});

test('Spanish secret finale generates Spanish clues while preserving authored introductions', () => {
  const quiz: Quiz = { title: 'Final', theme: 'party', draft: true, anonymous: true, hostVotes: false,
    doubleFinale: true, rounds: ['Primera', 'Segunda'].map(name => ({ name, description: 'Texto propio.',
      multiplier: 1, questions: [{ text: 'Pregunta propia', mode: 'majority', answers: ['A', 'B'],
        seconds: 30, doublePoints: false, unanimityBonus: false, excludedNames: [] }] })) };
  const before = structuredClone(quiz);
  const result = buildSecretFinale(quiz, { word: 'HOLA', distractors: ['COLA'], language: 'es' });
  expect(quiz).toEqual(before);
  expect(result.quiz.rounds[0].description).toContain('Texto propio.');
  expect(result.quiz.rounds[0].description).toMatch(/Pista de la final 1.*HO/);
  expect(result.quiz.rounds[2].questions[0].text).toContain('¿');
  expect(result.quiz.rounds[2].questions[0].correctAnswer).toBe('HOLA');
  expect(() => buildSecretFinale(result.quiz, { word: 'HOLA', distractors: ['COLA'], language: 'es' })).toThrow(/pista/i);
});
