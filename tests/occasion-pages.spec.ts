import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = 'https://roundmates.net';
const pages = [
  { code: 'nl', path: '/vriendenavond/', file: 'vriendenavond/index.html', locale: 'nl_NL', h1: /vriendenavond/i, moment: /opwarmer|bitterballen|groepsapp/i, stored: 'en' },
  { code: 'en', path: '/en/game-night/', file: 'en/game-night/index.html', locale: 'en_GB', h1: /game night/i, moment: /warm-up|sofa|snack/i, stored: 'es' },
  { code: 'es', path: '/es/noche-de-amigos/', file: 'es/noche-de-amigos/index.html', locale: 'es_ES', h1: /noche de amigos/i, moment: /sobremesa|tortilla/i, stored: 'en' },
] as const;
const client = join(process.cwd(), 'client');
const head = (file: string) => readFileSync(join(client, file), 'utf8');
const attribute = (html: string, pattern: RegExp) => pattern.exec(html)?.[1];

test('the occasion trio has its own metadata and a complete hreflang cluster, independent of /borrel/', () => {
  const titles = new Set<string | undefined>();
  const descriptions = new Set<string | undefined>();
  for (const item of pages) {
    const html = head(item.file);
    expect(html).toContain(`<html lang="${item.code}"`);
    expect(html).toContain(`<link rel="canonical" href="${origin}${item.path}" />`);
    expect(html).toContain(`property="og:url" content="${origin}${item.path}"`);
    expect(html).toContain(`property="og:locale" content="${item.locale}"`);
    for (const other of pages) expect(html).toContain(`hreflang="${other.code}" href="${origin}${other.path}"`);
    expect(html).toContain(`hreflang="x-default" href="${origin}/vriendenavond/"`);
    expect(html).not.toContain('/borrel/');
    expect(html).not.toMatch(/gratis|\bfree\b|€|\bprijs\b|\bprice\b|\bprecio\b/i);
    const title = attribute(html, /<title>([^<]*)<\/title>/);
    expect(attribute(html, /property="og:title" content="([^"]*)"/)).toEqual(title);
    expect(attribute(html, /name="twitter:title" content="([^"]*)"/)).toEqual(title);
    const description = attribute(html, /name="description" content="([^"]*)"/);
    expect(description!.length).toBeGreaterThan(100);
    expect(attribute(html, /property="og:description" content="([^"]*)"/)).toEqual(description);
    titles.add(title);
    descriptions.add(description);
  }
  expect(titles.size).toBe(3);
  expect(descriptions.size).toBe(3);
  // /borrel/ is an 18+ drinks quiz and no equivalent: it stays out of the cluster, and nothing else points into it.
  expect(head('borrel/index.html')).not.toContain('hreflang=');
  for (const file of ['borrel/index.html', 'en/index.html', 'es/index.html', 'home.html'])
    expect(head(file)).not.toMatch(/hreflang="[a-z-]+" href="[^"]*(game-night|noche-de-amigos|vriendenavond)/);
});
for (const item of pages) {
  test(`${item.path} is a real ${item.code} page with its own questions and local CTAs`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), item.stored);
    const response = await page.goto(item.path);
    expect(response?.headers()['x-robots-tag']).toBeUndefined();
    await expect(page.locator('html')).toHaveAttribute('lang', item.code);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(item.h1);
    await expect(page.locator('#vragen-voorbeelden')).toContainText(item.moment);
    expect(await page.locator('#vragen-voorbeelden .occ-questions li').count()).toBeGreaterThanOrEqual(9);
    await expect(page.locator('#hero-acties a[href="/?demo=1"]')).toBeVisible();
    await expect(page.locator('#organiseer a[href$="#organiseer"]')).toBeVisible();
    await expect(page.locator('#organiseer')).toContainText(/c[oó]d/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${origin}${item.path}`);
    for (const other of pages.filter(candidate => candidate !== item))
      await expect(page.locator(`.occ-lang a[hreflang="${other.code}"]`)).toHaveAttribute('href', other.path);
    expect(await page.locator('body').innerText()).not.toMatch(/gratis|\bfree\b|€|\bprijs\b|\bprice\b|\bprecio\b/i);
  });

  test(`${item.path} hands app parameters to the app`, async ({ page }) => {
    await page.goto(`${item.path}?room=ABC123`);
    await expect(page).toHaveURL(/\/\?room=ABC123$/);
  });

  for (const mode of ['light', 'dark'] as const) {
    test(`${item.path} has no serious accessibility violations in ${mode}`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('roundmates:color-mode', value), mode);
      await page.goto(item.path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      await expect(page.locator('h1')).toBeVisible();
      await page.evaluate(() => Promise.all(document.getAnimations()
        .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map(animation => animation.finished.catch(() => undefined))));
      await expect.poll(async () => {
        const { violations } = await new AxeBuilder({ page }).analyze();
        return violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
          .map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
      }, { timeout: 10_000 }).toEqual([]);
    });
  }
}
