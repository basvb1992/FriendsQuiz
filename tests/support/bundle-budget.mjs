// Size budget for the public pages of the production build (run `npm run build` first):
//   node tests/support/bundle-budget.mjs          check the budgets
//   node tests/support/bundle-budget.mjs --report print the measured sizes only
// Per page it adds up the gzip size of everything the HTML loads up front: the entry script, its modulepreloads and the stylesheets.
// Lazy chunks are not counted. The budgets sit a few percent above the numbers recorded in docs/quality-baseline.md.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
const kb = bytes => Math.round(bytes / 1024 * 10) / 10;

// Budgets in KiB of gzip.
export const budgets = {
  'index.html': { js: 365, css: 41 },
  'home.html': { js: 128, css: 9.9 },
  'en/index.html': { js: 128, css: 9.9 },
  'es/index.html': { js: 128, css: 9.9 },
  'borrel/index.html': { js: 111, css: 11.2 },
  'vriendenavond/index.html': { js: 100, css: 10.6 },
  'en/game-night/index.html': { js: 100, css: 10.6 },
  'es/noche-de-amigos/index.html': { js: 100, css: 10.6 },
  'privacy/index.html': { js: 93, css: 9.4 },
  'voorwaarden/index.html': { js: 93, css: 9.4 },
  'contact/index.html': { js: 93, css: 9.4 },
};

const gzip = file => gzipSync(readFileSync(join(dist, file.replace(/^\//, '')))).length;

export function measure(page) {
  const html = readFileSync(join(dist, page), 'utf8');
  const links = [...html.matchAll(/<(?:script|link)\b[^>]*>/g)].map(match => match[0]);
  const target = tag => /(?:src|href)="(\/assets\/[^"]+)"/.exec(tag)?.[1];
  const scripts = new Set(), styles = new Set();
  for (const tag of links) {
    const file = target(tag);
    if (!file) continue;
    if (/<script\b/.test(tag) || /rel="modulepreload"/.test(tag)) scripts.add(file);
    else if (/rel="stylesheet"/.test(tag)) styles.add(file);
  }
  const total = files => [...files].reduce((sum, file) => sum + gzip(file), 0);
  return { js: total(scripts), css: total(styles), scripts: scripts.size, styles: styles.size };
}

const report = process.argv.includes('--report');
const failures = [];
for (const [page, budget] of Object.entries(budgets)) {
  if (!existsSync(join(dist, page))) { failures.push(`${page}: not found in client/dist, run npm run build first`); continue; }
  const size = measure(page);
  console.log(`${page.padEnd(24)} js ${String(kb(size.js)).padStart(6)} KiB (${size.scripts} files)  css ${String(kb(size.css)).padStart(5)} KiB (${size.styles} files)  budget js ${budget.js} css ${budget.css}`);
  if (report) continue;
  if (kb(size.js) > budget.js) failures.push(`${page}: initial JS ${kb(size.js)} KiB gzip is over the budget of ${budget.js} KiB`);
  if (kb(size.css) > budget.css) failures.push(`${page}: CSS ${kb(size.css)} KiB gzip is over the budget of ${budget.css} KiB`);
}
if (failures.length) {
  console.error(`\nBundle budget exceeded:\n${failures.map(line => `  ${line}`).join('\n')}`);
  process.exit(1);
}
