import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Quiz, SavedQuiz } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';
import { approvedQuizmaster, csrf, key, overflowOf, question, quizOf, removeAccount, saveQuiz, unique, type Session } from './builder-helpers';

const mock = `http://127.0.0.1:${process.env.FRIENDSQUIZ_E2E_ASSISTANT_PORT}`;
const prefix = 'Sheet ';

type Language = 'nl' | 'en' | 'es';
type Labels = { more: (title: string) => string; excel: string; csv: string; summary: string; create: string; clean: string; title: string };
const labels: Record<Language, Labels> = {
  nl: { more: title => `Meer acties voor ${title}`, excel: 'Download als Excel', csv: 'Download als CSV', summary: 'Quiz invullen in Excel of CSV',
    create: 'Maak concept', clean: 'geen problemen gevonden', title: 'Titel van de quiz' },
  en: { more: title => `More actions for ${title}`, excel: 'Download as Excel', csv: 'Download as CSV', summary: 'Fill in a quiz in Excel or CSV',
    create: 'Create draft', clean: 'no problems found', title: 'Quiz title' },
  es: { more: title => `Más acciones para ${title}`, excel: 'Descargar como Excel', csv: 'Descargar como CSV', summary: 'Rellenar un concurso en Excel o CSV',
    create: 'Crear borrador', clean: 'no se encontraron problemas', title: 'Título del concurso' },
};

let adminSession: Session;
let admin: APIRequestContext;
// The tests that ask the model use their own account: the administrator's daily Assistmate allowance is shared with the other specs.
const quizmasterName = unique('sheet');
let quizmasterSession: Session;

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
  quizmasterSession = await approvedQuizmaster(playwright, baseURL, admin, quizmasterName);
});

test.afterAll(async () => {
  await removeAccount(admin, quizmasterName);
  await admin.dispose();
});

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${mock}/__reset`)).status()).toBe(204);
});

test.afterEach(async () => {
  for (const saved of await library())
    if (saved.quiz.title.startsWith(prefix)) expect((await admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
});

async function library() {
  return await (await admin.get('/api/host/quizzes')).json() as SavedQuiz[];
}

async function dashboard(page: Page, language: Language = 'nl', session: Session = adminSession) {
  await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  await page.context().addCookies(session.cookies);
  await page.goto('/?host=dashboard');
}

const panelOf = (page: Page) => page.locator('#quiz-spreadsheet');

async function openPanel(page: Page, language: Language = 'nl') {
  await panelOf(page).getByText(labels[language].summary, { exact: true }).click();
  await expect(panelOf(page).getByRole('heading', { level: 2 }).first()).toBeVisible();
}

async function upload(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await panelOf(page).locator('input[type=file]').setInputFiles(file);
}

const csvFile = (name: string, text: string, encoding: 'utf8' | 'latin1' = 'utf8') =>
  ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, encoding) });

const issues = (page: Page) => panelOf(page).locator('.spreadsheet-issues li');

// What the spreadsheet is supposed to carry. The server normalises both quizzes, so reading them back from the API is a fair comparison.
function shape(quiz: Quiz, withSettings: boolean) {
  return {
    ...withSettings ? { settings: { theme: quiz.theme, anonymous: quiz.anonymous, hostVotes: quiz.hostVotes, doubleFinale: quiz.doubleFinale,
      jokers: Boolean(quiz.jokers), language: quiz.language ?? null, teams: quiz.teams ?? [] } } : {},
    rounds: quiz.rounds.map(round => ({
      name: round.name, description: round.description, multiplier: round.multiplier,
      questions: round.questions.map(item => ({
        text: item.text, mode: item.mode ?? 'majority', seconds: item.seconds, doublePoints: item.doublePoints, unanimityBonus: item.unanimityBonus,
        speedBonus: Boolean(item.speedBonus), answers: item.answers, correctAnswer: item.correctAnswer ?? null,
        media: item.media ? { kind: item.media.kind, url: item.media.url, description: item.media.description, fragmentStartSeconds: item.media.fragmentStartSeconds ?? null } : null,
        miniGame: item.miniGame ?? null, miniGameDifficulty: item.miniGameDifficulty ?? null,
      })),
    })),
  };
}

const fullQuiz = (title: string, language: Language): Quiz => ({
  title, theme: 'neon', draft: false, anonymous: true, hostVotes: true, doubleFinale: true, jokers: true, language, teams: ['Rood', 'Blauw'],
  rounds: [
    { name: 'Kennismaken', description: 'Even warm worden', multiplier: 1, questions: [
      question('Wie komt altijd te laat?', { seconds: 20, unanimityBonus: true }),
      question('Wat is de lekkerste pizza?', { mode: 'poll', answers: ['Margherita', 'Hawaii', 'Quattro formaggi'], doublePoints: true }),
      question('Noem een kleur van de regenboog', { mode: 'herd' }),
    ] },
    { name: 'Kennis', description: '', multiplier: 3, questions: [
      question('Hoeveel poten heeft een spin?', { mode: 'trivia', answers: ['6', '8', '10'], correctAnswer: '8', speedBonus: true, seconds: 25,
        media: { kind: 'audio', url: 'https://example.com/spin.mp3', description: 'Een geluidsfragment', fragmentStartSeconds: 15 } }),
      question('Zet de seizoenen op volgorde', { mode: 'ranking', answers: ['Lente', 'Zomer', 'Herfst', 'Winter'] }),
      question('Wat gebeurt er op deze foto?', { mode: 'open', seconds: 45,
        media: { kind: 'image', url: 'https://example.com/foto.jpg', description: 'Een foto van een picknick' } }),
    ] },
    { name: 'Spelletjes', description: 'Even bewegen', multiplier: 2, questions: [
      question('Stop de klok', { mode: 'minigame', miniGame: 'clock', miniGameDifficulty: 'hard', seconds: 40 }),
    ] },
  ],
});

for (const [language, format] of [['nl', 'xlsx'], ['nl', 'csv'], ['en', 'csv'], ['es', 'xlsx']] as const) {
  test(`a quiz exported as ${format.toUpperCase()} (${language}) imports back as the same draft`, async ({ page }) => {
    const text = labels[language];
    const title = unique(`${prefix}rondje`);
    const created = await admin.post('/api/host/quizzes', { headers: csrf, data: fullQuiz(title, language) });
    expect(created.status(), await created.text()).toBe(200);
    await dashboard(page, language);

    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await row.getByLabel(text.more(title)).click();
    const [download] = await Promise.all([page.waitForEvent('download'),
      row.getByRole('button', { name: format === 'xlsx' ? text.excel : text.csv, exact: true }).click()]);
    expect(download.suggestedFilename()).toBe(`roundmates-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${format}`);
    const bytes = await readFile(await download.path());
    if (format === 'xlsx') expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK');
    else {
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      const header = bytes.toString('utf8').split('\r\n')[0];
      expect(header.split(language === 'en' ? ',' : ';').length).toBeGreaterThan(10);
    }

    await openPanel(page, language);
    await upload(page, await download.path() as string);
    const preview = panelOf(page).locator('.spreadsheet-preview');
    await expect(preview).toContainText(`${fullQuiz(title, language).rounds.length}`);
    await expect(preview.getByRole('status')).toContainText(text.clean);
    await expect(issues(page)).toHaveCount(0);
    const imported = `${title} (bestand)`;
    await preview.getByLabel(text.title).fill(imported);
    await preview.getByRole('button', { name: text.create, exact: true }).click();
    await expect(page.getByLabel('Quiztitel', { exact: true }).or(page.getByLabel(/Quiz title|Título del concurso|Quiztitel/)).first()).toHaveValue(imported);

    const quizzes = await library();
    const original = quizzes.find(saved => saved.quiz.title === title)!;
    const copy = quizzes.find(saved => saved.quiz.title === imported)!;
    expect(copy.id).not.toBe(original.id);
    expect(copy.quiz.draft).toBe(true);
    expect(shape(copy.quiz, format === 'xlsx')).toEqual(shape(original.quiz, format === 'xlsx'));
  });
}

test('the templates download in the chosen language and the example reads back without problems', async ({ page }) => {
  await dashboard(page);
  await openPanel(page);
  const fileLanguage = panelOf(page).getByLabel('Taal van het bestand');

  await fileLanguage.selectOption('en');
  const [csv] = await Promise.all([page.waitForEvent('download'), panelOf(page).getByRole('button', { name: 'CSV-sjabloon', exact: true }).click()]);
  expect(csv.suggestedFilename()).toBe('roundmates-quiz-template.csv');
  expect((await readFile(await csv.path())).toString('utf8').split('\r\n')[0]).toContain('Question,Type,Answer 1');

  await fileLanguage.selectOption('nl');
  const [dutchCsv] = await Promise.all([page.waitForEvent('download'), panelOf(page).getByRole('button', { name: 'CSV-sjabloon', exact: true }).click()]);
  expect(dutchCsv.suggestedFilename()).toBe('roundmates-quizsjabloon.csv');
  expect((await readFile(await dutchCsv.path())).toString('utf8').split('\r\n')[0]).toContain('Vraag;Type;Antwoord 1');

  const [blank] = await Promise.all([page.waitForEvent('download'), panelOf(page).getByRole('button', { name: 'Excel-sjabloon (.xlsx)', exact: true }).click()]);
  expect(blank.suggestedFilename()).toBe('roundmates-quizsjabloon.xlsx');
  await upload(page, await blank.path() as string);
  await expect(panelOf(page).getByRole('alert')).toContainText('Ik vond geen vragen in dit bestand.');
  await expect(panelOf(page).locator('.spreadsheet-preview')).toHaveCount(0);

  await upload(page, await dutchCsv.path() as string);
  const preview = panelOf(page).locator('.spreadsheet-preview');
  await expect(preview.getByRole('status')).toContainText('2 rondes · 7 vragen · geen problemen gevonden');
  await expect(panelOf(page).getByRole('alert')).toHaveCount(0);
  const title = unique(`${prefix}voorbeeld`);
  await preview.getByLabel('Titel van de quiz').fill(title);
  await preview.getByRole('button', { name: 'Maak concept', exact: true }).click();
  await expect(page.getByLabel('Quiztitel', { exact: true })).toHaveValue(title);
  await expect(page.getByLabel('Vraagtype')).toHaveCount(7);
  await expect(page.getByRole('status').filter({ hasText: 'Het bestand is ingelezen als concept' })).toBeVisible();
  const saved = (await library()).find(item => item.quiz.title === title)!;
  expect(saved.quiz.draft).toBe(true);
  expect(saved.quiz.rounds.flatMap(round => round.questions).map(item => item.mode)).toEqual(['majority', 'poll', 'open', 'trivia', 'ranking', 'herd', 'minigame']);
});

// A hand-made export from a Dutch Excel: semicolons, Windows-1252 and a mix of mistakes the importer repairs or reports.
const messy = [
  'Ronde;Vraag;Type;Antwoord 1;Antwoord 2;Antwoord 3;Juiste antwoord;Tijd (sec)',
  'Café;Wie is altijd te laat?;Wie van jullie?;;;;;20',
  ';Wat is de hoofdstad van België?;Kennisvraag;Antwerpen;Brussel;Gent;B;500',
  ';Beste pizza?;;Margherita;Hawaii;margherita;;',
  'Spelletjes;Stop de klok;Minigame;;;;;',
  'Slot;Wat zeg je bij proost?;Peiling;;;;;',
  ';Een vraag met een raar type;Onbekend;;;;;',
].join('\r\n');

test('a hand-made Windows-1252 CSV is repaired and the problems are listed per row', async ({ page }) => {
  await dashboard(page);
  await openPanel(page);
  await upload(page, csvFile('Sheet-rommelig.csv', messy, 'latin1'));
  const preview = panelOf(page).locator('.spreadsheet-preview');
  await expect(preview.getByRole('heading', { level: 3 })).toHaveText('Controle van Sheet-rommelig.csv');
  await expect(preview.getByRole('status')).toContainText('2 rondes · 5 vragen · 1 overgeslagen · 6 opmerkingen');
  await expect(preview.getByLabel('Titel van de quiz')).toHaveValue('Sheet rommelig');

  await expect(issues(page)).toHaveCount(6);
  await expect(issues(page).first()).toContainText('Rij 3: De tijd is aangepast naar 180 seconden');
  await expect(issues(page).filter({ hasText: 'Rij 4: Geen type ingevuld' })).toHaveCount(1);
  await expect(issues(page).filter({ hasText: 'Rij 4: Dubbele antwoorden zijn weggelaten.' })).toHaveCount(1);
  await expect(issues(page).filter({ hasText: 'Rij 5: Kies een minigame uit de lijst. De rij is overgeslagen.' })).toHaveAttribute('data-level', 'error');
  const showAll = preview.getByRole('button', { name: /^Toon alle \d+ meldingen$/ });
  await expect(showAll).toHaveAttribute('aria-expanded', 'false');
  await showAll.click();
  await expect(issues(page).last()).toContainText('Rondes zonder vragen');
  await expect(preview.getByRole('button', { name: 'Toon minder', exact: true })).toHaveAttribute('aria-expanded', 'true');

  await preview.getByRole('button', { name: 'Maak concept', exact: true }).click();
  await expect(page.getByLabel('Quiztitel', { exact: true })).toHaveValue('Sheet rommelig');
  const saved = (await library()).find(item => item.quiz.title === 'Sheet rommelig')!;
  expect(saved.quiz.draft).toBe(true);
  expect(saved.quiz.language).toBe('nl');
  expect(saved.quiz.rounds.map(round => round.name)).toEqual(['Café', 'Slot']);
  const [first, second] = saved.quiz.rounds;
  expect(first.questions.map(item => item.mode)).toEqual(['majority', 'trivia', 'poll']);
  expect(first.questions[0].seconds).toBe(20);
  expect(first.questions[1]).toMatchObject({ text: 'Wat is de hoofdstad van België?', answers: ['Antwerpen', 'Brussel', 'Gent'], correctAnswer: 'Brussel', seconds: 180 });
  expect(first.questions[2].answers).toEqual(['Margherita', 'Hawaii']);
  expect(second.questions.map(item => item.mode)).toEqual(['poll', 'majority']);
  expect(second.questions[0]).toMatchObject({ text: 'Wat zeg je bij proost?', answers: [] });
  expect(second.questions[1].text).toBe('Een vraag met een raar type');
});

test('files that cannot be read give a clear message and never reach the library', async ({ page }) => {
  await dashboard(page);
  await openPanel(page);
  const alert = panelOf(page).getByRole('alert');
  const cases: [string, { name: string; mimeType: string; buffer: Buffer }, string][] = [
    ['an old .xls file', { name: 'oud.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]) }, 'oude Excel-formaat'],
    ['an empty file', csvFile('leeg.csv', ''), 'Dit bestand is leeg.'],
    ['a file that is too large', csvFile('groot.csv', 'Vraag\r\n' + 'a'.repeat(2_000_001)), 'groter dan 2 MB'],
    ['a CSV without a question column', csvFile('rij.csv', 'naam;leeftijd\r\nAnna;31'), 'Ik vind geen kolom “Vraag”'],
    ['a broken .xlsx', { name: 'kapot.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004 this is not a zip file') }, 'geen leesbaar Excel-bestand'],
  ];
  for (const [name, file, message] of cases) {
    await upload(page, file);
    await expect(alert, name).toContainText(message);
    await expect(panelOf(page).locator('.spreadsheet-preview'), name).toHaveCount(0);
  }
  expect((await library()).filter(saved => saved.quiz.title.startsWith(prefix))).toHaveLength(0);
});

test('the preview needs a title and can be cancelled without saving anything', async ({ page }) => {
  await dashboard(page);
  await openPanel(page);
  await upload(page, csvFile('Sheet-annuleren.csv', 'Vraag;Type\r\nWie is de grappigste?;Wie van jullie?'));
  const preview = panelOf(page).locator('.spreadsheet-preview');
  const create = preview.getByRole('button', { name: 'Maak concept', exact: true });
  await expect(create).toBeEnabled();
  await preview.getByLabel('Titel van de quiz').fill('   ');
  await expect(create).toBeDisabled();
  await preview.getByRole('button', { name: 'Annuleren', exact: true }).click();
  await expect(preview).toHaveCount(0);
  expect((await library()).filter(saved => saved.quiz.title.startsWith(prefix))).toHaveLength(0);
});

const launcher = (page: Page) => page.locator('.assistant-launcher');
const assistant = (page: Page) => page.getByRole('dialog');

async function recorded(request: APIRequestContext) {
  return await (await request.get(`${mock}/__requests`)).json() as Array<{ messages: Array<{ role: string; content: string }> }>;
}

const attachment = csvFile('Sheet-assistent.csv', [
  'Ronde;Vraag;Type;Antwoord 1;Antwoord 2;Antwoord 3;Juiste antwoord',
  'Opwarmer;Wie komt altijd te laat?;Wie van jullie?;;;;',
  'Kennis;Wat is de hoofdstad van Frankrijk?;Kennisvraag;Parijs;Lyon;Nice;',
].join('\r\n'));

test('Assistmate checks an attached file locally and opens it as a draft without a model call', async ({ page, request }) => {
  await dashboard(page);
  await launcher(page).click();
  await expect(assistant(page).getByRole('button', { name: 'Hoe vul ik een quiz in met Excel?' })).toBeVisible();
  await assistant(page).locator('.assistant-attach input[type=file]').setInputFiles(attachment);

  const turn = assistant(page).locator('.assistant-turn[data-local=true]');
  await expect(turn).toContainText('Bestandscontrole');
  await expect(turn).toContainText('Ik heb Sheet-assistent.csv ingelezen: 2 rondes en 2 vragen.');
  await expect(turn).toContainText('Rij 3: Kennisvraag zonder juist antwoord');
  await expect(turn.locator('.assistant-draft')).toContainText('Sheet assistent');
  await expect(turn.locator('.assistant-draft')).toContainText('2 rondes · 2 vragen');
  expect(await recorded(request)).toHaveLength(0);

  await turn.getByRole('button', { name: 'Openen als concept', exact: true }).click();
  await expect(assistant(page)).toHaveCount(0);
  await expect(page.getByLabel('Quiztitel', { exact: true })).toHaveValue('Sheet assistent');
  await expect(page.getByLabel('Vraagtype')).toHaveCount(2);
  expect(await recorded(request)).toHaveLength(0);
  expect((await library()).find(saved => saved.quiz.title === 'Sheet assistent')?.quiz.draft).toBe(true);

  await launcher(page).click();
  await expect(turn.getByRole('button', { name: 'Opnieuw openen als concept', exact: true })).toBeVisible();
});

test('asking for feedback opens the draft and sends Assistmate a short request about that quiz, not the file or the check', async ({ page, request }) => {
  await dashboard(page, 'nl', quizmasterSession);
  await launcher(page).click();
  await assistant(page).locator('.assistant-attach input[type=file]').setInputFiles(attachment);
  const turn = assistant(page).locator('.assistant-turn[data-local=true]');
  await expect(turn).toContainText('Bestandscontrole');
  await turn.getByRole('button', { name: 'Openen en feedback vragen', exact: true }).click();

  const log = assistant(page).getByRole('log');
  await expect(log).toContainText('Je vroeg: Ik heb deze quiz zojuist uit een Excel- of CSV-bestand ingelezen.');
  await expect(page.getByLabel('Quiztitel', { exact: true })).toHaveValue('Sheet assistent');
  await expect(assistant(page).getByRole('checkbox', { name: /Sheet assistent/ })).toBeChecked();

  const calls = await recorded(request);
  expect(calls).toHaveLength(1);
  const conversation = calls[0].messages.filter(message => message.role !== 'system');
  expect(conversation).toHaveLength(1);
  expect(conversation[0].role).toBe('user');
  expect(conversation[0].content.length).toBeLessThanOrEqual(1900);
  expect(conversation[0].content).toContain('Rij 3: Kennisvraag zonder juist antwoord');
  expect(JSON.stringify(conversation)).not.toContain('Bestandscontrole');
  expect(JSON.stringify(conversation)).not.toContain('Ik heb Sheet-assistent.csv ingelezen');
  const shared = calls[0].messages.find(message => message.content.startsWith('The quiz currently open'))!;
  expect(shared.content).toContain('Quiz "Sheet assistent"');
  expect(shared.content).toContain('Wat is de hoofdstad van Frankrijk?');

  await assistant(page).getByRole('textbox').fill('Dank je, en nu de rest');
  await assistant(page).getByRole('button', { name: 'Versturen', exact: true }).click();
  await expect(log).toContainText('Je vroeg: Dank je, en nu de rest');
  const follow = (await recorded(request)).at(-1)!.messages.filter(message => message.role !== 'system');
  expect(follow.map(message => message.role)).toEqual(['user', 'assistant', 'user']);
});

test('the Excel suggestion answers from the knowledge base and an unreadable attachment is reported in the chat', async ({ page, request }) => {
  await dashboard(page, 'nl', quizmasterSession);
  await launcher(page).click();
  await assistant(page).getByRole('button', { name: 'Hoe vul ik een quiz in met Excel?' }).click();
  await expect(assistant(page).getByRole('log')).toContainText('Je vroeg: Hoe vul ik een quiz in met Excel?');
  const [call] = await recorded(request);
  expect(call.messages[0].content).toContain('Excel and CSV');

  await assistant(page).locator('.assistant-attach input[type=file]').setInputFiles(csvFile('Sheet-leeg.csv', ''));
  await expect(assistant(page).getByRole('alert')).toContainText('Dit bestand is leeg.');
  await expect(assistant(page).locator('.assistant-turn[data-local=true]')).toHaveCount(0);
  expect(await recorded(request)).toHaveLength(1);
});

for (const width of [320, 375, 430]) {
  test(`the spreadsheet panel and the file check fit a ${width}px phone and stay accessible`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 740 });
    // With a quiz in the library the panel follows the page title directly, which is where the heading order is tested.
    await saveQuiz(admin, quizOf(unique(`${prefix}bibliotheek`)));
    await dashboard(page);
    await openPanel(page);
    const audit = new ContrastAudit(testInfo);
    await audit.check(page, `panel ${width}`);
    await upload(page, csvFile('Sheet-telefoon.csv', messy, 'latin1'));
    const preview = panelOf(page).locator('.spreadsheet-preview');
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: /^Toon alle/ }).click();
    expect(await overflowOf(page)).toBeLessThanOrEqual(0);
    for (const button of await panelOf(page).getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box?.height ?? 44, await button.innerText()).toBeGreaterThanOrEqual(43);
      expect((box?.x ?? 0) + (box?.width ?? 0), await button.innerText()).toBeLessThanOrEqual(width);
    }
    await audit.check(page, `preview ${width}`);
    const result = await new AxeBuilder({ page }).include('#quiz-spreadsheet').analyze();
    expect(result.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.html).join(' | ')}`)).toEqual([]);

    await launcher(page).click();
    await assistant(page).locator('.assistant-attach input[type=file]').setInputFiles(csvFile('Sheet-telefoon.csv', messy, 'latin1'));
    await expect(assistant(page).locator('.assistant-turn[data-local=true]')).toBeVisible();
    expect(await overflowOf(page)).toBeLessThanOrEqual(0);
    await expect(assistant(page).getByRole('button', { name: 'Openen en feedback vragen', exact: true })).toBeInViewport();
    await audit.check(page, `file check ${width}`);
    const chat = await new AxeBuilder({ page }).include('#assistant-panel').analyze();
    expect(chat.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.html).join(' | ')}`)).toEqual([]);
    await audit.finish();
  });
}
