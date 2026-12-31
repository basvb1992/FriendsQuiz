import { expect, test, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { HostAccount, Quiz, SavedQuiz, Session } from '../client/src/api';
import { ContrastAudit } from './contrast-helper';
import { defaultAppearance } from '../client/src/Appearance';
import { quizTemplatesFor, quizTemplateTopics } from '../client/src/quizTemplates';
import { regularTemplatesPerTopic, socialTemplateCount, templatesPerLanguage } from '../client/src/templateCounts';
import { sampleQuiz } from '../client/src/sample';
import { eveningPackIds } from '../client/src/eveningPacks';
import { approveAndSetPassword, confirmSignup } from './support/account-signup';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';
const unique = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
const templatesIn = (topic: string) => topic === 'social' ? socialTemplateCount : regularTemplatesPerTopic;

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL });
  try {
    expect((await admin.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
    adminSession = await admin.storageState();
  } finally { await admin.dispose(); }
});

async function removeAccount(admin: APIRequestContext, name: string) {
  const accounts = await (await admin.get('/api/host/accounts')).json() as HostAccount[];
  const listed = accounts.find(account => account.name === name);
  if (!listed) return;
  if (listed.state === 'active') await admin.delete(`/api/host/accounts/${name}`, { headers: csrf });
  await admin.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
}

test('all examples in each language preserve question structure, correct answers and independent playable copies', async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL, storageState: adminSession });
  const ids: string[] = [];
  try {
    const sources = quizTemplatesFor('nl').map(template => template.create());
    for (const language of ['nl', 'en', 'es'] as const) {
      const templates = quizTemplatesFor(language);
      expect(templates).toHaveLength(templatesPerLanguage);
      for (const topic of quizTemplateTopics) expect(templates.filter(template => template.topic === topic.id)).toHaveLength(templatesIn(topic.id));
      const quizzes = templates.map(template => template.create());
      expect(new Set(quizzes.map(quiz => quiz.title)).size).toBe(templatesPerLanguage);
      expect(quizzes.flatMap(quiz => quiz.rounds.flatMap(round => round.questions)))
        .toHaveLength((templatesPerLanguage - socialTemplateCount) * 9 + socialTemplateCount * 12);
      expect(quizzes.filter(quiz => quiz.socialMode).map(quiz => quiz.socialLevel).sort()).toEqual([1, 1, 1, 1, 1, 2, 2, 3, 3]);
      for (const [index, template] of templates.entries()) {
        const quiz = quizzes[index];
        expect(quiz.language).toBe(language);
        expect(quiz.socialLevel).toBe(sources[index].socialLevel);
        expect(quiz.rounds).toHaveLength(3);
        expect(quiz.rounds.every(round => round.questions.length === (template.topic === 'social' ? 4 : 3))).toBe(true);
        expect(Boolean(quiz.socialMode)).toBe(template.topic === 'social');
        if (language !== 'nl') {
          const texts = quiz.rounds.flatMap(round => round.questions.map(question => question.text));
          const originalTexts = sources[index].rounds.flatMap(round => round.questions.map(question => question.text));
          expect(texts.filter((text, position) => text !== originalTexts[position]).length).toBeGreaterThanOrEqual(Math.ceil(texts.length * .8));
        }
        quiz.rounds.forEach((round, ri) => round.questions.forEach((question, qi) => {
          const source = sources[index].rounds[ri].questions[qi];
          expect(question.mode).toBe(source.mode);
          expect(question.answers).toHaveLength(source.answers.length);
          if (source.correctAnswer) expect(question.answers.indexOf(question.correctAnswer!)).toBe(source.answers.indexOf(source.correctAnswer));
        }));
        const herdQuestions = quiz.rounds.flatMap(round => round.questions).filter(question => question.mode === 'herd');
        expect(herdQuestions, `${language}: ${quiz.title} has one same-answer question`).toHaveLength(1);
        expect(herdQuestions[0].answers).toEqual([]);
        expect(herdQuestions[0].excludedNames).toEqual([]);
        if (language !== 'nl') {
          const dutch = sources[index].rounds.flatMap(round => round.questions).find(question => question.mode === 'herd')!;
          expect(herdQuestions[0].text, `${language}: ${quiz.title} translates the same-answer question`).not.toBe(dutch.text);
        }
        const original = structuredClone(quiz);
        quiz.rounds[0].questions[0].text = 'Edited question';
        quiz.rounds[0].questions[0].answers.push('Edited answer');
        expect(template.create()).toEqual(original);
        const response = await request.post('/api/host/quizzes', { headers: csrf, data: { ...original, draft: false } });
        expect(response.status(), `${language}: ${original.title}: ${await response.text()}`).toBe(200);
        const saved: SavedQuiz = await response.json();
        ids.push(saved.id);
        expect(saved.quiz.language).toBe(language);
        expect(saved.quiz.draft).toBe(false);
      }
      const sample = sampleQuiz(language);
      expect(sample.language).toBe(language);
      expect(sample.rounds).toHaveLength(5);
      expect(sample.rounds.flatMap(round => round.questions)).toHaveLength(50);
      const response = await request.post('/api/host/quizzes', { headers: csrf, data: { ...sample, draft: false } });
      expect(response.status(), `${language} sample: ${await response.text()}`).toBe(200);
      ids.push((await response.json() as SavedQuiz).id);
    }
  } finally {
    for (const id of ids) expect((await request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
    await request.dispose();
  }
});

for (const language of ['nl', 'en'] as const) {
  test(`the mobile ${language} library filters the examples per topic and opens an editable copy`, async ({ page, context }, testInfo) => {
    await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), language);
    await context.addCookies(adminSession.cookies);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?host=dashboard');
    const en = language === 'en';
    await page.getByText(en ? 'Choose a quiz template' : 'Kies een quizsjabloon', { exact: true }).click();
    const chooser = page.locator('#quiz-templates');
    const useButtons = chooser.getByRole('button', { name: en ? /^Use / : /^Gebruik / });
    const filter = chooser.getByLabel(en ? 'Topic' : 'Onderwerp');
    // The chooser starts on the evening packs; the full list is one tap away.
    await expect(filter).toHaveValue('packs');
    await expect(useButtons).toHaveCount(0);
    await chooser.getByRole('button', { name: en ? 'Show all templates' : 'Alle sjablonen tonen', exact: true }).click();
    await expect(useButtons).toHaveCount(templatesPerLanguage);
    for (const topic of quizTemplateTopics) {
      await filter.selectOption(topic.id);
      await expect(chooser.getByRole('region')).toHaveCount(1);
      const group = chooser.getByRole('region', { name: en ? topic.labelEn : topic.label, exact: true });
      await expect(group.getByRole('button')).toHaveCount(templatesIn(topic.id));
      await expect(useButtons).toHaveCount(templatesIn(topic.id));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const screenshot = testInfo.outputPath(`example-library-${language}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach('example-library', { path: screenshot, contentType: 'image/png' });
    const template = quizTemplatesFor(language).filter(template => template.topic === 'social').at(-1)!.create();
    const use = chooser.getByRole('button', { name: `${en ? 'Use' : 'Gebruik'} ${template.title}`, exact: true });
    await use.click();
    await expect(page.getByLabel(en ? 'Quiz title' : 'Quiztitel', { exact: true })).toHaveValue(template.title);
    await expect(page.getByLabel(en ? 'Question type' : 'Vraagtype')).toHaveCount(12);
    expect(await page.getByLabel(en ? 'Question type' : 'Vraagtype')
      .evaluateAll(selects => selects.filter(select => (select as HTMLSelectElement).value === 'herd').length)).toBe(1);
    await expect(page.getByText(en ? /^Players type a short answer of their own\./ : /^Spelers typen zelf een kort antwoord\./)).toHaveCount(1);
    await expect(page.getByLabel(en ? 'Social edition (18+)' : 'Borrelspel (18+)', { exact: true })).toBeChecked();
    await expect(page.getByRole('button', { name: en ? 'Publish' : 'Publiceren', exact: true })).toBeEnabled();
    await filter.selectOption('all');
    await expect(useButtons).toHaveCount(templatesPerLanguage);
  });
}

for (const [interfaceLanguage, label, topicLabel, use, titleLabel, quizLanguageLabel] of [
  ['nl', 'Quiztaal', 'Onderwerp', 'Gebruik', 'Quiztitel', 'Quiztaal voor tv en scorebord'],
  ['en', 'Quiz language', 'Topic', 'Use', 'Quiz title', 'Quiz language for TV and scoreboard'],
  ['es', 'Idioma del concurso', 'Tema', 'Usar', 'Título del concurso', 'Idioma del concurso para TV y marcador'],
] as const) {
  test(`template language and topic filters are independent of the ${interfaceLanguage} interface`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), interfaceLanguage);
    await page.context().addCookies(adminSession.cookies);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?host=dashboard');
    const chooser = page.locator('#quiz-templates');
    await chooser.locator('summary').click();
    const languageFilter = chooser.getByRole('combobox', { name: label, exact: true });
    const topicFilter = chooser.getByRole('combobox', { name: topicLabel, exact: true });
    await expect(languageFilter).toHaveValue(interfaceLanguage);
    await topicFilter.selectOption('all');
    const buttons = chooser.getByRole('button', { name: new RegExp(`^${use} `) });
    await expect(buttons).toHaveCount(templatesPerLanguage);
    await languageFilter.selectOption('all');
    await expect(buttons).toHaveCount(templatesPerLanguage * 3);
    await topicFilter.selectOption('friends');
    await expect(buttons).toHaveCount(15);
    for (const languageName of ['Nederlands', 'English', 'Español']) {
      await expect(chooser.getByRole('button', { name: new RegExp(`^${use} .*\\(${languageName}\\)$`) })).toHaveCount(5);
      await expect(chooser.getByRole('button', { name: new RegExp(`(?:Open voorbeeld|Open example|Abrir ejemplo) \\(${languageName}\\)`) })).toHaveCount(1);
    }
    for (const quizLanguage of ['nl', 'en', 'es'] as const) {
      await languageFilter.selectOption(quizLanguage);
      await expect(buttons).toHaveCount(5);
      const example = quizTemplatesFor(quizLanguage).find(template => template.topic === 'friends')!.create();
      await chooser.getByRole('button', { name: `${use} ${example.title}`, exact: true }).click();
      await expect(page.getByLabel(titleLabel, { exact: true })).toHaveValue(example.title);
      await expect(page.getByRole('combobox', { name: quizLanguageLabel })).toHaveValue(quizLanguage);
    }
    await topicFilter.selectOption('all');
    await languageFilter.selectOption('es');
    await chooser.getByRole('button', { name: /(?:Open voorbeeld|Open example|Abrir ejemplo) \(Español\)/ }).click();
    const sample = sampleQuiz('es');
    await expect(page.getByLabel(titleLabel, { exact: true })).toHaveValue(sample.title);
    await expect(page.getByRole('combobox', { name: quizLanguageLabel })).toHaveValue('es');
    await expect(page.getByLabel(interfaceLanguage === 'nl' ? 'Vraagtype' : interfaceLanguage === 'en' ? 'Question type' : 'Tipo de pregunta')).toHaveCount(50);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test.describe('a brand-new quizmaster', () => {
  test.describe.configure({ mode: 'serial' });
  let admin: APIRequestContext;
  let host: APIRequestContext;
  let name: string;

  test.beforeAll(async ({ playwright, baseURL }) => {
    name = unique('library');
    admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
    host = await playwright.request.newContext({ baseURL });
    const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
    await confirmSignup(host, await host.post('/api/host/account/request', { headers: csrf, data: { name, message, email: `${name}@example.test` } }));
    await approveAndSetPassword(admin, host, name, password);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  });

  test.afterAll(async () => {
    await removeAccount(admin, name).catch(() => undefined);
    await host.dispose();
    await admin.dispose();
  });

  test('starts with an empty state whose button opens the templates, and friend quizzes default to open voting', async ({ page }) => {
    await page.context().addCookies((await host.storageState()).cookies);
    await page.goto('/?host=dashboard');

    await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toBeVisible();
    await expect(page.getByText('Je eerste staat in één klik klaar.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Spelgeschiedenis' })).toHaveCount(0);
    const useFriends = page.getByRole('button', { name: 'Gebruik Vriendenavond', exact: true });
    await expect(useFriends).toBeHidden();
    await page.getByRole('button', { name: 'Kies een sjabloon', exact: true }).click();
    await page.getByRole('button', { name: 'Alle sjablonen tonen', exact: true }).click();
    await expect(useFriends).toBeVisible();

    // Feedback is tucked away below the history until opened.
    await expect(page.locator('#feedback')).not.toHaveAttribute('open', '');
    await expect(page.locator('#feedback').getByLabel('Titel')).toBeHidden();

    const anonymous = page.getByLabel('Anoniem stemmen');
    const hint = (text: string) => page.getByText(text, { exact: true });
    const saveDraft = async () => {
      await page.getByRole('button', { name: 'Concept opslaan' }).click();
      await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
    };
    const savedQuizzes = async () => await (await host.get('/api/host/quizzes')).json() as SavedQuiz[];

    await useFriends.click();
    await expect(page.getByLabel('Quiztitel')).toHaveValue('Vriendenavond');
    await expect(anonymous).not.toBeChecked();
    await expect(hint('Stemmen zijn zichtbaar voor de groep na de uitslag.')).toBeVisible();
    await anonymous.check();
    await expect(hint('Stemmen blijven anoniem.')).toBeVisible();
    await anonymous.uncheck();
    await expect(page.getByLabel('Thema').locator('option')).toHaveText(['Feest', 'Nacht', 'Klassiek', 'Hoog contrast', 'Lounge']);
    await saveDraft();
    await expect(page.getByRole('heading', { name: 'Nog geen quizzen.' })).toHaveCount(0);
    expect((await savedQuizzes()).find(saved => saved.quiz.title === 'Vriendenavond')?.quiz.anonymous).toBe(false);

    await page.getByRole('button', { name: 'Gebruik Wereldreis', exact: true }).click();
    await expect(page.getByLabel('Quiztitel')).toHaveValue('Wereldreis');
    await expect(anonymous).toBeChecked();
    await expect(hint('Stemmen blijven anoniem.')).toBeVisible();
    await saveDraft();
    expect((await savedQuizzes()).find(saved => saved.quiz.title === 'Wereldreis')?.quiz.anonymous).toBe(true);

    await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
    await expect(anonymous).not.toBeChecked();
  });
});

test.describe('the game history', () => {
  test.use({ locale: 'en-US', timezoneId: 'UTC' });

  const history: Session[] = [
    { code: 'DECQ', title: 'Zondagquiz', phase: 'GameFinished', createdUtc: '2026-12-26T18:30:00Z', finishedUtc: '2026-12-26T20:00:00Z', playerCount: 6 },
    { code: 'MARQ', title: 'Lentequiz', phase: 'GameFinished', createdUtc: '2026-03-14T09:05:00Z', finishedUtc: '2026-03-14T10:00:00Z', playerCount: 4 },
  ];
  let sessions: Session[];

  test.beforeEach(async ({ page }) => {
    sessions = [...history];
    await page.context().addCookies(adminSession.cookies);
    await page.route('**/api/host/sessions', route => route.request().method() === 'GET'
      ? route.fulfill({ json: sessions })
      : route.continue());
  });

  test('shows Dutch dates even when the browser prefers US formatting', async ({ page }) => {
    await page.goto('/?host=dashboard');
    const december = page.locator('time[datetime="2026-12-26T18:30:00Z"]');
    const march = page.locator('time[datetime="2026-03-14T09:05:00Z"]');
    await expect(december).toHaveText(/26 dec\.? 2026.*18:30/);
    await expect(march).toHaveText(/14 mrt\.? 2026.*09:05/);
    for (const date of [december, march]) expect(await date.innerText()).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  test('shows British dates in English', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
    await page.goto('/?host=dashboard');
    const december = page.locator('time[datetime="2026-12-26T18:30:00Z"]');
    await expect(december).toHaveText(/26 Dec 2026.*18:30/);
    expect(await december.innerText()).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  test('keeps "Verwijder sessie" in a per-row menu and still asks for confirmation', async ({ page }) => {
    await page.goto('/?host=dashboard');
    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Zondagquiz' }) });
    const menu = row.getByLabel('Meer acties voor Zondagquiz');
    const remove = row.getByRole('button', { name: 'Verwijder sessie' });
    await expect(menu).toBeVisible();
    expect((await menu.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await menu.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await expect(remove).toBeHidden();

    await menu.click();
    await expect(remove).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(remove).toBeHidden();
    await expect(menu).toBeFocused();

    const deleted: string[] = [];
    await page.route('**/api/host/sessions/DECQ', route => {
      deleted.push(route.request().method());
      sessions.splice(0, 1);
      return route.fulfill({ status: 204 });
    });
    await menu.click();
    page.once('dialog', dialog => void dialog.dismiss());
    await remove.click();
    await expect(remove).toBeHidden();
    expect(deleted).toEqual([]);

    await menu.click();
    page.once('dialog', dialog => void dialog.accept());
    await remove.click();
    await expect(page.getByRole('heading', { name: 'Zondagquiz' })).toHaveCount(0);
    expect(deleted).toEqual(['DELETE']);
  });
});

test('the sign-in screen invites visitors to organise an evening', async ({ page }) => {
  await page.goto('/?host=dashboard');
  await expect(page.getByText('Ik wil een avond organiseren', { exact: true })).toBeVisible();
  await expect(page.getByText('Quizmaster worden? Vraag toegang aan')).toHaveCount(0);
});

test('the editor offers an optional bonus finale that must be complete before publishing and is saved with the quiz', async ({ page }) => {
  await page.context().addCookies(adminSession.cookies);
  await page.goto('/?host=dashboard');
  await page.getByRole('button', { name: 'Nieuwe quiz', exact: true }).click();
  const title = unique('Bonusavond');
  await page.getByLabel('Quiztitel').fill(title);
  const task = page.getByLabel('Opdracht', { exact: true });
  await expect(task).toBeHidden();

  await page.getByLabel('Bonusfinale inschakelen').check();
  await expect(task).toBeVisible();
  await expect(page.locator('#publish-reason')).toContainText('Schrijf een bonusopdracht van 1 tot 160 tekens.');
  await task.fill('Teken de eend van het jaar');
  await page.getByLabel('Maximum punten per speler (1–10)').fill('5');
  await expect(page.locator('#publish-reason')).not.toContainText('bonus');

  await page.getByRole('button', { name: 'Concept opslaan' }).click();
  await expect(page.getByText('Concept opgeslagen.')).toBeVisible();
  const saved = (await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[]).find(item => item.quiz.title === title);
  try {
    expect(saved?.quiz.bonusFinale).toEqual({ prompt: 'Teken de eend van het jaar', pointsCap: 5 });
  } finally {
    if (saved) expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

for (const [language, labels] of [
  ['nl', { new: 'Nieuwe quiz', title: 'Quiztitel', round: 'Rondenaam', question: 'Vraag 1', type: 'Vraagtype',
    answers: 'Trivia-antwoorden (één per regel)', correct: 'Juiste antwoord', save: 'Concept opslaan', publish: 'Publiceren',
    close: 'Sluiten', edit: 'Bewerken', play: 'Spelen', unpublish: 'Terugzetten naar concept', progress: 'Voortgang van de voorbereiding' }],
  ['en', { new: 'New quiz', title: 'Quiz title', round: 'Round name', question: 'Question 1', type: 'Question type',
    answers: 'Trivia answers (one per line)', correct: 'Correct answer', save: 'Save draft', publish: 'Publish',
    close: 'Close', edit: 'Edit', play: 'Play', unpublish: 'Return to draft', progress: 'Preparation progress' }],
  ['es', { new: 'Nuevo concurso', title: 'Título del concurso', round: 'Nombre de la ronda', question: 'Pregunta 1', type: 'Tipo de pregunta',
    answers: 'Respuestas de conocimientos (una por línea)', correct: 'Respuesta correcta', save: 'Guardar borrador', publish: 'Publicar',
    close: 'Cerrar', edit: 'Editar', play: 'Jugar', unpublish: 'Volver al borrador', progress: 'Progreso de preparación' }],
] as const) {
  test(`preparation progress follows real edits and reserves completion for saved publication (${language})`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.context().addCookies(adminSession.cookies);
    await page.setViewportSize({ width: 375, height: 812 });
    const title = unique(`Preparation-${language}`);
    try {
      await page.goto('/?host=dashboard');
      await page.getByRole('button', { name: labels.new, exact: true }).click();
      const editor = page.locator('#quiz-editor');
      const progress = editor.getByRole('progressbar', { name: labels.progress });
      await expect(progress).toHaveAttribute('value', '0');
      await page.getByLabel(labels.title, { exact: true }).fill(title);
      await expect(progress).toHaveAttribute('value', '1');
      await page.getByLabel(labels.round, { exact: true }).fill('Our friends');
      await expect(progress).toHaveAttribute('value', '2');
      await page.getByLabel(labels.question, { exact: true }).fill('Who knows everyone?');
      await expect(progress).toHaveAttribute('value', '3');
      expect((await new AxeBuilder({ page }).include('#quiz-editor .quiz-preparation').analyze()).violations).toEqual([]);
      await page.getByRole('combobox', { name: labels.type, exact: true }).selectOption('trivia');
      await expect(progress).toHaveAttribute('value', '2');
      await page.getByRole('textbox', { name: labels.answers, exact: true }).fill('Anna\nAnna');
      await expect(progress).toHaveAttribute('value', '2');
      await page.getByRole('textbox', { name: labels.answers, exact: true }).fill('Anna\nBram');
      await expect(progress).toHaveAttribute('value', '2');
      await page.getByRole('combobox', { name: labels.correct, exact: true }).selectOption('Anna');
      await expect(progress).toHaveAttribute('value', '3');
      await page.getByRole('button', { name: labels.save, exact: true }).click();
      const card = page.locator('.quiz-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
      await expect(card.getByRole('progressbar')).toHaveAttribute('value', '3');
      await expect(card.getByRole('button', { name: labels.play, exact: true })).toBeDisabled();
      await expect(card.getByRole('button', { name: labels.edit, exact: true })).toHaveClass(/primary/);
      await page.getByRole('button', { name: labels.publish, exact: true }).click();
      await expect(progress).toHaveAttribute('value', '4');
      await expect(card.getByRole('progressbar')).toHaveAttribute('value', '4');
      await expect(card.getByRole('button', { name: labels.play, exact: true })).toBeEnabled();
      await expect(card.getByRole('button', { name: labels.play, exact: true })).toHaveClass(/primary/);
      await page.getByLabel(labels.question, { exact: true }).fill('');
      await expect(progress).toHaveAttribute('value', '2');
      await expect(card.getByRole('progressbar')).toHaveAttribute('value', '4');
      await editor.locator('.preparation-next').click();
      await expect(page.getByLabel(labels.question, { exact: true })).toBeFocused();
      page.once('dialog', dialog => void dialog.accept());
      await page.getByRole('button', { name: labels.close, exact: true }).click();
      await card.getByRole('button', { name: labels.edit, exact: true }).click();
      await expect(progress).toHaveAttribute('value', '4');
      await expect(page.getByLabel(labels.question, { exact: true })).toHaveValue('Who knows everyone?');
      page.once('dialog', dialog => void dialog.accept());
      await page.getByRole('button', { name: labels.unpublish, exact: true }).click();
      await expect(progress).toHaveAttribute('value', '3');
      await expect(card.getByRole('progressbar')).toHaveAttribute('value', '3');
      await expect(card.getByRole('button', { name: labels.play, exact: true })).toBeDisabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      for (const saved of (await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[]).filter(item => item.quiz.title === title))
        expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
    }
  });
}

test('preparation includes incomplete options and media, and the next step focuses the missing field', async ({ page }) => {
  await page.context().addCookies(adminSession.cookies);
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  const quiz: Quiz = { title: unique('Preparation-options'), theme: 'party', draft: true, anonymous: false, hostVotes: false,
    doubleFinale: false, teams: ['One'], rounds: [{ name: 'Music', description: '', multiplier: 1,
      questions: [{ text: 'Name this song', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
        media: { kind: 'audio', url: '', description: '' } }] }] };
  const response = await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz });
  expect(response.status()).toBe(200);
  const saved = await response.json() as SavedQuiz;
  try {
    await page.goto('/?host=dashboard');
    const card = page.locator('.quiz-card').filter({ has: page.getByRole('heading', { name: quiz.title, exact: true }) });
    await expect(card.getByRole('progressbar')).toHaveAttribute('value', '1');
    await card.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.locator('#quiz-editor');
    const progress = editor.getByRole('progressbar');
    await editor.locator('.preparation-next').click();
    await expect(editor.locator('[data-field=teams]')).toBeFocused();
    await editor.locator('[data-field=teams]').fill('');
    await expect(progress).toHaveAttribute('value', '2');
    await editor.locator('.preparation-next').click();
    await expect(editor.locator('[data-field=q-0-0-media-url]')).toBeFocused();
    await editor.locator('[data-field=q-0-0-media-url]').fill('https://example.com/quiz-song.mp3');
    await expect(progress).toHaveAttribute('value', '2');
    await editor.locator('[data-field=q-0-0-media-description]').fill('A music fragment to identify');
    await expect(progress).toHaveAttribute('value', '3');
    await expect(card.getByRole('progressbar')).toHaveAttribute('value', '1');
    expect((await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[])
      .find(item => item.id === saved.id)?.quiz).toMatchObject({ draft: true, teams: ['One'] });
  } finally { expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204); }
});

test('quiz cards adapt to desktop and phone, respect themes and keep management actions in the existing menu', async ({ page }, testInfo) => {
  await page.context().addCookies(adminSession.cookies);
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  const title = unique('Preparation-cards');
  const quiz: Quiz = { title, language: 'es', theme: 'party', draft: false, anonymous: false, hostVotes: false,
    doubleFinale: false, rounds: [{ name: 'Our friends', description: '', multiplier: 1,
      questions: [{ text: 'Who knows everyone?', seconds: 30, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] }] }] };
  for (const [index, draft] of [false, true, true].entries()) {
    const response = await page.request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, title: `${title}-${index}`, draft } });
    expect(response.status()).toBe(200);
  }
  const audit = new ContrastAudit(testInfo);
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/?host=dashboard');
    const card = page.locator('.quiz-card').filter({ has: page.getByRole('heading', { name: `${title}-0`, exact: true }) });
    await expect(card).toBeVisible();
    await expect(card.locator('.quiz-language')).toContainText('🇪🇸 Español');
    expect(await page.locator('.quiz-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' '))).toHaveLength(2);
    const screenshot = testInfo.outputPath('preparation-cards-desktop.png');
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach('preparation-cards-desktop', { path: screenshot, contentType: 'image/png' });
    expect((await new AxeBuilder({ page }).include('.quiz-grid').analyze()).violations).toEqual([]);
    await audit.check(page, 'desktop preparation cards');
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await page.locator('.quiz-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' '))).toHaveLength(1);
    await audit.check(page, 'light phone preparation cards');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => localStorage.setItem('roundmates:color-mode', 'dark'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await audit.check(page, 'dark phone preparation cards');
    await page.route('**/api/appearance', route => route.fulfill({ json: { version: 'preview',
      settings: { ...defaultAppearance, accent: '#14532D', accentText: '#FFFFFF', font: 'serif', radius: 16 } } }));
    const appearance = page.waitForResponse(response => new URL(response.url()).pathname === '/api/appearance');
    await page.reload();
    await appearance;
    await expect(page.locator('html')).toHaveAttribute('data-custom', '');
    await audit.check(page, 'custom phone preparation cards');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const phoneScreenshot = testInfo.outputPath('preparation-cards-phone.png');
    await page.screenshot({ path: phoneScreenshot, fullPage: true });
    await testInfo.attach('preparation-cards-phone', { path: phoneScreenshot, contentType: 'image/png' });
    const menu = card.getByLabel(`More actions for ${title}-0`);
    const duplicate = card.getByRole('button', { name: 'Duplicate', exact: true });
    await expect(duplicate).toBeHidden();
    await menu.click();
    await expect(duplicate).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(duplicate).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.click();
    const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Download template', exact: true }).click()]);
    expect(download.suggestedFilename()).toBe('roundmates-template.json');
    await menu.click();
    await duplicate.click();
    await expect(page.locator('#quiz-editor').getByRole('progressbar')).toHaveAttribute('value', '3');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await menu.click();
    page.once('dialog', dialog => void dialog.dismiss());
    await card.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(card).toBeVisible();
    await menu.click();
    page.once('dialog', dialog => void dialog.accept());
    await card.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(card).toHaveCount(0);
    await audit.finish();
  } finally {
    for (const saved of (await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[]).filter(item => item.quiz.title.startsWith(title)))
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('the template chooser shows the evening packs with tags, sensitivity, pace and duration and opens an editable copy', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  await page.context().addCookies(adminSession.cookies);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/?host=dashboard');
  const chooser = page.locator('#quiz-templates');
  await chooser.locator('summary').click();
  const packs = chooser.getByRole('group', { name: 'Evening-ready packs' });
  await expect(packs.getByRole('listitem').filter({ has: page.locator('[data-pace]') })).toHaveCount(eveningPackIds.length);
  const weekend = packs.locator('[data-pack="friends-weekend"]');
  await expect(weekend.locator('[data-sensitivity="medium"]')).toHaveText('Playful teasing');
  await expect(weekend.locator('[data-pace="normal"]')).toHaveText('Normal pace');
  await expect(weekend).toContainText(/~\d+ min · \d+ questions/);
  await chooser.getByRole('button', { name: 'Show all templates', exact: true }).click();
  await expect(chooser.getByRole('button', { name: /^Use /})).toHaveCount(templatesPerLanguage);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await weekend.getByRole('button', { name: /^Open pack / }).click();
  await expect(page.getByLabel('Quiz title', { exact: true })).toHaveValue('Friends weekend away');
});
