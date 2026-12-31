import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Game, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';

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

async function setup(request: APIRequestContext) {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const saved: SavedQuiz = await (await request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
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

    let asked = '';
    page.once('dialog', dialog => { asked = dialog.message(); void dialog.dismiss(); });
    await close.click();
    expect(asked).toContain('Stemmen nu sluiten');
    expect((await game.read()).phase).toBe('Paused');

    page.once('dialog', dialog => void dialog.accept());
    await close.click();
    await expect.poll(async () => (await game.read()).phase).toBe('VotingClosed');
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
