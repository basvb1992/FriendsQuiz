import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = 'https://roundmates.net';
const pages = [
  { code: 'en', path: '/en/game-night/', file: 'en/game-night/index.html', locale: 'en_GB', other: { code: 'es', path: '/es/noche-de-amigos/' }, h1: /game night/i, moment: /warm-up|sofa|snack/i, join: /^Join/i },
  { code: 'es', path: '/es/noche-de-amigos/', file: 'es/noche-de-amigos/index.html', locale: 'es_ES', other: { code: 'en', path: '/en/game-night/' }, h1: /noche de amigos/i, moment: /sobremesa|tortilla/i, join: /^Unirse|^Entrar|^Unirme/i },
] as const;
const client = join(process.cwd(), 'client');
const head = (file: string) => readFileSync(join(client, file), 'utf8');
const attribute = (html: string, pattern: RegExp) => pattern.exec(html)?.[1];

test('the occasion pair has its own metadata and hreflang only between real equivalents', () => {
  const [en, es] = pages.map(item => head(item.file));
  for (const [item, html] of [[pages[0], en], [pages[1], es]] as const) {
    expect(html).toContain(`<html lang="${item.code}"`);
    expect(html).toContain(`<link rel="canonical" href="${origin}${item.path}" />`);
    expect(html).toContain(`property="og:url" content="${origin}${item.path}"`);
    expect(html).toContain(`property="og:locale" content="${item.locale}"`);
    expect(html).toContain(`hreflang="${item.code}" href="${origin}${item.path}"`);
    expect(html).toContain(`hreflang="${item.other.code}" href="${origin}${item.other.path}"`);
    expect(html).not.toContain('hreflang="x-default"');
    expect(html).not.toContain('hreflang="nl"');
    expect(html).not.toMatch(/gratis|\bfree\b|€|\bprijs\b|\bprice\b|\bprecio\b/i);
    const title = attribute(html, /<title>([^<]*)<\/title>/);
    expect(attribute(html, /property="og:title" content="([^"]*)"/)).toEqual(title);
    expect(attribute(html, /name="twitter:title" content="([^"]*)"/)).toEqual(title);
    expect(attribute(html, /name="description" content="([^"]*)"/)!.length).toBeGreaterThan(100);
  }
  expect(attribute(en, /<title>([^<]*)<\/title>/)).not.toEqual(attribute(es, /<title>([^<]*)<\/title>/));
  expect(attribute(en, /name="description" content="([^"]*)"/)).not.toEqual(attribute(es, /name="description" content="([^"]*)"/));
  // /borrel/ and the home routes have no equivalent of the friends' night pair, so they must not point at it.
  for (const file of ['borrel/index.html', 'en/index.html', 'es/index.html', 'home.html'])
    expect(head(file)).not.toMatch(/hreflang="[a-z-]+" href="[^"]*(game-night|noche-de-amigos)/);
});

for (const item of pages) {
  test(`${item.path} is a real ${item.code} page with its own questions and local CTAs`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), item.code === 'en' ? 'es' : 'en');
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
    await expect(page.getByRole('link', { name: item.code === 'en' ? 'Español' : 'English' }).first()).toHaveAttribute('href', item.other.path);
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
