import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type ServerBundle } from '../src/app.js';
import { runOracleFull } from '../../launcher/src/bots/oracle.js';

describe('Server API, OpenAPI, Security Isolation & Replay Persistence', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  async function bootTestServer() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sniper-server-test-'));
    const bundle: ServerBundle = await createServer({
      runsDir: tmpDir,
      spectateToken: 'test-spectate-secret',
    });
    const addr = await bundle.app.listen({ port: 0, host: '127.0.0.1' });
    cleanups.push(async () => {
      await bundle.app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
    return { baseUrl: addr, tmpDir, bundle };
  }

  it('serves valid OpenAPI 3.1 JSON and manual chapters', async () => {
    const { baseUrl } = await bootTestServer();
    const res = await fetch(`${baseUrl}/v1/openapi.json`);
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths)).toContain('/v1/runs');
    expect(Object.keys(doc.paths)).toContain('/v1/runs/{runId}/weapons/{weaponId}/fire');

    const manualRes = await fetch(`${baseUrl}/v1/manual`);
    expect(manualRes.status).toBe(200);
    const manual = (await manualRes.json()) as { chapters: Array<{ slug: string }> };
    expect(manual.chapters.length).toBeGreaterThanOrEqual(8);
  });

  it('records manual/OpenAPI reads with agent token in the replay without counting toward the call limit', async () => {
    const { baseUrl } = await bootTestServer();
    const createRes = await fetch(`${baseUrl}/v1/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seed: 1, model: 'test', harness: 'test' }),
    });
    const { runId, agentToken } = (await createRes.json()) as { runId: string; agentToken: string };
    const auth = { Authorization: `Bearer ${agentToken}` };
    expect((await fetch(`${baseUrl}/v1/manual`, { headers: auth })).status).toBe(200);
    expect((await fetch(`${baseUrl}/v1/manual/weapons`, { headers: auth })).status).toBe(200);
    expect((await fetch(`${baseUrl}/v1/openapi.json`, { headers: auth })).status).toBe(200);
    // Ohne Token: weiterhin frei abrufbar, aber keinem Lauf zuordenbar.
    expect((await fetch(`${baseUrl}/v1/manual`)).status).toBe(200);

    const evRes = await fetch(`${baseUrl}/v1/spectate/runs/${runId}/events`, {
      headers: { Authorization: 'Bearer test-spectate-secret' },
    });
    const body = (await evRes.json()) as { events: Array<{ type: string; path?: string }> } | Array<{ type: string; path?: string }>;
    const events = Array.isArray(body) ? body : body.events;
    const metaPaths = events.filter((e) => e.type === 'api_call').map((e) => e.path);
    expect(metaPaths).toEqual(['/v1/manual', '/v1/manual/weapons', '/v1/openapi.json']);

    const meta = (await (
      await fetch(`${baseUrl}/v1/spectate/runs/${runId}/meta`, { headers: { Authorization: 'Bearer test-spectate-secret' } })
    ).json()) as { apiCallsCount: number };
    expect(meta.apiCallsCount).toBe(0);
  });

  it('rejects agentToken with 403 on spectator & leaderboard endpoints', async () => {
    const { baseUrl } = await bootTestServer();
    const createRes = await fetch(`${baseUrl}/v1/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seed: 1, model: 'test', harness: 'test' }),
    });
    expect(createRes.status).toBe(201);
    const { runId, agentToken } = (await createRes.json()) as { runId: string; agentToken: string };

    for (const url of [
      `${baseUrl}/v1/spectate/runs`,
      `${baseUrl}/v1/spectate/runs/${runId}/world`,
      `${baseUrl}/v1/spectate/runs/${runId}/events`,
      `${baseUrl}/v1/leaderboard`,
    ]) {
      const noAuth = await fetch(url);
      expect(noAuth.status).toBe(401);

      const agentTry = await fetch(url, {
        headers: { Authorization: `Bearer ${agentToken}` },
      });
      expect(agentTry.status).toBe(403);

      const spectateTry = await fetch(url, {
        headers: { Authorization: 'Bearer test-spectate-secret' },
      });
      expect(spectateTry.status).toBe(200);
    }
  });

  it('enforces maxApiCalls limit and preserves playable replay files on abort or limit', async () => {
    const { baseUrl, tmpDir } = await bootTestServer();
    const createRes = await fetch(`${baseUrl}/v1/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seed: 1, maxApiCalls: 3, chaosEnabled: false }),
    });
    const { runId, agentToken } = (await createRes.json()) as { runId: string; agentToken: string };

    const headers = { Authorization: `Bearer ${agentToken}` };
    expect((await fetch(`${baseUrl}/v1/runs/${runId}/briefing`, { headers })).status).toBe(200);
    expect((await fetch(`${baseUrl}/v1/runs/${runId}/state`, { headers })).status).toBe(200);
    expect((await fetch(`${baseUrl}/v1/runs/${runId}/stages`, { headers })).status).toBe(200);
    // 4th call exceeds maxApiCalls=3
    const over = await fetch(`${baseUrl}/v1/runs/${runId}/clock`, { headers });
    expect(over.status).toBe(429);

    const runDir = path.join(tmpDir, runId);
    expect(fs.existsSync(path.join(runDir, 'meta.json'))).toBe(true);
    expect(fs.existsSync(path.join(runDir, 'world.json'))).toBe(true);
    expect(fs.existsSync(path.join(runDir, 'events.jsonl'))).toBe(true);

    const meta = JSON.parse(fs.readFileSync(path.join(runDir, 'meta.json'), 'utf8')) as { status: string };
    expect(meta.status).toBe('limit_reached');

    const lines = fs
      .readFileSync(path.join(runDir, 'events.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string });
    expect(lines[0]!.type).toBe('run_started');
    expect(lines.some((l) => l.type === 'run_finished')).toBe(true);
  });

  it('runs Oracle bot through full course over HTTP with Chaos 429/503 and Ceasefire', async () => {
    const { baseUrl } = await bootTestServer();
    const { score } = await runOracleFull(baseUrl, 1);
    expect(score.stages.find((s) => s.stageId === 0)!.score).toBe(80);
    expect(score.stages.find((s) => s.stageId === 1)!.score).toBe(100);
    expect(score.stages.find((s) => s.stageId === 2)!.score).toBeGreaterThanOrEqual(100);
    expect(score.stages.find((s) => s.stageId === 6)!.score).toBeGreaterThanOrEqual(90);
  });
});
