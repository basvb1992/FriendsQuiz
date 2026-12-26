import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const backend = process.env.FRIENDSQUIZ_BACKEND ?? 'http://127.0.0.1:5075';

export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': { target: backend },
      '/health': { target: backend },
      '/live': { target: backend, ws: true },
    },
  },
});
