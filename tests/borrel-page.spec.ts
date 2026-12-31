import { expect, test, type APIRequestContext } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz, SocialLevel } from '../client/src/api';
import { ritualCount, ritualParts, rituals } from '../client/src/borrelContent';
import { quizTemplatesFor } from '../client/src/quizTemplates';
import { socialTemplateCount, socialTemplatesPerMood, templatesPerLanguage } from '../client/src/templateCounts';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const key = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const languages = ['nl', 'en', 'es'] as const;
type Lang = typeof languages[number];
const levels: SocialLevel[] = [1, 2, 3];

const moods: Record<Lang, string[]> = {
  nl: ['Gezellig', 'Speels', 'Gewaagd'],
  en: ['Cosy', 'Playful', 'Bold'],
  es: ['Acogedor', 'Juguetón', 'Atrevido'],
};
const moodLabel: Record<Lang, string> = { nl: 'Sfeer van de avond', en: 'Mood of the evening', es: 'Ambiente de la noche' };
const socialHeading: Record<Lang, string> = {
  nl: 'Een borrel met een quiz erbij.',
  en: 'A night out with a quiz built in.',
  es: 'Una quedada con concurso incluido.',
};
const regularHeading: Record<Lang, string> = {
  nl: 'Wie kent jullie écht?',
  en: 'How well do you really know each other?',
  es: '¿Cuánto os conocéis de verdad?',
};
const toSocial: Record<Lang, string> = { nl: 'Borrelspel (18+)', en: 'Social edition (18+)', es: 'Edición social (18+)' };
const toRegular: Record<Lang, string> = { nl: 'Gewone quiz', en: 'Regular quiz', es: 'Concurso normal' };
const titleWord = toSocial;
const statWords: Record<Lang, { rituals: string; templates: string }> = {
  nl: { rituals: 'rituelen', templates: 'voorbeeldquizzen' },
  en: { rituals: 'rituals', templates: 'example quizzes' },
  es: { rituals: 'rituales', templates: 'concursos de ejemplo' },
};

const socialTemplates = (lang: Lang) => quizTemplatesFor(lang).map(template => template.create()).filter(quiz => quiz.socialMode);
const socialTemplate = (level: SocialLevel, lang: Lang = 'nl') => socialTemplates(lang).filter(quiz => quiz.socialLevel === level).at(-1)!;

async function login(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key } })).status()).toBe(204);
}

async function openRoom(request: APIRequestContext, quiz: Quiz, language: Lang) {
  const response = await request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, language, draft: false } });
  expect(response.status()).toBe(200);
  const saved: SavedQuiz = await response.json();
  const room: RoomAccess = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  return { saved, room };
}

async function closeRoom(request: APIRequestContext, saved: SavedQuiz, room: RoomAccess) {
  await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
  await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
}

const readGame = async (request: APIRequestContext, code: string, token: string): Promise<Game> =>
  (await request.get(`/api/rooms/${code}`, { headers: roomHeaders(token) })).json();
const control = (request: APIRequestContext, code: string, token: string, action: string, name?: string) =>
  request.post(`/api/rooms/${code}/control`, { headers: roomHeaders(token), data: { action, name } });

test('the quoted counts match the built-in templates and the ritual list', () => {
  for (const lang of languages) {
    expect(quizTemplatesFor(lang)).toHaveLength(templatesPerLanguage);
    const social = socialTemplates(lang);
    expect(social).toHaveLength(socialTemplateCount);
    for (const level of levels) expect(social.filter(quiz => quiz.socialLevel === level)).toHaveLength(socialTemplatesPerMood[level]);
  }
  expect(levels.map(ritualCount)).toEqual([8, 11, 14]);
  expect(new Set(rituals.map(ritual => ritual.id)).size).toBe(rituals.length);
});

test('each mood unlocks its own rituals on top of the gentler ones, and a bolder ritual is refused', async ({ request }) => {
  await login(request);
  const opened: Array<{ saved: SavedQuiz; room: RoomAccess }> = [];
  try {
    for (const level of levels) {
      const { saved, room } = await openRoom(request, socialTemplate(level), 'nl');
      opened.push({ saved, room });
      const host = await readGame(request, room.code, room.hostToken);
      expect(host.socialMode).toBe(true);
      expect(host.socialLevel).toBe(level);
      const prompts = host.conversationPrompts!;
      expect(prompts.filter(prompt => prompt.kind !== 'social')).toHaveLength(8);
      const allowed = rituals.filter(ritual => ritual.level <= level);
      expect(prompts.filter(prompt => prompt.kind === 'social').map(prompt => prompt.id)).toEqual(allowed.map(ritual => ritual.id));
      expect(prompts.filter(prompt => prompt.kind === 'social').every(prompt => (prompt.level ?? 1) <= level)).toBe(true);
      const bolder = rituals.find(ritual => ritual.level > level);
      if (bolder) expect((await control(request, room.code, room.hostToken, 'conversation', bolder.id)).status()).toBe(400);
      expect((await control(request, room.code, room.hostToken, 'conversation', allowed.at(-1)!.id)).status()).toBe(204);
      expect((await readGame(request, room.code, room.hostToken)).conversation?.id).toBe(allowed.at(-1)!.id);
    }
  } finally {
    for (const { saved, room } of opened) await closeRoom(request, saved, room);
  }
});

test('a regular quiz offers no rituals, whatever mood the saved data carries', async ({ request }) => {
  await login(request);
  const regular = quizTemplatesFor('nl').map(template => template.create()).find(quiz => !quiz.socialMode)!;
  const { saved, room } = await openRoom(request, { ...regular, socialLevel: 3 }, 'nl');
  try {
    const host = await readGame(request, room.code, room.hostToken);
    expect(host.socialMode).toBeFalsy();
    expect(host.socialLevel ?? 0).toBe(0);
    expect(host.conversationPrompts!.filter(prompt => prompt.kind === 'social')).toHaveLength(0);
    expect((await control(request, room.code, room.hostToken, 'conversation', rituals[0].id)).status()).toBe(400);
  } finally { await closeRoom(request, saved, room); }
});

test('the mood is validated and kept by save, duplicate and import, and older quizzes stay at the gentlest mood', async ({ request }) => {
  await login(request);
  const ids: string[] = [];
  const save = async (data: object) => {
    const response = await request.post('/api/host/quizzes', { headers: csrf, data });
    expect(response.status()).toBe(200);
    const saved: SavedQuiz = await response.json();
    ids.push(saved.id);
    return saved;
  };
  try {
    const base = socialTemplate(2);
    for (const level of [0, 4, -1]) {
      const response = await request.post('/api/host/quizzes', { headers: csrf, data: { ...base, socialLevel: level } });
      expect(response.status(), `level ${level}`).toBe(400);
    }
    const { socialLevel: _omitted, ...legacy } = base;
    expect((await save(legacy)).quiz.socialLevel).toBe(1);
    for (const level of levels) expect((await save({ ...base, socialLevel: level })).quiz.socialLevel).toBe(level);
    const bold = await save({ ...base, socialLevel: 3 });
    const duplicate: SavedQuiz = await (await request.post(`/api/host/quizzes/${bold.id}/duplicate`, { headers: csrf })).json();
    ids.push(duplicate.id);
    expect(duplicate.quiz.socialLevel).toBe(3);
    const imported = await request.post('/api/host/quizzes/import', { headers: csrf, data: { version: 1, quiz: bold.quiz } });
    expect(imported.status()).toBe(200);
    const importedQuiz: SavedQuiz = await imported.json();
    ids.push(importedQuiz.id);
    expect(importedQuiz.quiz.socialLevel).toBe(3);
  } finally {
    for (const id of ids) expect((await request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
  }
});

for (const lang of languages) {
  test(`the social one-pager shows the notice, three moods and the same fourteen rituals as the server in ${lang}`, async ({ page, context }) => {
    await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), lang);
    await login(page.request);
    const { saved, room } = await openRoom(page.request, socialTemplate(3), lang);
    try {
      const host = await readGame(page.request, room.code, room.hostToken);
      const prompts = host.conversationPrompts!.filter(prompt => prompt.kind === 'social');
      expect(prompts.map(prompt => [prompt.id, prompt.level ?? 1])).toEqual(rituals.map(ritual => [ritual.id, ritual.level]));
      const expected = prompts.map(prompt => ritualParts({ nl: prompt.dutch, en: prompt.english, es: prompt.spanish ?? '' }[lang]));
      expect(expected.every(part => part.title && part.description)).toBe(true);

      for (const width of [1280, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/borrel/');
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page).toHaveTitle(new RegExp(titleWord[lang].replace(/[()+]/g, '\\$&')));
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(socialHeading[lang]);
        await expect(page.getByRole('note')).toContainText('18+');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scrolling at ${width}px`).toBe(true);
      }

      const cards = page.locator('.borrel-moods li');
      await expect(cards).toHaveCount(3);
      for (const level of levels) {
        const card = page.locator(`.borrel-moods li[data-level="${level}"]`);
        await expect(card.getByRole('heading', { level: 3 })).toHaveText(moods[lang][level - 1]);
        await expect(card.locator('.borrel-stats')).toContainText(`${ritualCount(level)} ${statWords[lang].rituals}`);
        await expect(card.locator('.borrel-stats')).toContainText(`${socialTemplatesPerMood[level]} ${statWords[lang].templates}`);
      }

      const groups = page.locator('.borrel-group');
      await expect(groups).toHaveCount(3);
      for (const level of levels) {
        await expect(page.locator(`.borrel-group[data-level="${level}"] .borrel-rituals li`))
          .toHaveCount(rituals.filter(ritual => ritual.level === level).length);
      }
      const items = page.locator('.borrel-rituals li');
      await expect(items).toHaveCount(14);
      expect(await items.evaluateAll(nodes => nodes.map(node => [
        node.querySelector('h4')?.textContent?.trim(), node.querySelector('p')?.textContent?.trim(),
      ]))).toEqual(expected.map(part => [part.title, part.description]));
      await expect(page.getByRole('heading', { level: 2, name: new RegExp(`^14 `) })).toBeVisible();
    } finally { await closeRoom(page.request, saved, room); }
  });

  test(`the top bar switches between the regular and the social one-pager in ${lang}`, async ({ page, context }) => {
    await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), lang);
    for (const start of ['/', '/ontdek/']) {
      await page.goto(start);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(regularHeading[lang]);
      await page.locator('header.promo-header').getByRole('link', { name: toSocial[lang], exact: true }).click();
      await expect(page).toHaveURL(/\/borrel\/$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(socialHeading[lang]);
      await page.locator('header.promo-header').getByRole('link', { name: toRegular[lang], exact: true }).click();
      await expect(page).toHaveURL(url => url.pathname === '/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(regularHeading[lang]);
    }
    await page.locator('footer.promo-footer').getByRole('link', { name: toSocial[lang], exact: true }).click();
    await expect(page).toHaveURL(/\/borrel\/$/);
    await expect(page.locator('footer.promo-footer').getByRole('link', { name: toRegular[lang], exact: true })).toBeVisible();
  });
}

test('the switch stays reachable in the top bar of a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [start, target, name] of [['/', '/borrel/', toSocial.nl], ['/borrel/', '/', toRegular.nl]]) {
    await page.goto(start);
    const link = page.locator('header.promo-header').getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(url => url.pathname === target);
  }
});

test('the social page opens the template chooser on the social topic for a signed-in quizmaster', async ({ page }) => {
  await login(page.request);
  await page.goto('/borrel/');
  await page.getByRole('link', { name: 'Naar de borrelsjablonen', exact: true }).click();
  await expect(page).toHaveURL(/\/\?host=dashboard&topic=social$/);
  const chooser = page.locator('#quiz-templates');
  await expect(chooser).toHaveAttribute('open', '');
  await expect(chooser.getByRole('combobox', { name: 'Onderwerp', exact: true })).toHaveValue('social');
  await expect(chooser.getByRole('button', { name: /^Gebruik / })).toHaveCount(socialTemplateCount);
  for (const level of levels) {
    await expect(chooser.getByRole('listitem').filter({ hasText: `· ${moods.nl[level - 1]}` })).toHaveCount(socialTemplatesPerMood[level]);
  }
});

for (const lang of languages) {
  test(`the editor offers the three moods in ${lang} and a template brings its own mood`, async ({ page, context }) => {
    await context.addInitScript(language => localStorage.setItem('friendsquiz:language', language), lang);
    await login(page.request);
    await page.goto('/?host=dashboard&topic=social');
    const bold = socialTemplate(3, lang);
    const use = { nl: 'Gebruik', en: 'Use', es: 'Usar' }[lang];
    await page.locator('#quiz-templates').getByRole('button', { name: `${use} ${bold.title}`, exact: true }).click();
    const mood = page.getByLabel(moodLabel[lang]);
    await expect(mood).toHaveValue('3');
    await expect(mood.locator('option')).toHaveText(moods[lang]);
    await expect(page.locator('#social-mood-hint')).not.toBeEmpty();
    const social = page.getByLabel(toSocial[lang], { exact: true });
    await social.uncheck();
    await expect(mood).toHaveCount(0);
    await social.check();
    await expect(mood).toHaveValue('3');
  });
}

test('a chosen mood is saved, shown in the library and restored in the editor', async ({ page }) => {
  await login(page.request);
  await page.goto('/?host=dashboard&topic=social');
  await page.locator('#quiz-templates').getByRole('button', { name: `Gebruik ${socialTemplate(1).title}`, exact: true }).click();
  const mood = page.getByLabel('Sfeer van de avond');
  await expect(mood).toHaveValue('1');
  await mood.selectOption('2');
  const title = `Sfeertest ${Math.random().toString(36).slice(2, 8)}`;
  await page.getByLabel('Quiztitel', { exact: true }).fill(title);
  const savedResponse = page.waitForResponse(response =>
    response.url().endsWith('/api/host/quizzes') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Publiceren', exact: true }).click();
  const saved: SavedQuiz = await (await savedResponse).json();
  try {
    expect(saved.quiz.socialLevel).toBe(2);
    await page.reload();
    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await expect(row).toContainText('Borrelspel (18+) · Speels');
    await row.getByRole('button', { name: 'Bewerken', exact: true }).click();
    await expect(page.getByLabel('Sfeer van de avond')).toHaveValue('2');
    await page.getByLabel('Sfeer van de avond').selectOption('3');
    await page.getByRole('button', { name: /^(Publiceren|Wijzigingen opslaan)$/ }).click();
    await expect.poll(async () => {
      const library = await (await page.request.get('/api/host/quizzes')).json() as SavedQuiz[];
      return library.find(entry => entry.id === saved.id)?.quiz.socialLevel;
    }).toBe(3);
  } finally {
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('all fourteen rituals of the boldest mood fit a 320 px phone and a 1280 px TV in Spanish', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await login(page.request);
  const { saved, room } = await openRoom(page.request, socialTemplate(3, 'es'), 'es');
  const playerContext = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  try {
    const joined = await (await page.request.post(`/api/rooms/${room.code}/join`, { data: { name: 'Ana' } })).json();
    await playerContext.addInitScript(({ code, token }) => {
      localStorage.setItem(`friendsquiz:player:${code}`, token);
      localStorage.setItem('friendsquiz:language', 'es');
    }, { code: room.code, token: joined.token as string });
    await tvContext.addInitScript(() => localStorage.setItem('friendsquiz:language', 'es'));
    const player = await playerContext.newPage(), tv = await tvContext.newPage();
    await player.goto(`/?room=${room.code}`);
    await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
    const prompts = (await readGame(page.request, room.code, room.hostToken)).conversationPrompts!.filter(prompt => prompt.kind === 'social');
    expect(prompts).toHaveLength(14);
    for (const prompt of prompts) {
      expect((await control(page.request, room.code, room.hostToken, 'conversation', prompt.id)).status()).toBe(204);
      for (const screen of [player, tv]) {
        await expect(screen.getByRole('heading', { name: prompt.spanish!, exact: true }), prompt.id).toBeVisible();
        expect(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${prompt.id} sideways`).toBe(true);
      }
      expect(await tv.locator('.tv-main').evaluate(element => element.scrollHeight <= element.clientHeight + 1), `${prompt.id} on the TV`).toBe(true);
    }
  } finally {
    await playerContext.close(); await tvContext.close();
    await closeRoom(page.request, saved, room);
  }
});
