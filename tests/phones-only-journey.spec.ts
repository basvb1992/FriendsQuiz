import AxeBuilder from '@axe-core/playwright';
import { writeFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { Game, Quiz, QuizQuestion, RoomAccess, SavedQuiz } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';
import { layoutProblems } from './layout-helpers';
import { answerConfirm } from './support/confirm';

// A whole quiz evening with phones only: the quizmaster hosts from a phone and the players join on theirs. No TV, no HDMI, no Chromecast.
// Every screen is measured on every phone (overflow, clipping, overlap, touch targets, field size, hidden controls, contrast)
// and photographed into .artifacts/ux so a person can look at it too. Findings that are judgement calls are collected as advisories.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeader = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const live = { timeout: 15_000 };
test.use({ actionTimeout: 20_000 });
const button = (scope: Page | Locator, name: string | RegExp) => scope.getByRole('button', { name, exact: typeof name === 'string' });

type Context = NonNullable<Parameters<Browser['newContext']>[0]>;
const phone = (width: number, height: number, extra: Context = {}): Context =>
  ({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...extra });
const se = phone(320, 568);
const classic = phone(375, 667);
const regular = phone(390, 844);
const large = phone(430, 932);
const android = phone(360, 800);
const landscape = phone(844, 390);
const viewports: [string, Context][] = [
  ['iPhone SE 320x568', se], ['iPhone 8 375x667', classic], ['iPhone 14 390x844', regular],
  ['iPhone Pro Max 430x932', large], ['Android 360x800', android], ['phone landscape 844x390', landscape],
];

const names = { anna: 'Anna', bram: 'Bram', long: 'Sebastián 🎉🥳 de Groot', wide: 'Wolfeschlegelsteinhausen', late: 'Laatkomer' };
const musicUrl = 'https://music.example.test/quiz-tone.wav';
const question = (text: string, extra: Partial<QuizQuestion> = {}): QuizQuestion =>
  ({ text, seconds: 90, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [], ...extra });
const hostOnly = ['Backstage', 'Meer opties', 'Stop spel', 'Spelers beheren', 'Open tv-scherm', 'Kopieer tv-link', 'Toon QR-code',
  'Wachtmuziek', 'Nieuwe deelnemers blokkeren', 'draaiboek', 'Draaiboek'];

const eveningQuiz = (title: string, extra: Partial<Quiz> = {}): Quiz => ({
  title, language: 'nl', theme: 'party', draft: false, anonymous: false, hostVotes: false, doubleFinale: false, jokers: true,
  rounds: [
    { name: 'Opwarmer', description: 'Even wennen aan elkaar.', multiplier: 1, questions: [
      question('Wie komt altijd te laat?'),
      question('Wat eten we straks?', { mode: 'poll', answers: ['Pizza', 'Pasta', 'Patat', 'Sushi'] }),
      question('Wat is de hoofdstad van Frankrijk?', { mode: 'trivia', answers: ['Parijs', 'Rome', 'Madrid'], correctAnswer: 'Parijs', speedBonus: true }),
      question('Waar gaan we volgend jaar heen?', { mode: 'open' }),
      question('Zet deze vervoermiddelen van langzaam naar snel', { mode: 'ranking', answers: ['Wandelen', 'Fietsen', 'Trein', 'Vliegtuig'] }),
    ] },
    { name: 'Finale-ronde', description: 'Dubbele punten.', multiplier: 2, questions: [
      question('Noem een kleur', { mode: 'herd' }),
      question('Zeven seconden zen', { mode: 'minigame', miniGame: 'clock', seconds: 60 }),
      question('Banaanreflex', { mode: 'minigame', miniGame: 'banana', seconds: 60 }),
      question('Welk geluid hoor je?', { mode: 'trivia', answers: ['Toon', 'Stilte'], correctAnswer: 'Toon', seconds: 60,
        media: { kind: 'audio', url: musicUrl, description: 'Een muziekfragment', fragmentStartSeconds: 2 } }),
    ] },
  ],
  ...extra,
});

type Language = 'nl' | 'en' | 'es';
type ShortLanguage = { round: string; who: string; ranking: string; herd: string; trivia: string; long: string; unbroken: string };
const shortTexts: Record<Language, ShortLanguage> = {
  nl: { round: 'Ronde 1', who: 'Wie komt altijd te laat?', ranking: 'Zet deze in volgorde', herd: 'Noem een kleur', trivia: 'Hoeveel is twee plus twee?',
    long: 'Een flink lang antwoord dat leesbaar moet blijven', unbroken: 'Zonder spaties: Onwaarschijnlijkheidsverklaring' },
  en: { round: 'Round 1', who: 'Who is always late?', ranking: 'Put these in order', herd: 'Name a colour', trivia: 'What is two plus two?',
    long: 'A fairly long answer that has to stay readable', unbroken: 'No spaces: Antidisestablishmentarianism' },
  es: { round: 'Ronda 1', who: '¿Quién llega siempre tarde?', ranking: 'Ordena estas opciones', herd: 'Nombra un color', trivia: '¿Cuánto es dos más dos?',
    long: 'Una respuesta larga que debe seguir legible', unbroken: 'Sin espacios: Electroencefalografista' },
};

// A short quiz with the types that change the layout most: players as answers, a ranking, typed answers and a trivia question.
const shortQuiz = (title: string, language: Language): Quiz => {
  const text = shortTexts[language];
  return {
    title, language, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: text.round, description: '', multiplier: 1, questions: [
      question(text.who),
      question(text.ranking, { mode: 'ranking', answers: [text.long, '2', '3', '4'] }),
      question(text.herd, { mode: 'herd' }),
      question(text.trivia, { mode: 'trivia', answers: ['4', '5', text.unbroken], correctAnswer: '4' }),
    ] }],
  };
};

// What the quizmaster's button and the key headings are called, so one walk-through can be checked in every language.
const labels = {
  nl: { start: 'Start quiz', open: 'Open de vraag', close: /^(Stemmen|Antwoorden) sluiten$/, reveal: 'Onthul de uitslag', board: 'Toon scorebord', next: 'Volgende vraag',
    finale: 'Naar de finale', seated: 'Je zit aan tafel.', closed: 'Stemmen gesloten. Wacht op de uitslag.', result: 'De uitslag', standing: 'Zo staat het ervoor', podium: 'Jullie podium' },
  en: { start: 'Start quiz', open: 'Open the question', close: /^Close (voting|answers)$/, reveal: 'Reveal results', board: 'Show leaderboard', next: 'Next question',
    finale: 'To the finale', seated: 'You’re at the table.', closed: 'Voting is closed. Wait for the reveal.', result: 'Results', standing: 'How it stands', podium: 'Your podium' },
  es: { start: 'Empezar concurso', open: 'Abrir pregunta', close: /^Cerrar (votación|respuestas)$/, reveal: 'Revelar resultados', board: 'Mostrar clasificación', next: 'Siguiente pregunta',
    finale: 'Ir a la final', seated: 'Ya estás a la mesa.', closed: 'La votación ha terminado. Espera a que se revelen los resultados.', result: 'Resultados', standing: 'Así va la partida', podium: 'Tu podio' },
} satisfies Record<Language, Record<string, string | RegExp>>;

let editorSession: Awaited<ReturnType<APIRequestContext['storageState']>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL });
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
  editorSession = await request.storageState();
  await request.dispose();
});

type Findings = { hard: string[]; advisory: string[] };

// What a person would notice on a phone that the layout helper does not already cover.
const measure = (page: Page) => page.evaluate((): Findings => {
  const hard: string[] = [];
  const advisory: string[] = [];
  const width = innerWidth;
  const height = innerHeight;
  const name = (element: Element) => {
    const text = ((element as HTMLElement).innerText ?? element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28);
    const css = typeof element.className === 'string' && element.className.trim() ? `.${element.className.trim().split(/\s+/)[0]}` : '';
    return `${element.tagName.toLowerCase()}${css} "${element.getAttribute('aria-label') ?? text}"`;
  };
  const cssName = (element: Element) =>
    `${element.tagName.toLowerCase()}${typeof element.className === 'string' && element.className.trim() ? `.${element.className.trim().split(/\s+/)[0]}` : ''}`;
  const ignored = (element: Element) => element.closest('.hp-field, .promo-trap, .sr-only, [inert]') !== null;
  const shown = (element: Element) => !ignored(element) && element.checkVisibility();
  const strip = (element: Element) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth) return true;
    }
    return false;
  };
  const fixedAncestor = (element: Element | null) => {
    for (let node = element; node; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  };
  scrollTo({ top: 0, behavior: 'instant' });
  const modal = document.querySelector('dialog[open]');
  const controls = [...(modal ?? document).querySelectorAll('button, a[href], input, select, textarea, summary, [role=button]')].filter(shown);

  // iOS Safari zooms into any field below 16px and does not zoom back out.
  for (const field of controls.filter(element => element.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select'))) {
    const size = parseFloat(getComputedStyle(field).fontSize);
    if (size < 16) hard.push(`${name(field)} has ${size}px text; iOS Safari zooms into fields below 16px`);
  }

  // Fingers: 44px for the controls people press all evening, 44px as a goal for everything else.
  const essential = '.button.primary, .answer, .icon-button, .ranking-list .button, .mini-tile, input:not([type=checkbox]):not([type=radio]), select, textarea';
  for (const element of controls) {
    if (strip(element)) continue;
    const field = element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio');
    const inline = element.tagName === 'A' && element.closest('p, li, dd, label, small, footer') !== null;
    const box = (field ? (element.closest('label') ?? element) : element).getBoundingClientRect();
    if (inline || box.width === 0 || box.height === 0) continue;
    if (box.width < 44 || box.height < 44) (element.matches(essential) ? hard : advisory).push(`${cssName(element)} is ${Math.round(box.width)}x${Math.round(box.height)}px to tap (goal 44)`);
  }

  // Controls on top of each other or hidden behind something that is not a pinned bar.
  const boxes = controls.filter(element => !strip(element)).map(element => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width >= 4 && box.height >= 4);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i];
    const b = boxes[j];
    if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
    if (fixedAncestor(a.element) !== fixedAncestor(b.element)) continue;
    const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
    const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
    if (across > 2 && down > 2) hard.push(`${name(a.element)} overlaps ${name(b.element)} by ${Math.round(across)}x${Math.round(down)}px`);
  }
  for (const { element, box } of boxes) {
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > width || y > height) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || element.contains(hit) || hit.contains(element) || element.closest('label')?.contains(hit) || fixedAncestor(hit)) continue;
    hard.push(`${name(element)} is covered by ${name(hit)}`);
  }

  // Text that is cut off instead of wrapped.
  for (const element of document.querySelectorAll('body *')) {
    if (!shown(element) || (modal && !modal.contains(element) && !element.contains(modal))) continue;
    const style = getComputedStyle(element);
    const clipX = style.overflowX === 'hidden' || style.overflowX === 'clip';
    const clipY = style.overflowY === 'hidden' || style.overflowY === 'clip';
    if ((!clipX && !clipY) || !(element as HTMLElement).innerText?.trim() || element.clientWidth <= 1 || element.clientHeight <= 1) continue;
    // Decorative, aria-hidden pieces (confetti) may leave the box; only real content counts.
    const spills = () => element.querySelector('[aria-hidden=true]') === null ||
      [...element.querySelectorAll('*')].some(child => !child.closest('[aria-hidden=true]') && child.getBoundingClientRect().width > 0 &&
        child.getBoundingClientRect().right > element.getBoundingClientRect().right + 1);
    if (clipX && element.scrollWidth > element.clientWidth + 1 && spills()) (style.textOverflow === 'ellipsis' ? advisory : hard)
      .push(`${name(element)} cuts its text off horizontally (${element.scrollWidth} > ${element.clientWidth})`);
    if (clipY && element.scrollHeight > element.clientHeight + 1 && !style.webkitLineClamp.match(/^\d/)) hard.push(`${name(element)} cuts its text off vertically (${element.scrollHeight} > ${element.clientHeight})`);
  }

  // Text under the pinned bottom bar once the page is scrolled to its end.
  const bars = [...document.querySelectorAll('body *')].filter(element => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return (style.position === 'fixed' || style.position === 'sticky') && element.checkVisibility() &&
      box.width >= width * 0.5 && box.height > 20 && box.bottom >= height - 2 && box.top > 0;
  });
  if (bars.length && !modal) {
    const before = scrollY;
    scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    const top = Math.min(...bars.map(bar => bar.getBoundingClientRect().top));
    for (const element of document.querySelectorAll('body *')) {
      if (!shown(element) || fixedAncestor(element) || bars.some(bar => bar.contains(element))) continue;
      const own = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
      const box = element.getBoundingClientRect();
      if (own && box.height > 0 && box.bottom > top + 2 && box.top < top) hard.push(`${name(element)} is partly hidden under the bottom bar at the end of the page`);
    }
    scrollTo({ top: before, behavior: 'instant' });
  }

  // The host's main button must be on screen and untouched by anything else.
  const primary = document.querySelector('.cockpit .button.primary:not([disabled])');
  if (primary && !modal) {
    const box = primary.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (box.top < 0 || box.bottom > height || !hit || !primary.contains(hit)) hard.push(`the host's main button ${name(primary)} is not fully reachable`);
  }

  // Judgement calls, listed so a person can look at them.
  for (const element of document.querySelectorAll('body *')) {
    if (!shown(element) || (modal && !modal.contains(element))) continue;
    const own = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    if (!own) continue;
    const size = parseFloat(getComputedStyle(element).fontSize);
    if (size < 14) advisory.push(`text is ${Math.round(size * 10) / 10}px in ${cssName(element)}`);
  }
  return { hard, advisory };
});

const liveText = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('[role=status], [role=alert], [aria-live]:not([aria-live=off])')]
    .filter(element => element.checkVisibility()).map(element => (element as HTMLElement).innerText.trim()).filter(Boolean));

const wcagRules = ['button-name', 'label', 'link-name', 'select-name', 'input-button-name', 'aria-dialog-name', 'aria-valid-attr', 'aria-valid-attr-value',
  'aria-allowed-attr', 'aria-required-children', 'aria-required-parent', 'aria-roles', 'aria-hidden-focus', 'nested-interactive',
  'duplicate-id', 'duplicate-id-aria', 'html-has-lang', 'image-alt', 'role-img-alt', 'meta-viewport', 'document-title'];
const bestPractice = ['heading-order', 'page-has-heading-one', 'landmark-one-main', 'empty-heading', 'tabindex'];

class Ux {
  private shots = 0;
  private readonly advisories = new Map<string, Set<string>>();
  readonly notes: string[] = [];
  constructor(private readonly info: TestInfo, private readonly prefix: string) {}

  note(text: string) { this.notes.push(text); }

  private advise(finding: string, where: string) {
    if (!this.advisories.has(finding)) this.advisories.set(finding, new Set());
    this.advisories.get(finding)!.add(where);
  }

  async snap(page: Page, who: string, name: string) {
    await page.screenshot({ path: `.artifacts/ux/${this.prefix}-${String(++this.shots).padStart(2, '0')}-${who}-${name}.png`, scale: 'css' });
  }

  async inspect(page: Page, who: string, moment: string, modal = false) {
    const layout = modal ? [] : await layoutProblems(page, { scroll: true });
    const found = await measure(page);
    for (const finding of found.advisory) this.advise(finding.replace(/ "[^"]*"$/, ''), `${who}: ${moment}`);
    expect.soft([...layout, ...found.hard], `${moment} (${who})`).toEqual([]);
  }

  async a11y(page: Page, who: string, moment: string) {
    const strict = await new AxeBuilder({ page }).withRules(wcagRules).analyze();
    expect.soft(strict.violations.map(violation => `${violation.id}: ${violation.nodes.slice(0, 3).map(node => node.target.join(' ')).join(' | ')}`),
      `accessibility ${moment} (${who})`).toEqual([]);
    const soft = await new AxeBuilder({ page }).withRules(bestPractice).analyze();
    for (const violation of soft.violations) this.advise(`axe ${violation.id}`, `${who}: ${moment}`);
  }

  async finish() {
    const rows = [...this.advisories].map(([finding, where]) => ({ finding, count: where.size, where: [...where].slice(0, 5) }));
    const body = JSON.stringify({ notes: this.notes, advisories: rows }, null, 2);
    await this.info.attach('ux-advisories', { body, contentType: 'application/json' });
    await writeFile(`.artifacts/ux/${this.prefix}-advisories.json`, body);
  }
}

// Texts and storage that must never reach a player's phone.
async function leaks(anonymous: APIRequestContext, page: Page, code: string, token: string, secrets: string[]) {
  const found: string[] = [];
  const game = await (await anonymous.get(`/api/rooms/${code}`, { headers: roomHeader(token) })).json() as Game;
  const json = JSON.stringify(game);
  for (const field of ['hostOutline', 'conversationPrompts', 'excluded', 'connectedPlayers', 'suggestions', 'lobbyMusic'] as const) {
    const value = game[field as keyof Game];
    if (value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0)) found.push(`the snapshot gives players ${field}`);
  }
  if (json.includes('correctAnswer')) found.push('the snapshot gives players a correctAnswer field');
  for (const secret of secrets) if (json.includes(secret)) found.push(`the snapshot gives players "${secret}"`);
  const text = await page.locator('body').innerText();
  for (const word of [...hostOnly, ...secrets]) if (text.includes(word)) found.push(`the player's screen shows "${word}"`);
  const storage = await page.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)));
  for (const item of storage) if (/friendsquiz:(host|display):/.test(item)) found.push(`the player's browser stores ${item}`);
  return found;
}

type Phone = { who: string; page: Page; context: BrowserContext };

test('a full evening with only phones: host plus five players, every question type, reconnects and the finale', async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(290_000);
  const ux = new Ux(testInfo, 'journey');
  const audit = new ContrastAudit(testInfo);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const contexts: BrowserContext[] = [];
  const problems: string[] = [];
  const dialogs: string[] = [];
  let saved: SavedQuiz | undefined;
  let code = '';

  const open = async (who: string, options: Context, session?: typeof editorSession): Promise<Phone> => {
    const context = await browser.newContext({ ...options, baseURL, ...(session ? { storageState: session } : {}) });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(`${who}: ${error.message}`));
    page.on('response', response => { if (response.status() >= 500) problems.push(`${who}: ${response.status()} ${response.url()}`); });
    page.on('dialog', dialog => { dialogs.push(`${who}: ${dialog.message()}`); void dialog.accept(); });
    return { who, page, context };
  };

  try {
    const title = `Telefoonavond ${Date.now()}`;
    saved = await (await editor.post('/api/host/quizzes', { headers: csrf, data: eveningQuiz(title) })).json();
    const host = await open('host', regular, editorSession);
    const anna = await open('anna', se);
    const bram = await open('bram', classic);
    const seb = await open('seb', large);
    const wide = await open('wide', android.reducedMotion === undefined ? { ...android, reducedMotion: 'reduce' } : android);
    const late = await open('late', landscape);
    const players = [anna, bram, seb, wide];
    const everyone = [host, ...players];
    await serveTone(host.context);

    const check = async (moment: string, who: Phone[] = everyone) => { for (const person of who) await ux.inspect(person.page, person.who, moment); };
    // The timer bar restarts a one-second transition every tick, so it is never "finished"; a button that becomes enabled during the
    // measurement is caught halfway through its colour change. Contrast is about the final colours, so both transitions are off.
    const contrast = async (moment: string, who: Phone[] = [host, anna, wide]) => {
      for (const person of who) {
        await person.page.addStyleTag({ content: '.timer-bar > i, .button, .answer { transition: none !important; }' });
        await audit.check(person.page, `${moment} (${person.who})`);
      }
    };

    // The quizmaster opens the quiz from the library on a phone.
    await host.page.goto('/?host=dashboard');
    const row = host.page.getByRole('listitem').filter({ has: host.page.getByRole('heading', { name: title, exact: true }) });
    await expect(row).toBeVisible(live);
    await ux.inspect(host.page, 'host', 'library');
    await ux.snap(host.page, 'host', 'library');
    await button(row, 'Spelen').click();
    const guide = host.page.getByRole('region', { name: 'Voordat jullie beginnen', exact: true });
    await expect(guide).toBeVisible(live);
    code = new URL(host.page.url()).searchParams.get('host')!;
    await ux.inspect(host.page, 'host', 'start guide');
    await ux.snap(host.page, 'host', 'guide-screen-choice');
    await guide.getByRole('radio', { name: 'Alleen telefoons', exact: true }).check();
    await expect(guide.getByText('Dat werkt prima.')).toBeVisible();
    const heading = guide.getByRole('heading', { level: 3 });
    let step = 1;
    while (await button(host.page, 'Volgende stap').isVisible()) {
      await button(host.page, 'Volgende stap').click();
      await expect(heading).toContainText(`Stap ${++step}`);
      await expect(heading).toBeFocused();
      await ux.inspect(host.page, 'host', `start guide step ${step}`);
      if (step === 2) await ux.snap(host.page, 'host', 'guide-step-2');
    }
    await ux.snap(host.page, 'host', 'guide-last-step');
    await button(host.page, 'Klaar, naar de lobby').click();
    await expect(guide).toHaveCount(0);
    ux.note(`the start guide for phones only has ${step} steps`);

    const hostToken = await host.page.evaluate(room => localStorage.getItem(`friendsquiz:host:${room}`)!, code);
    const read = async (token: string, from = anonymous): Promise<Game> => (await from.get(`/api/rooms/${code}`, { headers: roomHeader(token) })).json();
    const phase = async () => (await read(hostToken, editor)).phase;
    const advance = async (name: string, next: string | RegExp) => {
      await button(host.page, name).click();
      if (typeof next === 'string') await expect.poll(phase, live).toBe(next); else await expect.poll(phase, live).toMatch(next);
    };
    const voteCount = () => expect.poll(async () => (await read(hostToken, editor)).voteCount, live);

    // The empty lobby: what does the quizmaster see before anybody has joined?
    await expect(host.page.getByRole('heading', { name: 'Wie zit er al aan tafel?' })).toBeVisible(live);
    await expect(host.page.getByText('Nog 2 spelers nodig')).toBeVisible();
    await expect(button(host.page, 'Start quiz')).toBeDisabled();
    const qr = await host.page.locator('.qr-card svg').boundingBox();
    ux.note(`the join QR on the quizmaster phone is ${Math.round(qr?.width ?? 0)}px wide, at y=${Math.round(qr?.y ?? 0)} of ${regular.viewport!.height}`);
    await check('empty lobby', [host]);
    await ux.snap(host.page, 'host', 'lobby-empty');

    // Players join: one types the room code by hand, the others follow the link or QR.
    const join = async (person: Phone, name: string, manual: boolean, lobby = true) => {
      if (manual) {
        await person.page.goto('/?join=1');
        await expect(person.page.getByLabel('Kamercode')).toBeFocused();
        await person.page.getByLabel('Kamercode').fill(code);
      } else {
        await person.page.goto(`/?room=${code}`);
        await expect(person.page.getByLabel('Je naam')).toBeFocused();
      }
      await person.page.getByLabel('Je naam').fill(name);
      await ux.inspect(person.page, person.who, 'join form');
      if (person === anna || person === seb) await ux.snap(person.page, person.who, 'join-form');
      await button(person.page, 'Meedoen').click();
      await expect(person.page.getByRole('heading', { name: lobby ? 'Je zit aan tafel.' : 'Wat is de hoofdstad van Frankrijk?' })).toBeVisible(live);
    };
    await join(anna, names.anna, true);
    await join(bram, names.bram, false);
    await expect(host.page.getByText('2 spelers in de lobby')).toBeVisible(live);
    await expect(button(host.page, 'Start quiz')).toBeEnabled();
    await join(seb, names.long, false);
    await join(wide, names.wide, false);
    await expect(host.page.getByText('4 spelers in de lobby')).toBeVisible(live);
    await button(anna.page, 'Ik ben klaar').click();
    await expect(host.page.getByText('1 van 4 klaar gemeld')).toBeVisible(live);
    await check('lobby');
    await contrast('lobby');
    await ux.a11y(anna.page, 'anna', 'lobby');
    await ux.a11y(host.page, 'host', 'lobby');
    for (const person of [host, anna, seb, wide]) await ux.snap(person.page, person.who, 'lobby');
    expect(await leaks(anonymous, anna.page, code, (await anna.page.evaluate(room => localStorage.getItem(`friendsquiz:player:${room}`)!, code)),
      ['Wie komt altijd te laat?', 'Wat eten we straks?', 'Noem een kleur'])).toEqual([]);

    // The host menu on a phone: where the run sheet and the TV tools live.
    await button(host.page, 'Meer opties').click();
    const sheet = host.page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet).toBeVisible();
    await ux.inspect(host.page, 'host', 'host menu', true);
    await audit.check(host.page, 'host menu');
    await ux.snap(host.page, 'host', 'menu');
    await host.page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(button(host.page, 'Meer opties')).toBeFocused();

    // Start the quiz.
    await advance('Start quiz', /^(RoundIntroduction|QuestionReady)$/);
    await expect(anna.page.getByText('Opwarmer').first()).toBeVisible(live);
    await check('round introduction');
    await ux.snap(host.page, 'host', 'intro');
    await ux.snap(anna.page, 'anna', 'intro');

    const answer = (person: Phone, text: string) => person.page.locator('button.answer', { hasText: text }).first();
    const choose = async (person: Phone, text: string) => {
      await answer(person, text).click();
      await expect(person.page.getByText(`Je koos ${text} ✓`)).toBeVisible(live);
    };
    const wrapUp = async (moment: string, next: string | RegExp, shots = false, close = 'Stemmen sluiten') => {
      await advance(close, 'VotingClosed');
      if (close === 'Stemmen sluiten') await expect(anna.page.getByText('Stemmen gesloten. Wacht op de uitslag.')).toBeVisible(live);
      await advance('Onthul de uitslag', 'ResultsRevealed');
      await expect(anna.page.getByRole('heading', { name: 'De uitslag' }).first()).toBeVisible(live);
      await check(`${moment}: result`);
      if (shots) {
        await contrast(`${moment}: result`);
        for (const person of [host, anna, seb, wide]) await ux.snap(person.page, person.who, `${moment}-result`);
      }
      await advance('Toon scorebord', 'Leaderboard');
      await expect(anna.page.getByRole('heading', { name: 'Zo staat het ervoor' })).toBeVisible(live);
      await check(`${moment}: scoreboard`);
      if (shots) {
        await ux.snap(host.page, 'host', `${moment}-scoreboard`);
        await ux.snap(anna.page, 'anna', `${moment}-scoreboard`);
      }
      await advance(next === 'GameFinished' ? 'Naar de finale' : 'Volgende vraag', next as string | RegExp);
    };
    const nextQuestion = /^(RoundIntroduction|QuestionReady)$/;

    // 1. Players are the answers; long names, a reload mid-question and the host's "everyone voted" hint.
    await advance('Open de vraag', 'QuestionActive');
    await expect(anna.page.getByRole('heading', { level: 1 })).toContainText('Wie komt altijd te laat?', live);
    await expect(bram.page.getByRole('heading', { level: 1 })).toContainText('Wie komt altijd te laat?', live);
    await check('players as answers');
    await contrast('players as answers');
    for (const person of [host, anna, seb, wide]) await ux.snap(person.page, person.who, 'q1-open');
    await ux.a11y(wide.page, 'wide', 'players as answers');
    const annaToken = await anna.page.evaluate(room => localStorage.getItem(`friendsquiz:player:${room}`)!, code);
    expect(await leaks(anonymous, anna.page, code, annaToken, ['Wat eten we straks?', 'Noem een kleur', 'Parijs'])).toEqual([]);
    await choose(anna, names.bram);
    await expect(host.page.getByText('1 van 4 stemmen binnen')).toBeVisible(live);
    await choose(bram, names.anna);
    ux.note(`after a vote Bram's live regions say: ${(await liveText(bram.page)).join(' | ')}`);
    await bram.page.reload();
    await expect(bram.page.getByText(`Je koos ${names.anna} ✓`)).toBeVisible(live);
    await choose(seb, names.anna);
    await ux.snap(seb.page, 'seb', 'q1-voted');
    await choose(wide, names.anna);
    await voteCount().toBe(4);
    await expect(host.page.getByText('Iedereen heeft gestemd.')).toBeVisible(live);
    await check('everyone voted');
    await ux.snap(host.page, 'host', 'q1-all-voted');
    await wrapUp('q1', nextQuestion, true);

    // 2. A poll: the host pauses, an unconnected phone, and a vote that cannot be sent.
    await advance('Open de vraag', 'QuestionActive');
    await expect(anna.page.getByRole('heading', { level: 1 })).toContainText('Wat eten we straks?', live);
    await choose(anna, 'Pizza');
    await choose(bram, 'Pasta');
    await button(host.page, 'Pauzeren').click();
    await expect.poll(phase, live).toBe('Paused');
    await expect(seb.page.getByText('De vraag is gepauzeerd.')).toBeVisible(live);
    await expect(button(host.page, 'Verder spelen')).toBeVisible();
    await check('paused');
    await ux.snap(host.page, 'host', 'q2-paused');
    await ux.snap(seb.page, 'seb', 'q2-paused');
    await button(host.page, 'Verder spelen').click();
    await expect.poll(phase, live).toBe('QuestionActive');
    await seb.context.setOffline(true);
    await answer(seb, 'Patat').click();
    const failure = seb.page.getByRole('alert');
    await expect(failure.first()).toBeVisible(live);
    ux.note(`a vote while the phone is offline shows ${await failure.count()} alerts: "${(await failure.allInnerTexts()).join('" and "')}"`);
    await ux.snap(seb.page, 'seb', 'q2-offline');
    await seb.context.setOffline(false);
    await expect(seb.page.getByRole('img', { name: 'Live' })).toBeVisible({ timeout: 30_000 });
    await expect(answer(seb, 'Patat')).toBeEnabled(live);
    ux.note(`${await failure.count()} alert(s) remain once the phone is back online; live regions: ${(await liveText(seb.page)).join(' | ')}`);
    // The phone heals itself: the same tap works again without a reload, and the old error goes away.
    await choose(seb, 'Patat');
    await expect(failure).toHaveCount(0, live);
    await choose(wide, 'Pizza');
    await voteCount().toBe(4);
    await wrapUp('q2', nextQuestion);

    // 3. Trivia with a joker, a late joiner on a landscape phone and no leaked answer.
    await advance('Open de vraag', 'QuestionActive');
    await expect(anna.page.getByRole('heading', { level: 1 })).toContainText('Wat is de hoofdstad van Frankrijk?', live);
    const jokerBox = anna.page.getByLabel(/^Zet mijn joker in/);
    await expect(jokerBox).toBeVisible();
    await jokerBox.check();
    await choose(anna, 'Parijs');
    await expect(anna.page.getByText('Joker ingezet voor deze vraag.')).toBeVisible(live);
    await join(late, names.late, false, false);
    await expect(late.page.getByText('Je kunt vanaf de volgende vraag stemmen.')).toBeVisible(live);
    await check('late joiner', [late, host]);
    await ux.snap(late.page, 'late', 'q3-late-joiner');
    await ux.snap(host.page, 'host', 'q3-active');
    const lateToken = await late.page.evaluate(room => localStorage.getItem(`friendsquiz:player:${room}`)!, code);
    expect(await leaks(anonymous, late.page, code, lateToken, ['Noem een kleur'])).toEqual([]);
    await choose(bram, 'Rome');
    await choose(seb, 'Parijs');
    await choose(wide, 'Parijs');
    await voteCount().toBe(4);
    await wrapUp('q3', nextQuestion, true);

    // 4. Open answers: everybody types, the host reviews privately, then the group votes.
    await advance('Open de vraag', 'CollectingAnswers');
    const ideas: [Phone, string][] = [[anna, 'Naar het strand'], [bram, 'Naar de bergen'], [seb, 'naar het strand'], [wide, 'Naar huis'], [late, 'Naar Spanje']];
    await expect(anna.page.getByLabel('Jouw anonieme antwoord')).toBeVisible(live);
    await check('open answer form', [host, anna, late]);
    await ux.snap(anna.page, 'anna', 'q4-open-form');
    for (const [person, text] of ideas) {
      await person.page.getByLabel('Jouw anonieme antwoord').fill(text);
      await button(person.page, 'Antwoord insturen').click();
      await expect(person.page.getByText('Je antwoord is ingestuurd.')).toBeVisible(live);
    }
    await expect(host.page.getByText('5 van 5 antwoorden ontvangen')).toBeVisible(live);
    await ux.snap(host.page, 'host', 'q4-collecting');
    await button(host.page, 'Antwoorden controleren').click();
    await expect.poll(phase, live).toBe('ReviewingAnswers');
    await check('answer review', [host]);
    await audit.check(host.page, 'answer review');
    await ux.snap(host.page, 'host', 'q4-review');
    await ux.snap(anna.page, 'anna', 'q4-waiting-for-review');
    await advance('Open de stemronde', 'QuestionActive');
    await choose(anna, 'Naar de bergen');
    await choose(bram, 'Naar het strand');
    await choose(seb, 'Naar het strand');
    await choose(wide, 'Naar huis');
    await choose(late, 'Naar Spanje');
    await voteCount().toBe(5);
    await wrapUp('q4', nextQuestion);

    // 5. Ranking with arrows; the late joiner ranks on a landscape phone.
    await advance('Open de vraag', 'QuestionActive');
    await expect(button(anna.page, 'Volgorde insturen')).toBeVisible(live);
    await check('ranking');
    await contrast('ranking');
    await ux.a11y(anna.page, 'anna', 'ranking');
    for (const person of [host, anna, late]) await ux.snap(person.page, person.who, 'q5-ranking');
    const movers = anna.page.getByRole('button', { name: /^Verplaats .+ omlaag$/ }).and(anna.page.locator(':enabled'));
    await movers.first().click();
    ux.note(`after pressing a ranking arrow the focus is on: ${await anna.page.evaluate(() => {
      const active = document.activeElement;
      return active ? `${active.tagName.toLowerCase()} ${active.getAttribute('aria-label') ?? ''}`.trim() : 'nothing';
    })}`);
    for (const person of [anna, bram, seb, wide, late]) {
      await button(person.page, 'Volgorde insturen').click();
      await expect(person.page.getByText('Je volgorde is ingestuurd.')).toBeVisible(live);
    }
    await voteCount().toBe(5);
    await ux.snap(anna.page, 'anna', 'q5-ranked');
    await wrapUp('q5', nextQuestion);

    // Round two has its own introduction with the doubled points.
    await expect(anna.page.getByText('Finale-ronde').first()).toBeVisible(live);
    await check('second round introduction');
    await ux.snap(anna.page, 'anna', 'round-2-intro');

    // 6. Typed answers: the field keeps its focus and its text while other phones answer.
    await advance('Open de vraag', 'QuestionActive');
    const typed = anna.page.getByLabel('Jouw antwoord', { exact: true });
    await typed.click();
    await typed.pressSequentially('Ro');
    await bram.page.getByLabel('Jouw antwoord', { exact: true }).fill('Rood');
    await button(bram.page, 'Antwoord insturen').click();
    await expect(host.page.getByText('1 van 5 antwoorden binnen')).toBeVisible(live);
    await expect(typed).toBeFocused();
    await expect(typed).toHaveValue('Ro');
    await check('typed answers');
    await ux.snap(anna.page, 'anna', 'q6-typing');
    await typed.pressSequentially('od');
    await button(anna.page, 'Antwoord insturen').click();
    for (const person of [seb, wide, late]) {
      await person.page.getByLabel('Jouw antwoord', { exact: true }).fill('rood');
      await button(person.page, 'Antwoord insturen').click();
    }
    await voteCount().toBe(5);
    await wrapUp('q6', nextQuestion, false, 'Antwoorden sluiten');

    // 7. Mini-game "zeven seconden": briefing, start and the tap.
    await advance('Open minigame', 'Paused');
    await expect(host.page.getByText('De quizmaster legt het spel uit.', { exact: false })).toBeVisible(live);
    await expect(button(anna.page, 'Start mijn spel')).toBeDisabled();
    await check('mini-game briefing', [host, anna, wide, late]);
    await ux.snap(host.page, 'host', 'q7-briefing');
    await ux.snap(anna.page, 'anna', 'q7-briefing');
    await button(host.page, 'Start minigame').click();
    for (const person of [anna, bram, seb, wide, late]) await button(person.page, 'Start mijn spel').click();
    await expect(button(anna.page, 'STOP — zeven seconden?')).toBeVisible(live);
    await check('mini-game running', [host, anna, wide, late]);
    await ux.snap(anna.page, 'anna', 'q7-clock');
    for (const person of [anna, bram, seb, wide, late]) await button(person.page, 'STOP — zeven seconden?').click();
    await ux.snap(anna.page, 'anna', 'q7-clock-done');
    await advance('Spel sluiten', 'VotingClosed');
    await advance('Onthul de uitslag', 'ResultsRevealed');
    await check('mini-game result');
    await ux.snap(host.page, 'host', 'q7-result');
    await ux.snap(anna.page, 'anna', 'q7-result');
    await advance('Toon scorebord', 'Leaderboard');
    await advance('Volgende vraag', nextQuestion);

    // 8. Mini-game "banaanreflex": wait for the signal, then tap.
    await advance('Open minigame', 'Paused');
    await button(host.page, 'Start minigame').click();
    for (const person of [anna, wide]) await button(person.page, 'Start mijn spel').click();
    await expect(button(anna.page, 'TIK!')).toBeVisible({ timeout: 20_000 });
    await check('banana signal', [anna, wide, host]);
    await ux.snap(anna.page, 'anna', 'q8-banana');
    await button(anna.page, 'TIK!').click();
    await expect(button(wide.page, 'TIK!')).toBeVisible({ timeout: 20_000 });
    await button(wide.page, 'TIK!').click();
    await advance('Spel sluiten', 'VotingClosed');
    await advance('Onthul de uitslag', 'ResultsRevealed');
    await advance('Toon scorebord', 'Leaderboard');
    await advance('Volgende vraag', nextQuestion);

    // 9. A music fragment: no TV, so the quizmaster's own phone has to play it.
    await advance('Open de vraag', /^(Paused|QuestionActive)$/);
    await expect(host.page.locator('.music-fragment')).toBeVisible(live);
    await ux.snap(host.page, 'host', 'q9-music-default');
    ux.note(`music fragment card on the host phone: ${(await host.page.locator('.music-fragment').innerText()).replace(/\s+/g, ' ')}`);
    await check('music fragment', [host, anna, wide]);
    await ux.snap(anna.page, 'anna', 'q9-music-player');
    const target = host.page.getByRole('combobox', { name: 'Fragment afspelen op' });
    expect(await target.inputValue(), 'a host who chose "Alleen telefoons" plays the fragment on this phone by default').toBe('host');
    await button(host.page, 'Muziek op dit apparaat voorbereiden').click();
    await expect(host.page.getByText('Klaar voor het afspeelverzoek van de quizmaster.')).toBeVisible(live);
    await button(host.page, 'Speel 15 seconden').click();
    await expect.poll(() => host.page.locator('.music-fragment audio').evaluate(audio => !(audio as HTMLAudioElement).paused), live).toBe(true);
    await ux.snap(host.page, 'host', 'q9-music-playing');
    await button(host.page, 'Stop fragment').click();
    if ((await phase()) === 'Paused') await button(host.page, 'Verder spelen').click();
    await expect.poll(phase, live).toBe('QuestionActive');
    await choose(anna, 'Toon');
    await choose(bram, 'Toon');
    await choose(seb, 'Stilte');
    await choose(wide, 'Toon');
    await choose(late, 'Toon');
    await voteCount().toBe(5);
    await wrapUp('q9', 'GameFinished', true);

    // The finale: podium on every phone, then the highlights and the end.
    await expect(anna.page.getByRole('heading', { name: 'Jullie podium', exact: true })).toBeVisible(live);
    await anna.page.waitForTimeout(2500);
    await check('finale');
    await contrast('finale');
    for (const person of [host, anna, seb, wide]) await ux.snap(person.page, person.who, 'finale');
    await advance('Toon hoogtepunten', 'Highlights');
    await check('highlights');
    await ux.snap(host.page, 'host', 'highlights');
    await ux.snap(anna.page, 'anna', 'highlights');
    await ux.a11y(anna.page, 'anna', 'highlights');
    await advance('Naar het podium', 'GameFinished');

    ux.note(`native dialogs shown: ${dialogs.length ? dialogs.join(' | ') : 'none'}`);
    await audit.finish();
    expect(problems).toEqual([]);
  } finally {
    await ux.finish();
    await Promise.all(contexts.map(context => context.close()));
    if (code) await editor.delete(`/api/host/sessions/${code}`, { headers: csrf });
    if (saved) await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    await editor.dispose();
    await anonymous.dispose();
  }
});

function tone(seconds = 24) {
  const samples = seconds * 8000;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(Math.round(Math.sin(i * Math.PI * 2 * 440 / 8000) * 1000), 44 + i * 2);
  return bytes;
}

async function serveTone(context: BrowserContext, seconds = 24) {
  const body = tone(seconds);
  await context.route(musicUrl, route => {
    const range = route.request().headers().range;
    if (!range) return route.fulfill({ contentType: 'audio/wav', headers: { 'Accept-Ranges': 'bytes' }, body });
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    const start = match ? Number(match[1]) : body.length;
    const end = match?.[2] ? Math.min(Number(match[2]), body.length - 1) : body.length - 1;
    if (start > end) return route.fulfill({ status: 416, headers: { 'Content-Range': `bytes */${body.length}` } });
    return route.fulfill({ status: 206, contentType: 'audio/wav',
      headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${body.length}` },
      body: body.subarray(start, end + 1) });
  });
}

// Focused checks do not click through the lobby: the room, the players and the question come from the API, so the phone starts in the state under test.
async function openRoom(editor: APIRequestContext, anonymous: APIRequestContext, quiz: Quiz, people: string[]) {
  const save = await editor.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(save.ok(), `saving the quiz: ${save.status()} ${(await save.text()).slice(0, 300)}`).toBe(true);
  const saved = await save.json() as SavedQuiz;
  const played = await editor.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf });
  expect(played.ok(), `opening the room: ${played.status()} ${(await played.text()).slice(0, 200)}`).toBe(true);
  const room = await played.json() as RoomAccess;
  const tokens: string[] = [];
  for (const name of people) {
    const joined = await anonymous.post(`/api/rooms/${room.code}/join`, { headers: csrf, data: { name, avatar: 'star' } });
    expect(joined.ok(), `${name} joins`).toBe(true);
    tokens.push((await joined.json() as { token: string }).token);
  }
  const control = async (action: string) =>
    expect((await editor.post(`/api/rooms/${room.code}/control`, { headers: roomHeader(room.hostToken), data: { action } })).ok(), action).toBe(true);
  const dispose = async () => {
    await editor.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await editor.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  };
  return { ...room, tokens, control, dispose };
}

async function playerPhone(browser: Browser, baseURL: string | undefined, code: string, token: string, options: Context, language = 'nl') {
  const context = await browser.newContext({ ...options, baseURL });
  await context.addInitScript(([room, secret, lang]) => {
    localStorage.setItem(`friendsquiz:player:${room}`, secret);
    localStorage.setItem('friendsquiz:language', lang);
  }, [code, token, language]);
  const page = await context.newPage();
  await page.goto(`/?room=${code}`);
  return { context, page };
}

const pollQuiz = (title: string): Quiz => ({
  title, language: 'nl', theme: 'party', draft: false, anonymous: false, hostVotes: false, doubleFinale: false, jokers: false,
  rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions: [
    question('Wat eten we straks?', { mode: 'poll', answers: ['Pizza', 'Pasta', 'Patat'] }),
    question('Wat drinken we?', { mode: 'poll', answers: ['Bier', 'Wijn', 'Water'] }),
  ] }],
});

const dropRoomApi = (page: Page, pattern = '**/api/rooms/**') => page.route(pattern, route => route.abort('connectionfailed'));

test.describe('a phone that loses its connection', () => {
  const lines = [['nl', /Verbinding wordt hersteld/], ['en', /Reconnecting/], ['es', /Restableciendo la conexión/]] as const;

  test('says so in the interface language instead of the browser\'s English error', async ({ browser, playwright, baseURL }) => {
    const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
    const anonymous = await playwright.request.newContext({ baseURL });
    const room = await openRoom(editor, anonymous, pollQuiz(`Verbinding ${Date.now()}`), ['Anna', 'Bram']);
    try {
      await room.control('start');
      await room.control('open');
      for (const [language, wording] of lines) {
        const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], se, language);
        try {
          await expect(page.locator('button.answer').first()).toBeEnabled(live);
          await dropRoomApi(page, '**/api/rooms/*/vote');
          await page.locator('button.answer').first().click();
          await expect(page.getByRole('alert').first()).toContainText(wording);
          expect(await page.getByRole('alert').allInnerTexts()).not.toContainEqual(expect.stringMatching(/Failed to fetch|Load failed|NetworkError/i));
        } finally {
          await context.close();
        }
      }
    } finally {
      await room.dispose();
      await editor.dispose();
      await anonymous.dispose();
    }
  });

  test('reports the outage once and recovers by itself while the live connection stays up', async ({ browser, playwright, baseURL }) => {
    const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
    const anonymous = await playwright.request.newContext({ baseURL });
    const room = await openRoom(editor, anonymous, pollQuiz(`Herstel ${Date.now()}`), ['Anna', 'Bram']);
    try {
      await room.control('start');
      await room.control('open');
      const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], se);
      try {
        await expect(page.getByRole('img', { name: 'Live' })).toBeVisible(live);
        await expect(page.locator('button.answer').first()).toBeEnabled();
        await dropRoomApi(page);
        await page.locator('button.answer').first().click();
        await expect(page.getByRole('alert')).toHaveCount(1);
        await expect(page.getByRole('alert')).toContainText(/Verbinding wordt hersteld/);
        await page.unroute('**/api/rooms/**');
        await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 10_000 });
        await expect(page.locator('button.answer').first()).toBeEnabled();
      } finally {
        await context.close();
      }
    } finally {
      await room.dispose();
      await editor.dispose();
      await anonymous.dispose();
    }
  });
});

test('a quizmaster without a TV gets this phone as the default place to play a music fragment', async ({ browser, playwright, baseURL }) => {
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const music: Quiz = { ...pollQuiz(`Muziek ${Date.now()}`), rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions: [
    question('Welk geluid hoor je?', { mode: 'trivia', answers: ['Toon', 'Stilte'], correctAnswer: 'Toon', seconds: 60,
      media: { kind: 'audio', url: musicUrl, description: 'Een muziekfragment', fragmentStartSeconds: 2 } }),
  ] }] };
  const room = await openRoom(editor, anonymous, music, [names.anna, names.bram]);
  try {
    await room.control('start');
    await room.control('open');
    await room.control('resume');
    for (const [tv, expected] of [['phones', 'host'], ['chromecast', 'screen']] as const) {
      const context = await browser.newContext({ ...regular, baseURL, storageState: editorSession });
      try {
        await context.addInitScript(([code, token, choice]) => {
          localStorage.setItem(`friendsquiz:host:${code}`, token);
          sessionStorage.setItem(`roundmates:startguide:${code}`, JSON.stringify({ open: false, step: 'ready', tv: choice }));
        }, [room.code, room.hostToken, tv]);
        const page = await context.newPage();
        await page.goto(`/?host=${room.code}`);
        const card = page.locator('.music-fragment');
        await expect(card).toBeVisible(live);
        await expect(page.getByRole('combobox', { name: 'Fragment afspelen op' })).toHaveValue(expected);
        if (tv === 'phones') await expect(card).not.toContainText(/tv eerst lokaal/i);
        else await expect(card).toContainText(/tv eerst lokaal/i);
      } finally {
        await context.close();
      }
    }
  } finally {
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('a picked answer keeps every name on one readable line on the smallest phones', async ({ browser, playwright, baseURL }) => {
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const who: Quiz = { ...pollQuiz(`Gekozen ${Date.now()}`), rounds: [{ name: 'Ronde 1', description: '', multiplier: 1, questions: [question('Wie komt altijd te laat?')] }] };
  const room = await openRoom(editor, anonymous, who, [names.anna, names.bram, 'Cleo']);
  try {
    await room.control('start');
    await room.control('open');
    for (const [label, size, voter] of [['320', se, 0], ['360', android, 2]] as const) {
      const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[voter], size);
      try {
        await button(page, new RegExp(names.bram)).click();
        const picked = page.locator('button.answer[aria-pressed=true]');
        await expect(picked).toContainText('Jouw keuze');
        const name = picked.locator('.answer-name');
        const lines = await name.evaluate(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
        });
        expect(lines, `${label}px: "${names.bram}" is broken over several lines`).toBe(1);
        const box = await picked.boundingBox();
        expect(box!.width, `${label}px: the pick stays inside the screen`).toBeLessThanOrEqual(size.viewport!.width);
        await page.screenshot({ path: `.artifacts/ux/pick-${label}.png` });
      } finally {
        await context.close();
      }
    }
  } finally {
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

const hostPhone = async (browser: Browser, baseURL: string | undefined, room: { code: string; hostToken: string }, options: Context, language: Language = 'nl') => {
  const context = await browser.newContext({ ...options, baseURL, storageState: editorSession });
  await context.addInitScript(([code, token, lang]) => {
    localStorage.setItem(`friendsquiz:host:${code}`, token);
    localStorage.setItem('friendsquiz:language', lang);
    sessionStorage.setItem(`roundmates:startguide:${code}`, JSON.stringify({ open: false, step: 'ready', tv: 'phones' }));
  }, [room.code, room.hostToken, language]);
  const page = await context.newPage();
  await page.goto(`/?host=${room.code}`);
  return { context, page };
};

async function castVote(anonymous: APIRequestContext, code: string, token: string, kind: 'pick' | 'text') {
  const snapshot = await (await anonymous.get(`/api/rooms/${code}`, { headers: roomHeader(token) })).json() as Game;
  const choice = snapshot.answers.find(answer => answer.id !== snapshot.myPlayerId) ?? snapshot.answers[0];
  const data = kind === 'text' ? { text: 'Rood', joker: false } : { answerId: choice?.id, joker: false };
  expect((await anonymous.post(`/api/rooms/${code}/vote`, { headers: roomHeader(token), data })).ok(), `vote (${kind})`).toBe(true);
}

// The same evening on every phone size and in every language: the quizmaster steps through the quiz and each screen is measured on
// the quizmaster's phone and on a player's phone. Phones follow over the live connection, exactly as at a real table.
const passes: { language: Language; sizes: [string, Context][] }[] = [
  { language: 'nl', sizes: viewports },
  { language: 'en', sizes: [viewports[2], viewports[0]] },
  { language: 'es', sizes: [viewports[0], viewports[4]] },
];
for (const { language, sizes } of passes) {
  test(`every key screen holds on ${sizes.map(([label]) => label).join(', ')} (${language.toUpperCase()})`, async ({ browser, playwright, baseURL }, testInfo) => {
    test.setTimeout(290_000);
    const w = labels[language];
    const text = shortTexts[language];
    const ux = new Ux(testInfo, `matrix-${language}`);
    const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
    const anonymous = await playwright.request.newContext({ baseURL });
    const room = await openRoom(editor, anonymous, shortQuiz(`Matrix ${language} ${Date.now()}`, language), [names.anna, names.bram, names.long, names.wide]);
    const contexts: BrowserContext[] = [];
    const problems: string[] = [];
    const watch = (who: string, page: Page) => {
      page.on('pageerror', error => problems.push(`${who}: ${error.message}`));
      page.on('response', response => { if (response.status() >= 500) problems.push(`${who}: ${response.status()} ${response.url()}`); });
    };
    try {
      const phones: { label: string; slug: string; host: Page; player: Page }[] = [];
      for (const [index, [label, size]] of sizes.entries()) {
        const host = await hostPhone(browser, baseURL, room, size, language);
        const player = await playerPhone(browser, baseURL, room.code, room.tokens[index % room.tokens.length], size, language);
        contexts.push(host.context, player.context);
        const slug = label.split(' ').pop()!;
        watch(`${slug} host`, host.page);
        watch(`${slug} player`, player.page);
        phones.push({ label, slug, host: host.page, player: player.page });
      }
      const everyone = async (check: (phone: (typeof phones)[number]) => Promise<void>) => { await Promise.all(phones.map(check)); };
      const steps: { name: string; run: () => Promise<void>; host: (page: Page) => Locator; player: (page: Page) => Locator; seen: number; shot?: boolean }[] = [];
      const controlThen = (...actions: string[]) => async () => { for (const action of actions) await room.control(action); };
      const heading = (name: string) => (page: Page) => page.getByRole('heading', { name }).first();
      const said = (value: string) => (page: Page) => page.getByText(value).first();
      const add = (name: string, run: () => Promise<void>, host: (page: Page) => Locator, player: (page: Page) => Locator, seen: number, shot = false) =>
        steps.push({ name, run, host, player, seen, shot });
      const cast = (kind: 'pick' | 'text') => async () => { for (const token of room.tokens) await castVote(anonymous, room.code, token, kind); };
      const next = (label: string | RegExp) => (page: Page) => button(page, label);
      const voted = (page: Page) => page.locator('button.answer[aria-pressed=true]');

      add('lobby', async () => {}, next(w.start), heading(w.seated), 0);
      add('introduction', controlThen('start'), next(w.open), said(text.round), 0);
      add('q1 open', controlThen('open'), next(w.close), said(text.who), 1, true);
      add('q1 voted', cast('pick'), next(w.close), voted, 1);
      add('q1 voting closed', controlThen('close'), next(w.reveal), said(w.closed), 1);
      add('q1 result', controlThen('reveal'), next(w.board), heading(w.result), 1, true);
      add('q1 scoreboard', controlThen('leaderboard'), next(w.next), heading(w.standing), 1);
      add('q2 ranking', controlThen('next', 'open'), next(w.close), said(text.ranking), 2, true);
      add('q2 result', controlThen('close', 'reveal'), next(w.board), heading(w.result), 2);
      add('q3 typed answers', controlThen('leaderboard', 'next', 'open'), next(w.close), said(text.herd), 3);
      add('q4 trivia', controlThen('close', 'reveal', 'leaderboard', 'next', 'open'), next(w.close), said(text.trivia), 4, true);
      add('q4 result', async () => { await cast('pick')(); await controlThen('close', 'reveal')(); }, next(w.board), heading(w.result), 4);
      add('q4 scoreboard', controlThen('leaderboard'), next(w.finale), heading(w.standing), 4, true);
      add('finale', controlThen('finish'), heading(w.podium), heading(w.podium), 4, true);
      const questions = [text.who, text.ranking, text.herd, text.trivia];

      for (const step of steps) {
        await step.run();
        await everyone(async phone => {
          await expect(step.host(phone.host), `${step.name}: host ${phone.label}`).toBeVisible(live);
          await expect(step.player(phone.player), `${step.name}: player ${phone.label}`).toBeVisible(live);
        });
        await phones[0].player.waitForTimeout(500);
        for (const phone of phones) {
          const moment = `${step.name} on ${phone.label}`;
          for (const [who, page] of [['host', phone.host], ['player', phone.player]] as const) {
            await ux.inspect(page, `${phone.slug}-${who}`, moment);
            if (step.shot) await ux.snap(page, `${phone.slug}-${who}`, step.name.replace(/\s+/g, '-'));
            if (step.name === 'q1 open') await ux.a11y(page, `${phone.slug}-${who}`, moment);
          }
          const body = await phone.player.locator('body').innerText();
          expect.soft(await phone.player.locator('.cockpit').count(), `${moment}: a player phone has quizmaster controls`).toBe(0);
          for (const hidden of questions.slice(step.seen)) expect.soft(body, `${moment}: a player sees a question that is not open yet`).not.toContain(hidden);
          if (language === 'nl') for (const word of hostOnly) expect.soft(body, `${moment}: a player sees "${word}"`).not.toContain(word);
        }
      }
      await ux.finish();
      expect(problems).toEqual([]);
    } finally {
      await Promise.all(contexts.map(context => context.close()));
      await room.dispose();
      await editor.dispose();
      await anonymous.dispose();
    }
  });
}

test('a quizmaster who also plays has the answers and the controls on one small phone', async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(120_000);
  const ux = new Ux(testInfo, 'plays');
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, { ...shortQuiz(`Meespelen ${Date.now()}`, 'nl'), hostVotes: true, anonymous: false }, [names.anna, names.bram]);
  const { context, page } = await hostPhone(browser, baseURL, room, se);
  try {
    const field = page.getByLabel('Je spelersnaam');
    await expect(field).toBeVisible(live);
    expect(await field.evaluate(element => parseFloat(getComputedStyle(element).fontSize)), 'the name field is large enough that iOS does not zoom').toBeGreaterThanOrEqual(16);
    await ux.inspect(page, 'host', 'lobby with the join-as-player form');
    await ux.snap(page, 'host', 'lobby-play-form');
    await field.fill('Quizmaster Bas');
    await button(page, 'Speel als quizmaster').click();
    await expect(page.getByText('3 spelers in de lobby')).toBeVisible(live);
    await expect(field).toHaveCount(0);
    await ux.inspect(page, 'host', 'lobby after joining as player');
    await ux.snap(page, 'host', 'lobby-joined');
    await room.control('start');
    await room.control('open');
    await expect(page.locator('button.answer').first()).toBeVisible(live);
    await ux.inspect(page, 'host', 'answers and controls together');
    await ux.snap(page, 'host', 'q1-answers-and-controls');
    await button(page, new RegExp(names.anna)).click();
    await expect(page.getByText(`Je koos ${names.anna} ✓`)).toBeVisible(live);
    await expect(button(page, 'Stemmen sluiten')).toBeEnabled();
    await ux.inspect(page, 'host', 'voted, controls still reachable');
    await ux.snap(page, 'host', 'q1-voted');
    await ux.finish();
  } finally {
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('the quizmaster can block latecomers and stop the game, and every phone is told in its own words', async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(150_000);
  const ux = new Ux(testInfo, 'lock');
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, pollQuiz(`Blokkeren ${Date.now()}`), [names.anna, names.bram]);
  const host = await hostPhone(browser, baseURL, room, regular);
  const latecomer = await browser.newContext({ ...se, baseURL });
  try {
    const menu = host.page.getByRole('dialog', { name: 'Menu' });
    const toggle = async (name: string) => {
      await button(host.page, 'Meer opties').click();
      await expect(menu).toBeVisible();
      await button(menu, name).click();
      await host.page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
    };
    await expect(button(host.page, 'Start quiz')).toBeEnabled(live);
    await toggle('Nieuwe deelnemers blokkeren');
    await expect.poll(async () => (await (await editor.get(`/api/rooms/${room.code}`, { headers: roomHeader(room.hostToken) })).json() as Game).joiningLocked, live).toBe(true);

    const page = await latecomer.newPage();
    await page.goto(`/?room=${room.code}`);
    await page.getByLabel('Je naam').fill('Carla');
    await button(page, 'Meedoen').click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('tijdelijk geblokkeerd', live);
    await expect(page.getByLabel('Je naam')).toHaveValue('Carla');
    await ux.inspect(page, 'latecomer', 'blocked from joining');
    await ux.snap(page, 'latecomer', 'blocked');

    await toggle('Nieuwe deelnemers toelaten');
    await button(page, 'Meedoen').click();
    await expect(page.getByRole('heading', { name: 'Je zit aan tafel.' })).toBeVisible(live);
    await expect(host.page.getByText('3 spelers in de lobby')).toBeVisible(live);

    await room.control('start');
    await room.control('open');
    await expect(button(host.page, 'Stemmen sluiten')).toBeVisible(live);
    await ux.inspect(host.page, 'host', 'poll question open');
    await button(host.page, 'Meer opties').click();
    await expect(menu).toBeVisible();
    await ux.inspect(host.page, 'host', 'menu during a question', true);
    await ux.snap(host.page, 'host', 'menu-during-question');
    await button(menu, 'Stop spel').click();
    expect(await answerConfirm(host.page, true)).toBe('Dit spel vroegtijdig beëindigen?');
    await expect.poll(async () => (await (await editor.get(`/api/rooms/${room.code}`, { headers: roomHeader(room.hostToken) })).json() as Game).phase, live).toBe('GameFinished');
    await expect(page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible(live);
    await expect(host.page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible(live);
    await ux.inspect(page, 'latecomer', 'stopped early');
    await ux.snap(page, 'latecomer', 'stopped-early');
    await ux.snap(host.page, 'host', 'stopped-early');
    await ux.finish();
  } finally {
    await latecomer.close();
    await host.context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('a player phone cannot act as the quizmaster, by hand or through the screen key', async ({ browser, playwright, baseURL }) => {
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, pollQuiz(`Rechten ${Date.now()}`), [names.anna, names.bram]);
  const { context, page } = await playerPhone(browser, baseURL, room.code, room.tokens[0], se);
  try {
    const attempts: [string, string][] = [['a player token', room.tokens[0]], ['a screen token', room.screenToken], ['a made-up token', 'x'.repeat(40)]];
    for (const [who, token] of attempts) {
      const response = await anonymous.post(`/api/rooms/${room.code}/control`, { headers: roomHeader(token), data: { action: 'start' } });
      expect([401, 403], `${who} may not start the quiz`).toContain(response.status());
    }
    const read = async () => (await (await editor.get(`/api/rooms/${room.code}`, { headers: roomHeader(room.hostToken) })).json() as Game).phase;
    expect(await read()).toBe('Lobby');
    await page.goto(`/?host=${room.code}`);
    await expect(page.locator('main, #root').first()).toBeVisible(live);
    await expect(page.locator('.cockpit')).toHaveCount(0);
    await expect(button(page, 'Start quiz')).toHaveCount(0);
    await expect(button(page, 'Meer opties')).toHaveCount(0);
  } finally {
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});

test('a quick double tap on the quizmaster buttons advances one step, not two', async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  const editor = await playwright.request.newContext({ baseURL, storageState: editorSession });
  const anonymous = await playwright.request.newContext({ baseURL });
  const room = await openRoom(editor, anonymous, pollQuiz(`Dubbeltik ${Date.now()}`), [names.anna, names.bram]);
  const { context, page } = await hostPhone(browser, baseURL, room, regular);
  const phase = async () => (await (await editor.get(`/api/rooms/${room.code}`, { headers: roomHeader(room.hostToken) })).json() as Game).phase;
  const seen: string[] = [];
  try {
    await room.control('start');
    await room.control('open');
    await expect(button(page, 'Stemmen sluiten')).toBeEnabled(live);
    // A good connection answers within a few dozen milliseconds, faster than a person can double tap.
    await page.route('**/api/rooms/**', async route => { await new Promise(resolve => setTimeout(resolve, 25)); await route.continue(); });
    const tapTwice = async (name: string | RegExp) => {
      const target = button(page, name);
      await expect(target).toBeEnabled(live);
      const box = (await target.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(150);
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(1500);
    };
    for (const [name, expected] of [['Pauzeren', 'Paused'], ['Verder spelen', 'QuestionActive'], ['Stemmen sluiten', 'VotingClosed'],
      ['Onthul de uitslag', 'ResultsRevealed'], ['Toon scorebord', 'Leaderboard']] as const) {
      if (name === 'Verder spelen') { await button(page, name).click(); await page.waitForTimeout(1500); } else await tapTwice(name);
      const reached = await phase();
      seen.push(`${name}: ${reached}`);
      expect(reached, `two taps 150ms apart on "${name}" should advance one step`).toBe(expected);
    }
  } finally {
    testInfo.annotations.push({ type: 'double tap', description: seen.join(' | ') });
    await context.close();
    await room.dispose();
    await editor.dispose();
    await anonymous.dispose();
  }
});
