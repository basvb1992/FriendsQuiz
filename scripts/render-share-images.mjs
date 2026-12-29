// Composes the share images from the approved social backdrops, the real wordmark and live text.
//
//   npm run brand:share                  every image
//   npm run brand:share -- --only story  only the formats whose id starts with "story"
//
// Link previews for the three pages go to client/public/brand/share/ (served by the site). The marketing kit
// (story, square and flyer in Dutch, English and Spanish) goes to docs/brand/kit/, together with ALT-TEXT.md.
//
// The image model only supplies the backdrop (scripts/brand/backdrops/, made by generate-art.py). Every word is
// live text in the brand fonts, positioned inside the safe zones that scripts/brand/art-manifest.json promises for
// that backdrop. fitZones() in share-image.html lowers the type size until every line is inside its zone, and this
// script fails when it cannot, so text never lands on the art.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { loadBrandComponents, root } from './brand/components.mjs';

const brandDir = path.join(root, 'scripts', 'brand');
const targets = {
  link: path.join(root, 'client', 'public', 'brand', 'share'),
  kit: path.join(root, 'docs', 'brand', 'kit'),
};
const maxLinkPreviewBytes = 300 * 1024;
const themeInk = { light: '#2A1230', night: '#FBF3E4' };
// The kit is for posting (the apps recompress it) and lives in the repo: JPEG keeps each file near 200 KB, PNG would be 650 KB.
const kitEncode = { type: 'jpeg', quality: 92 };

const copy = {
  nl: {
    hook: 'Wie kent jullie *écht?*',
    groupDecides: 'De quiz op tv en telefoon waarin de groep beslist.',
    noSetup: 'Eén tv. Veel telefoons. Geen app.',
    cta: 'Vraag toegang aan als quizmaster.',
    beta: 'Nog in beta, met de hand goedgekeurd.',
    borrelBadge: '18+ · Met of zonder alcohol',
    borrelHook: 'Een borrel met een quiz *erbij.*',
  },
  en: {
    hook: 'How well do you *really* know each other?',
    groupDecides: 'The quiz on TV and phones where the group decides.',
    noSetup: 'One TV. Many phones. No app.',
    cta: 'Request access as a quizmaster.',
    beta: 'Still in beta, approved by hand.',
  },
  es: {
    hook: '¿Cuánto os conocéis *de verdad?*',
    groupDecides: 'El quiz en la tele y el móvil donde decide el grupo.',
    noSetup: 'Una tele. Muchos móviles. Ninguna app.',
    cta: 'Solicita acceso como anfitrión.',
    beta: 'Aún en beta, aprobado a mano.',
  },
};

const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// "*word*" becomes the accent colour: crimson on paper, coral at night.
const accent = text => escapeHtml(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const plain = text => text.replace(/\*/g, '');

// Each zone points at an entry of the backdrop's safeZones (index). minTop and maxBottom keep a story clear of the
// profile bar and the reply bar (Instagram asks for the top and bottom 250 px of a 1080 x 1920 story to stay free).
const formats = [
  {
    id: 'og-roundmates', target: 'link', file: () => 'og-roundmates', encode: { type: 'jpeg', quality: 90 },
    backdrop: 'social-og-backdrop', size: [1200, 630], align: 'left', langs: ['nl'],
    zones: [{
      index: 0, vars: '--brand-size:46px;--hook-size:116px;--support-size:31px;--gap:26px',
      html: (t, mark) => `<div class="brand">${mark}</div><div class="block"><h1 class="hook">${accent(t.hook)}</h1><p class="support">${escapeHtml(t.groupDecides)}</p></div>`,
    }],
    alt: t => `Roundmates: ${plain(t.hook)} ${t.groupDecides}`,
  },
  {
    id: 'og-borrel', target: 'link', file: () => 'og-borrel', encode: { type: 'jpeg', quality: 90 },
    backdrop: 'social-borrel-og-backdrop', size: [1200, 630], align: 'left', langs: ['nl'], theme: 'night',
    zones: [{
      index: 0, vars: '--brand-size:46px;--badge-size:27px;--hook-size:100px;--support-size:31px;--gap:24px',
      html: (t, mark) => `<div class="brand">${mark}</div><div class="block"><p class="badge">${escapeHtml(t.borrelBadge)}</p><h1 class="hook">${accent(t.borrelHook)}</h1><p class="support">${escapeHtml(t.noSetup)}</p></div>`,
    }],
    alt: t => `Roundmates Borrelspel, alleen voor 18+: ${plain(t.borrelHook)} ${t.noSetup}`,
  },
  {
    id: 'story', target: 'kit', file: lang => `story-${lang}`, encode: kitEncode,
    backdrop: 'social-story-backdrop', size: [1080, 1920], align: 'center', langs: ['nl', 'en', 'es'],
    // The lamp starts at 28.6 percent of the backdrop, so the art moves down until the top zone (5 to 28 percent) is as
    // tall as the headline needs and still starts below the 250 px that story apps cover with the profile bar.
    shiftY: 160, fadeTop: 90,
    zones: [{
      index: 0, minTop: 250, center: true, vars: '--brand-size:58px;--hook-size:128px;--support-size:40px;--gap:34px',
      html: (t, mark) => `<div class="brand">${mark}</div><div class="block"><h1 class="hook">${accent(t.hook)}</h1><p class="support">${escapeHtml(t.noSetup)}</p></div>`,
    }],
    alt: t => `Roundmates: ${plain(t.hook)} ${t.noSetup}`,
  },
  {
    id: 'square', target: 'kit', file: lang => `square-${lang}`, encode: kitEncode,
    backdrop: 'social-square-backdrop', size: [1080, 1080], align: 'center', langs: ['nl', 'en', 'es'],
    zones: [{
      index: 0, center: true, vars: '--brand-size:40px;--hook-size:86px;--support-size:30px;--gap:14px',
      html: (t, mark) => `<div class="brand">${mark}</div><div class="block"><h1 class="hook">${accent(t.hook)}</h1><p class="support">${escapeHtml(t.noSetup)}</p></div>`,
    }],
    alt: t => `Roundmates: ${plain(t.hook)} ${t.noSetup}`,
  },
  {
    id: 'flyer', target: 'kit', file: lang => `flyer-${lang}`, encode: kitEncode,
    backdrop: 'social-flyer-backdrop', size: [1088, 1536], align: 'center', langs: ['nl', 'en', 'es'],
    zones: [
      {
        index: 0, center: true, vars: '--brand-size:52px;--hook-size:118px;--support-size:36px;--gap:30px',
        html: (t, mark) => `<div class="brand">${mark}</div><div class="block"><h1 class="hook">${accent(t.hook)}</h1><p class="support">${escapeHtml(t.noSetup)}</p></div>`,
      },
      {
        index: 1, center: true, vars: '--cta-size:31px;--support-size:25px;--gap:14px',
        html: t => `<p class="cta">${escapeHtml(t.cta)}</p><p class="support">${escapeHtml(t.beta)}</p>`,
      },
    ],
    alt: t => `Roundmates: ${plain(t.hook)} ${t.noSetup} ${t.cta} ${t.beta}`,
  },
];

function fail(message) {
  throw new Error(message);
}

const onlyIndex = process.argv.indexOf('--only');
const only = onlyIndex > 0 ? (process.argv[onlyIndex + 1] ?? '').split(',').filter(Boolean) : null;
const selected = formats.filter(format => !only || only.some(id => format.id.startsWith(id)));
if (!selected.length) fail(`no format matches --only ${only?.join(',')}; known ids: ${formats.map(f => f.id).join(', ')}`);

const manifest = JSON.parse(await readFile(path.join(brandDir, 'art-manifest.json'), 'utf8'));
const assetById = id => manifest.assets.find(asset => asset.id === id) ?? fail(`unknown asset ${id}`);

async function fontFace(family, weight, file, format) {
  const data = (await readFile(path.join(root, 'node_modules', file))).toString('base64');
  return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:block;`
    + `src:url(data:font/woff2;base64,${data}) format("${format}")}`;
}

const fonts = (await Promise.all([
  fontFace('Bricolage Grotesque Variable', '200 800', '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', 'woff2-variations'),
  fontFace('Atkinson Hyperlegible Next', '500', '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-500-normal.woff2', 'woff2'),
])).join('\n');

const brand = await loadBrandComponents();
const wordmark = brand.html(brand.Wordmark, {});
const template = (await readFile(path.join(brandDir, 'share-image.html'), 'utf8')).replace('/*FONTS*/', () => fonts);

// Where the backdrop lands on the canvas, and the pixel rectangle of each zone it promises.
function layout(format, art) {
  const [width, height] = format.size;
  const [artWidth, artHeight] = art.size;
  const scale = Math.max(width / artWidth, height / artHeight);
  const box = { w: artWidth * scale, h: artHeight * scale };
  box.x = format.align === 'left' ? 0 : (width - box.w) / 2;
  box.y = (height - box.h) / 2 + (format.shiftY ?? 0);
  const ink = themeInk[format.theme ?? 'light'];
  const zones = format.zones.map(spec => {
    const safe = art.safeZones[spec.index] ?? fail(`${art.id} has no safe zone ${spec.index}`);
    if (safe.text.toLowerCase() !== ink.toLowerCase()) fail(`${art.id} zone ${spec.index} was validated for text ${safe.text}, but the ${format.theme ?? 'light'} theme uses ${ink}`);
    const [x0, y0, x1, y1] = safe.rect;
    const left = Math.ceil(Math.max(0, box.x + x0 * box.w));
    const top = Math.ceil(Math.max(spec.minTop ?? 0, box.y + y0 * box.h));
    const right = Math.floor(Math.min(width, box.x + x1 * box.w));
    const bottom = Math.floor(Math.min(spec.maxBottom ?? height, box.y + y1 * box.h));
    return { spec, left, top, width: right - left, height: bottom - top };
  });
  return { box, zones };
}

async function html(format, lang, dataUri) {
  const art = assetById(format.backdrop);
  const { box, zones } = layout(format, art);
  const t = copy[lang];
  const body = zones.map(({ spec, left, top, width, height }) => (
    `<div class="zone${spec.center ? ' center' : ''}" data-zone="${art.id}#${spec.index}" data-max="${spec.max ?? 1}" data-min="0.55" `
    + `style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;${spec.vars}">`
    + `${spec.html(t, wordmark)}</div>`
  )).join('');
  const [width, height] = format.size;
  const canvas = `<div class="canvas${format.theme === 'night' ? ' night' : ''}" style="width:${width}px;height:${height}px">`
    + `<img class="backdrop${format.fadeTop ? ' fade-top' : ''}" alt="" src="${dataUri}" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px${format.fadeTop ? `;--fade:${format.fadeTop}px` : ''}">${body}</div>`;
  return template.replace('<!--CANVAS-->', () => canvas);
}

const browser = await chromium.launch();
const results = [];
const altRows = [];

try {
  for (const format of selected) {
    const art = assetById(format.backdrop);
    const backdrop = await readFile(path.join(brandDir, 'backdrops', `${art.id}.webp`));
    const dataUri = `data:image/webp;base64,${backdrop.toString('base64')}`;
    const outDir = targets[format.target];
    await mkdir(outDir, { recursive: true });
    for (const lang of format.langs) {
      const page = await browser.newPage({ viewport: { width: format.size[0], height: format.size[1] }, deviceScaleFactor: 1 });
      try {
        await page.setContent(await html(format, lang, dataUri));
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
        const fit = await page.evaluate(() => window.fitZones());
        const bad = fit.filter(zone => !zone.ok);
        if (bad.length) fail(`${format.id} (${lang}): text does not fit its safe zone at the smallest size: ${bad.map(zone => `${zone.zone}: ${zone.problem}`).join('; ')}`);
        const bytes = await page.screenshot({ type: format.encode.type, quality: format.encode.quality, clip: { x: 0, y: 0, width: format.size[0], height: format.size[1] } });
        const name = `${format.file(lang)}.${format.encode.type === 'jpeg' ? 'jpg' : 'png'}`;
        await writeFile(path.join(outDir, name), bytes);
        const size = (await stat(path.join(outDir, name))).size;
        if (format.target === 'link' && size > maxLinkPreviewBytes) fail(`${name} is ${size} bytes, over the ${maxLinkPreviewBytes} byte link-preview budget`);
        results.push({ name: `${format.target}/${name}`, size, dims: format.size.join('x'), fit: fit.map(zone => zone.scale).join(', ') });
        altRows.push({ target: format.target, name, lang, alt: `${format.alt(copy[lang])} ${art.alt[lang] ?? art.alt.nl}` });
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
  await brand.close();
}

if (!only) {
  const rows = altRows.map(row => `| \`${row.target === 'link' ? 'client/public/brand/share/' : ''}${row.name}\` | ${row.lang} | ${row.alt} |`);
  const doc = [
    '# Share images: alt text',
    '',
    'Generated by `npm run brand:share`; do not edit by hand. Use these as the alt text when you post an image or write `og:image:alt`.',
    '',
    '| File | Language | Alt text |',
    '| --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
  await mkdir(targets.kit, { recursive: true });
  await writeFile(path.join(targets.kit, 'ALT-TEXT.md'), doc);
}

for (const result of results) console.log(`${result.name.padEnd(28)} ${result.dims.padEnd(10)} ${(result.size / 1024).toFixed(1).padStart(7)} KB   fit ${result.fit}`);
