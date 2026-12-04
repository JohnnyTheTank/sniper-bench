import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type ServerBundle } from '@sniper-bench/server';
import { getRankTitle, type RunMeta } from '@sniper-bench/sim';
import { getAdapter, listAllAdapters } from './adapters/index.js';
import { runNaiveFull } from './bots/naive.js';
import { runOracleFull } from './bots/oracle.js';
import { sleep } from './bots/http-client.js';
import { buildMissionMarkdown, buildMissionPrompt } from './mission.js';

// Repo-Wurzel (src/ wie dist/ liegen zwei Ebenen unter packages/launcher).
const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const HARNESS_GRACE_MS = 90_000;

export function parseSeedsArg(seedsStr: string): number[] {
  const trimmed = seedsStr.trim();
  const rangeMatch = trimmed.match(/^(\d+)-(\d+)$/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    const out: number[] = [];
    for (let s = start; s <= end; s++) out.push(s);
    return out;
  }
  return trimmed
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

async function resolveOrStartServer(opts: {
  serverUrl?: string;
  runsDir?: string;
  spectateToken?: string;
}): Promise<{ baseUrl: string; spectateToken: string; cleanup: () => Promise<void> }> {
  const defaultUrl = opts.serverUrl ?? 'http://127.0.0.1:4321';
  const spectateToken = opts.spectateToken ?? readLocalSpectateToken() ?? 'dev-spectate-token';

  if (opts.serverUrl) {
    const health = await fetch(`${opts.serverUrl}/v1/health`).catch(() => null);
    if (health && health.ok) {
      return { baseUrl: opts.serverUrl, spectateToken, cleanup: async () => {} };
    }
  } else {
    const health = await fetch(`${defaultUrl}/v1/health`).catch(() => null);
    if (health && health.ok) {
      return { baseUrl: defaultUrl, spectateToken, cleanup: async () => {} };
    }
  }

  const runsDir = opts.runsDir ?? process.env.SNIPER_RUNS_DIR ?? path.join(REPO_ROOT, 'runs');
  const bundle: ServerBundle = await createServer({
    runsDir,
    spectateToken,
    logger: false,
  });
  const addr = await bundle.app.listen({ port: 0, host: '127.0.0.1' });
  return {
    baseUrl: addr,
    spectateToken: bundle.runManager.spectateToken,
    cleanup: async () => {
      await bundle.app.close();
    },
  };
}

function readLocalSpectateToken(): string | null {
  if (process.env.SNIPER_SPECTATE_TOKEN) return process.env.SNIPER_SPECTATE_TOKEN;
  const tokenFile = path.join(REPO_ROOT, '.spectate-token');
  if (fs.existsSync(tokenFile)) {
    return fs.readFileSync(tokenFile, 'utf8').trim() || null;
  }
  return null;
}

export async function runDoctor(customConfigPath?: string): Promise<void> {
  const adapters = listAllAdapters(customConfigPath);
  const statuses = await Promise.all(adapters.map((a) => a.checkDoctor()));

  console.log('\nSNIPER-BENCH Harness Doctor:\n');
  for (const st of statuses) {
    const inst = st.installed ? 'JA  ' : 'NEIN';
    const auth =
      st.authenticated === true
        ? 'angemeldet'
        : st.authenticated === false
          ? 'nicht angemeldet'
          : st.authenticated;
    console.log(
      `  ${st.name.padEnd(13)} | Installiert: ${inst} | Version: ${st.version.padEnd(20)} | Auth: ${String(auth).padEnd(16)} | ${st.notes}`,
    );
  }
  console.log('');
}

export interface RunBenchmarkOptions {
  harness: string;
  model: string;
  seeds: number[];
  mode: 'sim' | 'realtime';
  blitzOnly: boolean;
  serverUrl?: string;
  maxApiCalls: number;
  maxWallTimeS: number;
  customConfigPath?: string;
  keepWorkdir?: boolean;
}

export async function runBenchmark(opts: RunBenchmarkOptions): Promise<RunMeta[]> {
  const adapter = getAdapter(opts.harness, opts.customConfigPath);
  const doctor = await adapter.checkDoctor();
  if (!doctor.installed) {
    throw new Error(`Harness "${opts.harness}" ist nicht installiert: ${doctor.notes}`);
  }

  const srv = await resolveOrStartServer({ serverUrl: opts.serverUrl });
  const results: RunMeta[] = [];

  try {
    for (const seed of opts.seeds) {
      console.log(`\n=== Starte Lauf: Harness=${opts.harness}, Modell=${opts.model}, Seed=${seed}, Modus=${opts.mode} ===`);
      const createRes = await fetch(`${srv.baseUrl}/v1/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seed,
          mode: opts.mode,
          blitzOnly: opts.blitzOnly,
          harness: opts.harness,
          harnessVersion: doctor.version,
          model: opts.model,
          sandboxed: adapter.sandboxed,
          maxApiCalls: opts.maxApiCalls,
          maxWallTimeS: opts.maxWallTimeS,
        }),
      });
      if (!createRes.ok) {
        throw new Error(`POST /v1/runs failed: ${createRes.status} ${await createRes.text()}`);
      }
      const { runId, agentToken } = (await createRes.json()) as { runId: string; agentToken: string };

      const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `sniper-bench-s${seed}-`));
      const missionPath = path.join(workDir, 'mission.md');
      const missionParams = {
        baseUrl: srv.baseUrl,
        runId,
        agentToken,
        mode: opts.mode,
        blitzOnly: opts.blitzOnly,
        maxApiCalls: opts.maxApiCalls,
        maxWallTimeS: opts.maxWallTimeS,
      };
      fs.writeFileSync(missionPath, buildMissionMarkdown(missionParams), 'utf8');

      if (opts.harness === 'manual') {
        console.log(`\n[MANUAL] Arbeitsverzeichnis: ${workDir}`);
        console.log(`[MANUAL] Einsatzbefehl: ${missionPath}`);
        console.log(`[MANUAL] Basis-URL: ${srv.baseUrl}/v1/runs/${runId}`);
        console.log(`[MANUAL] Agent-Token: ${agentToken}`);
        console.log(`[MANUAL] Warte auf Abschluss des Laufs am Server (Strg+C zum Abbruch)...`);

        const onSigint = async () => {
          await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/abort`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${srv.spectateToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ reason: 'aborted' }),
          }).catch(() => {});
          process.exit(130);
        };
        process.once('SIGINT', onSigint);

        while (true) {
          await sleep(2000);
          const metaRes = await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/meta`, {
            headers: { Authorization: `Bearer ${srv.spectateToken}` },
          });
          if (metaRes.ok) {
            const m = (await metaRes.json()) as RunMeta;
            if (m.status !== 'running') {
              results.push(m);
              break;
            }
          }
        }
        process.off('SIGINT', onSigint);
      } else {
        const prompt = buildMissionPrompt(missionPath, missionParams);
        const inv = adapter.buildInvocation({
          prompt,
          model: opts.model,
          workDir,
          missionFile: missionPath,
        });

        // Strip spectator token from child environment!
        const childEnv: NodeJS.ProcessEnv = { ...process.env };
        delete childEnv.SNIPER_SPECTATE_TOKEN;

        let stdout = '';
        let stderr = '';

        const child = spawn(inv.command, inv.args, {
          cwd: workDir,
          env: { ...childEnv, ...inv.env },
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        child.stdout.on('data', (chunk) => {
          stdout += String(chunk);
        });
        child.stderr.on('data', (chunk) => {
          stderr += String(chunk);
        });

        const exitPromise = new Promise<number | null>((resolve) => {
          child.on('close', (code) => resolve(code));
          child.on('error', () => resolve(-1));
        });

        const deadlineMs = Date.now() + opts.maxWallTimeS * 1000;
        let runDone = false;

        while (!runDone) {
          const raceRes = await Promise.race([
            exitPromise.then((code) => ({ kind: 'exited' as const, code })),
            sleep(1500).then(() => ({ kind: 'tick' as const })),
          ]);

          if (raceRes.kind === 'exited') {
            runDone = true;
            break;
          }

          if (Date.now() >= deadlineMs) {
            child.kill('SIGTERM');
            await sleep(1000);
            if (!child.killed) child.kill('SIGKILL');
            await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/abort`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${srv.spectateToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ reason: 'limit_reached' }),
            }).catch(() => {});
            runDone = true;
            break;
          }

          const metaRes = await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/meta`, {
            headers: { Authorization: `Bearer ${srv.spectateToken}` },
          }).catch(() => null);
          if (metaRes?.ok) {
            const m = (await metaRes.json()) as RunMeta;
            if (m.status !== 'running') {
              // Kulanzfrist: Die Harness schreibt Usage/Kosten erst nach ihrer Schlussnachricht.
              // Der Lauf ist am Server schon beendet, weitere Calls ändern die Wertung nicht.
              await Promise.race([exitPromise, sleep(HARNESS_GRACE_MS)]);
              if (child.exitCode === null) child.kill('SIGTERM');
              runDone = true;
              break;
            }
          }
        }

        // If child exited while run is still marked running on server, abort cleanly
        const preFinalRes = await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/meta`, {
          headers: { Authorization: `Bearer ${srv.spectateToken}` },
        });
        if (preFinalRes.ok) {
          const preFinal = (await preFinalRes.json()) as RunMeta;
          if (preFinal.status === 'running') {
            await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/abort`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${srv.spectateToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ reason: 'aborted' }),
            }).catch(() => {});
          }
        }

        // Harness-Transkript neben dem Replay ablegen (außerhalb des Agenten-Arbeitsverzeichnisses),
        // damit sich nachträglich prüfen lässt, was der Agent getan und gelesen hat.
        const localRunDir = path.join(process.env.SNIPER_RUNS_DIR ?? path.join(REPO_ROOT, 'runs'), runId);
        if (fs.existsSync(localRunDir)) {
          fs.writeFileSync(path.join(localRunDir, 'harness-stdout.log'), stdout, 'utf8');
          if (stderr) fs.writeFileSync(path.join(localRunDir, 'harness-stderr.log'), stderr, 'utf8');
        }

        const usage = adapter.parseOutput(stdout, stderr);
        if (usage.totalTokens || usage.costUsd) {
          await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/metrics`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${srv.spectateToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(usage),
          }).catch(() => {});
        }

        const finalMetaRes = await fetch(`${srv.baseUrl}/v1/spectate/runs/${runId}/meta`, {
          headers: { Authorization: `Bearer ${srv.spectateToken}` },
        });
        if (finalMetaRes.ok) {
          const finalMeta = (await finalMetaRes.json()) as RunMeta;
          results.push(finalMeta);
        }

        if (!opts.keepWorkdir) {
          fs.rmSync(workDir, { recursive: true, force: true });
        }
      }

      const last = results[results.length - 1];
      if (last) {
        console.log(
          `Seed #${seed} beendet: Status=${last.status}, Punkte=${last.score?.totalScore ?? 0}/1000 (${last.score?.rankTitle ?? 'n/a'}), Calls=${last.apiCallsCount}, Tokens=${last.tokens?.totalTokens ?? 'n/a'}, Kosten=${last.tokens?.costUsd !== undefined ? `$${last.tokens.costUsd.toFixed(4)}` : 'n/a'}`,
        );
        console.log(`Replay: runs/${last.runId}/ (Viewer: /replay/${last.runId})`);
      }
    }

    if (results.length > 0) {
      const scores = results.map((r) => r.score?.totalScore ?? 0);
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
      const std = Math.sqrt(scores.reduce((acc, s) => acc + (s - mean) ** 2, 0) / scores.length);
      console.log(`\n=== Gesamtergebnis (${results.length} Seeds): Ø ${mean.toFixed(1)} ± ${std.toFixed(1)} / 1000 (${getRankTitle(Math.round(mean))}) ===\n`);
    }
  } finally {
    await srv.cleanup();
  }

  return results;
}

export async function runBots(opts: {
  type: 'oracle' | 'naive';
  seeds: number[];
  mode: 'sim' | 'realtime';
  blitzOnly: boolean;
  serverUrl?: string;
}): Promise<void> {
  const srv = await resolveOrStartServer({ serverUrl: opts.serverUrl });
  try {
    const scores: number[] = [];
    for (const seed of opts.seeds) {
      const res =
        opts.type === 'oracle'
          ? await runOracleFull(srv.baseUrl, seed, { mode: opts.mode, blitzOnly: opts.blitzOnly })
          : await runNaiveFull(srv.baseUrl, seed);
      scores.push(res.score.totalScore);
      console.log(
        `Bot=${opts.type} | Seed=#${seed} | Run=${res.runId} | Punkte=${res.score.totalScore}/1000 (${res.score.rankTitle})`,
      );
    }
    const mean = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length);
    console.log(`Ø ${opts.type}: ${mean.toFixed(1)} / 1000`);
  } finally {
    await srv.cleanup();
  }
}
