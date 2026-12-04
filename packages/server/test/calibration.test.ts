import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeSimEventHash } from '@sniper-bench/sim';
import { createServer } from '../src/app.js';
import { runOracleFull } from '../../launcher/src/bots/oracle.js';
import { runNaiveFull } from '../../launcher/src/bots/naive.js';

describe('Benchmark Calibration Gate (5 Seeds)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  async function boot() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sniper-cal-'));
    const bundle = await createServer({ runsDir: tmpDir, spectateToken: 'cal-spectate' });
    const baseUrl = await bundle.app.listen({ port: 0, host: '127.0.0.1' });
    cleanups.push(async () => {
      await bundle.app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
    return { baseUrl, bundle };
  }

  it('achieves >= 95% (950+) for Oracle and < 20% (< 200) for Naive on ALL 5 seeds', async () => {
    const { baseUrl } = await boot();

    for (const seed of [1, 2, 3, 4, 5]) {
      const oracleRes = await runOracleFull(baseUrl, seed);
      const naiveRes = await runNaiveFull(baseUrl, seed);

      expect(oracleRes.score.totalScore, `Oracle seed ${seed} breakdown: ${JSON.stringify(oracleRes.score.stages)}`).toBeGreaterThanOrEqual(950);
      expect(naiveRes.score.totalScore, `Naive seed ${seed}`).toBeLessThan(200);
    }
  }, 120000);

  it('produces identical sim event hash across two Oracle runs on the same seed', async () => {
    const { baseUrl, bundle } = await boot();
    const r1 = await runOracleFull(baseUrl, 1);
    const r2 = await runOracleFull(baseUrl, 1);
    const ev1 = bundle.runManager.getRunEvents(r1.runId);
    const ev2 = bundle.runManager.getRunEvents(r2.runId);
    expect(computeSimEventHash(ev1)).toBe(computeSimEventHash(ev2));
  }, 60000);
});
