import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Valódi PostgreSQL klasztert használ; lásd tools/pg-local.mjs.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['tests/db/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
