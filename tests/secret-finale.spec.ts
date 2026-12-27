import { expect, test } from '@playwright/test';
import { buildSecretFinale } from '../client/src/SecretFinale';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

const question = { text: 'Kies A', seconds: 30, doublePoints: false, unanimityBonus: false,
  answers: ['A', 'B'], excludedNames: [], mode: 'trivia' as const, correctAnswer: 'A' };
const base = (): Quiz => ({ title: 'Quiz', theme: 'party', draft: true, anonymous: true, hostVotes: false,
  doubleFinale: true, jokers: true, rounds: [
    { name: 'Eerste', description: 'Bestaande intro.', multiplier: 2, questions: [{ ...question }] },
    { name: 'Tweede', description: 'Nog een intro.', multiplier: 3, questions: [{ ...question }] },
  ] });
const options = { word: 'ROND', distractors: ['RAND', 'RUND', 'REND'], language: 'nl' as const };

test('builds ordered clues without mutating existing content and adds ordinary trivia', () => {
  const original = base();
  const snapshot = structuredClone(original);
  const result = buildSecretFinale(original, options);
  expect(original).toEqual(snapshot);
  expect(result.quiz.rounds[0].description).toContain('Bestaande intro. Bewaar');
  expect(result.quiz.rounds[0].description).toContain('Finale-aanwijzing 1–2: RO.');
  expect(result.quiz.rounds[1].description).toContain('Nog een intro. Finale-aanwijzing 3–4: ND.');
  expect(result.quiz.rounds[0].questions).toEqual(original.rounds[0].questions);
  const finale = result.quiz.rounds[2];
  expect(finale.multiplier).toBe(1);
  expect(finale.description).toContain('Goed: 2 punten');
  expect(finale.description).toContain('joker');
  expect(finale.questions[0]).toMatchObject({ mode: 'trivia', correctAnswer: 'ROND',
    answers: ['RAND', 'ROND', 'RUND', 'REND'], doublePoints: false, speedBonus: false, unanimityBonus: false });
  expect(result.quiz.draft).toBe(true);
  expect(() => buildSecretFinale(result.quiz, options)).toThrow(/al een finale-aanwijzing/);
});

test('custom words, English, validation and capacity boundaries', () => {
  const quiz = base();
  quiz.doubleFinale = false;
  quiz.jokers = false;
  const built = buildSecretFinale(quiz, { word: 'go', distractors: ['no'], language: 'en' });
  expect(built.quiz.rounds[0].description).toContain('Finale clue 1: G.');
  expect(built.quiz.rounds[1].description).toContain('Finale clue 2: O.');
  expect(built.quiz.rounds[2].description).toContain('Correct: 1 point; wrong: 0.');
  expect(built.quiz.rounds[2].description).not.toContain('joker');
  expect(() => buildSecretFinale(quiz, { ...options, distractors: ['rond'] })).toThrow(/unieke/);
  expect(() => buildSecretFinale(quiz, { ...options, word: 'ÉÉ' })).toThrow(/letters/);
  expect(() => buildSecretFinale(quiz, { ...options, distractors: ['X'] })).toThrow(/afleiders/);
  expect(() => buildSecretFinale({ ...quiz, title: 'X'.repeat(71) }, options)).toThrow(/70/);
  expect(() => buildSecretFinale({ ...quiz, rounds: [quiz.rounds[0]] }, options)).toThrow(/2 tot 11/);
  expect(() => buildSecretFinale({ ...quiz, rounds: Array.from({ length: 12 }, () => quiz.rounds[0]) }, options)).toThrow(/2 tot 11/);
  expect(() => buildSecretFinale({ ...quiz, rounds: [{ ...quiz.rounds[0], questions: Array(59).fill(question) }, quiz.rounds[1]] }, options)).toThrow(/60/);
  expect(() => buildSecretFinale({ ...quiz, rounds: [{ ...quiz.rounds[0], description: 'X'.repeat(180) }, quiz.rounds[1]] }, options)).toThrow(/180/);
  expect(() => buildSecretFinale({ ...quiz, rounds: [{ ...quiz.rounds[0], description: ' intro ' }, quiz.rounds[1]] }, options)).toThrow(/schoon/);
});

for (const language of ['nl', 'en'] as const) {
  test(`secret finale requires confirmation and saves from the ${language} editor`, async ({ page, context, request }) => {
    const csrf = { 'X-FriendsQuiz-Request': '1' };
    expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
    const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: base() })).json();
    const en = language === 'en';
    try {
      await page.addInitScript(lang => localStorage.setItem('friendsquiz:language', lang), language);
      await context.addCookies((await request.storageState()).cookies);
      await page.goto('/?host=dashboard');
      await page.locator('.library-list > li').filter({ has: page.getByRole('heading', { name: saved.quiz.title, exact: true }) })
        .getByRole('button', { name: en ? 'Edit' : 'Bewerken', exact: true }).click();
      await page.getByText(en ? 'Secret finale with clues' : 'Geheime finale met aanwijzingen', { exact: true }).click();
      const section = page.getByRole('region', { name: en ? 'Optional: The last round' : 'Optioneel: Het laatste rondje', exact: true });
      const add = section.getByRole('button', { name: en ? 'Add finale to editor' : 'Finale toevoegen aan editor' });
      if (en) {
        await expect(section).toContainText('Finale-aanwijzing');
        await section.getByLabel('Secret word (A–Z)').fill('X');
        await expect(section.getByRole('alert')).toContainText('Use 2 to 50 letters');
        await section.getByLabel('Secret word (A–Z)').fill('ROND');
      }
      await expect(add).toBeDisabled();
      await expect(section).toContainText(en ? 'current last question' : 'huidige laatste vraag');
      await section.getByRole('checkbox').check();
      await add.click();
      await expect(section.getByRole('status')).toContainText(en ? 'Save or publish' : 'Sla de quiz op');
      await page.getByRole('button', { name: en ? 'Save draft' : 'Concept opslaan', exact: true }).click();
      const persisted: SavedQuiz[] = await (await request.get('/api/host/quizzes')).json();
      expect(persisted.find(item => item.id === saved.id)!.quiz.rounds).toHaveLength(3);
    } finally {
      await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
    }
  });
}

test('saved and published finale exposes clues, hides winner until reveal, and uses normal scoring', async ({ request }) => {
  const csrf = { 'X-FriendsQuiz-Request': '1' };
  const header = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const createdResponse = await request.post('/api/host/quizzes', { headers: csrf, data: base() });
  expect(createdResponse.status()).toBe(200);
  const created: SavedQuiz = await createdResponse.json();
  try {
    const edited = buildSecretFinale(created.quiz, options).quiz;
    const savedResponse = await request.put(`/api/host/quizzes/${created.id}`, {
      headers: { ...csrf, 'If-Match': created.version }, data: { ...edited, draft: false },
    });
    expect(savedResponse.status()).toBe(200);
    const saved: SavedQuiz = await savedResponse.json();
    expect(saved.quiz.draft).toBe(false);
    const listed: SavedQuiz[] = await (await request.get('/api/host/quizzes')).json();
    expect(listed.find(item => item.id === created.id)?.quiz.rounds).toEqual(saved.quiz.rounds);
    const roomResponse = await request.post(`/api/host/quizzes/${created.id}/play`, { headers: csrf });
    expect(roomResponse.status()).toBe(200);
    const room: RoomAccess = await roomResponse.json();
    const url = `/api/rooms/${room.code}`;
    const join = async (name: string) => (await (await request.post(`${url}/join`, { data: { name } })).json()).token as string;
    const [player, other] = await Promise.all([join('Speler een'), join('Speler twee')]);
    const read = async (token: string): Promise<Game> => (await request.get(url, { headers: header(token) })).json();
    const command = async (action: string) => expect((await request.post(`${url}/control`,
      { headers: header(room.hostToken), data: { action } })).status()).toBe(204);
    await command('start');
    for (let index = 0; index < 3; index++) {
      const intro = await read(player);
      expect(intro.phase).toBe('RoundIntroduction');
      expect(intro.roundDescription).toContain(index === 0 ? '1–2: RO' : index === 1 ? '3–4: ND' : 'Goed: 2 punten');
      await command('open');
      const active = await read(player);
      if (index === 2) {
        expect(active.questionMode).toBe('trivia');
        expect(active.result).toBeNull();
        expect(JSON.stringify(active)).not.toContain('correctAnswer');
        for (const [token, choice] of [[player, 'ROND'], [other, 'RAND']]) {
          expect((await request.post(`${url}/vote`, { headers: header(token),
            data: { answerId: active.answers.find(answer => answer.name === choice)!.id } })).status()).toBe(204);
        }
      }
      await command('close');
      expect((await read(player)).result).toBeNull();
      await command('reveal');
      if (index === 2) {
        const revealed = await read(player);
        expect(revealed.result!.distribution.find(answer => answer.name === 'ROND')?.winner).toBe(true);
        expect(revealed.myPoints).toBe(2);
        expect((await read(other)).myPoints).toBe(0);
      } else {
        await command('leaderboard');
        await command('next');
      }
    }
  } finally {
    await request.delete(`/api/host/quizzes/${created.id}`, { headers: csrf });
  }
});
