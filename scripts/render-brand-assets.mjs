// Regenerates every brand asset in client/public from the sources in scripts/brand:
// favicon.svg, app-icon.svg, favicon.ico (16 + 32), icon-192/512.png, icon-maskable-512.png,
// apple-touch-icon-180.png and og-image.png.
//
//   npm run brand:assets
//
// The share image embeds the real Mark/Mates components (loaded through Vite SSR) and the self-hosted fonts from
// node_modules as base64, so the output does not depend on the machine's installed fonts.
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { encodeIco, tileSvg } from './brand/brand.mjs';
import { loadBrandComponents, root } from './brand/components.mjs';

const publicDir = path.join(root, 'client', 'public');
const maxShareImageBytes = 300 * 1024;

const brand = await loadBrandComponents();
const browser = await chromium.launch();

async function renderSvg(svg, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  try {
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`);
    return await page.screenshot({ type: 'png', omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  } finally {
    await page.close();
  }
}

const rounded = size => Math.round(size * 0.22);
const tiles = {
  favicon: tileSvg({ size: 64, radius: rounded(64), markWidth: 48 }),
  appIcon: tileSvg({ size: 512, radius: rounded(512), markWidth: 320 }),
  icon: size => tileSvg({ size, radius: rounded(size), markWidth: Math.round(size * 0.6) }),
  maskable: tileSvg({ size: 512, radius: 0, markWidth: 320 }),
  apple: tileSvg({ size: 180, radius: 0, markWidth: 112 }),
  ico: size => tileSvg({ size, radius: rounded(size), markWidth: Math.round(size * 0.78) }),
};

const outputs = [];
const write = async (name, data) => {
  await writeFile(path.join(publicDir, name), data);
  outputs.push([name, (await stat(path.join(publicDir, name))).size]);
};

await write('favicon.svg', tiles.favicon);
await write('app-icon.svg', tiles.appIcon);
await write('icon-192.png', await renderSvg(tiles.icon(192), 192));
await write('icon-512.png', await renderSvg(tiles.icon(512), 512));
await write('icon-maskable-512.png', await renderSvg(tiles.maskable, 512));
await write('apple-touch-icon-180.png', await renderSvg(tiles.apple, 180));
await write('favicon.ico', encodeIco(await Promise.all([16, 32].map(async size => ({ size, png: await renderSvg(tiles.ico(size), size) })))));

async function fontFace(family, weight, file, format) {
  const data = (await readFile(path.join(root, 'node_modules', file))).toString('base64');
  return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:block;`
    + `src:url(data:font/woff2;base64,${data}) format("${format}")}`;
}

const fonts = (await Promise.all([
  fontFace('Bricolage Grotesque Variable', '200 800', '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', 'woff2-variations'),
  fontFace('Atkinson Hyperlegible Next', '500', '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-500-normal.woff2', 'woff2'),
])).join('\n');

const template = await readFile(path.join(root, 'scripts', 'brand', 'og-image.html'), 'utf8');
const ogHtml = template
  .replace('/*FONTS*/', () => fonts)
  .replace('<!--SPRITE-->', () => brand.html(brand.MateSprite))
  .replace('<!--WORDMARK-->', () => brand.html(brand.Wordmark, {}));

const ogPage = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await ogPage.setContent(ogHtml);
await ogPage.evaluate(() => document.fonts.ready);
const og = await ogPage.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
await ogPage.close();
await write('og-image.png', og);

await browser.close();
await brand.close();

for (const [name, bytes] of outputs) console.log(`${name.padEnd(28)} ${(bytes / 1024).toFixed(1)} KB`);
if (og.length > maxShareImageBytes) throw new Error(`og-image.png is ${og.length} bytes, over the ${maxShareImageBytes} byte budget`);
