import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { AssistantQuota, HostAccount, Quiz, RoomAccess, SavedQuiz } from '../client/src/api';
import { brandArt, type BrandArt } from '../client/src/brandArt.generated';
import { ContrastAudit } from './contrast-helper';
import { confirmSignup } from './support/account-signup';

// The checks a build can make for docs/brand/STYLEGUIDE.md: the files that ship, where the app places them, how the one-pagers
// behave around them, and that the product screens that borrow the art stay readable. Whether a picture is on brand is judged by eye
// when it is made (docs/brand/validation-log.md), not here.

type Playwright = PlaywrightWorkerArgs['playwright'];
type Language = 'nl' | 'en' | 'es';
type Size = { width: number; height: number };

const languages: Language[] = ['nl', 'en', 'es'];
const csrf = { 'X-FriendsQuiz-Request': '1' };
const roomHeaders = (token: string) => ({ ...csrf, 'X-FriendsQuiz-Room': token });
const hostKey = process.env.FRIENDSQUIZ_E2E_HOST_KEY!;
const password = 'a sufficiently long test password';
const unique = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
const publicPath = (...parts: string[]) => path.join('client', 'public', ...parts);
const imageRules = ['image-alt', 'image-redundant-alt', 'role-img-alt', 'svg-img-alt'];

const art = Object.values(brandArt);
const artByUrl = new Map<string, BrandArt>(art.flatMap(item => [[item.src, item], [item.srcSm, item]] as [string, BrandArt][]));
const fileWidths = new Map<string, number>(art.flatMap(item => [[`/brand/${item.id}.webp`, item.width], [`/brand/${item.id}-sm.webp`, item.widthSm]] as [string, number][]));

// Every picture each page shows, by registry id. A new placement or a removed one has to be a decision, so it is listed here.
const placements: Record<string, string[]> = {
  '/ontdek/': ['cast-peek', 'scene-lone-pick', 'scene-friends-evening', 'scene-birthday', 'scene-reunion', 'scene-new-year', 'scene-host-night',
    'cast-lineup', 'scene-empty-chair', 'scene-beta-signup', 'scene-newsletter', 'emblem-ring',
    'game-banana', 'game-clock', 'game-parade', 'game-color', 'game-odd', 'game-mole', 'game-socks', 'game-maze', 'game-luggage', 'game-sandwich', 'game-price', 'game-blitz'],
  '/borrel/': ['borrel-hero-night', 'borrel-toast', 'scene-beta-signup', 'scene-newsletter', 'emblem-ring'],
  '/?join=1': ['join-welcome'],
};
const onePagers = [
  { route: '/ontdek/', middle: '#wat-zit-erin', detail: '#vragen' },
  { route: '/borrel/', middle: '#sfeer', detail: '#vragen' },
] as const;

let adminSession: Awaited<ReturnType<APIRequestContext['storageState']>>;
let admin: APIRequestContext;

test.beforeAll(async ({ playwright, baseURL }) => {
  const login = await playwright.request.newContext({ baseURL });
  try {
    expect((await login.post('/api/host/login', { headers: csrf, data: { key: hostKey } })).status()).toBe(204);
    adminSession = await login.storageState();
  } finally { await login.dispose(); }
  admin = await playwright.request.newContext({ baseURL, storageState: adminSession });
});

test.afterAll(async () => { await admin.dispose(); });

function webpSize(file: Buffer) {
  if (file.toString('ascii', 0, 4) !== 'RIFF' || file.toString('ascii', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
  const chunk = file.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { width: 1 + file.readUIntLE(24, 3), height: 1 + file.readUIntLE(27, 3) };
  if (chunk === 'VP8L') {
    const bits = file.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
  throw new Error(`unknown WebP chunk ${chunk}`);
}

function jpegSize(file: Buffer) {
  if (file.readUInt16BE(0) !== 0xffd8) throw new Error('not a JPEG file');
  let offset = 2;
  while (offset < file.length - 8) {
    if (file[offset] !== 0xff) throw new Error('broken JPEG marker');
    const marker = file[offset + 1];
    if (marker === 0xff) { offset += 1; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { width: file.readUInt16BE(offset + 7), height: file.readUInt16BE(offset + 5) };
    offset += 2 + file.readUInt16BE(offset + 2);
  }
  throw new Error('no JPEG frame header');
}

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

const sourceFiles = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(directory, entry.name);
  if (entry.isDirectory()) return sourceFiles(file);
  return /\.tsx?$/.test(entry.name) && entry.name !== 'brandArt.generated.ts' ? [file] : [];
});

async function visit(page: Page, route: string, language: Language = 'nl', size: Size = { width: 390, height: 844 }) {
  await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
  await page.setViewportSize(size);
  await page.goto(route);
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const decoded = (image: Locator) => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0);

async function goDark(page: Page) {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => localStorage.setItem('roundmates:color-mode', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
}

const placed = (page: Page) => page.locator('img.brand-img').evaluateAll((images: HTMLImageElement[]) => images.map(image => ({
  src: image.getAttribute('src') ?? '',
  srcset: image.getAttribute('srcset') ?? '',
  sizes: image.getAttribute('sizes') ?? '',
  alt: image.getAttribute('alt'),
  width: image.getAttribute('width'),
  height: image.getAttribute('height'),
  loading: image.getAttribute('loading'),
  decoding: image.getAttribute('decoding'),
  priority: image.getAttribute('fetchpriority'),
})));

const artBoxes = (page: Page) => page.locator('img.brand-img').evaluateAll((images: HTMLImageElement[]) => images
  .filter(image => image.getClientRects().length > 0)
  .map(image => { const box = image.getBoundingClientRect(); return { src: image.getAttribute('src') ?? '', width: box.width, height: box.height }; }));

const undecodedArt = (page: Page) => page.evaluate(() => [...document.images]
  .filter(image => image.getClientRects().length > 0 && !(image.complete && image.naturalWidth > 0))
  .map(image => image.currentSrc || image.src));

async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.round(window.innerHeight * 0.8));
    for (let top = 0; top < document.documentElement.scrollHeight; top += step) {
      window.scrollTo({ top, behavior: 'instant' });
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await new Promise(resolve => setTimeout(resolve, 60));
  });
}

function watchBrandFiles(page: Page) {
  const pending: Promise<void>[] = [];
  const received = new Map<string, { bytes: number; status: number; type: string }>();
  page.on('response', response => {
    const url = new URL(response.url());
    if (!url.pathname.startsWith('/brand/')) return;
    const note = (bytes: number) => { received.set(url.pathname, { bytes, status: response.status(), type: response.headers()['content-type'] ?? '' }); };
    pending.push(response.body().then(body => note(body.length), () => note(0)));
  });
  return {
    async settle() {
      await Promise.all(pending);
      return received;
    },
    async kilobytes() {
      await Promise.all(pending);
      return [...received.values()].reduce((sum, file) => sum + file.bytes, 0) / 1024;
    },
  };
}

test.describe('the art files', () => {
  test('the registry matches the files that ship: versioned URLs, real sizes, small weights', () => {
    expect(art.length).toBeGreaterThanOrEqual(22);
    const shipped = readdirSync(publicPath('brand')).filter(file => file.endsWith('.webp')).sort();
    expect(shipped, 'files without a registry entry, or the other way around').toEqual(art.flatMap(item => [`${item.id}.webp`, `${item.id}-sm.webp`]).sort());
    for (const item of art) {
      expect(item.alt.trim().length, `${item.id}: the registry alt describes the picture for standalone use`).toBeGreaterThanOrEqual(20);
      expect(item.widthSm, `${item.id}: the small file is never wider than 640 or than the full one`).toBeLessThanOrEqual(Math.min(640, item.width));
      const version = createHash('sha256').update(readFileSync(publicPath('brand', `${item.id}.webp`))).digest('hex').slice(0, 8);
      for (const variant of [
        { url: item.src, file: `${item.id}.webp`, width: item.width, height: item.height, maxKb: 160 },
        { url: item.srcSm, file: `${item.id}-sm.webp`, width: item.widthSm, height: item.heightSm, maxKb: 45 },
      ]) {
        const link = new URL(variant.url, 'http://local');
        expect(link.pathname, item.id).toBe(`/brand/${variant.file}`);
        expect(link.searchParams.get('v'), `${variant.file}: the version changes whenever the picture does`).toBe(version);
        const file = readFileSync(publicPath('brand', variant.file));
        expect(file.length, `${variant.file} weight`).toBeLessThanOrEqual(variant.maxKb * 1024);
        expect(webpSize(file), `${variant.file} pixels`).toEqual({ width: variant.width, height: variant.height });
      }
    }
  });

  test('every picture in the registry is placed somewhere in the app', () => {
    const source = sourceFiles('client/src').map(file => readFileSync(file, 'utf8')).join('\n');
    const unused = art.filter(item => !new RegExp(`['"\`]${item.id}['"\`]`).test(source)).map(item => item.id);
    expect(unused, 'art that nothing shows').toEqual([]);
  });

  const altText = readFileSync(path.join('docs', 'brand', 'kit', 'ALT-TEXT.md'), 'utf8');
  const shareFormats = [
    { file: publicPath('brand', 'share', 'og-roundmates.jpg'), width: 1200, height: 630, maxKb: 300 },
    { file: publicPath('brand', 'share', 'og-borrel.jpg'), width: 1200, height: 630, maxKb: 300 },
    ...languages.flatMap(language => [
      { file: path.join('docs', 'brand', 'kit', `story-${language}.jpg`), width: 1080, height: 1920, maxKb: 350 },
      { file: path.join('docs', 'brand', 'kit', `square-${language}.jpg`), width: 1080, height: 1080, maxKb: 350 },
      { file: path.join('docs', 'brand', 'kit', `flyer-${language}.jpg`), width: 1088, height: 1536, maxKb: 350 },
    ]),
  ];

  test('the share images are made, the right size, light enough and come with alt text', () => {
    for (const format of shareFormats) {
      expect(existsSync(format.file), `${format.file} exists`).toBe(true);
      const file = readFileSync(format.file);
      expect(jpegSize(file), format.file).toEqual({ width: format.width, height: format.height });
      expect(file.length, `${format.file} weight`).toBeLessThanOrEqual(format.maxKb * 1024);
      expect(altText, `${path.basename(format.file)} has alt text`).toContain(path.basename(format.file));
    }
  });

  const previews = [
    { html: path.join('client', 'index.html'), image: 'og-roundmates.jpg', pinned: false },
    { html: path.join('client', 'ontdek', 'index.html'), image: 'og-roundmates.jpg', pinned: true },
    { html: path.join('client', 'borrel', 'index.html'), image: 'og-borrel.jpg', pinned: true },
  ];

  for (const preview of previews) {
    test(`${preview.html} names its preview image and describes it`, () => {
      const html = readFileSync(preview.html, 'utf8');
      const meta = metaTags(html);
      const image = meta.get('og:image') ?? '';
      expect(image, 'og:image').not.toBe('');
      expect(meta.get('twitter:image'), 'twitter:image repeats og:image').toBe(image);
      const link = new URL(image);
      expect(link.protocol, 'link previews need an absolute https URL').toBe('https:');
      expect(link.pathname).toBe(`/brand/share/${preview.image}`);
      const size = jpegSize(readFileSync(publicPath('brand', 'share', preview.image)));
      expect([meta.get('og:image:width'), meta.get('og:image:height')], 'declared size is the real size').toEqual([String(size.width), String(size.height)]);
      expect(meta.get('og:image:type')).toBe('image/jpeg');
      expect(meta.get('twitter:card')).toBe('summary_large_image');
      const alt = meta.get('og:image:alt') ?? '';
      expect(alt.length, 'og:image:alt').toBeGreaterThanOrEqual(20);
      expect(meta.get('twitter:image:alt')).toBe(alt);
      expect(altText, 'the alt text is the one in the kit').toContain(alt);
      if (preview.pinned) {
        const canonical = /<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"/i.exec(html)?.[1];
        expect(canonical, 'canonical').toBeTruthy();
        expect(meta.get('og:url')).toBe(canonical);
        expect(new URL(canonical!).origin, 'the canonical page and its picture live on one origin').toBe(link.origin);
      }
    });
  }

  test('all pages name their pictures on the same origin, and the server serves them as JPEG', async ({ request }) => {
    const origins = previews.map(preview => new URL(metaTags(readFileSync(preview.html, 'utf8')).get('og:image')!).origin);
    expect(new Set(origins).size).toBe(1);
    for (const image of ['og-roundmates.jpg', 'og-borrel.jpg']) {
      const response = await request.get(`/brand/share/${image}`);
      expect(response.status(), image).toBe(200);
      expect(response.headers()['content-type'], image).toBe('image/jpeg');
      expect((await response.body()).length, image).toBe(readFileSync(publicPath('brand', 'share', image)).length);
    }
  });
});

test.describe('the art on the pages that use it', () => {
  for (const [route, expected] of Object.entries(placements)) {
    for (const language of languages) {
      test(`${route} shows exactly its planned art, well formed and decorative (${language})`, async ({ page }) => {
        await visit(page, route, language);
        await expect(page.locator('h1').first()).toBeVisible();
        const images = await placed(page);
        expect(images.map(image => artByUrl.get(image.src)?.id).sort(), 'which pictures the page shows').toEqual([...expected].sort());
        await expect(page.locator('img:not(.brand-img)'), 'no picture goes around the art components').toHaveCount(0);
        for (const image of images) {
          const item = artByUrl.get(image.src)!;
          expect(image.src, `${item.id}: the full size is the fallback`).toBe(item.src);
          expect(image.srcset, `${item.id}: srcset`).toBe(`${item.srcSm} ${item.widthSm}w, ${item.src} ${item.width}w`);
          expect([image.width, image.height], `${item.id}: reserved size`).toEqual([String(item.width), String(item.height)]);
          expect(image.sizes, `${item.id}: sizes tell the browser how wide it is drawn`).not.toBe('');
          expect(image.decoding, item.id).toBe('async');
          expect(image.alt, `${item.id}: art beside its own heading is decorative`).toBe('');
        }
        const first = route === '/ontdek/' ? ['cast-peek'] : [];
        expect(images.filter(image => image.loading === 'eager').map(image => artByUrl.get(image.src)!.id), 'only the opening picture is eager').toEqual(first);
        expect(images.filter(image => image.priority === 'high').map(image => artByUrl.get(image.src)!.id), 'only the opening picture is high priority').toEqual(first);
        expect(images.filter(image => image.loading !== 'eager').every(image => image.loading === 'lazy')).toBe(true);

        await page.setViewportSize({ width: 320, height: 640 });
        expect(await fits(page), 'no sideways scrolling at 320px').toBe(true);
        const outside = await page.locator('img.brand-img').evaluateAll((list: HTMLImageElement[]) => list
          .filter(image => image.getClientRects().length > 0)
          .map(image => ({ src: image.getAttribute('src') ?? '', box: image.getBoundingClientRect() }))
          .filter(({ box }) => box.left < -1 || box.right > window.innerWidth + 1)
          .map(({ src }) => src));
        expect(outside, 'pictures that stick out of the screen').toEqual([]);
        const rules = await new AxeBuilder({ page }).withRules(imageRules).analyze();
        expect(rules.violations.map(violation => violation.id)).toEqual([]);
      });
    }
  }

  for (const { route } of onePagers) {
    test(`${route} keeps the space for its art, so nothing jumps while the pictures arrive`, async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      await page.route(url => url.pathname.startsWith('/brand/'), async held_route => { await held; await held_route.continue(); });
      try {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('header.promo-header')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const before = await artBoxes(page);
        const heightBefore = await page.evaluate(() => document.documentElement.scrollHeight);
        expect(before.length).toBeGreaterThan(0);
        for (const box of before) expect(box.height, `${box.src} has room before it loads`).toBeGreaterThan(20);
        release();
        await scrollThrough(page);
        await page.waitForFunction(() => [...document.images].filter(image => image.getClientRects().length > 0).every(image => image.complete && image.naturalWidth > 0));
        const after = await artBoxes(page);
        expect(after.map(box => box.src)).toEqual(before.map(box => box.src));
        for (const [index, box] of after.entries()) {
          expect(Math.abs(box.width - before[index].width), `${box.src} width`).toBeLessThanOrEqual(1);
          expect(Math.abs(box.height - before[index].height), `${box.src} height`).toBeLessThanOrEqual(1);
        }
        expect(Math.abs(await page.evaluate(() => document.documentElement.scrollHeight) - heightBefore), 'page height').toBeLessThanOrEqual(2);
      } finally { release(); }
    });
  }
});

test.describe('the weight of the art', () => {
  for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const { route } of onePagers) {
      test(`${route} loads its art lazily, light and decoded at ${size.width}px`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize(size);
        const files = watchBrandFiles(page);
        await page.goto(route);
        await expect(page.locator('h1').first()).toBeVisible();
        await page.waitForFunction(() => [...document.images]
          .filter(image => image.getClientRects().length > 0 && image.getBoundingClientRect().top < window.innerHeight)
          .every(image => image.complete && image.naturalWidth > 0));
        expect(await files.kilobytes(), 'what the first screen costs').toBeLessThanOrEqual(200);

        await scrollThrough(page);
        await page.waitForFunction(() => [...document.images].filter(image => image.getClientRects().length > 0).every(image => image.complete && image.naturalWidth > 0));
        const received = await files.settle();
        expect(await files.kilobytes(), 'the whole page').toBeLessThanOrEqual(600);
        for (const [file, answer] of received) {
          expect(answer.status, file).toBe(200);
          expect(answer.type, file).toMatch(/^image\//);
        }
        expect(await undecodedArt(page), 'pictures that never arrived').toEqual([]);

        const drawn = await page.locator('img.brand-img').evaluateAll((images: HTMLImageElement[]) => images
          .filter(image => image.getClientRects().length > 0)
          .map(image => ({ file: new URL(image.currentSrc).pathname, shown: image.clientWidth })));
        for (const { file, shown } of drawn) {
          expect(fileWidths.get(file), `${file} is a registered file`).toBeDefined();
          expect(fileWidths.get(file)!, `${file} is drawn at ${shown}px, so it must not be stretched`).toBeGreaterThanOrEqual(shown - 2);
        }
      });
    }
  }

  test('the Beta sticker tilts when motion is welcome and stays flat under reduced motion', async ({ page }) => {
    for (const [motion, tilted] of [['no-preference', true], ['reduce', false]] as const) {
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto('/ontdek/');
      const sticker = page.locator('#organiseer .sticker');
      await expect(sticker).toHaveText('Bèta');
      const transform = await sticker.evaluate(element => getComputedStyle(element).transform);
      expect(transform !== 'none', `tilt with ${motion}`).toBe(tilted);
    }
  });
});

test.describe('text over art', () => {
  type SafeZone = { rect: [number, number, number, number]; text: string };
  const manifest = JSON.parse(readFileSync(path.join('scripts', 'brand', 'art-manifest.json'), 'utf8')) as { assets: { id: string; safeZones?: SafeZone[] }[] };
  const heroZone = manifest.assets.find(asset => asset.id === 'borrel-hero-night')?.safeZones?.[0];
  const rgb = (hex: string) => { const value = parseInt(hex.slice(1), 16); return `rgb(${value >> 16}, ${(value >> 8) & 255}, ${value & 255})`; };

  const heroCaption = (page: Page) => page.locator('.borrel-night .art-frame').evaluate(frame => {
    const image = frame.querySelector('img')!.getBoundingClientRect();
    const caption = frame.querySelector('figcaption')!;
    const box = caption.getBoundingClientRect();
    return { image: { left: image.left, top: image.top, width: image.width, height: image.height, bottom: image.bottom }, box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom }, color: getComputedStyle(caption).color };
  });

  for (const width of [768, 1024, 1440]) {
    test(`the caption of the night hero stays inside the calm zone of its picture at ${width}px`, async ({ page }) => {
      expect(heroZone, 'borrel-hero-night declares a safe zone in the manifest').toBeDefined();
      await visit(page, '/borrel/', 'nl', { width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      const { image, box, color } = await heroCaption(page);
      const [left, top, right, bottom] = heroZone!.rect;
      const slack = 0.01;
      expect((box.left - image.left) / image.width, 'left edge').toBeGreaterThanOrEqual(left - slack);
      expect((box.right - image.left) / image.width, 'right edge').toBeLessThanOrEqual(right + slack);
      expect((box.top - image.top) / image.height, 'top edge').toBeGreaterThanOrEqual(top - slack);
      expect((box.bottom - image.top) / image.height, 'bottom edge').toBeLessThanOrEqual(bottom + slack);
      expect(color, 'the zone is measured for this text colour').toBe(rgb(heroZone!.text));
    });
  }

  for (const width of [767, 390]) {
    test(`the caption of the night hero goes under its picture at ${width}px`, async ({ page }) => {
      await visit(page, '/borrel/', 'nl', { width, height: 844 });
      await page.evaluate(() => document.fonts.ready);
      const { image, box } = await heroCaption(page);
      expect(box.top, 'the caption starts below the picture').toBeGreaterThanOrEqual(image.bottom - 1);
    });
  }
});

test.describe('the one-pager header and its pinned call to action', () => {
  for (const { route, detail } of onePagers) {
    test(`${route} keeps one slim sticky header with a single call to action on a laptop`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await visit(page, route, 'nl', { width: 1280, height: 800 });
      const header = page.locator('header.promo-header');
      await expect(header).toHaveCSS('position', 'sticky');
      const bar = page.locator('.promo-bar');
      await expect(bar, 'the bottom bar is a phone thing').toBeHidden();
      await expect(page.locator('a.promo-nav-cta')).toBeVisible();
      const height = (await header.boundingBox())!.height;
      expect(height).toBeLessThanOrEqual(80);

      await page.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' }));
      await expect.poll(async () => (await header.boundingBox())!.y, 'the header stays pinned').toBe(0);
      const utility = page.locator('.promo-utility');
      await expect.poll(async () => { const box = (await utility.boundingBox())!; return box.y + box.height; }, 'the strip with theme and language scrolls away').toBeLessThanOrEqual(0);

      for (const link of ['a.promo-nav-cta', `a.promo-nav-detail[href="${detail}"]`]) {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.locator(link).click();
        const target = page.locator(link === 'a.promo-nav-cta' ? '#organiseer' : detail);
        await expect.poll(async () => (await target.boundingBox())!.y, `${link} lands below the header`).toBeGreaterThanOrEqual(height - 1);
        expect((await target.boundingBox())!.y, `${link} lands on screen`).toBeLessThan(800);
      }
    });

    test(`${route} shows the guides from 1024px and the section links from 1152px`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await visit(page, route, 'nl', { width: 1280, height: 800 });
      for (const [width, guides, sections] of [[1280, true, true], [1152, true, true], [1151, true, false], [1024, true, false], [1023, false, false], [900, false, false], [768, false, false]] as const) {
        await page.setViewportSize({ width, height: 800 });
        const where = `at ${width}px`;
        if (guides) await expect(page.locator('.promo-guides'), `guides ${where}`).toBeVisible(); else await expect(page.locator('.promo-guides'), `guides ${where}`).toBeHidden();
        if (sections) await expect(page.locator('a.promo-nav-detail').first(), `section links ${where}`).toBeVisible();
        else await expect(page.locator('a.promo-nav-detail').first(), `section links ${where}`).toBeHidden();
        await expect(page.locator('a.promo-nav-cta'), `header call to action ${where}`).toBeVisible();
        expect((await page.locator('header.promo-header').boundingBox())!.height, `header height ${where}`).toBeLessThanOrEqual(80);
        expect(await fits(page), `no sideways scrolling ${where}`).toBe(true);
      }
    });
  }

  for (const { route, middle } of onePagers) {
    for (const [width, language] of [[390, 'nl'], [360, 'nl'], [360, 'es'], [320, 'nl'], [320, 'en'], [320, 'es']] as const) {
      test(`${route} pins one slim bar on a ${width}px phone and the header scrolls away (${language})`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await visit(page, route, language, { width, height: 640 });
        const header = page.locator('header.promo-header');
        await expect(header).toHaveCSS('position', 'static');
        await expect(page.locator('a.promo-nav-cta'), 'the header call to action leaves room for the logo and login').toBeHidden();
        expect((await header.boundingBox())!.height, 'header').toBeLessThanOrEqual(width < 480 ? 130 : 80);
        const strip = (await page.locator('.promo-utility').boundingBox())!;
        expect(strip.height, 'strip with theme and language').toBeLessThanOrEqual(70);
        await expect(page.locator('.promo-utility')).not.toHaveCSS('position', 'fixed');
        expect(await fits(page), 'no sideways scrolling').toBe(true);

        const bar = page.locator('.promo-bar');
        await page.locator(middle).evaluate(element => element.scrollIntoView({ behavior: 'instant', block: 'center' }));
        await expect(bar, 'the bar shows once the hero actions and the form are out of sight').toHaveAttribute('data-hidden', 'false');
        await expect(bar).toHaveCSS('position', 'fixed');
        const box = (await bar.boundingBox())!;
        // 73px with every label on one line; the Dutch call to action needs two lines below about 350px.
        expect(box.height, 'one slim row, not three').toBeLessThanOrEqual(width >= 360 ? 76 : 90);
        expect(Math.abs(box.y + box.height - 640), 'the bar sits on the bottom edge').toBeLessThanOrEqual(1);
        const tops = await bar.locator('a.promo-button').evaluateAll(links => links.map(link => Math.round(link.getBoundingClientRect().top)));
        expect(tops.length).toBeGreaterThanOrEqual(2);
        expect(new Set(tops).size, 'both buttons share a row').toBe(1);
        expect((await header.boundingBox())!.y, 'the header is not pinned on a phone').toBeLessThan(0);

        await bar.locator('a[href="#organiseer"]').click();
        await expect(bar, 'the bar steps aside once the form is on screen').toHaveAttribute('data-hidden', 'true');
        const form = (await page.locator('#organiseer').boundingBox())!;
        expect(form.y).toBeLessThan(640);
        expect(form.y + form.height).toBeGreaterThan(0);
      });
    }
  }
});

test.describe('the join page', () => {
  for (const [width, shown] of [[1280, true], [390, true], [360, true], [359, false], [320, false]] as const) {
    test(`the welcome picture is ${shown ? 'shown' : 'left out'} at ${width}px and the room code stays on the first screen`, async ({ page }) => {
      await visit(page, '/?join=1', 'nl', { width, height: 640 });
      await expect(page.getByRole('heading', { level: 1, name: 'Schuif aan.' })).toBeVisible();
      const picture = page.locator('img.join-welcome');
      await expect(picture).toHaveAttribute('alt', '');
      if (shown) {
        await expect(picture).toBeVisible();
        await expect.poll(() => decoded(picture)).toBe(true);
      } else await expect(picture).toBeHidden();
      const field = (await page.getByLabel('Kamercode').boundingBox())!;
      expect(field.y + field.height, 'the room code field is on the first screen').toBeLessThanOrEqual(640);
      expect(await fits(page)).toBe(true);
    });
  }

  test('the quizmaster form has no welcome picture', async ({ page }) => {
    await visit(page, '/?host=new');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('img.join-welcome')).toHaveCount(0);
  });
});

test.describe('a room that is gone', () => {
  const goneCode = 'ZZZZZ2';
  const staleToken = 'A'.repeat(43);
  const copy = {
    nl: { gone: 'Deze kamer is niet meer beschikbaar. Controleer de kamercode.', ask: 'Vraag de quizmaster om de code.', rejoin: 'Opnieuw deelnemen', heading: 'Schuif aan.' },
    en: { gone: 'This room is no longer available. Check the room code.', ask: 'Ask the quizmaster for the code.', rejoin: 'Rejoin this game', heading: 'Pull up a chair.' },
    es: { gone: 'Esta sala ya no está disponible. Comprueba el código de sala.', ask: 'Pide el código al anfitrión.', rejoin: 'Volver a entrar en esta partida', heading: 'Acércate a la mesa.' },
  };

  for (const language of languages) {
    test(`explains itself with a picture and a way back (${language})`, async ({ page, request }, testInfo) => {
      const words = copy[language];
      expect((await request.get(`/api/rooms/${goneCode}`, { headers: roomHeaders(staleToken) })).status(), 'the server no longer knows the room').toBe(404);
      await page.context().addInitScript(({ code, token, value }) => {
        localStorage.setItem(`friendsquiz:player:${code}`, token);
        localStorage.setItem('friendsquiz:language', value);
      }, { code: goneCode, token: staleToken, value: language });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/?room=${goneCode}`);

      const gone = page.locator('.room-gone');
      await expect(gone.getByRole('alert')).toHaveText(words.gone);
      await expect(gone.getByText(words.ask, { exact: true })).toBeVisible();
      const picture = gone.locator('img.art-empty');
      await expect(picture).toHaveAttribute('alt', '');
      await expect.poll(() => decoded(picture)).toBe(true);
      expect(await fits(page)).toBe(true);
      await page.setViewportSize({ width: 320, height: 640 });
      expect(await fits(page), 'no sideways scrolling at 320px').toBe(true);

      const audit = new ContrastAudit(testInfo);
      await audit.check(page, `${language} light`);
      await goDark(page);
      await audit.check(page, `${language} dark`);
      await audit.finish();

      await gone.getByRole('button', { name: words.rejoin, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: words.heading })).toBeVisible();
      expect(await page.evaluate(code => localStorage.getItem(`friendsquiz:player:${code}`), goneCode), 'the stale token is forgotten').toBeNull();
    });
  }
});

async function removeAccount(api: APIRequestContext, name: string) {
  const accounts = await (await api.get('/api/host/accounts')).json() as HostAccount[];
  const listed = accounts.find(account => account.name === name);
  if (!listed) return;
  if (listed.state === 'active') await api.delete(`/api/host/accounts/${name}`, { headers: csrf });
  await api.delete(`/api/host/accounts/${name}/data`, { headers: csrf });
}

const oneQuestion = (title: string): Quiz => ({ title, theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
  rounds: [{ name: 'Ronde', description: '', multiplier: 1, questions: [{ text: 'Welke?', seconds: 120, doublePoints: false,
    unanimityBonus: false, answers: ['A', 'B'], excludedNames: [] }] }] });

test.describe('the empty states of the quizmaster tools', () => {
  test.describe.configure({ mode: 'serial' });
  let host: APIRequestContext;
  let name: string;

  test.beforeAll(async ({ playwright, baseURL }) => {
    name = unique('brand');
    host = await playwright.request.newContext({ baseURL });
    const message = 'Ik organiseer elke maand een quizavond voor vrienden.';
    await confirmSignup(host, await host.post('/api/host/account/request', { headers: csrf, data: { name, password, message, email: `${name}@example.test` } }));
    expect((await admin.post(`/api/host/accounts/${name}/approve`, { headers: csrf })).status()).toBe(204);
    expect((await host.post('/api/host/account/login', { headers: csrf, data: { name, password } })).status()).toBe(204);
  });

  test.afterAll(async () => {
    await removeAccount(admin, name).catch(() => undefined);
    await host.dispose();
  });

  const library = {
    nl: { title: 'Nog geen quizzen.', text: 'Je eerste staat in één klik klaar.', action: 'Kies een sjabloon', history: 'Spelgeschiedenis', none: 'Nog geen avonden gespeeld. Druk bij een quiz op Spelen.' },
    en: { title: 'No quizzes yet.', text: 'Your first one is ready in one click.', action: 'Choose a template', history: 'Game history', none: 'No evenings played yet. Press Play on a quiz.' },
    es: { title: 'Todavía no hay concursos.', text: 'Tu primer concurso estará listo con un clic.', action: 'Elegir una plantilla', history: 'Historial de partidas',
      none: 'Todavía no se ha jugado ninguna sesión. Pulsa Jugar en un concurso.' },
  };

  for (const language of languages) {
    test(`the empty library has a picture, a promise and one button (${language})`, async ({ page }, testInfo) => {
      const words = library[language];
      await page.context().addCookies((await host.storageState()).cookies);
      await visit(page, '/?host=dashboard', language);
      const empty = page.locator('.empty-state.empty-art-row');
      await expect(empty.getByRole('heading', { name: words.title })).toBeVisible();
      await expect(empty.getByText(words.text, { exact: true })).toBeVisible();
      await expect(empty.getByRole('button', { name: words.action, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: words.history }), 'no history before the first quiz').toHaveCount(0);
      const picture = empty.locator('img.art-empty');
      await expect(picture).toHaveAttribute('alt', '');
      await expect.poll(() => decoded(picture)).toBe(true);
      expect((await new AxeBuilder({ page }).withRules(imageRules).analyze()).violations).toEqual([]);

      const audit = new ContrastAudit(testInfo);
      for (const size of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
        await page.setViewportSize(size);
        expect(await fits(page), `no sideways scrolling at ${size.width}px`).toBe(true);
        await audit.check(page, `${language} light ${size.width}px`);
      }
      await goDark(page);
      await audit.check(page, `${language} dark`);
      await audit.finish();
    });
  }

  test('the game history shows the evenings picture once there is a quiz and no evening yet', async ({ page }, testInfo) => {
    const created = await host.post('/api/host/quizzes', { headers: csrf, data: oneQuestion(unique('Geschiedenis')) });
    expect(created.ok(), await created.text()).toBe(true);
    await page.context().addCookies((await host.storageState()).cookies);
    const audit = new ContrastAudit(testInfo);
    for (const language of languages) {
      const words = library[language];
      await visit(page, '/?host=dashboard', language);
      const panel = page.locator('section.panel', { has: page.getByRole('heading', { name: words.history }) });
      await expect(panel.getByText(words.none, { exact: true })).toBeVisible();
      const picture = panel.locator('.empty-art-row img.art-empty');
      await expect(picture).toHaveAttribute('alt', '');
      await picture.scrollIntoViewIfNeeded();
      await expect.poll(() => decoded(picture)).toBe(true);
      await expect(page.locator('.empty-state'), 'the library is no longer empty').toHaveCount(0);
      await page.setViewportSize({ width: 320, height: 640 });
      expect(await fits(page), `no sideways scrolling in ${language}`).toBe(true);
      await audit.check(page, `${language} history`);
    }
    await goDark(page);
    await audit.check(page, 'history dark');
    await audit.finish();
  });

  const adminStates = {
    requests: {
      path: '/api/host/accounts',
      nl: ['Geen openstaande aanvragen.', 'Zodra iemand toegang vraagt, staat de aanvraag hier.'],
      en: ['No open requests.', 'When someone asks for access, the request shows up here.'],
      es: ['No hay solicitudes pendientes.', 'Cuando alguien solicite acceso, su solicitud aparecerá aquí.'],
    },
    support: {
      path: '/api/host/admin/support',
      nl: ['Er zijn nog geen gedeelde quizzen.', 'Zodra een quizmaster “Beheerders mogen meehelpen” aanzet in de editor, verschijnt de quiz hier.'],
      en: ['No quizzes are shared yet.', 'As soon as a quizmaster switches on “Administrators may help” in the editor, the quiz shows up here.'],
      es: ['Todavía no hay concursos compartidos.', 'En cuanto un anfitrión active «Los administradores pueden ayudar» en el editor, el concurso aparecerá aquí.'],
    },
  } as const;

  for (const tab of ['requests', 'support'] as const) {
    test(`the administrator ${tab} list says what it is waiting for, with a picture`, async ({ page }, testInfo) => {
      await page.context().addCookies(adminSession.cookies);
      await page.route(url => url.pathname === adminStates[tab].path, route => route.fulfill({ json: [] }));
      await page.setViewportSize({ width: 390, height: 844 });
      const audit = new ContrastAudit(testInfo);
      for (const language of languages) {
        const [title, text] = adminStates[tab][language];
        await visit(page, `/?host=admin&tab=${tab}`, language);
        const empty = page.locator('.admin-empty.empty-art-row');
        await expect(empty.getByText(title, { exact: true })).toBeVisible();
        await expect(empty.getByText(text, { exact: true })).toBeVisible();
        const picture = empty.locator('img.art-empty');
        await expect(picture).toHaveAttribute('alt', '');
        await picture.scrollIntoViewIfNeeded();
        await expect.poll(() => decoded(picture)).toBe(true);
        expect(await fits(page), `no sideways scrolling in ${language}`).toBe(true);
        await audit.check(page, `${tab} ${language} light`);
      }
      await goDark(page);
      await audit.check(page, `${tab} dark`);
      await audit.finish();
    });
  }
});

async function openRoom(playwright: Playwright, baseURL: string) {
  const saved: SavedQuiz = await (await admin.post('/api/host/quizzes', { headers: csrf, data: oneQuestion(unique('Merkkaart')) })).json();
  const access: RoomAccess = await (await admin.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const guests = await playwright.request.newContext({ baseURL });
  const players: string[] = [];
  for (const [index, name] of ['Ada', 'Bo'].entries()) {
    const response = await guests.post(`/api/rooms/${access.code}/join`, { headers: csrf, data: { name, avatar: `mate-0${index + 1}` } });
    expect(response.status(), await response.text()).toBe(200);
    players.push((await response.json()).token);
  }
  return {
    code: access.code, hostToken: access.hostToken, screenToken: access.screenToken, players,
    control: async (...actions: string[]) => {
      for (const action of actions)
        expect((await admin.post(`/api/rooms/${access.code}/control`, { headers: roomHeaders(access.hostToken), data: { action } })).status(), action).toBe(204);
    },
    close: async () => {
      await admin.delete(`/api/host/sessions/${access.code}`, { headers: csrf });
      await admin.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf });
      await guests.dispose();
    },
  };
}

type Room = Awaited<ReturnType<typeof openRoom>>;

async function phone(browser: Browser, baseURL: string, room: Room, player: number, language: Language) {
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await context.addInitScript(({ code, token, value }) => {
    localStorage.setItem(`friendsquiz:player:${code}`, token);
    localStorage.setItem('friendsquiz:language', value);
  }, { code: room.code, token: room.players[player], value: language });
  const page = await context.newPage();
  await page.goto(`/?room=${room.code}`);
  return { page, context };
}

test.describe('the invitation to host, after the last question', () => {
  test.describe.configure({ mode: 'serial' });
  let room: Room;

  test.beforeAll(async ({ playwright, baseURL }) => { room = await openRoom(playwright, baseURL!); });
  test.afterAll(async () => { await room?.close(); });

  const invites = {
    nl: { title: 'Goed gespeeld.', text: 'Zelf een avond organiseren? Jij kiest de vragen. De groep beslist.', link: 'Organiseer een avond' },
    en: { title: 'Well played.', text: 'Want to host an evening yourself? You pick the questions. The group decides.', link: 'Host a night' },
    es: { title: 'Bien jugado.', text: '¿Quieres organizar una velada tú? Tú eliges las preguntas. El grupo decide.', link: 'Organiza una velada' },
  };

  async function expectInvite(page: Page, language: Language) {
    const words = invites[language];
    const invite = page.locator('.host-invite');
    await expect(invite).toBeVisible({ timeout: 15_000 });
    await expect(invite.getByRole('heading', { level: 2, name: words.title })).toBeVisible();
    await expect(invite.getByText(words.text, { exact: true })).toBeVisible();
    const link = invite.getByRole('link', { name: words.link, exact: true });
    await expect(link).toHaveAttribute('href', '/ontdek/#organiseer');
    expect((await link.boundingBox())!.height, 'a thumb-sized target').toBeGreaterThanOrEqual(44);
    const picture = invite.locator('img.host-invite-art');
    await expect(picture).toHaveAttribute('alt', '');
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => decoded(picture)).toBe(true);
    expect(await fits(page), 'no sideways scrolling').toBe(true);
  }

  test('stays away until the quiz is over, then invites players in their own language', async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(150_000);
    await room.control('start', 'open', 'close', 'reveal', 'leaderboard');
    const first = await phone(browser, baseURL!, room, 0, 'nl');
    try {
      await expect(first.page.getByRole('heading', { name: 'Zo staat het ervoor' })).toBeVisible({ timeout: 15_000 });
      await expect(first.page.locator('.host-invite'), 'not while the scores are still coming').toHaveCount(0);
      await room.control('finish');
      await expect(first.page.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expectInvite(first.page, 'nl');

      const audit = new ContrastAudit(testInfo);
      await audit.check(first.page, 'invite light');
      expect((await new AxeBuilder({ page: first.page }).include('.host-invite').analyze()).violations).toEqual([]);
      await goDark(first.page);
      await expectInvite(first.page, 'nl');
      await audit.check(first.page, 'invite dark');
      await audit.finish();
    } finally { await first.context.close(); }

    for (const [player, language] of [[1, 'en'], [0, 'es']] as const) {
      const other = await phone(browser, baseURL!, room, player, language);
      try { await expectInvite(other.page, language); } finally { await other.context.close(); }
    }
  });

  test('is for players only, never on the TV or on the host phone', async ({ browser, baseURL }) => {
    test.setTimeout(150_000);
    await room.control('finish').catch(() => undefined);
    const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
    const hostContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    try {
      const tv = await tvContext.newPage();
      await tv.goto(`/?screen=${room.code}#${room.screenToken}`);
      await expect(tv.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expect(tv.locator('.host-invite')).toHaveCount(0);

      await hostContext.addCookies(adminSession.cookies);
      await hostContext.addInitScript(({ code, hostToken, screenToken }) => {
        localStorage.setItem(`friendsquiz:host:${code}`, hostToken);
        localStorage.setItem(`friendsquiz:display:${code}`, screenToken);
      }, { code: room.code, hostToken: room.hostToken, screenToken: room.screenToken });
      const host = await hostContext.newPage();
      await host.goto(`/?host=${room.code}`);
      await expect(host.getByRole('heading', { name: 'Jullie podium' })).toBeVisible({ timeout: 15_000 });
      await expect(host.locator('.host-invite')).toHaveCount(0);
    } finally {
      await tvContext.close();
      await hostContext.close();
    }
  });
});

test('Assistmate shows its thinking pose while it waits and drops it when the answer arrives', async ({ page }) => {
  await page.context().addInitScript(value => localStorage.setItem('friendsquiz:language', value), 'nl');
  await page.context().addCookies(adminSession.cookies);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const usage: AssistantQuota = { used: 1, limit: 30, tokens: 10, tokenLimit: 20000, resetsUtc: new Date(Date.now() + 3_600_000).toISOString() };
  await page.route(url => url.pathname === '/api/host/assistant', async route => {
    await held;
    await route.fulfill({ json: { reply: 'Dat kan ik regelen.', usage } });
  });
  try {
    await page.goto('/?host=dashboard');
    await page.getByRole('button', { name: /Assistmate/ }).click();
    const panel = page.getByRole('dialog');
    await panel.getByRole('textbox').fill('Help mij met een quiz');
    await panel.getByRole('button', { name: 'Versturen', exact: true }).click();

    const pending = panel.locator('.assistant-pending');
    await expect(pending).toBeVisible();
    await expect(pending).toContainText('Assistmate denkt na');
    const picture = pending.locator('img.assistant-pending-art');
    await expect(picture).toHaveAttribute('alt', '');
    await expect.poll(() => decoded(picture)).toBe(true);
    expect((await picture.boundingBox())!.width, 'small enough to sit beside the words').toBeLessThanOrEqual(56);
  } finally { release(); }
  await expect(page.getByRole('dialog').locator('.assistant-pending')).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('log')).toContainText('Dat kan ik regelen.');
});
