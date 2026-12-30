import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

// Renders the public home page into the HTML of / (home.html), /en/ and /es/, and the friends' night pages, after `vite build`, so the hero, the core text and the
// links are in the first response without JavaScript. The page script replaces the markup when it starts. Each language gets its own
// module graph, because the page content reads the language once, when the modules load (client/src/language.ts).
const pages = [
  { file: 'home.html', path: '/' },
  { file: 'en/index.html', path: '/en/' },
  { file: 'es/index.html', path: '/es/' },
  { file: 'en/game-night/index.html', path: '/en/game-night/', render: 'renderOccasion' },
  { file: 'vriendenavond/index.html', path: '/vriendenavond/', render: 'renderOccasion' },
  { file: 'es/noche-de-amigos/index.html', path: '/es/noche-de-amigos/', render: 'renderOccasion' },
];

async function render(root, path, renderer) {
  const server = await createServer({
    root,
    configFile: false,
    plugins: [react(), tailwindcss()],
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
  });
  const previous = globalThis.location;
  globalThis.location = { pathname: path, search: '', hash: '', origin: 'https://roundmates.net' };
  try {
    const module = await server.ssrLoadModule('/src/prerender-entry.tsx');
    return module[renderer]();
  } finally {
    globalThis.location = previous;
    await server.close();
  }
}

export function prerenderPublicHome() {
  let root = '';
  let outDir = '';
  return {
    name: 'roundmates-prerender',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = join(config.root, config.build.outDir);
    },
    async closeBundle() {
      for (const { file, path, render: renderer = 'renderPublicHome' } of pages) {
        const target = join(outDir, file);
        const html = await readFile(target, 'utf8');
        const marker = '<div id="root"></div>';
        if (!html.includes(marker)) throw new Error(`${file} has no empty root to prerender into.`);
        await writeFile(target, html.replace(marker, `<div id="root">${await render(root, path, renderer)}</div>`));
      }
    },
  };
}
