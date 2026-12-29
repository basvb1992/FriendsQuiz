import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { Quiz, QuizQuestion, RoomAccess, SavedQuiz, Theme } from '../client/src/api';
import type { Language } from '../client/src/language';
import type { StartGuideState } from '../client/src/startGuideState';
import { fakeSenderSdk, namespace, senderScript } from './cast-fixtures';
import { ContrastAudit } from './contrast-helper';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const access = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const themes: Theme[] = ['party', 'neon', 'classic', 'contrast', 'lounge'];
const teams = ['Team rood', 'Team blauw'];
const codeNotice = 'Eenmalige tv-code';

// Players join like real phones do: without the host's session.
const test = base.extend<{ crowd: APIRequestContext }>({
  crowd: async ({ playwright, baseURL }, use) => {
    const context = await playwright.request.newContext({ baseURL });
    await use(context);
    await context.dispose();
  },
});
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const question = (text: string, extra: Partial<QuizQuestion> = {}): QuizQuestion => ({
  text, mode: 'majority', seconds: 60, doublePoints: false, unanimityBonus: false, answers: ['A', 'B'], excludedNames: [], ...extra,
});
const audioQuestion = question('Welk geluid hoor je?', {
  mode: 'trivia', seconds: 30, answers: ['Toon', 'Stilte'], correctAnswer: 'Toon',
  media: { kind: 'audio', url: 'https://music.example.test/quiz-tone.wav', description: 'Een muziekfragment', fragmentStartSeconds: 2 },
});
const quizOf = (extra: Partial<Quiz> = {}, questions: QuizQuestion[] = [question('Wie komt altijd te laat?')]): Quiz => ({
  title: `Startgids ${Math.random().toString(36).slice(2, 7)}`, theme: 'party', draft: false, anonymous: true, hostVotes: false,
  doubleFinale: false, lobbyMusic: { mode: 'off' },
  rounds: [{ name: 'Ronde 1', description: 'Even opwarmen aan tafel.', multiplier: 1, questions }],
  ...extra,
});

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
}

async function save(request: APIRequestContext, quiz: Quiz): Promise<SavedQuiz> {
  await login(request);
  const created = await request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(created.status(), await created.text()).toBe(200);
  return created.json();
}

async function prepare(request: APIRequestContext, quiz: Quiz = quizOf()) {
  const saved = await save(request, quiz);
  const removeQuiz = () => request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  const opened = await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  if (opened.status() !== 200) {
    await removeQuiz();
    throw new Error(`Opening the room failed: ${opened.status()} ${await opened.text()}`);
  }
  const room: RoomAccess = await opened.json();
  const cleanup = async () => {
    await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await removeQuiz();
  };
  return { saved, room, cleanup };
}

async function join(crowd: APIRequestContext, room: RoomAccess, name: string, team?: string) {
  const joined = await crowd.post(`/api/rooms/${room.code}/join`, { headers: csrf, data: { name } });
  expect(joined.status(), await joined.text()).toBe(200);
  const token: string = (await joined.json()).token;
  if (team) {
    const chosen = await crowd.post(`/api/rooms/${room.code}/team`, { headers: access(token), data: { name: team } });
    expect(chosen.status(), await chosen.text()).toBe(204);
  }
  return token;
}

async function ready(crowd: APIRequestContext, room: RoomAccess, token: string) {
  const response = await crowd.post(`/api/rooms/${room.code}/ready`, { headers: access(token), data: { ready: true } });
  expect(response.ok(), await response.text()).toBe(true);
}

type OpenOptions = { guide?: StartGuideState | null; language?: Language };

// Opens the host page the way a returning quizmaster sees it. The saved guide state wins over the injected one,
// so a reload keeps whatever the host did.
async function openHost(page: Page, request: APIRequestContext, room: RoomAccess, { guide = null, language = 'nl' }: OpenOptions = {}) {
  await page.context().addCookies((await request.storageState()).cookies);
  await page.addInitScript(({ code, host, display, language, guide }) => {
    localStorage.setItem('friendsquiz:language', language);
    localStorage.setItem(`friendsquiz:host:${code}`, host);
    localStorage.setItem(`friendsquiz:display:${code}`, display);
    const slot = `roundmates:startguide:${code}`;
    if (guide && sessionStorage.getItem(slot) === null) sessionStorage.setItem(slot, JSON.stringify(guide));
  }, { code: room.code, host: room.hostToken, display: room.screenToken, language, guide });
  await page.goto(`/?host=${room.code}`);
}

const guideOf = (page: Page, name = 'Voordat jullie beginnen') => page.getByRole('region', { name, exact: true });
const heading = (guide: Locator) => guide.getByRole('heading', { level: 3 });
const chips = (guide: Locator) => guide.locator('.guide-progress > li');
// Six steps must stay on a single row inside the panel's content box, however narrow the screen is.
async function expectOneChipRow(guide: Locator, name: string) {
  const row = await chips(guide).evaluateAll(all => {
    const panel = all[0].closest('.start-guide')!;
    return {
      rows: new Set(all.map(chip => Math.round(chip.getBoundingClientRect().top))).size,
      right: Math.max(...all.map(chip => chip.getBoundingClientRect().right)),
      limit: panel.getBoundingClientRect().right - parseFloat(getComputedStyle(panel).paddingRight),
    };
  });
  expect(row.rows, `${name}: one row of chips`).toBe(1);
  expect(row.right, `${name}: chips stay inside the panel`).toBeLessThanOrEqual(row.limit + 0.5);
}
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const radio = (guide: Locator, title: string) => guide.getByRole('radio', { name: title, exact: true });
const choose = (guide: Locator, title: string) => radio(guide, title).check();
const reopen = (page: Page, name = 'Open de startgids') => button(page, name);
const codeNotices = (scope: Page | Locator) => scope.getByRole('status').filter({ hasText: codeNotice });
const proceed = (guide: Locator, name = 'Volgende stap') => button(guide, name);

async function openMenu(page: Page) {
  await button(page, 'Meer opties').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

type FakeSender = { sent: { ns: string; message: { type: string; room: string; code: string } }[]; ended: boolean[] };
const fakeSender = (page: Page) => page.evaluate(() => (window as unknown as { __fakeSender: FakeSender }).__fakeSender);
const sdk = (page: Page) => page.route(senderScript, route => route.fulfill({ contentType: 'text/javascript', body: fakeSenderSdk }));

test('creating a room opens the guide and it only continues once the TV choice is made', async ({ page }) => {
  await page.goto('/?host=new');
  await page.getByLabel('Quizmastersleutel').fill(key);
  await page.getByLabel('Vraag', { exact: true }).fill('Wie komt altijd te laat?');
  await button(page, 'Kamer aanmaken').click();
  const guide = guideOf(page);
  await expect(guide).toBeVisible();
  const code = new URL(page.url()).searchParams.get('host')!;
  try {
    await expect(chips(guide)).toContainText(['Scherm', 'Aanschuiven', 'Geluid', 'Regels', 'Controle']);
    await expect(chips(guide).first()).toHaveAttribute('aria-current', 'step');
    await expect(chips(guide).first()).toHaveAttribute('data-state', 'current');
    await expect(chips(guide).nth(1)).toHaveAttribute('data-state', 'todo');
    await expect(heading(guide)).toContainText('Stap 1 van 5');
    await expect(heading(guide)).toContainText('Welk scherm gebruiken jullie?');
    await expect(guide.getByRole('radio')).toHaveCount(4);
    for (const title of ['Alleen telefoons', 'Adres in de tv-browser', 'Chrome-tabblad casten', 'Chromecast-koppeling']) {
      await expect(radio(guide, title)).not.toBeChecked();
    }
    await expect(radio(guide, 'Chrome-tabblad casten')).toHaveAccessibleDescription('Werkt met elke Chromecast of tv met Google Cast.');

    await expect(proceed(guide)).toBeDisabled();
    await expect(proceed(guide)).toHaveAccessibleDescription('Kies eerst hoe de tv meedoet.');
    await expect(guide.getByText('Kies eerst hoe de tv meedoet.')).toBeVisible();

    await choose(guide, 'Alleen telefoons');
    await expect(guide.getByText('Dat werkt prima.')).toBeVisible();
    await expect(proceed(guide)).toBeEnabled();
    await expect(guide.getByText('Kies eerst hoe de tv meedoet.')).toHaveCount(0);
    await choose(guide, 'Adres in de tv-browser');
    await expect(guide.locator('.guide-code')).toHaveText(`${new URL(page.url()).host}/tv`);
    await choose(guide, 'Chrome-tabblad casten');
    const link = guide.getByRole('link', { name: 'Open het tv-tabblad' });
    await expect(link).toHaveAttribute('href', new RegExp(`^/\\?screen=${code}#.+`));
    await expect(link).toHaveAttribute('target', '_blank');
    await choose(guide, 'Chromecast-koppeling');
    await expect(button(guide, 'Verbind met Chromecast')).toBeVisible();

    await proceed(guide).click();
    await expect(heading(guide)).toContainText('Stap 2 van 5');
    await expect(heading(guide)).toBeFocused();
    await expect(chips(guide).first()).toHaveAttribute('data-state', 'done');
    await page.reload();
    await expect(heading(guide)).toContainText('Stap 2 van 5');
    await button(guide, 'Vorige stap').click();
    await expect(radio(guide, 'Chromecast-koppeling')).toBeChecked();
  } finally {
    await page.request.delete(`/api/host/sessions/${code}`, { headers: csrf });
  }
});

test('the browser choice issues a one-time code that pairs a TV opened at /tv', async ({ page, request, browser, baseURL }) => {
  const { room, cleanup } = await prepare(request);
  const tvContext = await browser.newContext({ baseURL });
  try {
    await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
    const guide = guideOf(page);
    await choose(guide, 'Adres in de tv-browser');
    await button(guide, 'Maak een eenmalige tv-code').click();
    await expect(codeNotices(guide)).toHaveCount(1);
    const notice = codeNotices(guide);
    await expect(notice.locator('strong').first()).toHaveText(room.code);
    const pairing = notice.locator('strong').last();
    await expect(pairing).toHaveText(/^[A-Z0-9]{8}$/);
    await expect(notice.getByRole('link')).toHaveAttribute('href', '/tv');
    const first = await pairing.innerText();
    await button(guide, 'Maak een eenmalige tv-code').click();
    await expect(pairing).not.toHaveText(first);
    await expect(codeNotices(guide)).toHaveCount(1);

    const tv = await tvContext.newPage();
    await tv.goto('/tv');
    await tv.getByLabel('Kamercode').fill(room.code);
    await tv.getByText('Handmatig koppelen met tv-code').click();
    await tv.getByLabel('Tv-code').fill('00000000');
    await button(tv, 'Koppel scherm').click();
    await expect(tv.getByRole('alert')).toHaveText('De tv-code is onjuist, verlopen of al gebruikt.');
    await tv.getByLabel('Tv-code').fill(await pairing.innerText());
    await button(tv, 'Koppel scherm').click();
    await expect(tv.getByText('Live', { exact: true })).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();

    // The code stays on screen after the host leaves the TV step, but no longer inside the guide.
    await proceed(guide).click();
    await expect(heading(guide)).toContainText('Laat iedereen aanschuiven');
    await expect(codeNotices(guide)).toHaveCount(0);
    await expect(codeNotices(page)).toHaveCount(1);
    await button(page, 'Code verbergen').click();
    await expect(codeNotices(page)).toHaveCount(0);
  } finally {
    await tvContext.close();
    await cleanup();
  }
});

test('the tab choice opens the TV screen in its own tab', async ({ page, request }) => {
  const { room, cleanup } = await prepare(request);
  try {
    await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
    const guide = guideOf(page);
    await choose(guide, 'Chrome-tabblad casten');
    const link = guide.getByRole('link', { name: 'Open het tv-tabblad' });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(guide.getByText('Open in dat tabblad (niet in dit tabblad)')).toBeVisible();
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    await expect(tab.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible();
    expect(new URL(tab.url()).searchParams.get('screen')).toBe(room.code);
    await expect(codeNotices(page)).toHaveCount(0);
  } finally {
    await cleanup();
  }
});

test.describe('Chromecast', () => {
  test('the built-in integration connects, pairs the receiver and can be stopped', async ({ page, request, browser, baseURL, crowd }) => {
    const { room, cleanup } = await prepare(request);
    const receiverContext = await browser.newContext({ baseURL });
    try {
      await join(crowd, room, 'Mila');
      await sdk(page);
      await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
      const guide = guideOf(page);
      await choose(guide, 'Chromecast-koppeling');
      await expect(guide.getByText('Herlaad je deze pagina? Verbind dan opnieuw.')).toBeVisible();
      await button(guide, 'Verbind met Chromecast').click();
      await expect(guide.getByText('Verbonden met Woonkamer')).toBeVisible();
      await expect(codeNotices(page)).toHaveCount(0);

      const { sent } = await fakeSender(page);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toEqual({ ns: namespace, message: { type: 'pair', room: room.code, code: expect.stringMatching(/^[A-Z0-9]{8}$/) } });
      const tv = await receiverContext.newPage();
      await tv.goto('/cast-receiver/?test=1');
      const paired = await tv.evaluate(message => (window as unknown as { __roundmatesCastPair: (message: unknown) => Promise<boolean> }).__roundmatesCastPair(message), sent[0].message);
      expect(paired).toBe(true);
      await expect(tv.locator('.room-code')).toHaveText(room.code);
      await expect(tv.getByText('Mila')).toBeVisible();

      await button(guide, 'Stop casten').click();
      await expect(button(guide, 'Verbind met Chromecast')).toBeVisible();
      expect((await fakeSender(page)).ended).toEqual([true]);
      await page.reload();
      await expect(radio(guide, 'Chromecast-koppeling')).toBeChecked();
      await expect(button(guide, 'Verbind met Chromecast')).toBeVisible();
    } finally {
      await receiverContext.close();
      await cleanup();
    }
  });

  test('a server without a Cast application points the host to the tab option', async ({ page, request }) => {
    const { room, cleanup } = await prepare(request);
    try {
      await page.route('**/api/cast/config', route => route.fulfill({ json: { enabled: false, applicationId: null, namespace } }));
      await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
      const guide = guideOf(page);
      await choose(guide, 'Chromecast-koppeling');
      await expect(guide.getByText('Rechtstreeks casten staat op deze server nog niet aan.')).toBeVisible();
      await expect(button(guide, 'Verbind met Chromecast')).toHaveCount(0);
      await button(guide, 'Kies Chrome-tabblad casten').click();
      await expect(radio(guide, 'Chrome-tabblad casten')).toBeChecked();
      await expect(guide.getByRole('link', { name: 'Open het tv-tabblad' })).toBeVisible();
    } finally {
      await cleanup();
    }
  });

  test('a browser that cannot cast points the host to the tab option', async ({ browser, baseURL, request }) => {
    const { room, cleanup } = await prepare(request);
    const context = await browser.newContext({ baseURL, userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0' });
    try {
      const page = await context.newPage();
      await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
      const guide = guideOf(page);
      await choose(guide, 'Chromecast-koppeling');
      await expect(guide.getByText('Rechtstreeks casten werkt niet in deze browser.')).toBeVisible();
      await expect(button(guide, 'Verbind met Chromecast')).toHaveCount(0);
      await button(guide, 'Kies Chrome-tabblad casten').click();
      await expect(radio(guide, 'Chrome-tabblad casten')).toBeChecked();
      await expect(guide.getByRole('link', { name: 'Open het tv-tabblad' })).toBeVisible();
    } finally {
      await context.close();
      await cleanup();
    }
  });
});

test.describe('skipping, reopening and finishing', () => {
  test('a skipped guide stays closed, keeps its place and comes back where it was', async ({ page, request }) => {
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room, { guide: { open: true, step: 'join', tv: 'tab' } });
      const guide = guideOf(page);
      await expect(heading(guide)).toContainText('Stap 2 van 5');
      await button(guide, 'Sla de startgids over').click();
      await expect(guide).toHaveCount(0);
      await expect(reopen(page)).toBeFocused();
      await expect(page.getByText('Scherm, geluid en spelregels op een rij.')).toBeVisible();
      await page.reload();
      await expect(reopen(page)).toBeVisible();
      await expect(guide).toHaveCount(0);

      await reopen(page).click();
      await expect(heading(guide)).toContainText('Stap 2 van 5');
      await expect(heading(guide)).toBeFocused();
      await expect(reopen(page)).toHaveCount(0);
      await button(guide, 'Vorige stap').click();
      await expect(radio(guide, 'Chrome-tabblad casten')).toBeChecked();
    } finally {
      await cleanup();
    }
  });

  test('finishing the guide returns to the lobby and keeps the screen choice', async ({ page, request }) => {
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room, { guide: { open: true, step: 'ready', tv: 'browser' } });
      const guide = guideOf(page);
      await expect(heading(guide)).toContainText('Stap 5 van 5');
      await expect(guide.getByText('Alles klaar? Druk op de startknop onderaan zodra iedereen er is.')).toBeVisible();
      await expect(proceed(guide)).toHaveCount(0);
      await button(guide, 'Klaar, naar de lobby').click();
      await expect(guide).toHaveCount(0);
      await expect(reopen(page)).toBeFocused();
      await reopen(page).click();
      await expect(heading(guide)).toContainText('Stap 1 van 5');
      await expect(radio(guide, 'Adres in de tv-browser')).toBeChecked();
    } finally {
      await cleanup();
    }
  });

  test('without an invitation the guide is closed and can still be opened on demand', async ({ page, request }) => {
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room);
      await expect(reopen(page)).toBeVisible();
      await expect(guideOf(page)).toHaveCount(0);
      await reopen(page).click();
      await expect(heading(guideOf(page))).toContainText('Stap 1 van 4');
    } finally {
      await cleanup();
    }
  });

  test('the guide belongs to the host lobby and leaves once the game starts', async ({ page, request, browser, baseURL, crowd }) => {
    const { room, cleanup } = await prepare(request);
    const playerContext = await browser.newContext({ baseURL });
    try {
      const anna = await join(crowd, room, 'Anna');
      await join(crowd, room, 'Bram');
      const player = await playerContext.newPage();
      await player.addInitScript(({ code, token }) => {
        localStorage.setItem('friendsquiz:language', 'nl');
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        sessionStorage.setItem(`roundmates:startguide:${code}`, JSON.stringify({ open: true, step: 'tv', tv: null }));
      }, { code: room.code, token: anna });
      await player.goto(`/?room=${room.code}`);
      await expect(player.getByRole('heading', { name: 'Je zit aan tafel.' })).toBeVisible();
      await expect(guideOf(player)).toHaveCount(0);
      await expect(reopen(player)).toHaveCount(0);

      await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: 'phones' } });
      await expect(guideOf(page)).toBeVisible();
      const started = await request.post(`/api/rooms/${room.code}/control`, { headers: access(room.hostToken), data: { action: 'start' } });
      expect(started.status(), await started.text()).toBe(204);
      await expect(player.getByRole('heading', { name: 'Je zit aan tafel.' })).toHaveCount(0, { timeout: 15_000 });
      await expect(guideOf(page)).toHaveCount(0, { timeout: 15_000 });
      await expect(reopen(page)).toHaveCount(0);
    } finally {
      await playerContext.close();
      await cleanup();
    }
  });

  test('starting a saved quiz from the library opens the guide as well', async ({ page, request }) => {
    const saved = await save(request, quizOf());
    let code: string | null = null;
    try {
      await page.context().addCookies((await request.storageState()).cookies);
      await page.goto('/?host=dashboard');
      const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: saved.quiz.title, exact: true }) });
      await button(row, 'Spelen').click();
      await expect(guideOf(page)).toBeVisible();
      code = new URL(page.url()).searchParams.get('host');
      expect(code).toBeTruthy();
    } finally {
      if (code) await request.delete(`/api/host/sessions/${code}`, { headers: csrf });
      await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    }
  });
});

type Scenario = {
  name: string; quiz: () => Quiz; phones: string[]; browser: string[]; sound: string[]; silent: string[];
};
const quiet = ['Scherm', 'Aanschuiven', 'Regels', 'Controle'];
const loud = ['Scherm', 'Aanschuiven', 'Geluid', 'Regels', 'Controle'];
const tvVolume = 'Zet het tv-volume zo hoog dat de achterste stoel alles verstaat.';
const keyS = 'Zet op het tv-scherm het geluid aan met de toets S';
const lobbyTap = 'De wachtmuziek begint pas na één tik op de muziekspeler.';
const mediaTip = 'In deze quiz zitten afbeeldingen, geluid of video.';
const spotifyTip = 'Bij Spotify start en regel je het geluid in Spotify zelf.';
const scenarios: Scenario[] = [
  { name: 'no music, media or teams', quiz: () => quizOf(), phones: quiet, browser: loud, sound: [tvVolume, keyS], silent: [lobbyTap, mediaTip, spotifyTip] },
  { name: 'teams', quiz: () => quizOf({ teams }), phones: ['Scherm', 'Aanschuiven', 'Teams', 'Regels', 'Controle'],
    browser: ['Scherm', 'Aanschuiven', 'Geluid', 'Teams', 'Regels', 'Controle'], sound: [tvVolume], silent: [lobbyTap, mediaTip] },
  { name: 'an audio question', quiz: () => quizOf({}, [question('Wie komt altijd te laat?'), audioQuestion]), phones: loud, browser: loud,
    sound: [tvVolume, mediaTip], silent: [lobbyTap, spotifyTip] },
  { name: 'the default lobby music', quiz: () => quizOf({ lobbyMusic: { mode: 'default' } }), phones: loud, browser: loud,
    sound: [tvVolume, keyS, lobbyTap], silent: [mediaTip, spotifyTip] },
  { name: 'a Spotify playlist', quiz: () => quizOf({ lobbyMusic: { mode: 'spotify', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M' } }),
    phones: loud, browser: loud, sound: [tvVolume, spotifyTip], silent: [lobbyTap, mediaTip] },
];

test.describe('steps that only appear when they matter', () => {
  for (const scenario of scenarios) {
    test(`${scenario.name}: the steps follow the quiz and the screen choice`, async ({ page, request }) => {
      const { room, cleanup } = await prepare(request, scenario.quiz());
      try {
        await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
        const guide = guideOf(page);
        await expect(chips(guide)).toContainText(scenario.phones);
        await choose(guide, 'Adres in de tv-browser');
        await expect(chips(guide)).toContainText(scenario.browser);
        const soundAt = scenario.browser.indexOf('Geluid');
        for (let step = 0; step < soundAt; step++) await proceed(guide).click();
        await expect(heading(guide)).toContainText('Geluid en muziek');
        for (const text of scenario.sound) await expect(guide.getByText(text)).toBeVisible();
        for (const text of scenario.silent) await expect(guide.getByText(text)).toHaveCount(0);
        for (let step = 0; step < soundAt; step++) await button(guide, 'Vorige stap').click();
        await choose(guide, 'Alleen telefoons');
        await expect(chips(guide)).toContainText(scenario.phones);
      } finally {
        await cleanup();
      }
    });
  }

  test('a saved step that no longer applies moves on to the next one', async ({ page, request }) => {
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room, { guide: { open: true, step: 'sound', tv: 'phones' } });
      const guide = guideOf(page);
      await expect(heading(guide)).toContainText('Stap 3 van 4');
      await expect(heading(guide)).toContainText('Leg de spelregels uit');
      await expect(chips(guide).nth(2)).toHaveAttribute('aria-current', 'step');
    } finally {
      await cleanup();
    }
  });
});

test.describe('the steps show what is happening at the table', () => {
  test('the join step shows the code, counts the table live and copies the link', async ({ page, request, crowd, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room, { guide: { open: true, step: 'join', tv: 'phones' } });
      const guide = guideOf(page);
      const minimum = guide.getByText('Starten kan zodra er minstens twee spelers zijn.');
      await expect(heading(guide)).toContainText('Laat iedereen aanschuiven');
      await expect(guide.locator('.guide-code')).toHaveText(room.code);
      await expect(guide.getByText('Iedereen scant de QR-code in de lobby hieronder.')).toBeVisible();
      await expect(guide.getByText('Zonder camera? Ga naar')).toBeVisible();
      await expect(guide.getByText('Speel je zelf mee?')).toHaveCount(0);
      await expect(guide.getByText('Nu aan tafel: 0')).toBeVisible();
      await expect(minimum).toBeVisible();
      await join(crowd, room, 'Anna');
      await expect(guide.getByText('Nu aan tafel: 1')).toBeVisible({ timeout: 15_000 });
      await expect(minimum).toBeVisible();
      await join(crowd, room, 'Bram');
      await expect(guide.getByText('Nu aan tafel: 2')).toBeVisible({ timeout: 15_000 });
      await expect(minimum).toHaveCount(0);

      await button(guide, 'Kopieer de deelnemerslink').click();
      await expect(guide.getByRole('status')).toHaveText('Deelnemerslink gekopieerd.');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(page.url()).origin}/?room=${room.code}`);

      await button(guide, 'Vorige stap').click();
      await choose(guide, 'Adres in de tv-browser');
      await proceed(guide).click();
      await expect(guide.getByText('Iedereen scant de QR-code op de tv of in de lobby hieronder.')).toBeVisible();
    } finally {
      await cleanup();
    }
  });

  test('the join link can be shared, and falls back to copying when sharing fails', async ({ page, request, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      const share = { mode: 'ok', calls: [] as unknown[] };
      (window as unknown as { __share: typeof share }).__share = share;
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: unknown) => {
          share.calls.push(data);
          if (share.mode === 'abort') throw new DOMException('Cancelled', 'AbortError');
          if (share.mode === 'fail') throw new DOMException('Blocked', 'NotAllowedError');
        },
      });
    });
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room, { guide: { open: true, step: 'join', tv: 'phones' } });
      const guide = guideOf(page);
      const link = `${new URL(page.url()).origin}/?room=${room.code}`;
      const mode = (value: string) => page.evaluate(next => { (window as unknown as { __share: { mode: string } }).__share.mode = next; }, value);
      const calls = () => page.evaluate(() => (window as unknown as { __share: { calls: unknown[] } }).__share.calls);

      await button(guide, 'Deel de deelnemerslink').click();
      await expect.poll(calls).toEqual([{ title: 'Roundmates', text: 'Doe mee met onze quiz!', url: link }]);
      await expect(guide.getByRole('status')).toHaveCount(0);

      await mode('abort');
      await button(guide, 'Deel de deelnemerslink').click();
      await expect.poll(async () => (await calls()).length).toBe(2);
      await expect(guide.getByRole('status')).toHaveCount(0);
      await expect(guide.getByRole('alert')).toHaveCount(0);

      await mode('fail');
      await button(guide, 'Deel de deelnemerslink').click();
      await expect(guide.getByRole('status')).toHaveText('Deelnemerslink gekopieerd.');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
    } finally {
      await cleanup();
    }
  });

  test('without a share sheet only copying is offered, and a refused copy points to the room code', async ({ page, request }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true, value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
      });
    });
    const { room, cleanup } = await prepare(request);
    try {
      await openHost(page, request, room, { guide: { open: true, step: 'join', tv: 'phones' } });
      const guide = guideOf(page);
      await expect(button(guide, 'Kopieer de deelnemerslink')).toBeVisible();
      await expect(guide.getByRole('button', { name: 'Deel de deelnemerslink' })).toHaveCount(0);
      await button(guide, 'Kopieer de deelnemerslink').click();
      await expect(guide.getByRole('alert')).toHaveText('Kopiëren lukt hier niet. Laat iedereen de kamercode invullen.');
    } finally {
      await cleanup();
    }
  });

  test('the teams step counts every team and flags uneven teams', async ({ page, request, crowd }) => {
    const { room, cleanup } = await prepare(request, quizOf({ teams }));
    try {
      await join(crowd, room, 'Anna');
      const bram = await join(crowd, room, 'Bram');
      await join(crowd, room, 'Cato');
      await openHost(page, request, room, { guide: { open: true, step: 'teams', tv: 'phones' } });
      const guide = guideOf(page);
      const row = (team: string) => guide.getByRole('listitem').filter({ hasText: team });
      const uneven = guide.getByText('De teams zijn ongelijk.');
      const move = (token: string, team: string) => crowd.post(`/api/rooms/${room.code}/team`, { headers: access(token), data: { name: team } });
      await expect(heading(guide)).toContainText('Teams verdelen');
      // Joining players are spread over the teams, so the two sizes start out level.
      await expect(row('Team rood')).toHaveText('Team rood: 2');
      await expect(row('Team blauw')).toHaveText('Team blauw: 1');
      await expect(uneven).toHaveCount(0);
      expect((await move(bram, 'Team rood')).status()).toBe(204);
      await expect(row('Team rood')).toHaveText('Team rood: 3', { timeout: 15_000 });
      await expect(row('Team blauw')).toHaveText('Team blauw: 0');
      await expect(uneven).toBeVisible();
      expect((await move(bram, 'Team blauw')).status()).toBe(204);
      await expect(row('Team blauw')).toHaveText('Team blauw: 1', { timeout: 15_000 });
      await expect(uneven).toHaveCount(0);
    } finally {
      await cleanup();
    }
  });

  test('the rules step reports how many players say they are ready', async ({ page, request, crowd }) => {
    const { room, cleanup } = await prepare(request);
    try {
      const anna = await join(crowd, room, 'Anna');
      await openHost(page, request, room, { guide: { open: true, step: 'rules', tv: 'phones' } });
      const guide = guideOf(page);
      await expect(heading(guide)).toContainText('Leg de spelregels uit');
      await expect(guide.getByText('Nu hebben 0 van 1 speler aangegeven dat ze klaar zitten.')).toBeVisible();
      await join(crowd, room, 'Bram');
      await expect(guide.getByText('Nu hebben 0 van 2 spelers aangegeven dat ze klaar zitten.')).toBeVisible({ timeout: 15_000 });
      await ready(crowd, room, anna);
      await expect(guide.getByText('Nu hebben 1 van 2 spelers aangegeven dat ze klaar zitten.')).toBeVisible({ timeout: 15_000 });
    } finally {
      await cleanup();
    }
  });

  for (const [name, extra, present, absent] of [
    ['an anonymous quiz', {}, 'Stemmen en antwoorden blijven anoniem.', ['Na elke uitslag zie je wie wat koos.', 'Dit is een 18+-spel.']],
    ['a drinking game with named results', { anonymous: false, socialMode: true, theme: 'lounge' as Theme }, 'Dit is een 18+-spel.',
      ['Stemmen en antwoorden blijven anoniem.']],
  ] as const) {
    test(`the rules step matches ${name}`, async ({ page, request }) => {
      const { room, cleanup } = await prepare(request, quizOf(extra));
      try {
        await openHost(page, request, room, { guide: { open: true, step: 'rules', tv: 'phones' } });
        const guide = guideOf(page);
        await expect(guide.getByText(present)).toBeVisible();
        for (const text of absent) await expect(guide.getByText(text)).toHaveCount(0);
        if (name !== 'an anonymous quiz') await expect(guide.getByText('Na elke uitslag zie je wie wat koos.')).toBeVisible();
      } finally {
        await cleanup();
      }
    });
  }

  test('the final check shares its ticks with the Backstage checklist and sums up the evening', async ({ page, request, crowd }) => {
    const { room, cleanup } = await prepare(request);
    try {
      await join(crowd, room, 'Anna');
      await openHost(page, request, room, { guide: { open: true, step: 'ready', tv: 'browser' } });
      const guide = guideOf(page);
      const boxes = guide.locator('.guide-checklist input');
      await expect(boxes).toHaveCount(5);
      await expect(guide.getByText('Tv-browser op')).toBeVisible();
      await expect(guide.getByText('Vragen en spellen: 1')).toBeVisible();
      await expect(guide.getByText('Spelers aan tafel: 1')).toBeVisible({ timeout: 15_000 });
      await boxes.nth(1).check();

      await openMenu(page);
      await page.getByText('Backstage: checklist en draaiboek', { exact: true }).click();
      const backstage = page.locator('.setup-checklist input');
      await expect(backstage.nth(1)).toBeChecked();
      await expect(backstage.nth(0)).not.toBeChecked();
      await backstage.nth(2).check();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(boxes.nth(2)).toBeChecked();
      await expect(boxes.nth(0)).not.toBeChecked();
    } finally {
      await cleanup();
    }
  });
});

const wording = {
  en: {
    region: 'Before you begin', chips: ['Screen', 'Take a seat', 'Sound', 'Rules', 'Check'], count: 'Step 1 of 5', title: 'Which screen are you using?',
    choices: ['Phones only', 'Address in the TV browser', 'Cast a Chrome tab', 'Chromecast integration'], next: 'Next step',
    skip: 'Skip the guide', code: 'Create a one-time TV code', reopen: 'Open the start-up guide', join: 'Let everyone pull up a chair',
  },
  es: {
    region: 'Antes de empezar', chips: ['Pantalla', 'A la mesa', 'Sonido', 'Reglas', 'Revisión'], count: 'Paso 1 de 5', title: '¿Qué pantalla usará el grupo?',
    choices: ['Solo móviles', 'Dirección en el navegador de la tele', 'Enviar una pestaña de Chrome', 'Integración con Chromecast'], next: 'Siguiente paso',
    skip: 'Omitir la guía', code: 'Crear un código de TV de un solo uso', reopen: 'Abrir la guía de inicio', join: 'Que todos se sienten a la mesa',
  },
} as const;

for (const language of ['en', 'es'] as const) {
  test(`the guide speaks ${language === 'en' ? 'English' : 'Spanish'}`, async ({ page, request }) => {
    const words = wording[language];
    const { room, cleanup } = await prepare(request, quizOf({ language, lobbyMusic: { mode: 'default' } }));
    try {
      await openHost(page, request, room, { language, guide: { open: true, step: 'tv', tv: null } });
      const guide = guideOf(page, words.region);
      await expect(guide).toBeVisible();
      await expect(chips(guide)).toContainText([...words.chips]);
      await expect(heading(guide)).toContainText(words.count);
      await expect(heading(guide)).toContainText(words.title);
      for (const title of words.choices) await expect(radio(guide, title)).toBeVisible();
      await expect(proceed(guide, words.next)).toBeDisabled();
      await choose(guide, words.choices[1]);
      await expect(button(guide, words.code)).toBeVisible();
      await proceed(guide, words.next).click();
      await expect(heading(guide)).toContainText(words.join);
      await button(guide, words.skip).click();
      await expect(reopen(page, words.reopen)).toBeFocused();
    } finally {
      await cleanup();
    }
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('every step fits the screen, shows only the current chip name and has comfortable touch targets', async ({ page, request, crowd }) => {
    test.setTimeout(120_000);
    const { room, cleanup } = await prepare(request, quizOf({ teams, lobbyMusic: { mode: 'default' }, hostVotes: true }));
    try {
      await join(crowd, room, 'Anna', 'Team rood');
      await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
      const guide = guideOf(page);
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const labels = () => chips(guide).locator('.guide-chip-label').evaluateAll(all => all.map(label => label.getBoundingClientRect().width));
      const tall = async (target: Locator, name: string) => {
        const box = await target.boundingBox();
        expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
      };

      await expect(guide).toBeVisible();
      await expect.poll(overflow).toBeLessThanOrEqual(0);
      await expect(chips(guide)).toHaveCount(6);
      await expectOneChipRow(guide, 'first step');
      await tall(guide.locator('.guide-choice').first(), 'choice card');
      await tall(button(guide, 'Sla de startgids over'), 'skip');
      for (const title of ['Alleen telefoons', 'Adres in de tv-browser', 'Chrome-tabblad casten', 'Chromecast-koppeling']) {
        await choose(guide, title);
        await expect.poll(overflow, title).toBeLessThanOrEqual(0);
      }
      await choose(guide, 'Adres in de tv-browser');
      await button(guide, 'Maak een eenmalige tv-code').click();
      await expect(codeNotices(guide)).toHaveCount(1);
      await expect.poll(overflow, 'pairing code').toBeLessThanOrEqual(0);

      const widths = await labels();
      expect(widths[0]).toBeGreaterThan(20);
      expect(widths.slice(1).every(width => width <= 1)).toBe(true);
      await tall(proceed(guide), 'next');
      for (const title of ['Laat iedereen aanschuiven', 'Geluid en muziek', 'Teams verdelen', 'Leg de spelregels uit', 'Laatste controle']) {
        await proceed(guide).click();
        await expect(heading(guide)).toContainText(title);
        await expect.poll(overflow, title).toBeLessThanOrEqual(0);
        const current = await labels();
        expect(current.filter(width => width > 20), title).toHaveLength(1);
        await expectOneChipRow(guide, title);
      }
      await tall(guide.locator('.guide-checklist label').first(), 'checklist row');
      await tall(button(guide, 'Klaar, naar de lobby'), 'finish');
    } finally {
      await cleanup();
    }
  });
});

test('the progress chips stay on one row on the narrowest phones', async ({ page, request }) => {
  const { room, cleanup } = await prepare(request, quizOf({ teams, lobbyMusic: { mode: 'default' } }));
  try {
    await openHost(page, request, room, { guide: { open: true, step: 'join', tv: 'phones' } });
    const guide = guideOf(page);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const labels = () => chips(guide).locator('.guide-chip-label').evaluateAll(all => all.map(label => label.getBoundingClientRect().width));
    const truncated = () => chips(guide).nth(1).locator('.guide-chip-label').evaluate(label => label.scrollWidth > label.clientWidth + 1);
    await expect(chips(guide)).toHaveCount(6);
    for (const width of [360, 340, 320]) {
      await page.setViewportSize({ width, height: 640 });
      await expectOneChipRow(guide, `${width}px`);
      expect(await overflow(), `${width}px`).toBeLessThanOrEqual(0);
      if (width > 336) expect(await truncated(), `${width}px shows the whole step name`).toBe(false);
    }
    // Below 336px even the current name is dropped; the step title under the chips says where you are.
    expect((await labels()).every(width => width <= 1)).toBe(true);
    await expect(chips(guide).nth(1)).toHaveAttribute('aria-current', 'step');
    await expect(heading(guide)).toContainText('Stap 2 van 6');
    await page.setViewportSize({ width: 340, height: 640 });
    expect((await labels())[1]).toBeGreaterThan(20);
  } finally {
    await cleanup();
  }
});

test('on a wide screen every chip shows its name', async ({ page, request }) => {
  const { room, cleanup } = await prepare(request);
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
    const guide = guideOf(page);
    await expect(guide).toBeVisible();
    const widths = await chips(guide).locator('.guide-chip-label').evaluateAll(all => all.map(label => label.getBoundingClientRect().width));
    expect(widths).toHaveLength(4);
    expect(widths.every(width => width > 20)).toBe(true);
  } finally {
    await cleanup();
  }
});

test('the TV choice can be made with the arrow keys and the guide moves on with Enter', async ({ page, request }) => {
  const { room, cleanup } = await prepare(request);
  try {
    await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
    const guide = guideOf(page);
    await guide.getByRole('radio').first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(radio(guide, 'Adres in de tv-browser')).toBeChecked();
    await expect(radio(guide, 'Adres in de tv-browser')).toBeFocused();
    await proceed(guide).focus();
    await page.keyboard.press('Enter');
    await expect(heading(guide)).toContainText('Stap 2 van 5');
    await expect(heading(guide)).toBeFocused();
  } finally {
    await cleanup();
  }
});

test('the guide has no accessibility violations on any choice or step', async ({ page, request, crowd }) => {
  test.setTimeout(120_000);
  const { room, cleanup } = await prepare(request, quizOf({ teams, lobbyMusic: { mode: 'default' }, hostVotes: true }));
  try {
    await join(crowd, room, 'Anna', 'Team rood');
    await join(crowd, room, 'Bram');
    await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: null } });
    const guide = guideOf(page);
    await expect(guide).toBeVisible();
    const scan = async (scope: string, label: string) => {
      const { violations } = await new AxeBuilder({ page }).include(scope).analyze();
      expect(violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join(', ')}`), label).toEqual([]);
    };

    await scan('.start-guide', 'no choice yet');
    await choose(guide, 'Alleen telefoons');
    await scan('.start-guide', 'phones only');
    await choose(guide, 'Chrome-tabblad casten');
    await scan('.start-guide', 'cast a tab');
    await choose(guide, 'Chromecast-koppeling');
    await expect(button(guide, 'Verbind met Chromecast')).toBeVisible();
    await scan('.start-guide', 'chromecast');
    await choose(guide, 'Adres in de tv-browser');
    await scan('.start-guide', 'tv browser');
    await button(guide, 'Maak een eenmalige tv-code').click();
    await expect(codeNotices(guide)).toHaveCount(1);
    await scan('.start-guide', 'tv browser with a code');
    for (const title of ['Laat iedereen aanschuiven', 'Geluid en muziek', 'Teams verdelen', 'Leg de spelregels uit', 'Laatste controle']) {
      await proceed(guide).click();
      await expect(heading(guide)).toContainText(title);
      await scan('.start-guide', title);
    }
    await button(guide, 'Klaar, naar de lobby').click();
    await expect(reopen(page)).toBeVisible();
    await scan('.guide-reopen', 'reopen row');
  } finally {
    await cleanup();
  }
});

test.describe('colour contrast', () => {
  test.use({ viewport: { width: 1280, height: 900 }, actionTimeout: 20_000, navigationTimeout: 20_000 });

  for (const theme of themes) {
    test(`${theme}: every step, the one-time code and the reopen row stay readable`, async ({ page, request, crowd }, info) => {
      test.setTimeout(240_000);
      const audit = new ContrastAudit(info);
      const { room, cleanup } = await prepare(request, quizOf({ theme, teams, hostVotes: true, lobbyMusic: { mode: 'default' } }));
      try {
        await join(crowd, room, 'Anna', 'Team rood');
        await join(crowd, room, 'Bram', 'Team blauw');
        await join(crowd, room, 'Cato');
        await openHost(page, request, room, { guide: { open: true, step: 'tv', tv: 'chromecast' } });
        const guide = guideOf(page);
        await expect(page.locator('main[data-theme]').first()).toHaveAttribute('data-theme', theme);
        await expect(button(guide, 'Verbind met Chromecast')).toBeVisible();
        await audit.check(page, `${theme}: chromecast`);
        await choose(guide, 'Adres in de tv-browser');
        await button(guide, 'Maak een eenmalige tv-code').click();
        await expect(codeNotices(guide)).toHaveCount(1);
        await audit.check(page, `${theme}: tv browser with a code`);
        await choose(guide, 'Chrome-tabblad casten');
        await audit.check(page, `${theme}: cast a tab`);
        await choose(guide, 'Alleen telefoons');
        await audit.check(page, `${theme}: phones only`);
        await choose(guide, 'Adres in de tv-browser');
        for (const title of ['Laat iedereen aanschuiven', 'Geluid en muziek', 'Teams verdelen', 'Leg de spelregels uit', 'Laatste controle']) {
          await proceed(guide).click();
          await expect(heading(guide)).toContainText(title);
          if (title === 'Laat iedereen aanschuiven') await expect(guide.getByText('Speel je zelf mee?')).toBeVisible();
          await audit.check(page, `${theme}: ${title}`);
        }
        await button(guide, 'Klaar, naar de lobby').click();
        await expect(reopen(page)).toBeVisible();
        await audit.check(page, `${theme}: reopen row`);
        await audit.finish();
      } finally {
        await cleanup();
      }
    });
  }
});
