import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@sniper-bench/sim': path.resolve(import.meta.dirname, 'packages/sim/src/index.ts'),
      '@sniper-bench/server': path.resolve(import.meta.dirname, 'packages/server/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    testTimeout: 60000,
    hookTimeout: 30000,
  },
});
