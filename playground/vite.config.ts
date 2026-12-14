import { defineConfig } from 'vite';

export default defineConfig({
  root: 'playground',
  base: '/kolam-engine/',
  build: { outDir: '../site', emptyOutDir: true },
});
