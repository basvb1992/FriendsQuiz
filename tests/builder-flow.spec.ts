import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { MiniGameDefinition, Quiz, QuizQuestion } from '../client/src/api';
import {
  administrator, approvedQuizmaster, clearLibrary, csrf, dialogOnce, overflowOf, password, question, quizOf, quizzesOf, removeAccount, saveQuiz, unique,
  type Session,
} from './builder-helpers';

const name = unique('bld');
let admin: APIRequestContext;
let api: APIRequestContext;
let session: Session;

async function purge() {
  const sessions = await (await api.get('/api/host/sessions')).json() as { code: string }[];
  for (const { code } of sessions) await api.delete(`/api/host/sessions/${code}`, { headers: csrf });
  await clearLibrary(api);
}

test.beforeAll(async ({ playwright, baseURL }) => {
  admin = await playwright.request.newContext({ baseURL, storageState: await administrator(playwright, baseURL) });
  session = await approvedQuizmaster(playwright, baseURL, admin, name);
  api = await playwright.request.newContext({ baseURL, storageState: session });
});

test.afterAll(async () => {
  await purge();
  await removeAccount(admin, name);
  await api.dispose();
  await admin.dispose();
});

test.beforeEach(async () => { await purge(); });

const button = (scope: Page | Locator, label: string) => scope.getByRole('button', { name: label, exact: true });
const editor = (page: Page) => page.locator('#quiz-editor');
const roundOf = (page: Page, round: number) => editor(page).locator('fieldset.editor-round').nth(round - 1);
const questionOf = (page: Page, round: number, number: number) => roundOf(page, round).locator('div.editor-question').nth(number - 1);
const textOf = (scope: Locator, number: number, label = 'Vraag') => scope.getByLabel(`${label} ${number}`, { exact: true });
const cardOf = (page: Page, title: string) => page.locator('li.quiz-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const stateOf = (page: Page) => editor(page).locator('.pb-state');
const reasonOf = (page: Page) => editor(page).locator('#publish-reason');
const flash = (page: Page, text: string) => expect(page.locator('#host-feedback')).toContainText(text);
const stepsOf = (n: number) => `${n} van 4 stappen`;
const expectSteps = (page: Page, n: number) => expect(editor(page).locator('progress')).toHaveAttribute('aria-valuetext', stepsOf(n));
const expectReason = (page: Page, text: string) => expect(reasonOf(page)).toContainText(text);
const READY = 'Klaar om te publiceren.';
const confirmClick = async (page: Page, target: { click(): Promise<void> }) => {
  const asked = dialogOnce(page, true);
  await target.click();
  await asked;
};

async function reveal(scope: Locator, summary: string, target: Locator) {
  if (!await target.isVisible()) await scope.locator('summary').filter({ hasText: summary }).first().click();
  await expect(target).toBeVisible();
}

async function signedIn(page: Page, path = '/?host=dashboard') {
  await page.context().addCookies(session.cookies);
  await page.goto(path);
}

function countWrites(page: Page) {
  const writes: string[] = [];
  page.on('request', request => {
    if (request.method() !== 'GET' && request.url().includes('/api/host/quizzes')) writes.push(request.method());
  });
  return writes;
}

const offscreenOf = (page: Page) => editor(page).locator('button, input, select, textarea, summary').evaluateAll(nodes => nodes.filter(node => {
  const box = node.getBoundingClientRect();
  return box.width > 1 && box.height > 1 && (box.left < -1 || box.right > window.innerWidth + 1);
}).map(node => `${node.tagName} ${node.getAttribute('aria-label') ?? node.textContent?.slice(0, 40) ?? ''}`));

test('a quizmaster signs in, builds a quiz with every question type, validates, saves, publishes and deletes it', async ({ page }) => {
  test.setTimeout(240_000);
  const title = `Vrijdagquiz ${name}`;
  const writes = countWrites(page);
  const games = await (await api.get('/api/host/minigames')).json() as MiniGameDefinition[];
  expect(games).toHaveLength(12);

  await page.goto('/?host=dashboard');
  await page.getByLabel('Gebruikersnaam', { exact: true }).fill(name);
  await page.getByLabel('Wachtwoord', { exact: true }).fill(password);
  await button(page, 'Aanmelden').click();
  await expect(page.getByRole('heading', { name: 'Quizbibliotheek' })).toBeVisible();
  await expect(page.getByText(`@${name}`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toBeVisible();
  await expect(page.locator('li.quiz-card')).toHaveCount(0);

  await button(page, 'Nieuwe quiz').click();
  await expect(page.locator('#editor-title')).toHaveText('Nieuwe quiz');
  await expect(editor(page).locator('.editor-count')).toHaveText('1 ronde · 1 vraag');
  await expect(stateOf(page)).toHaveText('Nieuwe quiz');
  await expectSteps(page, 0);
  await expectReason(page, 'Geef de quiz een titel. (nog 2 te doen)');
  await expect(roundOf(page, 1).getByRole('button', { name: 'Verwijder ronde 1' })).toBeDisabled();
  await expect(roundOf(page, 1).getByRole('button', { name: 'Ronde omhoog 1' })).toBeDisabled();
  await expect(button(questionOf(page, 1, 1), 'Verwijder vraag 1')).toBeDisabled();

  await button(editor(page), 'Publiceren').click();
  await expect(reasonOf(page)).toHaveAttribute('data-attempted', 'true');
  for (const field of ['title', 'round-0-name', 'q-0-0-text']) await expect(editor(page).locator(`[data-field="${field}"]`)).toHaveAttribute('aria-invalid', 'true');
  await expect(editor(page).getByLabel('Quiztitel')).toBeFocused();
  expect(writes).toEqual([]);
  await button(editor(page), 'Concept opslaan').click();
  await expect(page.locator('#host-feedback').getByRole('alert')).toBeVisible();
  expect(await quizzesOf(api)).toHaveLength(0);

  const next = editor(page).locator('.preparation-next');
  const titleField = editor(page).getByLabel('Quiztitel');
  const round1 = roundOf(page, 1);
  const q1 = questionOf(page, 1, 1);
  await expect(next).toContainText('Geef de quiz een titel.');
  await next.click();
  await expect(titleField).toBeFocused();
  await titleField.fill(title);
  await expectSteps(page, 1);
  await expect(next).toContainText('Geef ronde 1 een naam.');
  await next.click();
  await expect(round1.getByLabel('Rondenaam')).toBeFocused();
  await round1.getByLabel('Rondenaam').fill('Warming-up');
  await expectSteps(page, 2);
  await expect(next).toContainText('Schrijf de tekst van vraag 1.');
  await textOf(q1, 1).fill('Wie komt altijd te laat?');
  await expectSteps(page, 3);
  await expectReason(page, READY);
  await expect(editor(page).locator('.preparation-hint')).toContainText('Controleer je quiz');
  const steps = editor(page).locator('.preparation-steps li');
  await expect(steps).toHaveCount(4);
  await expect(steps.nth(2)).toHaveAttribute('data-complete', 'true');
  await expect(steps.nth(3)).toHaveAttribute('data-complete', 'false');
  await expect(editor(page).getByLabel('Quiztaal voor tv en scorebord')).toHaveValue('nl');

  const rules = editor(page).getByRole('group', { name: 'Spelregels' });
  const rule = (label: string) => rules.getByRole('checkbox', { name: label, exact: true });
  await rule('Anoniem stemmen').check();
  await expect(rules.getByText('Stemmen blijven anoniem.')).toBeVisible();
  await rule('Anoniem stemmen').uncheck();
  await expect(rules.getByText('Stemmen zijn zichtbaar voor de groep na de uitslag.')).toBeVisible();
  await rule('Borrelspel (18+)').check();
  await expect(rule('Anoniem stemmen')).toBeChecked();
  await expect(rules.getByLabel('Sfeer van de avond')).toBeVisible();
  await rule('Borrelspel (18+)').uncheck();
  await expect(rules.getByLabel('Sfeer van de avond')).toHaveCount(0);
  for (const label of ['Quizmaster mag stemmen', 'Dubbele punten voor de finale', 'Eén joker per speler voor dubbele vraagpunten',
    'Publieksreacties', 'Verborgen eend', 'Comeback op het podium']) await rule(label).check();
  await editor(page).getByLabel('Thema').selectOption('neon');

  const bonus = editor(page).locator('[data-field="bonus-finale"]');
  await bonus.getByLabel('Bonusfinale inschakelen').check();
  await expectReason(page, 'Schrijf een bonusopdracht van 1 tot 160 tekens.');
  await bonus.getByLabel('Opdracht').fill('Maak het beste eendengeluid');
  await bonus.getByLabel('Maximum punten per speler').fill('5');
  await expectReason(page, READY);

  const lobby = editor(page).getByRole('group', { name: 'Muziek tijdens het wachten' });
  await lobby.getByLabel('Wachtmuziek').selectOption('custom');
  const lobbyIssue = 'Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.';
  await expectReason(page, lobbyIssue);
  await lobby.getByLabel('Audiolink voor de lobby').fill('http://cdn.example.com/lobby.mp3');
  await expectReason(page, lobbyIssue);
  await lobby.getByLabel('Audiolink voor de lobby').fill('https://cdn.example.com/lobby.mp3');
  await expectReason(page, READY);

  const teams = editor(page).getByLabel('Teams (optioneel, één naam per regel)');
  await teams.fill('Alleen');
  await expectReason(page, 'Gebruik minstens twee teams, of laat de teams leeg.');
  await teams.fill('Rood\nBlauw');
  await expectReason(page, READY);
  await round1.getByLabel('Introductie').fill('Even opwarmen met de basis.');

  await expect(q1.locator('.q-mode')).toHaveText('Wie van jullie?');
  await q1.getByLabel('Tijd in seconden').fill('25');
  const excluded = q1.getByLabel('Uitgesloten namen (één per regel)');
  await reveal(q1, 'Antwoorden aanpassen', excluded);
  await excluded.fill('Bas');
  await reveal(q1, 'Punten voor deze vraag', q1.getByRole('checkbox', { name: 'Dubbele punten', exact: true }));
  await q1.getByRole('checkbox', { name: 'Dubbele punten', exact: true }).check();
  await q1.getByRole('checkbox', { name: 'Bonus bij unanimiteit', exact: true }).check();

  await button(round1, 'Vraag toevoegen').click();
  const q2 = questionOf(page, 1, 2);
  await textOf(q2, 2).fill('Welke pizza is de beste?');
  await q2.getByLabel('Vraagtype').selectOption('poll');
  await expect(q2.locator('.q-mode')).toHaveText('Peiling');
  await expectReason(page, 'Geef vraag 2 minstens twee antwoorden.');
  await q2.getByLabel('Eigen antwoorden (één per regel)').fill('Margherita\nSalami\nHawaii');
  await q2.getByLabel('Tijd in seconden').fill('40');
  await expectReason(page, READY);

  await button(round1, 'Vraag toevoegen').click();
  const q3 = questionOf(page, 1, 3);
  await textOf(q3, 3).fill('Wat is de hoofdstad van Spanje?');
  await q3.getByLabel('Vraagtype').selectOption('trivia');
  await expect(q3.locator('.q-mode')).toHaveText('Kennisvraag');
  await q3.getByLabel('Trivia-antwoorden (één per regel)').fill('Madrid\nBarcelona\nSevilla');
  await expectReason(page, 'Kies het juiste antwoord bij vraag 3.');
  await q3.getByLabel('Juiste antwoord').selectOption('Madrid');
  await expectReason(page, READY);
  await q3.getByLabel('Tijd in seconden').fill('20');
  await reveal(q3, 'Punten voor deze vraag', q3.getByRole('checkbox', { name: 'Snelheidsbonus voor een juist antwoord in de eerste helft', exact: true }));
  await q3.getByRole('checkbox', { name: 'Snelheidsbonus voor een juist antwoord in de eerste helft', exact: true }).check();

  await button(round1, 'Vraag toevoegen').click();
  const q4 = questionOf(page, 1, 4);
  await textOf(q4, 4).fill('Wat was jullie gekste vakantie?');
  await q4.getByLabel('Vraagtype').selectOption('open');
  await expect(q4.locator('.q-mode')).toHaveText('Open vraag');
  await expect(q4.locator('summary').filter({ hasText: 'Antwoorden aanpassen' })).toHaveCount(0);
  await q4.getByLabel('Tijd in seconden').fill('45');

  await button(round1, 'Vraag toevoegen').click();
  const q5 = questionOf(page, 1, 5);
  await textOf(q5, 5).fill('Spaarvraag');
  await q5.getByLabel('Vraagtype').selectOption('poll');
  await q5.getByLabel('Eigen antwoorden (één per regel)').fill('Wijn\nBier');
  let asked = dialogOnce(page, false);
  await q5.getByLabel('Vraagtype').selectOption('majority');
  expect(await asked).toContain('De bestaande antwoorden');
  await expect(q5.getByLabel('Vraagtype')).toHaveValue('poll');
  await expect(q5.getByLabel('Eigen antwoorden (één per regel)')).toHaveValue('Wijn\nBier');
  asked = dialogOnce(page, true);
  await q5.getByLabel('Vraagtype').selectOption('majority');
  await asked;
  await expect(q5.getByLabel('Vraagtype')).toHaveValue('majority');
  await expect(q5.locator('.q-mode')).toHaveText('Wie van jullie?');
  await expect(editor(page).locator('.editor-count')).toHaveText('1 ronde · 5 vragen');
  await confirmClick(page, button(q5, 'Verwijder vraag 5'));
  await expect(editor(page).locator('.editor-count')).toHaveText('1 ronde · 4 vragen');
  await expect(round1.locator('div.editor-question')).toHaveCount(4);

  await button(editor(page), 'Ronde toevoegen').click();
  await expect(editor(page).locator('.editor-count')).toHaveText('2 rondes · 5 vragen');
  await expectSteps(page, 1);
  await expectReason(page, 'Geef ronde 2 een naam.');
  const round2 = roundOf(page, 2);
  await round2.getByLabel('Rondenaam').fill('Finale-ronde');
  await round2.getByLabel('Puntenvermenigvuldiger').fill('3');
  await expectReason(page, 'Schrijf de tekst van ronde 2, vraag 1.');
  const r2q1 = questionOf(page, 2, 1);
  await textOf(r2q1, 1).fill('Zet de planeten op volgorde');
  await r2q1.getByLabel('Vraagtype').selectOption('ranking');
  await expect(r2q1.locator('.q-mode')).toHaveText('Volgorde');
  await r2q1.getByLabel('Juiste volgorde (3 tot 6 antwoorden, één per regel)').fill('Mercurius\nVenus');
  await expectReason(page, 'Zet bij ronde 2, vraag 1 3 tot 6 antwoorden op volgorde.');
  await r2q1.getByLabel('Juiste volgorde (3 tot 6 antwoorden, één per regel)').fill('Mercurius\nVenus\nAarde');
  await expectReason(page, READY);
  await expectSteps(page, 3);

  await button(round2, 'Vraag toevoegen').click();
  const r2q2 = questionOf(page, 2, 2);
  await textOf(r2q2, 2).fill('Noem een kleur van de regenboog');
  await r2q2.getByLabel('Vraagtype').selectOption('herd');
  await expect(r2q2.locator('.q-mode')).toHaveText('Zelfde antwoord');
  await expect(r2q2.getByText('Spelers typen zelf een kort antwoord')).toBeVisible();
  await expect(r2q2.locator('summary').filter({ hasText: 'Antwoorden aanpassen' })).toHaveCount(0);

  await button(round2, 'Muziekvraag toevoegen').click();
  const r2q3 = questionOf(page, 2, 3);
  await expect(textOf(r2q3, 3)).toHaveValue('Welk nummer hoor je?');
  await expect(r2q3.getByLabel('Vraagmedia')).toHaveValue('youtube');
  await expectReason(page, 'Geef ronde 2, vraag 3 minstens twee antwoorden.');
  await r2q3.getByLabel('Trivia-antwoorden (één per regel)').fill('Song A\nSong B\nSong C\nSong D');
  await expectReason(page, 'Kies het juiste antwoord bij ronde 2, vraag 3.');
  await r2q3.getByLabel('Juiste antwoord').selectOption('Song B');
  await expectReason(page, 'Plak een link bij de media van ronde 2, vraag 3.');
  await r2q3.getByLabel('HTTPS-link naar een YouTube-video').fill('https://youtu.be/AbCdEfGhIjK?t=12');
  await expect(r2q3.getByLabel('Starttijd fragment (seconden)')).toHaveValue('12');
  await r2q3.getByLabel('Toegankelijke omschrijving').fill('');
  await expectReason(page, 'Omschrijf de media bij ronde 2, vraag 3, zodat iedereen weet wat er te zien of horen is.');
  await r2q3.getByLabel('Toegankelijke omschrijving').fill('Intro van het nummer');
  await expectReason(page, READY);

  const picker = round2.locator('details.picker');
  await picker.locator('summary').click();
  const library = picker.getByLabel('Spel uit de bibliotheek');
  await expect(library.locator('option')).toHaveCount(games.length);
  await library.selectOption('price');
  await button(picker, 'Voeg dit spel toe').click();
  const r2q4 = questionOf(page, 2, 4);
  await expect(textOf(r2q4, 4)).toHaveValue('Prijsgevoel');
  await expect(r2q4.locator('.q-mode')).toHaveText('Minigame');
  await expect(r2q4.getByLabel('Minigame kiezen')).toHaveValue('price');
  await expect(r2q4.getByLabel('Vraagmedia')).toHaveCount(0);

  await button(round2, 'Vraag toevoegen').click();
  const r2q5 = questionOf(page, 2, 5);
  await textOf(r2q5, 5).fill('Mijn minigame');
  await r2q5.getByLabel('Vraagtype').selectOption('minigame');
  await expect(r2q5.getByLabel('Minigame kiezen')).toHaveValue(games[0].id);
  await r2q5.getByLabel('Minigame kiezen').selectOption('clock');
  await expect(textOf(r2q5, 5)).toHaveValue('Zeven seconden zen');
  await r2q5.getByLabel('Tijd in seconden').fill('10');
  await expectReason(page, 'Kies bij ronde 2, vraag 5 een tijd van 15 tot 180 seconden.');
  await r2q5.getByLabel('Tijd in seconden').fill('15');
  await r2q5.getByLabel('Moeilijkheidsgraad').selectOption('hard');
  await expectReason(page, READY);

  await picker.getByLabel('Spel uit de bibliotheek').selectOption('banana');
  await picker.getByLabel('Invoegen op positie').selectOption('0');
  await button(picker, 'Voeg dit spel toe').click();
  await expect(textOf(questionOf(page, 2, 1), 1)).toHaveValue('Banaanreflex');
  await button(round2, 'Vraag omlaag 1').click();
  await expect(textOf(questionOf(page, 2, 1), 1)).toHaveValue('Zet de planeten op volgorde');
  await expect(textOf(questionOf(page, 2, 2), 2)).toHaveValue('Banaanreflex');
  await button(round2, 'Vraag omhoog 2').click();
  await expect(textOf(questionOf(page, 2, 1), 1)).toHaveValue('Banaanreflex');
  await confirmClick(page, button(round2, 'Verwijder vraag 1'));
  await expect(textOf(questionOf(page, 2, 1), 1)).toHaveValue('Zet de planeten op volgorde');
  await expect(round2.locator('div.editor-question')).toHaveCount(5);

  await button(editor(page), 'Ronde omlaag 1').click();
  await expect(roundOf(page, 1).getByLabel('Rondenaam')).toHaveValue('Finale-ronde');
  await expect(roundOf(page, 2).getByLabel('Rondenaam')).toHaveValue('Warming-up');
  await button(editor(page), 'Ronde omhoog 2').click();
  await expect(roundOf(page, 1).getByLabel('Rondenaam')).toHaveValue('Warming-up');
  await expect(roundOf(page, 2).getByLabel('Puntenvermenigvuldiger')).toHaveValue('3');
  await button(editor(page), 'Ronde toevoegen').click();
  await expect(roundOf(page, 3)).toBeVisible();
  await confirmClick(page, button(roundOf(page, 3), 'Verwijder ronde 3'));
  await expect(editor(page).locator('fieldset.editor-round')).toHaveCount(2);
  await expect(editor(page).locator('.editor-count')).toHaveText('2 rondes · 9 vragen');

  await button(editor(page), 'Samenvatting').click();
  const preview = editor(page).getByRole('region', { name: 'Quizvoorbeeld' });
  await expect(preview.getByRole('heading', { name: title })).toBeVisible();
  await expect(preview.getByRole('heading', { level: 4 })).toHaveText(['Warming-up', 'Finale-ronde']);
  await expect(preview.locator('li')).toHaveCount(9);
  await button(editor(page), 'Samenvatting').click();
  await expect(preview).toHaveCount(0);

  await r2q3.getByLabel('Juiste antwoord').selectOption('');
  await expectReason(page, 'Kies het juiste antwoord bij ronde 2, vraag 3.');
  await expect(stateOf(page)).toHaveText('Niet opgeslagen');
  await button(editor(page), 'Concept opslaan').click();
  await flash(page, 'Concept opgeslagen.');
  await expect(stateOf(page)).toHaveText('Concept bewaard');
  await expect(page.locator('#editor-title')).toHaveText('Quiz bewerken');
  const card = cardOf(page, title);
  await expect(card.locator('.quiz-status')).toHaveText('Concept');
  await expect(button(card, 'Spelen')).toBeDisabled();
  await expect(card.locator('progress')).toHaveAttribute('aria-valuetext', stepsOf(2));
  const [draft] = await quizzesOf(api);
  expect(draft.quiz.draft).toBe(true);
  expect(draft.quiz.rounds[1].questions[2].correctAnswer ?? null).toBeNull();
  expect(await quizzesOf(api)).toHaveLength(1);

  await page.reload();
  await button(cardOf(page, title), 'Bewerken').click();
  await expect(page.locator('#editor-title')).toHaveText('Quiz bewerken');
  await expect(editor(page).getByLabel('Quiztitel')).toHaveValue(title);
  await expect(editor(page).locator('.editor-count')).toHaveText('2 rondes · 9 vragen');
  await expect(editor(page).getByLabel('Thema')).toHaveValue('neon');
  await expect(roundOf(page, 1).getByLabel('Rondenaam')).toHaveValue('Warming-up');
  await expect(roundOf(page, 2).getByLabel('Rondenaam')).toHaveValue('Finale-ronde');
  await expect(roundOf(page, 2).getByLabel('Puntenvermenigvuldiger')).toHaveValue('3');
  await expect(editor(page).locator('[data-field="bonus-finale"]').getByLabel('Opdracht')).toHaveValue('Maak het beste eendengeluid');
  await expect(editor(page).getByLabel('Audiolink voor de lobby')).toHaveValue('https://cdn.example.com/lobby.mp3');
  await expect(editor(page).getByLabel('Teams (optioneel, één naam per regel)')).toHaveValue('Rood\nBlauw');
  await expect(questionOf(page, 2, 3).getByLabel('Starttijd fragment (seconden)')).toHaveValue('12');
  await expectReason(page, 'Kies het juiste antwoord bij ronde 2, vraag 3.');
  await expect(stateOf(page)).toHaveText('Concept bewaard');

  await questionOf(page, 2, 3).getByLabel('Juiste antwoord').selectOption('Song B');
  await expectReason(page, READY);
  await button(editor(page), 'Publiceren').click();
  await flash(page, 'Quiz gepubliceerd.');
  await expect(stateOf(page)).toHaveText('Gepubliceerd');
  await expectSteps(page, 4);
  await expect(editor(page).locator('.preparation-hint')).toHaveText('Gepubliceerd en klaar om te spelen.');
  await expect(cardOf(page, title).locator('.quiz-status')).toHaveText('Gepubliceerd');
  await expect(button(cardOf(page, title), 'Spelen')).toBeEnabled();

  const [published] = await quizzesOf(api);
  const { quiz } = published;
  expect(quiz).toMatchObject({
    title, theme: 'neon', draft: false, anonymous: true, hostVotes: true, doubleFinale: true, jokers: true, reactions: true, mascot: true,
    comebackSpotlight: true, language: 'nl', teams: ['Rood', 'Blauw'],
    lobbyMusic: { mode: 'custom', url: 'https://cdn.example.com/lobby.mp3' }, bonusFinale: { prompt: 'Maak het beste eendengeluid', pointsCap: 5 },
  });
  expect(quiz.socialMode ?? false).toBe(false);
  expect(quiz.rounds.map(round => [round.name, round.multiplier])).toEqual([['Warming-up', 1], ['Finale-ronde', 3]]);
  const [first, second] = quiz.rounds;
  expect(first.description).toBe('Even opwarmen met de basis.');
  expect(first.questions.map(item => item.mode)).toEqual(['majority', 'poll', 'trivia', 'open']);
  expect(first.questions[0]).toMatchObject({ text: 'Wie komt altijd te laat?', seconds: 25, doublePoints: true, unanimityBonus: true, excludedNames: ['Bas'] });
  expect(first.questions[1]).toMatchObject({ seconds: 40, answers: ['Margherita', 'Salami', 'Hawaii'] });
  expect(first.questions[2]).toMatchObject({ correctAnswer: 'Madrid', speedBonus: true, seconds: 20, answers: ['Madrid', 'Barcelona', 'Sevilla'] });
  expect(first.questions[3]).toMatchObject({ seconds: 45, answers: [] });
  expect(second.questions.map(item => item.mode)).toEqual(['ranking', 'herd', 'trivia', 'minigame', 'minigame']);
  expect(second.questions[0].answers).toEqual(['Mercurius', 'Venus', 'Aarde']);
  expect(second.questions[2]).toMatchObject({ correctAnswer: 'Song B', media: { kind: 'youtube', description: 'Intro van het nummer', fragmentStartSeconds: 12 } });
  expect(second.questions[2].media?.url).toContain('AbCdEfGhIjK');
  expect(second.questions[3]).toMatchObject({ miniGame: 'price', miniGameDifficulty: 'medium' });
  expect(second.questions[4]).toMatchObject({ miniGame: 'clock', miniGameDifficulty: 'hard', seconds: 15 });

  await cardOf(page, title).getByLabel(`Meer acties voor ${title}`).click();
  asked = dialogOnce(page, true);
  await button(cardOf(page, title), 'Verwijderen').click();
  expect(await asked).toContain('Deze quiz verwijderen?');
  await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toBeVisible();
  await expect.poll(async () => (await quizzesOf(api)).length).toBe(0);
});

test('a published quiz can be reopened, edited, returned to draft, duplicated, started and removed', async ({ page }) => {
  test.setTimeout(120_000);
  const title = `Terugkomquiz ${name}`;
  const saved = await saveQuiz(api, quizOf(title, [question('Wie komt altijd te laat?'), question('Wie zingt het hardst?')]));
  let code: string | null = null;
  try {
    await signedIn(page);
    let card = cardOf(page, title);
    await expect(card.locator('.quiz-status')).toHaveText('Gepubliceerd');
    await expect(card.locator('progress')).toHaveAttribute('aria-valuetext', stepsOf(4));
    await button(card, 'Bewerken').click();
    await expect(page.locator('#editor-title')).toHaveText('Quiz bewerken');
    await expect(stateOf(page)).toHaveText('Gepubliceerd');
    await expectSteps(page, 4);

    const edited = `${title} v2`;
    await editor(page).getByLabel('Quiztitel').fill(edited);
    await expect(stateOf(page)).toHaveText('Niet opgeslagen');
    await expectSteps(page, 3);
    await button(editor(page), 'Wijzigingen opslaan').click();
    await flash(page, 'Quiz gepubliceerd.');
    await expect(stateOf(page)).toHaveText('Gepubliceerd');
    await expectSteps(page, 4);
    let [stored] = await quizzesOf(api);
    expect(stored.quiz).toMatchObject({ title: edited, draft: false });
    expect(stored.version).not.toBe(saved.version);
    card = cardOf(page, edited);
    await expect(card.locator('.quiz-status')).toHaveText('Gepubliceerd');

    await confirmClick(page, button(questionOf(page, 1, 2), 'Verwijder vraag 2'));
    await expect(editor(page).locator('.editor-count')).toHaveText('1 ronde · 1 vraag');
    let asked = dialogOnce(page, false);
    await button(editor(page), 'Terugzetten naar concept').click();
    expect(await asked).toContain('Terugzetten naar concept?');
    [stored] = await quizzesOf(api);
    expect(stored.quiz.draft).toBe(false);
    expect(stored.quiz.rounds[0].questions).toHaveLength(2);
    asked = dialogOnce(page, true);
    await button(editor(page), 'Terugzetten naar concept').click();
    await asked;
    await flash(page, 'Concept opgeslagen.');
    await expect(stateOf(page)).toHaveText('Concept bewaard');
    await expect(card.locator('.quiz-status')).toHaveText('Concept');
    await expect(button(card, 'Spelen')).toBeDisabled();
    await expect(button(editor(page), 'Concept opslaan')).toBeVisible();
    [stored] = await quizzesOf(api);
    expect(stored.quiz.draft).toBe(true);
    expect(stored.quiz.rounds[0].questions).toHaveLength(1);
    await button(editor(page), 'Publiceren').click();
    await flash(page, 'Quiz gepubliceerd.');
    await expect(button(card, 'Spelen')).toBeEnabled();

    await editor(page).getByLabel('Quiztitel').fill(`${edited} x`);
    asked = dialogOnce(page, false);
    await button(editor(page), 'Sluiten').click();
    expect(await asked).toContain('Niet-opgeslagen wijzigingen weggooien?');
    await expect(editor(page).getByLabel('Quiztitel')).toHaveValue(`${edited} x`);
    asked = dialogOnce(page, true);
    await button(editor(page), 'Sluiten').click();
    await asked;
    await expect(editor(page)).toHaveCount(0);
    await expect(card).toBeVisible();

    await card.getByLabel(`Meer acties voor ${edited}`).click();
    await button(card, 'Dupliceren').click();
    await expect(page.locator('#editor-title')).toHaveText('Quiz bewerken');
    await expect(editor(page).getByLabel('Quiztitel')).toHaveValue(`${edited} (kopie)`);
    await expect(stateOf(page)).toHaveText('Concept bewaard');
    await expect.poll(async () => (await quizzesOf(api)).length).toBe(2);
    await button(editor(page), 'Sluiten').click();
    const copy = cardOf(page, `${edited} (kopie)`);
    await expect(copy.locator('.quiz-status')).toHaveText('Concept');
    await copy.getByLabel(`Meer acties voor ${edited} (kopie)`).click();
    asked = dialogOnce(page, true);
    await button(copy, 'Verwijderen').click();
    expect(await asked).toContain('Deze quiz verwijderen?');
    await expect(copy).toHaveCount(0);
    expect(await quizzesOf(api)).toHaveLength(1);

    await button(card, 'Spelen').click();
    await expect(page.getByRole('region', { name: 'Voordat jullie beginnen', exact: true })).toBeVisible();
    code = new URL(page.url()).searchParams.get('host');
    expect(code).toBeTruthy();
    await button(page, 'Sla de startgids over').click();
    await expect(button(page, 'Open de startgids')).toBeVisible();
    const sessions = await (await api.get('/api/host/sessions')).json() as { code: string; title: string }[];
    expect(sessions.map(item => [item.code, item.title])).toContainEqual([code, edited]);
  } finally {
    if (code) await api.delete(`/api/host/sessions/${code}`, { headers: csrf });
    await api.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  }
});

test('an incomplete draft leads the quizmaster through every missing piece until it publishes', async ({ page }) => {
  const title = `Halfklaar ${name}`;
  const incomplete = quizOf(title, [
    question(''),
    question('Welk dier is het?', { mode: 'trivia', answers: ['Kat', 'Hond', 'Vis'] }),
    question('Zet op volgorde', { mode: 'ranking', answers: ['A', 'B'] }),
    question('Welk fragment?', { media: { kind: 'youtube', url: '', description: '' } }),
  ], { draft: true });
  incomplete.rounds[0].name = '';
  const saved = await saveQuiz(api, incomplete);
  await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
  await expect(page.locator('#editor-title')).toHaveText('Quiz bewerken');
  await expect(stateOf(page)).toHaveText('Concept bewaard');
  await expect(cardOf(page, title).locator('progress')).toHaveAttribute('aria-valuetext', stepsOf(1));
  await expectSteps(page, 1);
  await expectReason(page, 'Geef ronde 1 een naam. (nog 5 te doen)');
  await button(editor(page), 'Publiceren').click();
  await expect(roundOf(page, 1).getByLabel('Rondenaam')).toBeFocused();

  const next = editor(page).locator('.preparation-next');
  const field = (id: string) => editor(page).locator(`[data-field="${id}"]`);
  const steps: [string, Locator, () => Promise<void>][] = [
    ['Geef ronde 1 een naam.', field('round-0-name'), () => field('round-0-name').fill('Ronde van de dag')],
    ['Schrijf de tekst van vraag 1.', field('q-0-0-text'), () => field('q-0-0-text').fill('Wie komt altijd te laat?')],
    ['Kies het juiste antwoord bij vraag 2.', field('q-0-1-correct'), async () => { await field('q-0-1-correct').selectOption('Kat'); }],
    ['Zet bij vraag 3 3 tot 6 antwoorden op volgorde.', field('q-0-2-answers'), () => field('q-0-2-answers').fill('A\nB\nC')],
    ['Plak een link bij de media van vraag 4.', field('q-0-3-media-url'), () => field('q-0-3-media-url').fill('https://www.youtube.com/watch?v=AbCdEfGhIjK')],
    ['Omschrijf de media bij vraag 4, zodat iedereen weet wat er te zien of horen is.', field('q-0-3-media-description'),
      () => field('q-0-3-media-description').fill('Het refrein van het lied')],
  ];
  for (const [issue, target, fix] of steps) {
    await expect(next).toContainText(issue);
    await next.click();
    await expect(target).toBeFocused();
    await fix();
  }
  await expectReason(page, READY);
  await expectSteps(page, 3);
  await button(editor(page), 'Publiceren').click();
  await flash(page, 'Quiz gepubliceerd.');
  await expectSteps(page, 4);
  const [published] = await quizzesOf(api);
  expect(published.quiz.draft).toBe(false);
  expect(published.quiz.rounds[0].questions[3].media?.url).toContain('AbCdEfGhIjK');
});

const chrome = {
  en: {
    library: 'Quiz library', empty: 'No quizzes yet.', create: 'New quiz', count: (rounds: string, questions: string) => `${rounds} round · ${questions} question${questions === '1' ? '' : 's'}`,
    progress: 'Preparation progress', steps: (n: number) => `${n} of 4 steps`, title: 'Give the quiz a title. (2 more to do)', round: 'Name round 1.',
    text: 'Write the text of question 1.', ready: 'Ready to publish.', publish: 'Publish', save: 'Save draft', saved: 'Draft saved.',
    published: 'Quiz published.', draft: 'Draft saved', live: 'Published', titleLabel: 'Quiz title', roundLabel: 'Round name', question: 'Question',
    type: 'Question type', herd: 'Same answer', addQuestion: 'Add question', group: 'Save and publish', rules: 'House rules', chip: 'Draft',
    chipLive: 'Published', play: 'Play', languageLabel: 'Quiz language for TV and scoreboard', eyebrow: 'Prepare a quiz',
  },
  es: {
    library: 'Biblioteca de concursos', empty: 'Todavía no hay concursos.', create: 'Nuevo concurso', count: (rounds: string, questions: string) => `${rounds} ronda · ${questions} pregunta${questions === '1' ? '' : 's'}`,
    progress: 'Progreso de preparación', steps: (n: number) => `${n} de 4 pasos`, title: 'Pon un título al concurso. (2 más por hacer)', round: 'Pon un nombre a la ronda 1.',
    text: 'Escribe el texto de la pregunta 1.', ready: 'Listo para publicar.', publish: 'Publicar', save: 'Guardar borrador', saved: 'Borrador guardado.',
    published: 'Concurso publicado.', draft: 'Borrador guardado', live: 'Publicado', titleLabel: 'Título del concurso', roundLabel: 'Nombre de la ronda', question: 'Pregunta',
    type: 'Tipo de pregunta', herd: 'Misma respuesta', addQuestion: 'Añadir pregunta', group: 'Guardar y publicar', rules: 'Reglas del juego', chip: 'Borrador',
    chipLive: 'Publicado', play: 'Jugar', languageLabel: 'Idioma del concurso para TV y marcador', eyebrow: 'Preparar un concurso',
  },
} as const;

for (const language of ['en', 'es'] as const) {
  test(`the editor speaks ${language === 'en' ? 'English' : 'Spanish'} and saves a quiz in that language`, async ({ page }) => {
    const t = chrome[language];
    const title = `Quiz ${language} ${name}`;
    const writes = countWrites(page);
    await page.context().addCookies(session.cookies);
    if (language === 'en') {
      await page.goto('/?host=dashboard');
      await expect(page.getByRole('heading', { name: 'Quizbibliotheek' })).toBeVisible();
      await page.getByRole('group', { name: 'Taal kiezen' }).getByRole('button', { name: 'English' }).click();
    } else {
      await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'es'));
      await page.goto('/?host=dashboard');
    }
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.getByRole('heading', { name: t.library })).toBeVisible();
    await expect(page.getByRole('heading', { name: t.empty })).toBeVisible();
    await button(page, t.create).click();
    await expect(page.locator('#editor-title')).toHaveText(t.create);
    await expect(editor(page).locator('.eyebrow')).toHaveText(t.eyebrow);
    await expect(editor(page).locator('.editor-count')).toHaveText(t.count('1', '1'));
    await expect(editor(page).locator('progress')).toHaveAttribute('aria-label', t.progress);
    await expect(editor(page).locator('progress')).toHaveAttribute('aria-valuetext', t.steps(0));
    await expect(editor(page).getByRole('group', { name: t.rules })).toBeVisible();
    await expect(editor(page).getByRole('group', { name: t.group })).toBeVisible();
    await expect(editor(page).getByLabel(t.languageLabel)).toHaveValue(language);
    await expectReason(page, t.title);
    await button(editor(page), t.publish).click();
    await expect(reasonOf(page)).toHaveAttribute('data-attempted', 'true');
    await expect(editor(page).getByLabel(t.titleLabel)).toBeFocused();
    expect(writes).toEqual([]);

    await editor(page).getByLabel(t.titleLabel).fill(title);
    await expect(editor(page).locator('progress')).toHaveAttribute('aria-valuetext', t.steps(1));
    await expectReason(page, t.round);
    await roundOf(page, 1).getByLabel(t.roundLabel).fill('R1');
    await expectReason(page, t.text);
    await textOf(questionOf(page, 1, 1), 1, t.question).fill('Q1');
    await expect(editor(page).locator('progress')).toHaveAttribute('aria-valuetext', t.steps(3));
    await expectReason(page, t.ready);
    await button(roundOf(page, 1), t.addQuestion).click();
    const second = questionOf(page, 1, 2);
    await textOf(second, 2, t.question).fill('Q2');
    await second.getByLabel(t.type).selectOption('herd');
    await expect(second.locator('.q-mode')).toHaveText(t.herd);
    await expect(editor(page).locator('.editor-count')).toHaveText(t.count('1', '2'));

    await button(editor(page), t.save).click();
    await flash(page, t.saved);
    await expect(stateOf(page)).toHaveText(t.draft);
    const card = cardOf(page, title);
    await expect(card.locator('.quiz-status')).toHaveText(t.chip);
    await expect(button(card, t.play)).toBeDisabled();
    await button(editor(page), t.publish).click();
    await flash(page, t.published);
    await expect(stateOf(page)).toHaveText(t.live);
    await expect(card.locator('.quiz-status')).toHaveText(t.chipLive);
    await expect(button(card, t.play)).toBeEnabled();
    await expect(editor(page).locator('progress')).toHaveAttribute('aria-valuetext', t.steps(4));
    const [stored] = await quizzesOf(api);
    expect(stored.quiz).toMatchObject({ title, language, draft: false });
    expect(stored.quiz.rounds[0].questions.map(item => item.mode)).toEqual(['majority', 'herd']);
  });
}

const rich = (title: string): Quiz => {
  const longText = 'Welke van jullie heeft de allerlangste vraagtekst van de avond, zodat we kunnen zien of die netjes over meerdere regels loopt en niet buiten beeld valt?';
  const answers = ['Eerste lange antwoord uit de rij', 'Tweede lange antwoord uit de rij', 'Derde lange antwoord uit de rij', 'Vierde lange antwoord uit de rij'];
  const questions = (...items: QuizQuestion[]) => items;
  return quizOf(title, [], {
    anonymous: true, hostVotes: true, jokers: true, reactions: true, mascot: true, comebackSpotlight: true, teams: ['Rood', 'Blauw'], language: 'nl',
    lobbyMusic: { mode: 'custom', url: 'https://cdn.example.com/een/heel/lang/pad/naar/de/wachtmuziek/voor-de-lobby-van-vanavond.mp3' },
    bonusFinale: { prompt: 'Maak samen het mooiste eendengeluid van de avond en laat de quizmaster beslissen wie er het meest overtuigend klinkt.', pointsCap: 10 },
    rounds: [
      { name: 'Een heel lange rondenaam die op een telefoon moet afbreken', description: 'Een lange introductie voor deze ronde om te zien of die afbreekt.', multiplier: 2,
        questions: questions(
          question(longText, { excludedNames: ['Anna-Maria van der Berg'], doublePoints: true, unanimityBonus: true }),
          question('Welk antwoord kies je?', { mode: 'poll', answers: [...answers, 'Vijfde lange antwoord uit de rij', 'Zesde lange antwoord uit de rij'] }),
          question('Welk antwoord is juist?', { mode: 'trivia', answers, correctAnswer: answers[2], speedBonus: true }),
          question('Wat is jullie gekste herinnering?', { mode: 'open' })) },
      { name: 'Finale', description: '', multiplier: 3,
        questions: questions(
          question('Zet op volgorde', { mode: 'ranking', answers: [...answers, 'Vijfde lange antwoord uit de rij', 'Zesde lange antwoord uit de rij'] }),
          question('Noem een kleur van de regenboog', { mode: 'herd' }),
          question('Welk nummer hoor je?', { mode: 'trivia', answers, correctAnswer: answers[0],
            media: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', description: 'Een lange omschrijving van het fragment dat je in deze vraag te horen krijgt.', fragmentStartSeconds: 12 } }),
          question('Zeven seconden zen', { mode: 'minigame', miniGame: 'clock', miniGameDifficulty: 'hard', seconds: 30 })) },
    ],
  });
};

for (const [width, height] of [[320, 640], [390, 844]]) {
  test(`the editor of a rich quiz does not overflow on a ${width}x${height} phone`, async ({ page }) => {
    test.setTimeout(90_000);
    const title = `Telefoonquiz met een bijzonder lange titel om te testen ${name}`.slice(0, 70);
    const saved = await saveQuiz(api, rich(title));
    await page.setViewportSize({ width, height });
    await signedIn(page, `/?host=dashboard&quiz=${saved.id}`);
    await expect(page.locator('#editor-title')).toHaveText('Quiz bewerken');
    await expect(editor(page).locator('.editor-count')).toHaveText('2 rondes · 8 vragen');
    expect(await overflowOf(page), 'library and editor').toBeLessThanOrEqual(0);
    expect(await offscreenOf(page), 'controls inside the viewport').toEqual([]);

    await editor(page).locator('details').evaluateAll(all => all.forEach(item => { (item as HTMLDetailsElement).open = true; }));
    expect(await overflowOf(page), 'every section open').toBeLessThanOrEqual(0);
    expect(await offscreenOf(page), 'controls inside the viewport with every section open').toEqual([]);

    await button(editor(page), 'Samenvatting').click();
    await expect(editor(page).getByRole('region', { name: 'Quizvoorbeeld' })).toBeVisible();
    expect(await overflowOf(page), 'preview open').toBeLessThanOrEqual(0);

    await editor(page).getByLabel('Quiztitel').fill('');
    await button(editor(page), 'Wijzigingen opslaan').click();
    await expect(reasonOf(page)).toHaveAttribute('data-attempted', 'true');
    await expect(reasonOf(page)).toContainText('Geef de quiz een titel.');
    expect(await overflowOf(page), 'validation shown').toBeLessThanOrEqual(0);
    await expect(button(editor(page), 'Wijzigingen opslaan')).toBeVisible();
    const bar = await editor(page).getByRole('group', { name: 'Opslaan en publiceren' }).boundingBox();
    expect(bar && bar.x >= 0 && bar.x + bar.width <= width + 1).toBe(true);
  });
}
