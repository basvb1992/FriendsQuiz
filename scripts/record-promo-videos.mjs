// Records the demo videos on the promotional page from the real app.
// It starts its own in-memory Azurite, API and Vite server with fictional demo data, so it never touches Azure
// or production, and it uses different ports than `npm test`.
//
//   npm run promo:videos                       record every video into client/public/promo
//   npm run promo:videos -- --only=minigames   record one or more (comma separated) videos
//   npm run promo:videos -- --dry              run the scenarios without recording (checks the locators)
//
// PROMO_OUT overrides the output folder; PROMO_SHOTS writes a screenshot per scenario step for inspection.
// Each video also gets a poster image (<name>.jpg) from its dry run.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, stat } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.env.PROMO_OUT ?? path.join(root, 'client', 'public', 'promo');
const shots = process.env.PROMO_SHOTS;
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const only = args.find(arg => arg.startsWith('--only='))?.slice(7).split(',');
const backend = 'http://127.0.0.1:15275';
const frontend = 'http://127.0.0.1:15273';
const storagePort = 10202;
const hostKey = randomBytes(24).toString('hex');
const storageKey = randomBytes(32).toString('base64');
const csrf = { 'X-FriendsQuiz-Request': '1' };
const children = [];

function launch(command, commandArgs, env) {
  const child = spawn(command, commandArgs, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  child.on('error', error => { console.error(error); process.exitCode = 1; });
  children.push(child);
}
function stopAll() {
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill();
  }
}
async function waitFor(check, what) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw new Error(`${what} did not start.`);
}
const reachable = port => new Promise(resolve => {
  const socket = net.connect(port, '127.0.0.1');
  socket.on('connect', () => { socket.destroy(); resolve(true); });
  socket.on('error', () => resolve(false));
});
const ok = url => fetch(url).then(response => response.ok, () => false);

let cookie = '';
async function api(url, method = 'GET', data, token) {
  const headers = { ...csrf };
  if (cookie) headers.Cookie = cookie;
  if (data) headers['Content-Type'] = 'application/json';
  if (token) headers['X-FriendsQuiz-Room'] = token;
  const response = await fetch(`${backend}/api${url}`, { method, headers, body: data && JSON.stringify(data) });
  if (!response.ok) throw new Error(`Demo API ${method} ${url}: ${response.status} ${await response.text()}`);
  if (url === '/host/login') cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  return response.status === 204 ? null : response.json();
}

const question = (text, extra = {}) =>
  ({ text, mode: 'poll', seconds: 180, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [], ...extra });
const minigame = (miniGame, text, seconds) =>
  ({ text, mode: 'minigame', miniGame, seconds, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] });

// A published quiz, a room and API players; returns helpers that drive the quizmaster's controls.
async function openRoom(title, rounds, names, extra = {}) {
  const quiz = await api('/host/quizzes', 'POST', {
    title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false, rounds, ...extra,
  });
  const room = await api(`/host/quizzes/${quiz.id}/play`, 'POST');
  const base = `/rooms/${room.code}`;
  const players = await Promise.all(names.map(async (name, index) =>
    ({ name, ...(await api(`${base}/join`, 'POST', { name, avatar: ['star', 'bolt', 'heart', 'moon'][index % 4] })) })));
  const state = token => api(base, 'GET', undefined, token ?? room.hostToken);
  const control = action => api(`${base}/control`, 'POST', { action }, room.hostToken);
  const vote = async (player, answerName) => {
    const options = (await state()).answers;
    await api(`${base}/vote`, 'POST', { answerId: options.find(option => option.name === answerName).id }, player.token);
  };
  return {
    quiz, room, players, state, control, vote, base,
    tv: `${frontend}/?screen=${room.code}#${room.screenToken}`,
    join: `${frontend}/?room=${room.code}`,
  };
}

let record = false;
let current = '';
let shotCount = 0;
// The step whose screenshot (taken during the dry run, so without caption) becomes the poster of each video.
const posters = { 'join-and-vote': 'question', minigames: 'color-playing', 'reveal-and-recap': 'podium', 'reveal-styles': 'gameshow-question', editor: 'editor-styles', admin: 'requests' };
const hold = (page, ms) => record ? page.waitForTimeout(ms) : Promise.resolve();
const escapeHtml = text => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

// A small lower-third caption so the silent videos explain themselves.
async function caption(page, text, ms = 2800, where = 'bottom') {
  if (!record) return;
  const phone = page.viewportSize().width < 600;
  const size = phone ? 20 : 27;
  await page.screencast.showOverlay(`<div style="position:fixed;left:0;right:0;${where}:0;display:flex;justify-content:center;padding:${phone ? 10 : 20}px;pointer-events:none">
    <div style="max-width:${phone ? 92 : 72}%;background:rgba(20,16,35,.93);color:#fff;border-radius:10px;padding:${phone ? '8px 12px' : '12px 22px'};font:600 ${size}px/1.35 'Segoe UI',system-ui,sans-serif;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.35)">${escapeHtml(text)}</div></div>`,
  { duration: ms });
}
async function snap(page, name) {
  if (!record && posters[current] === name) {
    await page.waitForTimeout(name === 'podium' ? 4500 : 800);
    await page.screenshot({ path: path.join(out, `${current}.jpg`), type: 'jpeg', quality: 72 });
  }
  if (shots) { await mkdir(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${String(++shotCount).padStart(2, '0')}-${name}.png`) }); }
}
async function withRecording(browser, name, viewport, scenario, setup) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  try {
    // The local address of the recording environment is not part of the product.
    await context.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.tv-url{visibility:hidden}';
        document.head.append(style);
      });
    });
    const page = await context.newPage();
    if (setup) await setup(context, page);
    expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
    if (record) {
      const scale = Math.min(1, 960 / viewport.width);
      const even = value => Math.max(2, Math.floor(value / 2) * 2);
      await page.screencast.start({ path: path.join(out, `${name}.webm`), size: { width: even(viewport.width * scale), height: even(viewport.height * scale) }, quality: 50 });
    }
    try { await scenario(page, context); }
    finally { if (record) await page.screencast.stop(); }
  } finally { await context.close(); }
}
async function loginContext(context) {
  const response = await context.request.post(`${frontend}/api/host/login`, { headers: csrf, data: { key: hostKey } });
  expect(response.status()).toBe(204);
}

const phone = { width: 390, height: 844 };
const tv = { width: 1600, height: 900 };
const desktop = { width: 1440, height: 900 };

const scenarios = {
  // The player's route from room code to vote.
  async 'join-and-vote'(browser) {
    const game = await openRoom('Vrijdagavond', [{ name: 'Wie kent wie?', description: '', multiplier: 1, questions: [
      question('Wie maakt van een gewone dinsdag een feestje?', { answers: ['Sam', 'Noor', 'Alex'] }),
    ] }], ['Sam', 'Alex']);
    await withRecording(browser, 'join-and-vote', phone, async page => {
      await caption(page, '1 · Open de link of scan de QR met de kamercode', 3000, 'top');
      await expect(page.getByRole('heading', { name: 'Schuif aan.', exact: true })).toBeVisible();
      await snap(page, 'join-form');
      await hold(page, 2600);
      await caption(page, '2 · Kies een naam en een gezicht. Een account is niet nodig', 3000, 'top');
      await page.getByLabel('Je naam', { exact: true }).pressSequentially('Noor', { delay: record ? 150 : 0 });
      await page.locator('label.mate-choice').nth(4).click();
      await hold(page, 900);
      await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Je zit aan tafel.', exact: true })).toBeVisible();
      await snap(page, 'lobby');
      await caption(page, '3 · Aan tafel wacht je tot de quizmaster begint', 3000, 'top');
      await hold(page, 3200);
      await game.control('start'); await game.control('open');
      await game.vote(game.players[0], 'Noor'); await game.vote(game.players[1], 'Noor');
      await expect(page.getByRole('heading', { name: 'Wie maakt van een gewone dinsdag een feestje?', exact: true })).toBeVisible();
      await snap(page, 'question');
      await caption(page, '4 · Tik op je antwoord. Per vraag kun je één keer stemmen', 3000, 'top');
      await hold(page, 3000);
      await page.getByRole('button', { name: 'Noor', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Je koos Noor' })).toBeVisible();
      await snap(page, 'voted');
      await hold(page, 2600);
    }, async (context, page) => { await page.goto(game.join); });
  },

  // Two mini-games from the phone, then the awarded points.
  async minigames(browser) {
    const game = await openRoom('Minigames voor de vrijdagavond', [{ name: 'Tussendoortjes', description: '', multiplier: 1, questions: [
      minigame('color', 'Kleurkolder', 60), minigame('banana', 'Banaanreflex', 30),
    ] }], ['Sam', 'Alex', 'Noor']);
    const noor = game.players[2];
    const read = () => game.state(noor.token);
    const tile = async (page, index) => {
      const before = (await read()).miniGame.step;
      await page.locator('.mini-grid .mini-tile').nth(index).click();
      await expect.poll(async () => (await read()).miniGame.step).toBe(before + 1);
    };
    await withRecording(browser, 'minigames', phone, async page => {
      await caption(page, 'De quizmaster zet minigames tussen de vragen', 3200, 'top');
      await game.control('start'); await game.control('open');
      await expect(page.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeVisible();
      await snap(page, 'color-ready');
      await hold(page, 3400);
      await caption(page, 'Kleurkolder: kies de kleur van de inkt, niet van het woord', 3600, 'top');
      await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
      await expect.poll(async () => (await read()).miniGame.step).toBe(1);
      await hold(page, 2000);
      for (let round = 0; round < 20; round++) {
        const state = (await read()).miniGame;
        if (state.stage === 'done') break;
        await hold(page, 650);
        await tile(page, state.ink);
        if (round === 0) await snap(page, 'color-playing');
      }
      await expect.poll(async () => (await read()).miniGame.stage).toBe('done');
      await snap(page, 'color-done');
      await caption(page, 'Klaar. Anderen zien jouw bord niet', 2800, 'top');
      await hold(page, 3000);
      await game.control('close'); await game.control('reveal');
      await expect(page.getByText(/punten voor jou/)).toBeVisible();
      await snap(page, 'color-result');
      await caption(page, 'Na de onthulling: 0 tot 3 punten, net als bij gewone vragen', 3600, 'top');
      await hold(page, 4200);
      await game.control('leaderboard'); await game.control('next'); await game.control('open');
      await expect(page.getByRole('button', { name: 'Start mijn spel', exact: true })).toBeVisible();
      await caption(page, 'Banaanreflex: tik zodra het signaal komt, niet eerder', 3600, 'top');
      await hold(page, 2200);
      await page.getByRole('button', { name: 'Start mijn spel', exact: true }).click();
      const go = page.getByRole('button', { name: '🍌 TIK!', exact: true });
      await expect(page.getByRole('button', { name: /Wacht op de banaan/ })).toBeVisible();
      await snap(page, 'banana-wait');
      await go.waitFor({ timeout: 15_000 });
      await hold(page, 350);
      await go.click();
      await expect.poll(async () => (await read()).miniGame.stage).toBe('done');
      await hold(page, 1500);
      await game.control('close'); await game.control('reveal');
      await expect(page.getByText(/punten voor jou/)).toBeVisible();
      await snap(page, 'banana-result');
      await hold(page, 3200);
    }, async (context, page) => {
      await page.goto(`${frontend}/?join=1`);
      await page.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: game.room.code, token: noor.token });
      await page.goto(game.join);
      await expect(page.getByRole('heading', { name: 'Je zit aan tafel.', exact: true })).toBeVisible();
    });
  },

  // The shared screen: voting, reveal, scores, podium and the recap.
  async 'reveal-and-recap'(browser) {
    const names = ['Sam', 'Alex', 'Mila', 'Robin'];
    const game = await openRoom('Vrijdagavond', [{ name: 'Wie kent wie?', description: '', multiplier: 1, questions: [
      question('Wie maakt van een gewone dinsdag een feestje?', { answers: ['Sam', 'Mila', 'Alex', 'Robin'] }),
      question('Welke stad was ons eerste weekendje weg?', { mode: 'trivia', correctAnswer: 'Gent', answers: ['Gent', 'Brugge', 'Antwerpen'] }),
    ] }], names);
    const [sam, alex, mila, robin] = game.players;
    await withRecording(browser, 'reveal-and-recap', tv, async page => {
      await expect(page.getByRole('heading', { name: 'Wie zit er al aan tafel?', exact: true })).toBeVisible();
      await snap(page, 'lobby');
      await caption(page, 'Aan tafel: iedereen die meedoet schuift vanzelf aan', 3000);
      await hold(page, 2600);
      await game.control('start'); await game.control('open');
      await caption(page, 'Vraag 1: iedereen stemt op de eigen telefoon', 3200);
      await hold(page, 1200);
      for (const [player, pick] of [[sam, 'Mila'], [alex, 'Mila'], [mila, 'Sam'], [robin, 'Mila']]) { await game.vote(player, pick); await hold(page, 600); }
      await snap(page, 'voted');
      await hold(page, 1200);
      await game.control('close'); await game.control('reveal');
      await expect(page.getByLabel('Stemverdeling')).toContainText('Mila');
      await snap(page, 'reveal');
      await caption(page, 'De onthulling: wie kreeg de meeste stemmen?', 3000);
      await hold(page, 3600);
      await game.control('leaderboard');
      await snap(page, 'leaderboard');
      await caption(page, 'Tussenstand na elke vraag', 2400);
      await hold(page, 2600);
      await game.control('next'); await game.control('open');
      await caption(page, 'Vraag 2 is een kennisvraag: alleen het juiste antwoord scoort', 3400);
      await hold(page, 1400);
      for (const [player, pick] of [[sam, 'Gent'], [alex, 'Brugge'], [mila, 'Gent'], [robin, 'Gent']]) { await game.vote(player, pick); await hold(page, 700); }
      await game.control('close'); await game.control('reveal');
      await hold(page, 3400);
      await game.control('leaderboard'); await game.control('finish');
      await expect(page.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible();
      await snap(page, 'podium');
      await caption(page, 'Het podium. Op de telefoon staat de hele avond in cijfers', 3200);
      await hold(page, 3600);
      await game.control('highlights');
      await expect(page.getByText('Wat jullie onthouden')).toBeVisible();
      await snap(page, 'recap');
      await caption(page, 'Daarna de hoogtepunten van de avond. Anoniem blijft anoniem', 3600);
      await hold(page, 4400);
    }, async (context, page) => { await page.goto(game.tv); });
  },

  // Four answer styles, each with its own reveal animation, on one shared screen.
  async 'reveal-styles'(browser) {
    const styles = [
      ['gameshow', 'Spelshow', 'drumroll', 'Drumroll', 'Wie kan er het slechtst een geheim bewaren?'],
      ['bubbles', 'Zeepbellen', 'race', 'Wedstrijd', 'Wie komt altijd te laat?'],
      ['wanted', 'Gezocht', 'flip', 'Kaarten omdraaien', 'Wie neemt als enige een foto van het eten?'],
      ['arcade', 'Arcade', 'slots', 'Fruitkast', 'Wie wint het volgende bordspel?'],
    ];
    const game = await openRoom('Stijlproef', [{ name: 'Elke vraag anders', description: '', multiplier: 1,
      questions: styles.map(([answerStyle, , revealStyle, , text]) =>
        question(text, { answerStyle, revealStyle, answers: ['Sam', 'Alex', 'Mila', 'Robin'] })) }], ['Sam', 'Alex', 'Mila', 'Robin']);
    await withRecording(browser, 'reveal-styles', tv, async page => {
      await game.control('start'); await game.control('open');
      for (const [index, [answerStyle, answerLabel, revealStyle, revealLabel]] of styles.entries()) {
        await expect(page.locator(`ul.answer-static.answer-${answerStyle} li.answer`)).toHaveCount(4);
        await snap(page, `${answerStyle}-question`);
        await caption(page, `Antwoordstijl: ${answerLabel}`, 2400);
        await hold(page, 2200);
        const votes = ['Mila', 'Sam', 'Mila', 'Robin'];
        for (const [voter, player] of game.players.entries()) { await game.vote(player, votes[voter]); await hold(page, 120); }
        await game.control('close'); await game.control('reveal');
        await expect(page.locator(`.reveal-stage.reveal-${revealStyle}`)).toBeVisible();
        await caption(page, `Onthulling: ${revealLabel}`, 3000);
        await snap(page, `${revealStyle}-reveal`);
        await hold(page, 3200);
        await expect(page.getByText(/Winnaar: Mila/)).toBeVisible({ timeout: 12_000 });
        await snap(page, `${revealStyle}-result`);
        await hold(page, 900);
        if (index < styles.length - 1) { await game.control('leaderboard'); await game.control('next'); await game.control('open'); }
      }
    }, async (context, page) => { await page.goto(game.tv); });
  },

  // The quizmaster's editor: styles, preview and the mini-game library.
  async editor(browser) {
    await withRecording(browser, 'editor', desktop, async page => {
      await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
      await expect(page.getByLabel('Quiztitel', { exact: true })).toBeVisible();
      await caption(page, 'De quizmaster stelt rondes en vragen samen in de bibliotheek', 3400);
      await page.getByLabel('Quiztitel', { exact: true }).pressSequentially('Vrijdagavond', { delay: record ? 90 : 0 });
      await hold(page, 800);
      const display = page.getByRole('group', { name: 'Weergave en onthulling', exact: true });
      await display.scrollIntoViewIfNeeded();
      await page.getByLabel('Antwoordweergave').first().selectOption('gameshow');
      await page.getByLabel('Onthulanimatie').first().selectOption('podium');
      await caption(page, 'Kies hoe antwoorden eruitzien en hoe de uitslag wordt onthuld', 3600);
      await snap(page, 'editor-styles');
      await hold(page, 3000);
      await page.getByRole('button', { name: 'Speel onthulling af' }).click();
      await expect(page.locator('.reveal-stage.reveal-podium')).toBeVisible();
      await snap(page, 'editor-preview');
      await hold(page, 4600);
      await page.getByLabel('Rondenaam', { exact: true }).fill('Wie kent wie?');
      await page.getByLabel('Vraag 1', { exact: true }).pressSequentially('Wie maakt van een gewone dinsdag een feestje?', { delay: record ? 40 : 0 });
      await snap(page, 'editor-question');
      await hold(page, 1400);
      await page.getByText('Minigame toevoegen · 10', { exact: true }).click();
      await page.getByRole('combobox', { name: 'Spel uit de bibliotheek', exact: true }).selectOption('color');
      await snap(page, 'editor-minigames');
      await caption(page, 'Voeg minigames toe uit de bibliotheek van tien spellen', 3400);
      await hold(page, 3000);
      await page.getByRole('combobox', { name: 'Invoegen op positie', exact: true }).selectOption('end');
      await page.getByRole('button', { name: 'Voeg dit spel toe', exact: true }).click();
      await expect(page.getByLabel('Vraag 2', { exact: true })).toHaveValue('Kleurkolder');
      await page.getByLabel('Vraag 2', { exact: true }).scrollIntoViewIfNeeded();
      await snap(page, 'editor-added');
      await hold(page, 3000);
      await page.getByRole('button', { name: 'Voorbeeld', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Quizvoorbeeld' })).toContainText('Kleurkolder');
      await snap(page, 'editor-preview-quiz');
      await caption(page, 'Bekijk het voorbeeld voordat je publiceert', 3000);
      await hold(page, 3600);
    }, async (context, page) => {
      await loginContext(context);
      await page.goto(`${frontend}/?host=dashboard`);
      await expect(page.getByRole('button', { name: 'Nieuwe quiz', exact: true })).toBeVisible();
    });
  },

  // The administrator console: usage, quizmaster requests and appearance.
  async admin(browser) {
    const requests = [
      ['lisa-quizavond', 'Ik organiseer elke maand een quizavond voor mijn vriendengroep.'],
      ['tom-teamuitje', 'Voor het teamuitje van onze afdeling wil ik een eigen quiz maken.'],
    ].map(([name, message]) => [record ? name : `dry-${name}`, message]);
    for (const [name, message] of requests)
      await api('/host/account/request', 'POST', { name, password: randomBytes(9).toString('hex'), message });
    await withRecording(browser, 'admin', desktop, async page => {
      await expect(page.getByRole('heading', { name: 'Gebruik in één oogopslag' })).toBeVisible();
      await snap(page, 'overview');
      await caption(page, 'Het beheerpaneel toont alleen aantallen, nooit quizinhoud of spelersnamen', 3800);
      await hold(page, 4200);
      await page.getByRole('button', { name: 'Aanvragen bekijken' }).click();
      await expect(page.getByRole('tab', { name: /Aanvragen/, selected: true })).toBeVisible();
      const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: requests[0][0] }) });
      await expect(row).toBeVisible();
      await snap(page, 'requests');
      await caption(page, 'Quizmasters vragen toegang aan. Jij beslist wie quizzen mag organiseren', 3800);
      await hold(page, 3800);
      page.once('dialog', dialog => void dialog.accept());
      await row.getByRole('button', { name: `Keur ${requests[0][0]} goed` }).click();
      await expect(page.getByRole('status').filter({ hasText: `${requests[0][0]} is nu quizmaster.` })).toBeVisible();
      await snap(page, 'approved');
      await hold(page, 2400);
      page.once('dialog', dialog => void dialog.accept());
      await page.getByRole('button', { name: `Wijs ${requests[1][0]} af` }).click();
      await expect(page.getByText('Geen openstaande aanvragen.')).toBeVisible();
      await hold(page, 2200);
      await page.getByRole('tab', { name: 'Quizmasters' }).click();
      await snap(page, 'quizmasters');
      await caption(page, 'Goedgekeurd of afgewezen, ook later nog in te trekken', 3200);
      await hold(page, 3400);
      await page.getByRole('tab', { name: 'Weergave' }).click();
      await page.getByText('Huisstijl aanpassen', { exact: true }).click();
      await expect(page.getByLabel('Huisstijlvoorbeeld')).toBeVisible();
      await snap(page, 'appearance');
      await caption(page, 'Huisstijl: kleuren, lettertype en afronding, met voorbeeld', 3400);
      await hold(page, 2600);
      await page.getByLabel('Afronding (px)').fill('18');
      await hold(page, 2800);
    }, async (context, page) => {
      await loginContext(context);
      await page.goto(`${frontend}/?host=admin`);
      await expect(page.getByRole('heading', { name: 'Gebruik in één oogopslag' })).toBeVisible();
    });
  },
};

async function main() {
  const names = only ?? Object.keys(scenarios);
  for (const name of names) if (!scenarios[name]) throw new Error(`Unknown video "${name}". Choose from: ${Object.keys(scenarios).join(', ')}`);
  const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
  if (!dry && spawnSync(ffmpeg, ['-version']).status !== 0) {
    throw new Error('FFmpeg is required for MP4 encoding. Install it or set FFMPEG_PATH to its executable.');
  }
  launch(process.execPath, [path.join(root, 'node_modules', 'azurite', 'dist', 'src', 'table', 'main.js'),
    '--silent', '--inMemoryPersistence', '--tablePort', String(storagePort)], { AZURITE_ACCOUNTS: `quizdemo:${storageKey}` });
  await waitFor(() => reachable(storagePort), 'Azurite');
  launch('dotnet', ['run', '--project', 'server', '--artifacts-path', '.artifacts\\demo', '--no-launch-profile', '--', '--urls', backend], {
    ASPNETCORE_ENVIRONMENT: 'Development', FRIENDSQUIZ_HOST_KEY: hostKey,
    FRIENDSQUIZ_STORAGE_CONNECTION: `DefaultEndpointsProtocol=http;AccountName=quizdemo;AccountKey=${storageKey};TableEndpoint=http://127.0.0.1:${storagePort}/quizdemo`,
  });
  launch(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', '15273', '--strictPort'],
    { FRIENDSQUIZ_BACKEND: backend });
  await waitFor(() => ok(`${backend}/health`), 'The API');
  await waitFor(() => ok(frontend), 'The Vite server');
  await api('/host/login', 'POST', { key: hostKey });
  await mkdir(out, { recursive: true });

  const browser = await chromium.launch();
  try {
    for (const name of names) {
      current = name;
      record = false;
      console.log(`Dry-run: ${name}`);
      await scenarios[name](browser);
      if (dry) continue;
      record = true;
      console.log(`Recording: ${name}`);
      await scenarios[name](browser);
      const size = (await stat(path.join(out, `${name}.webm`))).size;
      if (size < 20_000) throw new Error(`${name}.webm is unexpectedly small (${size} bytes).`);
      console.log(`${name}.webm: ${(size / 1024).toFixed(0)} KB`);
      const encoded = spawnSync(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y',
        '-i', path.join(out, `${name}.webm`), '-an', '-vf', 'fps=24', '-c:v', 'libx264',
        '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart',
        path.join(out, `${name}.mp4`)], { stdio: 'inherit' });
      if (encoded.status !== 0) throw new Error(`FFmpeg could not encode ${name}.mp4`, { cause: encoded.error });
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(stopAll);
process.on('exit', stopAll);
