// Checks the prerendered public pages of the production build (run `npm run build` first):
//   node tests/support/prerender-check.mjs
// Without JavaScript the first HTML of /, /en/ and /es/ must already carry the language metadata, the hero and the core links, while
// the app shell (every other path the server answers with index.html) stays an empty root. / is served from home.html, see
// server/SearchIndexing.cs.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
const origin = 'https://roundmates.net';
const pages = [
  { file: 'home.html', lang: 'nl', path: '/', hero: 'Wie kent jullie écht?' },
  { file: 'en/index.html', lang: 'en', path: '/en/', hero: 'How well do you really know each other?' },
  { file: 'es/index.html', lang: 'es', path: '/es/', hero: '¿Cuánto os conocéis de verdad?' },
];
const coreLinks = ['/?join=1', '/?demo=1', '/?host=dashboard', '/borrel/', '/privacy/', '/voorwaarden/', '/contact/', '#organiseer'];
const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };

for (const { file, lang, path, hero } of pages) {
  if (!existsSync(join(dist, file))) { failures.push(`${file}: not found in client/dist, run npm run build first`); continue; }
  const html = readFileSync(join(dist, file), 'utf8');
  expect(html.includes(`<html lang="${lang}"`), `${file}: html lang is ${lang}`);
  expect(html.includes(`<h1 id="hero-title">${hero}</h1>`), `${file}: the hero heading is in the HTML`);
  expect(html.includes(`<title>Roundmates — ${hero}`), `${file}: title`);
  expect(html.includes(`<link rel="canonical" href="${origin}${path}" />`), `${file}: self-canonical`);
  for (const [code, target] of [['nl', '/'], ['en', '/en/'], ['es', '/es/'], ['x-default', '/']])
    expect(html.includes(`hreflang="${code}" href="${origin}${target}"`), `${file}: hreflang ${code}`);
  for (const link of coreLinks) expect(html.includes(`href="${link}`), `${file}: link ${link}`);
  expect(html.includes('<div id="root"><') && html.length > 20000, `${file}: the root is prerendered`);
  console.log(`${file.padEnd(14)} ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB, lang ${lang}, hero and ${coreLinks.length} core links present`);
}

const shell = readFileSync(join(dist, 'index.html'), 'utf8');
expect(shell.includes('<div id="root"></div>'), 'index.html (the app shell) stays an empty root');
console.log(`${'(shell)'.padEnd(14)} app shell stays an empty root`);

// The friends' night pages: written separately per language, a complete hreflang trio nl/en/es plus x-default (the Dutch page), a demo
// link and a prerendered root.
const occasions = [
  { file: 'vriendenavond/index.html', lang: 'nl', path: '/vriendenavond/', hero: 'Een vriendenavond waarop iedereen aan het woord komt.' },
  { file: 'en/game-night/index.html', lang: 'en', path: '/en/game-night/', hero: 'A game night that’s actually about the people in the room.' },
  { file: 'es/noche-de-amigos/index.html', lang: 'es', path: '/es/noche-de-amigos/', hero: 'Una noche de amigos que acaba en sobremesa.' },
];
for (const { file, lang, path, hero } of occasions) {
  if (!existsSync(join(dist, file))) { failures.push(`${file}: not found in client/dist, run npm run build first`); continue; }
  const html = readFileSync(join(dist, file), 'utf8');
  expect(html.includes(`<html lang="${lang}"`), `${file}: html lang is ${lang}`);
  expect(html.includes(`<h1 id="hero-title">${hero}</h1>`), `${file}: the hero heading is in the HTML`);
  expect(html.includes(`<link rel="canonical" href="${origin}${path}" />`), `${file}: self-canonical`);
  for (const other of occasions) expect(html.includes(`hreflang="${other.lang}" href="${origin}${other.path}"`), `${file}: hreflang ${other.lang}`);
  expect(html.includes(`hreflang="x-default" href="${origin}/vriendenavond/"`), `${file}: hreflang x-default is the Dutch page`);
  expect(!html.includes('/borrel/'), `${file}: independent of /borrel/`);
  expect(html.includes('href="/?demo=1'), `${file}: demo link`);
  expect(html.includes('<div id="root"><') && html.length > 15000, `${file}: the root is prerendered`);
  console.log(`${file.padEnd(14)} ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB, lang ${lang}, hero, hreflang trio and demo link present`);
}
if (failures.length) {
  console.error(`\nPrerender check failed:\n${failures.map(line => `  ${line}`).join('\n')}`);
  process.exit(1);
}
