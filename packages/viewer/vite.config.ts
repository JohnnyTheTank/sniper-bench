import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@sniper-bench/sim': path.resolve(import.meta.dirname, '../sim/src/index.ts'),
    },
  },
  server: {
    port: Number(process.env.VIEWER_PORT ?? 5173),
    proxy: {
      '/v1': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:4321',
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
