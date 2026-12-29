import { devices, expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const live = { timeout: 15_000 };
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });

type Context = NonNullable<Parameters<Browser['newContext']>[0]>;
type Profile = { name: string; options: Context };
const device = (name: string): Profile => ({ name, options: devices[name] });
const foldable: Profile = { name: 'Galaxy Fold (folded)', options: { viewport: { width: 280, height: 653 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } };
const phones = [device('iPhone SE'), device('iPhone 13'), device('iPhone 14 Pro Max'), device('Pixel 7'), device('Galaxy S8'),
  device('Galaxy S9+'), device('Moto G4'), device('iPhone 12 Mini'), foldable, device('iPad Mini')];

const scenarios = [
  { name: 'a laptop quizmaster pairs the TV with a one-time code', host: { viewport: { width: 1366, height: 768 } } as Context, tv: 'code', players: phones },
  { name: 'a quizmaster on a phone opens the TV from its private link', host: devices['iPhone 13'] as Context, tv: 'link', players: [...phones].reverse() },
] as const;

const question = (text: string, mode: 'majority' | 'trivia' | 'open' | 'ranking' | 'herd', answers: string[]) =>
  ({ text, mode, answers, seconds: 120, doublePoints: false, unanimityBonus: false, excludedNames: [] });
const quizOf = (title: string): Quiz => ({ title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: true, jokers: true, rounds: [
  { name: 'Warming-up', description: '', multiplier: 1, questions: [
    question('Kies A of B', 'majority', ['A', 'B']),
    { ...question('Trivia A', 'trivia', ['A', 'B']), correctAnswer: 'A' },
    { ...question('Ons uitje', 'open', []), unanimityBonus: true },
    question('Noem een kleur', 'herd', []),
  ] },
  { name: 'Finale', description: '', multiplier: 3, questions: [
    question('Een twee drie', 'ranking', ['Een', 'Twee', 'Drie']),
    { ...question('Finale A', 'trivia', ['A', 'B']), correctAnswer: 'A', doublePoints: true },
  ] },
] });

// Points per question and per player (Speler0..Speler9), including the joker, the unanimity bonus, the round multiplier and the double finale.
const expected = [
  [2, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  [2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
  [1, 1, 1, 1, 0, 0, 0, 0, 1, 0],
  [3, 0, 3, 0, 3, 0, 3, 0, 3, 0],
  [6, 0, 0, 6, 0, 0, 6, 0, 0, 6],
];
const colors = ['Rood', 'Rood', 'Rood', 'Rood', 'Blauw', 'Blauw', 'Blauw', 'Groen', 'Rood', 'Blauw'];

// Visible controls that stick out of the viewport, outside any horizontally scrolling strip.
const clipped = (page: Page) => page.evaluate(() => {
  const width = innerWidth;
  const strip = (element: Element) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth) return true;
    }
    return false;
  };
  const problems = [...document.querySelectorAll('button, a, input, select, textarea, summary')].flatMap(element => {
    const box = element.getBoundingClientRect();
    if (box.width < 8 || box.height < 8 || !element.checkVisibility() || element.closest('.hp-field, .promo-trap, .sr-only') || strip(element)) return [];
    return box.left < -1 || box.right > width + 1
      ? [`${element.tagName.toLowerCase()} "${(element.textContent ?? '').trim().slice(0, 24)}" spans ${Math.round(box.left)}-${Math.round(box.right)} of ${width}`] : [];
  });
  return document.documentElement.scrollWidth > width ? [`page is ${document.documentElement.scrollWidth}px wide in ${width}px`, ...problems] : problems;
});

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  return request.storageState();
}

for (const scenario of scenarios) {
  test(`ten phones, a TV and a quizmaster play a whole game: ${scenario.name}`, async ({ browser, playwright, baseURL }, testInfo) => {
    test.setTimeout(420_000);
    const editor = await playwright.request.newContext({ baseURL });
    const session = await login(editor);
    const hostContext = await browser.newContext({ ...scenario.host, baseURL });
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
    const playerContexts = await Promise.all(scenario.players.map(profile => browser.newContext({ ...profile.options, baseURL })));
    const problems: string[] = [];
    const watch = (page: Page, who: string) => {
      page.on('pageerror', error => problems.push(`${who}: ${error.message}`));
      page.on('response', response => {
        if (response.status() >= 500) problems.push(`${who}: ${response.status()} ${response.url()}`);
      });
    };
    let saved: SavedQuiz | undefined;
    let code = '';
    try {
      await hostContext.addCookies(session.cookies);
      const host = await hostContext.newPage();
      const tv = await tvContext.newPage();
      const players = await Promise.all(playerContexts.map(context => context.newPage()));
      watch(host, 'quizmaster'); watch(tv, 'tv');
      players.forEach((player, index) => watch(player, `Speler${index} (${scenario.players[index].name})`));
      host.on('dialog', dialog => void dialog.accept());
      const windowIds = await Promise.all([host, tv, ...players].map(async window => {
        const cdp = await window.context().newCDPSession(window);
        try { return (await cdp.send('Browser.getWindowForTarget')).windowId; } finally { await cdp.detach(); }
      }));
      expect(new Set(windowIds).size).toBe(12);

      const title = `Tafel van tien ${Date.now()}`;
      saved = await (await host.request.post('/api/host/quizzes', { headers: csrf, data: quizOf(title) })).json();

      // The quizmaster starts the saved quiz from the library and walks through the start-up guide.
      await host.goto('/?host=dashboard');
      const row = host.getByRole('listitem').filter({ has: host.getByRole('heading', { name: title, exact: true }) });
      await button(row, 'Spelen').click();
      const guide = host.getByRole('region', { name: 'Voordat jullie beginnen', exact: true });
      await expect(guide).toBeVisible();
      code = new URL(host.url()).searchParams.get('host')!;
      await guide.getByRole('radio', { name: 'Adres in de tv-browser', exact: true }).check();
      if (scenario.tv === 'code') {
        await button(guide, 'Maak een eenmalige tv-code').click();
        const notice = guide.getByRole('status').filter({ hasText: 'Eenmalige tv-code' });
        await expect(notice).toBeVisible();
        const pairing = await notice.locator('strong').last().innerText();
        await tv.goto('/tv');
        await tv.getByLabel('Kamercode').fill(code);
        await tv.getByText('Handmatig koppelen met tv-code').click();
        await tv.getByLabel('Tv-code').fill(pairing);
        await button(tv, 'Koppel scherm').click();
      } else {
        const display = await host.evaluate(room => localStorage.getItem(`friendsquiz:display:${room}`), code);
        expect(display).toBeTruthy();
        await tv.goto(`/?screen=${code}#${display}`);
      }
      await expect(tv.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible(live);
      for (let step = 2; step <= 5; step++) {
        await button(guide, 'Volgende stap').click();
        await expect(guide.getByRole('heading', { level: 3 })).toContainText(`Stap ${step} van 5`);
      }
      await button(guide, 'Klaar, naar de lobby').click();
      await expect(guide).toHaveCount(0);

      // Every phone joins the room through its own window.
      const room = { code, hostToken: await host.evaluate(c => localStorage.getItem(`friendsquiz:host:${c}`)!, code),
        screenToken: (await host.evaluate(c => localStorage.getItem(`friendsquiz:display:${c}`)!, code)) } satisfies RoomAccess;
      expect(room.hostToken).toBeTruthy();
      const url = `/api/rooms/${code}`;
      const read = async (token: string): Promise<Game> => (await host.request.get(url, { headers: roomHeader(token) })).json();
      const shot = async (name: string) => {
        for (const [index, player] of players.entries())
          await player.screenshot({ path: testInfo.outputPath(`${scenario.tv}-${name}-${index}.png`), scale: 'css' });
        await host.screenshot({ path: testInfo.outputPath(`${scenario.tv}-${name}-quizmaster.png`), scale: 'css' });
        await tv.screenshot({ path: testInfo.outputPath(`${scenario.tv}-${name}-tv.png`) });
      };
      const fits = async (moment: string) => {
        const layouts = await Promise.all([host, ...players].map(page => clipped(page)));
        layouts.forEach((issues, index) =>
          expect(issues, `${moment}: ${index ? `Speler${index - 1} on ${scenario.players[index - 1].name}` : 'the quizmaster'}`).toEqual([]));
      };
      await Promise.all(players.map(async (player, index) => {
        await player.goto(`/?room=${code}`);
        await player.getByLabel('Je naam').fill(`Speler${index}`);
        await button(player, 'Meedoen').click();
        await expect(player.getByRole('heading', { name: 'Je zit aan tafel.' })).toBeVisible(live);
      }));
      await expect(tv.getByText('10 spelers in de lobby')).toBeVisible(live);
      await expect.poll(async () => (await read(room.hostToken)).players.length, live).toBe(10);
      const tokens = await Promise.all(players.map(player => player.evaluate(c => localStorage.getItem(`friendsquiz:player:${c}`)!, code)));
      expect(new Set(tokens).size).toBe(10);
      await fits('lobby');
      await shot('lobby');

      const phase = (token = room.hostToken) => read(token).then(game => game.phase);
      const advance = async (label: string, next: string | RegExp) => {
        await button(host, label).click();
        const reached = async () => phase();
        if (typeof next === 'string') await expect.poll(reached, live).toBe(next);
        else await expect.poll(reached, live).toMatch(next);
      };
      const totals = Array<number>(10).fill(0);
      await advance('Start quiz', /^(RoundIntroduction|QuestionReady)$/);
      for (let index = 0; index < expected.length; index++) {
        const open = index === 2 ? 'CollectingAnswers' : 'QuestionActive';
        await advance('Open de vraag', open);
        const text = (await read(room.hostToken)).question!;
        await Promise.all(players.map(player => expect(player.getByRole('heading', { level: 1 })).toContainText(text, live)));
        await expect(tv.getByRole('heading', { level: 1 })).toContainText(text, live);
        await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', open, live);
        await fits(`question ${index + 1} opened`);
        if (index === 0) {
          await shot('question');
          await players[0].getByRole('checkbox', { name: /Zet mijn joker in/ }).check();
        }
        if (index === 2) {
          await Promise.all(players.map(async (player, i) => {
            await player.getByLabel('Jouw anonieme antwoord').fill(i === 0 ? 'Bos' : 'Strand');
            await button(player, 'Antwoord insturen').click();
          }));
          await expect(tv.getByText('10 van 10 antwoorden ontvangen')).toBeVisible(live);
          await advance('Antwoorden controleren', 'ReviewingAnswers');
          await expect(host.getByRole('heading', { name: 'Controleer de antwoorden' })).toBeVisible(live);
          await fits('review of the open answers');
          await shot('review');
          await advance('Open de stemronde', 'QuestionActive');
        }
        await Promise.all(players.map(async (player, i) => {
          if (index === 3) {
            await player.getByLabel('Jouw antwoord', { exact: true }).fill(colors[i]);
            await button(player, 'Antwoord insturen').click();
          } else if (index === 4) {
            await expect(button(player, 'Volgorde insturen')).toBeVisible(live);
            const order = i % 2 === 0 ? ['Een', 'Twee', 'Drie'] : ['Drie', 'Twee', 'Een'];
            for (const [position, label] of order.entries()) {
              for (let n = 0; n < 3; n++) {
                if ((await player.locator('.ranking-list li').nth(position).innerText()).includes(label)) break;
                await button(player, `Verplaats ${label} omhoog`).click();
              }
            }
            await button(player, 'Volgorde insturen').click();
          } else {
            const pick = index === 0 ? (i < 6 ? 'A' : 'B') : index === 2 ? 'Bos' : (index === 5 ? i % 3 === 0 : i % 2 === 0) ? 'A' : 'B';
            await button(player, pick).click();
          }
        }));
        await expect.poll(async () => (await read(room.hostToken)).voteCount, live).toBe(10);
        if (index === 0) await expect(tv.getByText('10 van 10 stemmen binnen')).toBeVisible(live);
        if (index === 3) await expect(tv.getByText('10 van 10 antwoorden binnen')).toBeVisible(live);
        await fits(`question ${index + 1} answered`);
        await advance(index === 3 ? 'Antwoorden sluiten' : 'Stemmen sluiten', 'VotingClosed');
        await advance('Onthul de uitslag', 'ResultsRevealed');
        await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'ResultsRevealed', live);
        if (index === 3) {
          const chart = tv.getByRole('list', { name: 'Antwoordverdeling' }).getByRole('listitem');
          await expect(chart).toHaveCount(3, live);
          await expect(chart.first()).toContainText('Rood');
          await expect(chart.first().locator('strong')).toHaveText('5');
          await expect(tv.locator('.winner-line')).toContainText('Meest gegeven antwoord: Rood');
        }
        if (index === 0) {
          await expect(tv.getByLabel('Stemverdeling')).toBeVisible(live);
          await players[5].reload();
          await expect(players[5].getByLabel('Stemverdeling')).toBeVisible(live);
        }
        const snapshots = await Promise.all(tokens.map(read));
        snapshots.forEach((game, i) => {
          expect(game.myPoints, `question ${index + 1}, Speler${i}`).toBe(expected[index][i]);
          totals[i] += expected[index][i];
          expect(game.result!.leaderboard.find(entry => entry.name === `Speler${i}`)!.score, `question ${index + 1} total, Speler${i}`).toBe(totals[i]);
        });
        expect((await read(room.screenToken)).result!.individualVotes).toBeNull();
        await fits(`question ${index + 1} revealed`);
        if (index === 0 || index === 3) await shot(`result-${index + 1}`);
        await advance('Toon scorebord', 'Leaderboard');
        await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'Leaderboard', live);
        const standings = (await read(room.screenToken)).leaderboard!;
        expect(standings.map(entry => entry.score)).toEqual([...standings.map(entry => entry.score)].sort((a, b) => b - a));
        await expect(tv.locator('.tv-main')).toContainText(standings[0].name, live);
        await fits(`scoreboard after question ${index + 1}`);
        if (index === 0 || index === expected.length - 1) await shot(`scoreboard-${index + 1}`);
        if (index < expected.length - 1) await advance('Volgende vraag', /^(RoundIntroduction|QuestionReady)$/);
      }

      expect(totals).toEqual([15, 4, 8, 10, 7, 3, 12, 2, 7, 8]);
      await advance('Naar de finale', 'GameFinished');
      await expect(tv.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible(live);
      await Promise.all(players.map(player => expect(player.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible(live)));
      const podium = (await read(room.screenToken)).leaderboard!;
      expect(podium.slice(0, 3).map(entry => entry.name)).toEqual(['Speler0', 'Speler6', 'Speler3']);
      await expect(tv.locator('.tv-main')).toContainText('Speler6');
      await fits('podium');
      await shot('podium');
      await advance('Toon hoogtepunten', 'Highlights');
      await expect(tv.locator('.tv-stage')).toHaveAttribute('data-phase', 'Highlights', live);
      await fits('highlights');
      await shot('highlights');
      await advance('Naar het podium', 'GameFinished');
      await expect(tv.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible(live);
      const detail = await (await host.request.get(`/api/host/sessions/${code}`)).json();
      expect(detail.questions).toHaveLength(6);
      expect(detail.questions.every((item: { individualVotes: unknown }) => item.individualVotes === null)).toBe(true);
      expect(problems).toEqual([]);
    } finally {
      await Promise.all([hostContext, tvContext, ...playerContexts].map(context => context.close()));
      if (code) await editor.delete(`/api/host/sessions/${code}`, { headers: csrf });
      if (saved) await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
      await editor.dispose();
    }
  });
}
