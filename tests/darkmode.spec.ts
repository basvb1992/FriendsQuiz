import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const csrf = { 'X-FriendsQuiz-Request': '1' };
const cream = { scheme: 'light', body: 'rgb(251, 243, 228)', themeColor: '#FBF3E4' };
const night = { scheme: 'dark', body: 'rgb(42, 18, 48)', themeColor: '#2A1230' };

/** What the browser paints around the page: the root colour scheme (scrollbar, overscroll, form controls), the body that fills the canvas and the toolbar tint. */
async function canvas(page: Page) {
  return page.evaluate(() => ({
    scheme: getComputedStyle(document.documentElement).colorScheme,
    body: getComputedStyle(document.body).backgroundColor,
    themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
  }));
}

test('host and TV pages on a dark device paint a dark canvas, participants stay light until they choose', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, light, dark] of [['/?host=new', cream, night], ['/tv', cream, night], ['/?join=1', cream, cream]] as const) {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(path);
    await expect.poll(() => canvas(page), { message: path }).toEqual(light);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => canvas(page), { message: path }).toEqual(dark);
    // A dark scheme on the root with a cream root background would still show a light overscroll behind the dark body.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(dark === night ? 'rgba(0, 0, 0, 0)' : cream.body);
  }
  await page.goto('/?host=new');
  await expect.poll(async () => (await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations).toEqual([]);
});

test('the stored dark choice and the device mode agree on the canvas of public and participant pages', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('roundmates:color-mode', 'dark'));
  for (const path of ['/', '/?join=1', '/?host=new']) {
    await page.goto(path);
    await expect.poll(() => canvas(page), { message: path }).toEqual(night);
  }
});

test('every quiz theme gives the TV canvas to its stage', async ({ page, request }) => {
  test.setTimeout(120_000);
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  await page.emulateMedia({ colorScheme: 'light' });
  for (const [theme, background, themeColor] of [
    ['party', 'rgb(42, 18, 48)', '#2A1230'], ['neon', 'rgb(29, 12, 36)', '#1D0C24'], ['classic', 'rgb(74, 13, 38)', '#4A0D26'],
    ['contrast', 'rgb(0, 0, 0)', '#000000'], ['lounge', 'rgb(20, 44, 53)', '#142C35'],
  ]) {
    const created = await request.post('/api/host/quizzes', { headers: csrf, data: {
      title: `Canvas ${theme}`, draft: false, theme, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Friends', description: '', multiplier: 1, questions: [
        { text: 'Who is it?', seconds: 60, doublePoints: false, unanimityBonus: false, answers: ['Anna', 'Bram'], excludedNames: [] },
      ] }],
    } });
    expect(created.status()).toBe(200);
    const { id } = await created.json();
    const played = await request.post(`/api/host/quizzes/${id}/play`, { headers: csrf });
    expect(played.status()).toBe(200);
    const room = await played.json();
    try {
      await page.goto(`/?screen=${room.code}#${room.screenToken}`);
      await expect(page.locator('main')).toHaveAttribute('data-theme', theme);
      await expect.poll(() => canvas(page), { message: theme }).toEqual({ scheme: 'dark', body: background, themeColor });
      if (theme === 'party') {
        await page.goto(`/?screen=${room.code}&stage=light#${room.screenToken}`);
        await expect(page.locator('main')).toHaveAttribute('data-stage', 'light');
        await expect.poll(() => canvas(page), { message: 'light stage' }).toEqual(cream);
      }
    } finally {
      expect((await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
      expect((await request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
    }
  }
});
