import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // New value per build: data JSON URLs carry it, so they can be cached long-term.
  define: { __DATA_VERSION__: JSON.stringify(Date.now().toString(36)) },
  server: { port: 5178 },
  build: { chunkSizeWarningLimit: 2500 },
});
