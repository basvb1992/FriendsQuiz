import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = 'https://roundmates.net';
const routes = [
  { code: 'nl', path: '/', file: 'home.html', locale: 'nl_NL', h1: 'Wie kent jullie écht?', switchName: 'Nederlands' },
  { code: 'en', path: '/en/', file: 'en/index.html', locale: 'en_GB', h1: 'How well do you really know each other?', switchName: 'English' },
  { code: 'es', path: '/es/', file: 'es/index.html', locale: 'es_ES', h1: '¿Cuánto os conocéis de verdad?', switchName: 'Español' },
] as const;
const client = join(process.cwd(), 'client');
const head = (file: string) => readFileSync(join(client, file), 'utf8');
const attribute = (html: string, pattern: RegExp) => pattern.exec(html)?.[1];

async function open(page: Page, url: string, stored: string) {
  await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), stored);
  await page.goto(url);
}

for (const route of routes) {
  test(`the static ${route.path} HTML carries its own ${route.code} metadata before JavaScript`, () => {
    const html = head(route.file);
    expect(html).toContain(`<html lang="${route.code}"`);
    expect(html).toContain(`<link rel="canonical" href="${origin}${route.path}" />`);
    expect(html).toContain(`property="og:url" content="${origin}${route.path}"`);
    expect(html).toContain(`property="og:locale" content="${route.locale}"`);
    for (const target of routes) expect(html).toContain(`hreflang="${target.code}" href="${origin}${target.path}"`);
    expect(html).toContain(`hreflang="x-default" href="${origin}/"`);
    expect(html).not.toMatch(/gratis|\bfree\b|gratuit|€|\bprijs\b/i);
    for (const other of routes.filter(item => item !== route)) {
      expect(attribute(html, /<title>([^<]*)<\/title>/)).not.toEqual(attribute(head(other.file), /<title>([^<]*)<\/title>/));
      expect(attribute(html, /name="description" content="([^"]*)"/)).not.toEqual(attribute(head(other.file), /name="description" content="([^"]*)"/));
    }
  });

  test(`${route.path} renders ${route.code} (a stored language only counts on /)`, async ({ page }) => {
    // On plain / the stored personal choice still applies (no automatic redirect); only /en/ and /es/ override it.
    await open(page, route.path, route.code === 'nl' ? 'nl' : route.code === 'en' ? 'es' : 'en');
    await expect(page.getByRole('heading', { level: 1, name: route.h1 })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', route.code);
    await expect(page).toHaveURL(new RegExp(`${route.path}$`));
  });
}

test('the language selector on the public page navigates to the language route and keeps campaign parameters', async ({ page }) => {
  await open(page, '/?utm_source=poster', 'nl');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/\?utm_source=poster$/);
  await expect(page.getByRole('heading', { level: 1, name: routes[1].h1 })).toBeVisible();
  await page.getByRole('button', { name: 'Español' }).click();
  await expect(page).toHaveURL(/\/es\/\?utm_source=poster$/);
  await expect(page.getByRole('heading', { level: 1, name: routes[2].h1 })).toBeVisible();
  await page.getByRole('button', { name: 'Nederlands' }).click();
  await expect(page).toHaveURL(/\/\?utm_source=poster$/);
  await expect(page.getByRole('heading', { level: 1, name: routes[0].h1 })).toBeVisible();
});

test('app parameters on a language route open the app on /, so room, demo and join links stay unchanged', async ({ page }) => {
  await open(page, '/en/?room=ABCD', 'en');
  await expect(page).toHaveURL(/\/\?room=ABCD$/);
  await expect(page.getByRole('heading', { level: 1, name: routes[1].h1 })).toHaveCount(0);
  await page.goto('/es/?demo=1');
  await expect(page).toHaveURL(/\/\?demo=1$/);
  await page.goto('/?join=1');
  await expect(page).toHaveURL(/\/\?join=1$/);
});

test('?lang= in an app link wins over the stored language, is remembered and goes when another is chosen', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('friendsquiz:language') === null) localStorage.setItem('friendsquiz:language', 'nl');
  });
  await page.goto('/?join=1&lang=en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/?join=1');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/?join=1&lang=en');
  await page.getByRole('button', { name: 'Español', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page).toHaveURL(/\/\?join=1$/);
});

test('the client app-parameter list matches the server noindex list', () => {
  const server = readFileSync(join(process.cwd(), 'server', 'SearchIndexing.cs'), 'utf8');
  const block = /FunctionalParameters = new[^{]*\{([^}]*)\}/.exec(server)?.[1] ?? '';
  const serverList = [...block.matchAll(/"([a-z]+)"/g)].map(match => match[1]).sort();
  const clientSource = readFileSync(join(client, 'src', 'appParameters.ts'), 'utf8');
  const clientList = [...(/new Set\(\[([^\]]*)\]/.exec(clientSource)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map(match => match[1]).sort();
  expect(serverList.length).toBeGreaterThan(10);
  expect(clientList).toEqual(serverList);
});
