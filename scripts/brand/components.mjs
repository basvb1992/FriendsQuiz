// Loads the real React brand components (Mark.tsx, Mates.tsx) through a Vite SSR server in middleware mode,
// so the share image and the previews use exactly the SVG that ships in the app. No port is opened.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function loadBrandComponents() {
  const server = await createServer({
    root: path.join(root, 'client'),
    configFile: false,
    appType: 'custom',
    logLevel: 'silent',
    plugins: [react()],
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const markModule = await server.ssrLoadModule('/src/Mark.tsx');
  const matesModule = await server.ssrLoadModule('/src/Mates.tsx');
  const html = (component, props) => renderToStaticMarkup(createElement(component, props));
  return {
    html,
    Mark: markModule.Mark,
    Wordmark: markModule.Wordmark,
    Mate: matesModule.Mate,
    MateSprite: matesModule.MateSprite,
    mateNames: matesModule.mateNames,
    playerFills: matesModule.playerFills,
    mateIdFor: matesModule.mateIdFor,
    close: () => server.close(),
  };
}
