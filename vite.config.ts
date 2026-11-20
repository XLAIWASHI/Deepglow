import { defineConfig } from 'vitest/config';

const base = process.env.GAME_BASE ?? '/';

export default defineConfig({
  base,
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
  build: {
    target: 'ES2022',
    sourcemap: true,
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: false,
  },
});
