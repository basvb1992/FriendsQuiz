import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { answerConfirm } from './support/confirm';

// The host console on a phone: quiet secondary buttons, a visible connection warning, the invite up front and large text.
const csrf = { 'X-FriendsQuiz-Request': '1' };
const headers = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const quiz: Quiz = {
  title: 'Host console rehearsal', theme: 'party', draft: false, anonymous: false, hostVotes: false, doubleFinale: false, rounds: [
    { name: 'First', description: '', multiplier: 1, questions: [
      { text: 'Which animal says quack?', mode: 'trivia', correctAnswer: 'Duck', answers: ['Duck', 'Robot'], excludedNames: [], seconds: 60, doublePoints: false, unanimityBonus: false },
      { text: 'Who is always late?', answers: [], excludedNames: [], seconds: 60, doublePoints: false, unanimityBonus: false },
    ] },
  ],
};

async function setup(request: APIRequestContext, overrides: Partial<Quiz> = {}) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: { ...quiz, ...overrides } })).json();
  const room: RoomAccess = await (await request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const url = `/api/rooms/${room.code}`;
  const join = async (name: string) => (await (await request.post(`${url}/join`, { data: { name } })).json()).token as string;
  const read = async (): Promise<Game> => (await request.get(url, { headers: headers(room.hostToken) })).json();
  const control = async (action: string) => expect((await request.post(`${url}/control`, { headers: headers(room.hostToken), data: { action } })).status()).toBe(204);
  return { room, join, read, control, cleanup: async () => {
    await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf });
    await request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
  } };
}

const openHost = async (page: Page, room: RoomAccess) => {
  await page.addInitScript(({ code, token }) => localStorage.setItem(`friendsquiz:host:${code}`, token), { code: room.code, token: room.hostToken });
  await page.goto(`/?host=${room.code}`);
};

test.use({ viewport: { width: 360, height: 640 } });

test('lobby shows the invite before the player list, a copy button, and no "at least two" hint with a crowd', async ({ page }) => {
  const game = await setup(page.request);
  try {
    await Promise.all(['Anna', 'Bo', 'Cas'].map(game.join));
    await openHost(page, game.room);
    await expect(page.locator('.seat')).toHaveCount(3);
    const qr = await page.locator('.lobby-grid .qr-card').boundingBox();
    const firstSeat = await page.locator('.seat').first().boundingBox();
    expect(qr!.y).toBeLessThan(firstSeat!.y);
    await expect(page.getByRole('button', { name: 'Link kopiëren' })).toBeVisible();
    await expect(page.getByText('De quizmaster start zodra er minstens twee spelers zijn.')).toHaveCount(0);
  } finally { await game.cleanup(); }
});

test('a lost connection shows a sticky hint and a labelled indicator in the cockpit', async ({ page }) => {
  const game = await setup(page.request);
  try {
    await Promise.all(['Anna', 'Bo'].map(game.join));
    await page.route('**/live/**', route => route.abort());
    await page.route('**/live?**', route => route.abort());
    await openHost(page, game.room);
    await expect(page.locator('.cockpit .cockpit-offline')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.brand-end .connection')).toContainText('Verbinden');
  } finally { await game.cleanup(); }
});

test('paused: the close button is a quiet secondary that asks before it closes, and the music card is gone', async ({ page }) => {
  const game = await setup(page.request);
  try {
    await Promise.all(['Anna', 'Bo'].map(game.join));
    await game.control('start');
    await game.control('open');
    await game.control('pause');
    await openHost(page, game.room);
    const close = page.getByRole('button', { name: 'Stemmen sluiten', exact: true });
    await expect(close).toBeVisible();
    const row = (await page.locator('.cockpit-row').boundingBox())!;
    const box = (await close.boundingBox())!;
    expect(box.width / row.width).toBeLessThan(.4);
    expect(await close.evaluate(element => getComputedStyle(element).borderTopColor)).toBe('rgba(0, 0, 0, 0)');
    await expect(page.locator('.lobby-music')).toHaveCount(0);

    // The app's own dialog: focus starts on Cancel, Escape cancels and focus returns to the control that asked.
    await close.click();
    const ask = page.getByRole('alertdialog', { name: 'Stemmen nu sluiten?' });
    await expect(ask.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await expect(ask.getByRole('button', { name: 'Stemmen sluiten' })).toBeEnabled();
    await page.keyboard.press('Tab');
    await expect(ask.getByRole('button', { name: 'Stemmen sluiten' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(close).toBeFocused();
    expect((await game.read()).phase).toBe('Paused');

    await close.click();
    await answerConfirm(page, true);
    await expect.poll(async () => (await game.read()).phase).toBe('VotingClosed');
  } finally { await game.cleanup(); }
});

test('the quizmaster sees who still has to answer, who is offline and that the room is locked; the tv does not', async ({ page, context }) => {
  const game = await setup(page.request, { hostVotes: true });
  try {
    const anna = await game.join('Anna');
    await game.join('Bo');
    await openHost(page, game.room);
    await expect(page.getByText('2 spelers in de lobby · 2 offline')).toBeVisible();
    expect((await page.request.post(`/api/rooms/${game.room.code}/control`, { headers: headers(game.room.hostToken), data: { action: 'joinHost', name: 'Quizzer' } })).status()).toBe(204);
    await game.control('lockJoining');
    await expect(page.locator('.lock-badge')).toContainText('Kamer op slot');

    await game.control('start');
    await game.control('open');
    const duck = (await game.read()).answers.find(answer => answer.name === 'Duck')!.id;
    expect((await page.request.post(`/api/rooms/${game.room.code}/vote`, { headers: headers(anna), data: { answerId: duck } })).status()).toBe(204);
    await expect(page.locator('.cockpit-pending')).toHaveText('Jij hebt nog niet gestemd. Wacht ook op: Bo (offline)');

    const tv = await context.newPage();
    await tv.goto(`/?screen=${game.room.code}#${game.room.screenToken}`);
    await expect(tv.getByRole('heading', { level: 1 })).toContainText('Which animal says quack?');
    await expect(tv.getByText(/Wacht (ook )?op|nog niet gestemd/)).toHaveCount(0);
    await tv.close();
  } finally { await game.cleanup(); }
});

test('with 200% text the host cockpit and the language bar still fit a 360px phone', async ({ page }) => {
  const game = await setup(page.request);
  try {
    await Promise.all(['Anna', 'Bo'].map(game.join));
    await game.control('start');
    await game.control('open');
    await openHost(page, game.room);
    await page.getByRole('button', { name: 'Stemmen sluiten', exact: true }).waitFor();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const report = await page.evaluate(() => {
      const bar = document.querySelector('.cockpit')!.getBoundingClientRect();
      const label = document.querySelector('.cockpit-row > .button.primary') as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect();
      const box = label.getBoundingClientRect();
      return {
        pageWidth: document.documentElement.scrollWidth, viewport: innerWidth,
        textInside: text.left >= box.left - 1 && text.right <= box.right + 1,
        barInside: bar.left >= 0 && bar.right <= innerWidth + 1,
        languageLeft: Math.min(...[...document.querySelectorAll('.language-option')].map(option => option.getBoundingClientRect().left)),
      };
    });
    expect(report.pageWidth).toBeLessThanOrEqual(report.viewport);
    expect(report.textInside).toBe(true);
    expect(report.barInside).toBe(true);
    expect(report.languageLeft).toBeGreaterThanOrEqual(0);
  } finally { await game.cleanup(); }
});
