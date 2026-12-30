import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { SavedAppearance } from '../client/src/Appearance';

const csrf = { 'X-FriendsQuiz-Request': '1' };

test('homepage and participant join default to light regardless of device mode, and the choice persists', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.promo')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
  await expect(page.getByLabel('Weergave')).toHaveValue('light');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByLabel('Weergave').selectOption('dark');
  await expect(page.locator('.promo')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#2A1230');
  await page.reload();
  await expect(page.getByLabel('Weergave')).toHaveValue('dark');
  await page.goto('/ontdek/');
  await expect(page.locator('.promo')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
  await page.goto('/?room=ABC234');
  await expect(page.getByLabel('Weergave')).toHaveValue('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
  await page.getByLabel('Weergave').selectOption('light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
  await expect(page.getByLabel('Je naam')).toBeVisible();
  expect((await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations).toEqual([]);
  await page.reload();
  await expect(page.getByLabel('Weergave')).toHaveValue('light');
  await page.goto('/');
  await expect(page.locator('.promo')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
});

test('participants keep a personal light or dark view in every quiz theme without changing the TV', async ({ page, browser, request, baseURL }) => {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  const screen = await browser.newContext({ baseURL });
  const tv = await screen.newPage();
  try {
    for (const [theme, tvBackground] of [
      ['party', 'rgb(42, 18, 48)'], ['neon', 'rgb(29, 12, 36)'], ['classic', 'rgb(74, 13, 38)'],
      ['contrast', 'rgb(0, 0, 0)'], ['lounge', 'rgb(20, 44, 53)'],
    ]) {
      const created = await request.post('/api/host/quizzes', { headers: csrf, data: {
        title: `View ${theme}`, draft: false, theme, anonymous: true, hostVotes: false, doubleFinale: false,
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
        await page.goto(`/?room=${room.code}`);
        await expect(page.getByLabel('Weergave')).toHaveValue('light');
        await page.getByLabel('Je naam').fill('Anna');
        await page.getByRole('button', { name: 'Meedoen', exact: true }).click();
        await expect(page.locator('main')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
        await expect(page.locator('main')).toHaveCSS('color', 'rgb(42, 18, 48)');
        await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
        await expect(tv.locator('body')).toHaveCSS('background-color', tvBackground);
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await page.getByRole('dialog').getByLabel('Weergave').selectOption('dark');
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
        await expect(page.locator('main')).toHaveCSS('color', 'rgb(251, 243, 228)');
        // The menu sheet animates in; poll so axe does not measure colours mid-animation on a slow runner.
        await expect.poll(async () => (await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations).toEqual([]);
        await expect(tv.locator('body')).toHaveCSS('background-color', tvBackground);
        await page.reload();
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await expect(page.getByRole('dialog').getByLabel('Weergave')).toHaveValue('dark');
        await page.getByRole('dialog').getByLabel('Weergave').selectOption('light');
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
        await expect.poll(async () => (await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations).toEqual([]);
      } finally {
        expect((await request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
        expect((await request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
      }
    }
  } finally { await screen.close(); }
});

test('participant appearance choices are translated', async ({ page }) => {
  for (const [language, label, dark] of [
    ['en', 'Appearance', 'Dark'], ['es', 'Apariencia', 'Oscuro'],
  ] as const) {
    await page.goto('/?join=1');
    await page.evaluate(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.reload();
    const selection = page.getByRole('combobox', { name: label, exact: true });
    await expect(selection).toHaveValue('light');
    await selection.selectOption({ label: dark });
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
    await selection.selectOption('light');
  }
});

test('accepted custom accents keep small text and hovered buttons readable', async ({ page, request }) => {
  test.setTimeout(120_000);
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  const original: SavedAppearance = await (await request.get('/api/appearance')).json();
  const settings = { ...original.settings, accent: '#c06080', accentText: '#000000' };
  try {
    expect((await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': original.version }, data: settings })).status()).toBe(200);
    await page.goto('/?join=1');
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--cp-accent'))).toBe(settings.accent);
    await expect.poll(() => page.locator('main').evaluate(node => getComputedStyle(node).getPropertyValue('--cp-accent-ink').trim().toLowerCase())).toBe('#b11f4b');
    const normal = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(normal.violations).toEqual([]);
    await page.getByRole('button', { name: 'Meedoen', exact: true }).hover();
    await expect(page.getByRole('button', { name: 'Meedoen', exact: true })).toBeVisible();
    const hovered = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(hovered.violations).toEqual([]);
    await page.getByLabel('Weergave').selectOption('dark');
    await expect.poll(() => page.locator('main').evaluate(node => getComputedStyle(node).getPropertyValue('--cp-accent-ink').trim().toLowerCase())).toBe('#ff7a98');
    expect((await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations).toEqual([]);
    await page.goto('/');
    await expect(page.locator('.promo')).toHaveCSS('background-color', 'rgb(42, 18, 48)');
    await page.getByRole('combobox', { name: 'Weergave' }).selectOption('light');
    await expect(page.locator('.promo')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
  } finally {
    const latest: SavedAppearance = await (await request.get('/api/appearance')).json();
    expect((await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': latest.version }, data: original.settings })).status()).toBe(200);
  }
});

test('global appearance is admin-only, contrast-checked, versioned and persisted across public and player pages', async ({ page, request, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  let original: SavedAppearance | null = null;
  let changed = false;
  try {
    const current: SavedAppearance = await (await anonymous.get('/api/appearance')).json();
    original = current;
    expect((await anonymous.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': current.version }, data: current.settings })).status()).toBe(403);
    expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
    expect((await request.put('/api/host/appearance', { headers: { 'If-Match': current.version }, data: current.settings })).status()).toBe(403);
    for (const settings of [
      { ...current.settings, accent: 'red;display:none' },
      { ...current.settings, border: '# ffff ' },
      { ...current.settings, text: current.settings.surface },
      { ...current.settings, muted: '#eeeeee' },
      { ...current.settings, font: 'url(https://example.test/track)' },
      { ...current.settings, radius: 100 },
    ]) expect((await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': current.version }, data: settings })).status()).toBe(400);
    expect((await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': '*' }, data: current.settings })).status()).toBe(400);
    const next = { ...current.settings, accent: '#8c183b', radius: 4, density: 'compact' as const };
    const saved = await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': current.version }, data: next });
    expect(saved.status()).toBe(200);
    changed = true;
    const updated: SavedAppearance = await saved.json();
    expect(updated.settings).toEqual(next);
    expect(await (await anonymous.get('/api/appearance')).json()).toEqual(updated);
    expect((await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': current.version }, data: current.settings })).status()).toBe(409);
    for (const path of ['/', '/ontdek/', '/borrel/', '/?join=1', '/?tv=check']) {
      await page.goto(path);
      await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--cp-accent'))).toBe(next.accent);
    }
    expect((await anonymous.get('/api/appearance')).headers()['cache-control']).toContain('no-store');
  } finally {
    try {
      if (changed && original) {
        const latest: SavedAppearance = await (await anonymous.get('/api/appearance')).json();
        expect((await request.put('/api/host/appearance', { headers: { ...csrf, 'If-Match': latest.version }, data: original.settings })).status()).toBe(200);
      }
    } finally { await anonymous.dispose(); }
  }
});

test('administrator can preview, save and restore appearance without publishing drafts', async ({ page }) => {
  await page.goto('/?host=admin&tab=appearance');
  await page.getByLabel('Beheerderssleutel').fill(process.env.FRIENDSQUIZ_E2E_HOST_KEY!);
  await page.getByRole('button', { name: 'Aanmelden', exact: true }).click();
  await page.getByText('Huisstijl aanpassen', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Huisstijl vernieuwen' })).toBeEnabled();
  const original = await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-radius'));
  await page.getByLabel('Afronding (px)').fill('6');
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-radius'))).toBe(original);
  await expect(page.getByLabel('Huisstijlvoorbeeld')).toHaveCSS('border-radius', '6px');
  await page.getByRole('button', { name: 'Huisstijl opslaan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Huisstijl opgeslagen' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-radius'))).toBe('6px');
  await page.getByLabel('Start met een stijl').selectOption('night');
  await page.getByRole('button', { name: 'Huisstijl opslaan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Huisstijl opgeslagen' })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(36, 36, 36)');
  await page.getByRole('button', { name: 'Standaard herstellen' }).click();
  await page.getByRole('button', { name: 'Huisstijl opslaan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Huisstijl opgeslagen' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-radius'))).toBe('10px');
});

test('a failed appearance request leaves public and participant pages clean and the editor shows the reason and a working retry', async ({ page }) => {
  let failing = true;
  await page.route('**/api/appearance', route => failing
    ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
    : route.continue());
  for (const path of ['/', '/ontdek/', '/borrel/', '/?join=1']) {
    const attempted = page.waitForResponse(response => new URL(response.url()).pathname === '/api/appearance');
    await page.goto(path);
    expect((await attempted).status(), `the stubbed request ran on ${path}`).toBe(500);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.getByRole('alert'), `no technical line on ${path}`).toHaveCount(0);
  }
  await page.goto('/?host=admin&tab=appearance');
  await page.getByLabel('Beheerderssleutel').fill(process.env.FRIENDSQUIZ_E2E_HOST_KEY!);
  await page.getByRole('button', { name: 'Aanmelden', exact: true }).click();
  await page.getByText('Huisstijl aanpassen', { exact: true }).click();
  const notLoaded = page.getByRole('status').filter({ hasText: 'Huisstijl nog niet geladen' });
  await expect(notLoaded).toContainText('(500)');
  await expect(page.getByLabel('Afronding (px)')).toBeDisabled();
  failing = false;
  await page.getByRole('button', { name: 'Huisstijl vernieuwen' }).click();
  await expect(notLoaded).toBeHidden();
  await expect(page.getByLabel('Afronding (px)')).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('quiz themes retain readable outer screens with a light global appearance', async ({ page, request }) => {
  expect((await request.post('/api/host/login', { headers: csrf, data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY } })).status()).toBe(204);
  for (const [theme, background, text] of [
    ['neon', 'rgb(29, 12, 36)', 'rgb(251, 243, 228)'],
    ['classic', 'rgb(74, 13, 38)', 'rgb(255, 241, 220)'],
    ['contrast', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'],
  ]) {
    const created = await request.post('/api/host/quizzes', { headers: csrf, data: {
      title: 'Theme rehearsal', draft: false, theme, anonymous: true, hostVotes: false, doubleFinale: false,
      rounds: [{ name: 'Friends', description: '', multiplier: 1, questions: [
        { text: 'Who knows us best?', seconds: 60, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [] },
      ] }],
    } });
    expect(created.status()).toBe(200);
    const { id } = await created.json();
    try {
      const session = await request.post(`/api/host/quizzes/${id}/play`, { headers: csrf });
      expect(session.status()).toBe(200);
      const room = await session.json();
      await page.goto(`/?screen=${room.code}#${room.screenToken}`);
      await expect(page.locator('main')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('body')).toHaveCSS('background-color', background);
      await expect(page.locator('main')).toHaveCSS('color', text);
      await expect(page.getByRole('heading', { name: 'Wie zit er al aan tafel?', exact: true })).toBeVisible();
    } finally {
      expect((await request.delete(`/api/host/quizzes/${id}`, { headers: csrf })).status()).toBe(204);
    }
  }
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(251, 243, 228)');
});

test('promo page is one honest page: own title, landmarks, a single h1, a code field that joins and no horizontal overflow', async ({ page }) => {
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/ontdek/');
    await expect(page.getByRole('heading', { level: 1, name: 'Wie kent jullie écht?' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no overflow at ${width}px`).toBe(true);
  }
  await expect(page).toHaveTitle('Roundmates — Wie kent jullie écht? Quiz op tv en telefoon');
  await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /geen app of account nodig/);
  await expect(page.getByRole('banner')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('contentinfo')).toHaveCount(1);
  await expect(page.getByText('Na de uitslag', { exact: true })).toBeVisible();
  await expect(page.locator('.promo-stage-art')).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Naar de inhoud' });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveCSS('outline-width', '3px');
  const hero = page.locator('#hero');
  await hero.getByLabel('Heb je al een kamercode?').fill('abc234');
  await expect(hero.getByLabel('Heb je al een kamercode?')).toHaveValue('ABC234');
  await hero.getByRole('button', { name: 'Ik doe mee' }).click();
  await expect(page).toHaveURL(/\/\?room=ABC234$/);
  await expect(page.getByRole('heading', { name: 'Schuif aan.' })).toBeVisible();
  await expect(page.getByLabel('Kamercode')).toHaveValue('ABC234');
});

test('promo animation is a still picture for people who prefer reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/ontdek/');
  const lone = page.locator('.promo-loop .is-lone .promo-loop-face');
  await expect(lone).toHaveCount(1);
  await expect(lone).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.promo-loop-caption')).toHaveCSS('animation-name', 'none');
  await expect(page.getByRole('button', { name: 'Pauzeer de animatie' })).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(lone).not.toHaveCSS('animation-name', 'none');
  const pause = page.getByRole('button', { name: 'Pauzeer de animatie' });
  await pause.click();
  await expect(page.getByRole('button', { name: 'Speel de animatie af' })).toHaveAttribute('aria-pressed', 'true');
  await expect(lone).toHaveCSS('animation-name', 'none');
});

test('the participant and host guides have stable English links on the public page', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
  await page.goto('/#deelnemers');
  await expect(page.getByRole('heading', { level: 2, name: 'Player guide.' })).toBeVisible();
  await expect(page.locator('.promo-utility').getByRole('link', { name: 'Host guide' })).toHaveAttribute('href', '/#quizmastergids');
  await page.goto('/#quizmastergids');
  await expect(page.getByRole('heading', { level: 2, name: 'Host guide.' })).toBeVisible();
  await expect(page.locator('.promo-utility').getByRole('link', { name: 'Player guide' })).toHaveAttribute('href', '/#deelnemers');
  await expect(page.getByRole('button', { name: 'Share the host guide' })).toBeVisible();
  await expect(page).toHaveURL(/\/#quizmastergids$/);
});

test('mobile onepager links to real login, shares no room credentials and plays its demonstrations', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/ontdek/');
  await expect(page.getByRole('heading', { level: 1, name: 'Wie kent jullie écht?' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText('Wie ziet mijn stem?', { exact: true }).click();
  await expect(page.getByText('Bij anoniem stemmen blijven stemmen anoniem', { exact: false })).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
  await page.getByRole('button', { name: 'Deel de deelnemersgids' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Link gekopieerd' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL('/#deelnemers', page.url()).href);
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async () => { throw new Error('Denied'); } }));
  await page.getByRole('button', { name: 'Deel de deelnemersgids' }).click();
  await expect(page.getByRole('alert')).toContainText('Delen is niet gelukt.');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ url }: ShareData) => sessionStorage.setItem('shared-guide-url', url ?? ''),
    });
  });
  await page.getByRole('button', { name: 'Deel de quizmastergids' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'De deelactie is afgerond' })).toBeVisible();
  const sharedHostUrl = await page.evaluate(() => sessionStorage.getItem('shared-guide-url')!);
  expect(new URL(sharedHostUrl).origin).toBe(new URL(page.url()).origin);
  expect(new URL(sharedHostUrl).pathname).toBe('/');
  expect(new URL(sharedHostUrl).search).toBe('');
  expect(new URL(sharedHostUrl).hash).toBe('#quizmastergids');
  for (const label of ['Demo: meedoen en stemmen', 'Demo: minigames', 'Demo: onthulling en hoogtepunten', 'Demo: antwoordstijlen en onthullingen', 'Demo: een quiz samenstellen', 'Demo: beheerderspagina']) {
    const video = page.getByLabel(label, { exact: true });
    await video.scrollIntoViewIfNeeded();
    expect(await video.getAttribute('preload')).toBe('none');
    const poster = await video.getAttribute('poster');
    expect(poster).toMatch(/^\/promo\/[a-z-]+\.jpg$/);
    expect((await page.request.get(poster!)).headers()['content-type']).toBe('image/jpeg');
    expect(await video.evaluate((element: HTMLVideoElement) => element.autoplay || !element.paused)).toBe(false);
    const card = video.locator('..');
    const direct = card.getByRole('link', { name: 'Open MP4 apart' });
    const mp4 = (await direct.getAttribute('href'))!;
    const range = await page.request.get(mp4, { headers: { Range: 'bytes=0-1023' } });
    expect(range.status()).toBe(206);
    expect(range.headers()['content-type']).toBe('video/mp4');
    expect((await range.body()).length).toBe(1024);
    await card.getByRole('button', { name: 'Speel video af' }).click();
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.25);
    expect(await video.evaluate((element: HTMLVideoElement) => element.currentSrc)).toMatch(/\.mp4$/);
    const duration = await video.evaluate((element: HTMLVideoElement) => element.duration);
    expect(duration).toBeGreaterThan(5);
    expect(duration).toBeLessThan(60);
    await card.getByRole('button', { name: 'Pauzeer video' }).click();
    await expect(card.getByRole('button', { name: 'Speel video af' })).toBeVisible();
  }
  await expect(page.locator('.promo-game-list li')).toHaveCount(12);
  await expect(page.locator('.promo-limits li')).toHaveCount(7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('link', { name: 'Inloggen', exact: false }).first().click();
  await expect(page).toHaveURL(/\?host=dashboard/);
  await expect(page.getByRole('heading', { name: 'Quizbibliotheek' })).toBeVisible();
});

test('promo falls back to WebM and explains when neither format can load', async ({ page }) => {
  await page.route('**/promo/*.mp4', route => route.abort());
  await page.route('**/promo/minigames.webm', route => route.abort());
  await page.goto('/ontdek/');
  const fallback = page.getByLabel('Demo: meedoen en stemmen', { exact: true });
  await fallback.locator('..').getByRole('button', { name: 'Speel video af' }).click();
  await expect.poll(() => fallback.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
  expect(await fallback.evaluate((video: HTMLVideoElement) => video.currentSrc)).toMatch(/\.webm$/);
  const broken = page.getByLabel('Demo: minigames', { exact: true }).locator('..');
  await broken.getByRole('button', { name: 'Speel video af' }).click();
  await expect(broken.getByRole('alert')).toContainText('Afspelen op deze pagina is niet gelukt');
  await expect(broken.getByRole('link', { name: 'Open MP4 apart' })).toHaveAttribute('href', '/promo/minigames.mp4');
});
