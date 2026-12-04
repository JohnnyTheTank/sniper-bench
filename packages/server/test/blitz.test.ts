import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from '../src/app.js';
import { runOracleFull } from '../../launcher/src/bots/oracle.js';
import { sleep } from '../../launcher/src/bots/http-client.js';

describe('Blitz Mode (Realtime)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!;
    }
  });

  it('advances simTimeS via wall-clock ticker and records Blitz runs separately on leaderboard', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sniper-blitz-'));
    const bundle = await createServer({ runsDir: tmpDir, spectateToken: 'blitz-spectate' });
    const baseUrl = await bundle.app.listen({ port: 0, host: '127.0.0.1' });
    cleanups.push(async () => {
      await bundle.app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    // 1. Verify wall-clock ticker advances simTimeS automatically
    const cRes = await fetch(`${baseUrl}/v1/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seed: 1, mode: 'realtime', blitzOnly: true }),
    });
    const { runId: tickRunId, agentToken } = (await cRes.json()) as { runId: string; agentToken: string };
    const t0 = ((await (await fetch(`${baseUrl}/v1/runs/${tickRunId}/clock`, { headers: { Authorization: `Bearer ${agentToken}` } })).json()) as { simTimeS: number }).simTimeS;
    await sleep(350);
    const t1 = ((await (await fetch(`${baseUrl}/v1/runs/${tickRunId}/clock`, { headers: { Authorization: `Bearer ${agentToken}` } })).json()) as { simTimeS: number }).simTimeS;
    expect(t1).toBeGreaterThan(t0 + 0.15);

    // 2. Run Blitz Oracle (Stage 4 + 7)
    const blitzRes = await runOracleFull(baseUrl, 1, {
      mode: 'realtime',
      blitzOnly: true,
      model: 'oracle-blitz',
      harness: 'oracle',
    });
    expect(blitzRes.score.stages.find((s) => s.stageId === 4)!.score).toBeGreaterThanOrEqual(120);
    expect(blitzRes.score.stages.find((s) => s.stageId === 7)!.score).toBeGreaterThanOrEqual(75);

    // 3. Check leaderboard Blitz column vs main ranking
    const lbRes = await fetch(`${baseUrl}/v1/leaderboard`, {
      headers: { Authorization: 'Bearer blitz-spectate' },
    });
    const lb = (await lbRes.json()) as {
      entries: Array<{ model: string; runsCount: number; blitzMeanScore: number | null; blitzRunsCount: number }>;
    };
    const blitzEntry = lb.entries.find((e) => e.model === 'oracle-blitz')!;
    expect(blitzEntry.runsCount).toBe(0);
    expect(blitzEntry.blitzRunsCount).toBe(1);
    expect(blitzEntry.blitzMeanScore).toBeGreaterThanOrEqual(200);
  }, 60000);
});
