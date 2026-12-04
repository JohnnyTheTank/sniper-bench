import fs from 'node:fs';
import path from 'node:path';
import { createServer } from './app.js';

export * from './app.js';
export * from './run-manager.js';
export * from './storage.js';
export * from './manual.js';

// Repo-Wurzel (src/ wie dist/ liegen zwei Ebenen unter packages/server), damit
// `pnpm --filter … dev` (cwd = packages/server) dieselben runs/ nutzt wie der Launcher.
const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

async function main() {
  const port = Number(process.env.PORT ?? 4321);
  const host = process.env.HOST ?? '127.0.0.1';
  const runsDir = process.env.SNIPER_RUNS_DIR ?? path.join(REPO_ROOT, 'runs');
  const spectateToken = process.env.SNIPER_SPECTATE_TOKEN;

  const { app, runManager } = await createServer({
    runsDir,
    spectateToken,
    logger: false,
  });

  await app.listen({ port, host });
  const tokenFile = path.join(REPO_ROOT, '.spectate-token');
  fs.writeFileSync(tokenFile, runManager.spectateToken + '\n', 'utf8');

  console.log(`SNIPER-BENCH Server läuft auf http://${host}:${port}`);
  console.log(`OpenAPI: http://${host}:${port}/v1/openapi.json`);
  console.log(`Spectate-Token: ${runManager.spectateToken}`);
  console.log(`Viewer-URL: http://localhost:${process.env.VIEWER_PORT ?? 5173}/?token=${runManager.spectateToken}`);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
