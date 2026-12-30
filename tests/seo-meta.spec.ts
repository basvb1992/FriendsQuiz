import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// What search engines and link previews read from the pages. The production server answers robots.txt, the sitemap, the /ontdek/
// redirect and the X-Robots-Tag headers; tests/engine/SearchIndexingChecks.cs runs that pipeline. Here: the static heads that ship
// in the build, what the home page renders on top of them, and the part of the backend the Vite dev server proxies.

const origin = 'https://roundmates.net';

function metaTags(html: string) {
  const tags = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = new Map([...tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(match => [match[1].toLowerCase(), match[2]] as [string, string]));
    const name = attributes.get('property') ?? attributes.get('name');
    const content = attributes.get('content');
    if (name && content !== undefined) tags.set(name, content);
  }
  return tags;
}

const canonicals = (html: string) => [...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/gi)].map(tag => /href="([^"]*)"/i.exec(tag[0])?.[1]);
const titleOf = (html: string) => /<title>([^<]*)<\/title>/i.exec(html)?.[1];
const read = (...parts: string[]) => readFileSync(path.join('client', ...parts, 'index.html'), 'utf8');

const publicEntries = [
  { entry: 'index.html', html: read(), canonical: `${origin}/` },
  { entry: 'home.html', html: readFileSync(path.join('client', 'home.html'), 'utf8'), canonical: `${origin}/` },
  { entry: 'en/index.html', html: read('en'), canonical: `${origin}/en/` },
  { entry: 'es/index.html', html: read('es'), canonical: `${origin}/es/` },
  { entry: 'ontdek/index.html', html: read('ontdek'), canonical: `${origin}/` },
  { entry: 'borrel/index.html', html: read('borrel'), canonical: `${origin}/borrel/` },
  { entry: 'vriendenavond/index.html', html: read('vriendenavond'), canonical: `${origin}/vriendenavond/` },
  { entry: 'en/game-night/index.html', html: read('en/game-night'), canonical: `${origin}/en/game-night/` },
  { entry: 'es/noche-de-amigos/index.html', html: read('es/noche-de-amigos'), canonical: `${origin}/es/noche-de-amigos/` },
  { entry: 'privacy/index.html', html: read('privacy'), canonical: `${origin}/privacy/` },
  { entry: 'voorwaarden/index.html', html: read('voorwaarden'), canonical: `${origin}/voorwaarden/` },
  { entry: 'contact/index.html', html: read('contact'), canonical: `${origin}/contact/` },
];

for (const { entry, html, canonical } of publicEntries) {
  test(`client/${entry} has one absolute canonical, a matching og:url and absolute preview images`, () => {
    expect(canonicals(html), 'one canonical link').toEqual([canonical]);
    const meta = metaTags(html);
    expect(meta.get('og:url'), 'og:url is the canonical').toBe(canonical);
    for (const name of ['og:image', 'twitter:image']) {
      const image = new URL(meta.get(name) ?? '');
      expect(image.origin, `${name} is absolute on the public origin`).toBe(origin);
      expect(image.search, `${name} has no query`).toBe('');
    }
    expect(titleOf(html)?.length ?? 0, 'title').toBeGreaterThan(10);
    expect(titleOf(html)).toBe(meta.get('og:title'));
    expect(meta.get('twitter:title')).toBe(meta.get('og:title'));
    expect((meta.get('description') ?? '').length, 'description').toBeGreaterThanOrEqual(70);
    expect(meta.get('og:description')).toBe(meta.get('description'));
    expect(meta.get('twitter:description')).toBe(meta.get('description'));
    expect(meta.get('robots') ?? '', 'public pages are indexable').not.toMatch(/noindex/i);
  });
}

test('the home page and the /ontdek/ entry share one title and description; /borrel/ has its own', () => {
  const [home, , , , ontdek, borrel] = publicEntries.map(({ html }) => ({ title: titleOf(html), description: metaTags(html).get('description') }));
  expect(home).toEqual(ontdek);
  expect(borrel.title).not.toBe(home.title);
  expect(borrel.description).not.toBe(home.description);
});

test('the Cast receiver is not offered to search engines', () => {
  expect(metaTags(read('cast-receiver')).get('robots')).toMatch(/noindex/i);
  expect(canonicals(read('cast-receiver'))).toEqual([]);
});

for (const query of ['', '?utm_source=whatsapp&utm_medium=chat&utm_campaign=beta', '?fbclid=IwAR1&gclid=abc&ref=vriend']) {
  test(`the home page /${query} stays the public page and canonical to /`, async ({ page, context }) => {
    await context.addInitScript(() => localStorage.setItem('friendsquiz:language', 'nl'));
    await page.goto(`/${query}`);
    await expect(page.locator('header.promo-header')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${origin}/`);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${origin}/`);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page).toHaveTitle(titleOf(publicEntries[0].html)!);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', metaTags(publicEntries[0].html).get('description')!);
  });
}

test('the backend names its public pages and its private endpoints for crawlers', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  const rules = await robots.text();
  expect(rules).toContain('User-agent: *\nAllow: /\n');
  for (const disallowed of ['/api/', '/cast-receiver/', '/live', '/tv']) expect(rules).toContain(`\nDisallow: ${disallowed}\n`);
  expect(rules, 'no public origin is configured in the browser tests, so there is no sitemap to name').not.toContain('Sitemap:');
  expect((await request.get('/sitemap.xml')).status(), 'no absolute URLs without a public origin').toBe(404);

  for (const endpoint of ['/api/appearance', '/health']) {
    const response = await request.get(endpoint);
    expect(response.status(), endpoint).toBe(200);
    expect(response.headers()['x-robots-tag'], endpoint).toBe('noindex, nofollow');
  }
});
