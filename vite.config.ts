import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const backend = process.env.FRIENDSQUIZ_BACKEND ?? 'http://127.0.0.1:5075';

export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL('./client/index.html', import.meta.url)),
        promotion: fileURLToPath(new URL('./client/ontdek/index.html', import.meta.url)),
        borrel: fileURLToPath(new URL('./client/borrel/index.html', import.meta.url)),
        castReceiver: fileURLToPath(new URL('./client/cast-receiver/index.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./client/privacy/index.html', import.meta.url)),
        voorwaarden: fileURLToPath(new URL('./client/voorwaarden/index.html', import.meta.url)),
        contact: fileURLToPath(new URL('./client/contact/index.html', import.meta.url)),
      },
    },
  },
  server: {
    proxy: {
      '/api': { target: backend },
      '/health': { target: backend },
      '/live': { target: backend, ws: true },
      '/robots.txt': { target: backend },
      '/sitemap.xml': { target: backend },
    },
  },
});
