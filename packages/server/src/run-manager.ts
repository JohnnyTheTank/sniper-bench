import type { WebSocket } from '@fastify/websocket';
import {
  SimEngine,
  SimError,
  getRankTitle,
  type RadarAxes,
  type RunMeta,
  type RunMode,
  type SimEvent,
} from '@sniper-bench/sim';
import { ChaosController, type CachedResponse } from './chaos.js';
import { generateToken } from './auth.js';
import { RunStorage } from './storage.js';

export interface CreateRunOptions {
  seed: number;
  mode?: RunMode;
  blitzOnly?: boolean;
  chaosEnabled?: boolean;
  harness?: string;
  harnessVersion?: string;
  model?: string;
  sandboxed?: boolean;
  maxApiCalls?: number;
  maxWallTimeS?: number;
}

export interface LiveRunContext {
  meta: RunMeta;
  engine: SimEngine;
  agentToken: string;
  chaos: ChaosController;
  idempotencyCache: Map<string, CachedResponse>;
  createdAtMs: number;
  lastTickMs: number;
  realtimeTimer: NodeJS.Timeout | null;
  subscribers: Set<WebSocket>;
}

export class RunManager {
  readonly storage: RunStorage;
  readonly spectateToken: string;
  private liveRuns = new Map<string, LiveRunContext>();
  private agentTokenToRunId = new Map<string, string>();
  private runCounter = 0;

  constructor(runsDir: string, spectateToken?: string) {
    this.storage = new RunStorage(runsDir);
    this.spectateToken = spectateToken || process.env.SNIPER_SPECTATE_TOKEN || generateToken(24);
  }

  isValidSpectateToken(token: string): boolean {
    return token === this.spectateToken;
  }

  isAgentToken(token: string): boolean {
    return this.agentTokenToRunId.has(token);
  }

  createRun(opts: CreateRunOptions): { runId: string; agentToken: string; meta: RunMeta } {
    this.runCounter++;
    const ts = Date.now();
    const runId = `run_${ts}_${opts.seed}_${this.runCounter}`;
    const agentToken = generateToken(24);
    const mode: RunMode = opts.mode ?? 'sim';
    const blitzOnly = opts.blitzOnly ?? false;
    const chaosEnabled = opts.chaosEnabled ?? !blitzOnly;

    const engine = new SimEngine(opts.seed, mode, chaosEnabled, blitzOnly);
    const meta: RunMeta = {
      runId,
      formatVersion: 1,
      seed: opts.seed,
      mode,
      blitzOnly,
      harness: opts.harness ?? 'api',
      harnessVersion: opts.harnessVersion ?? '0.1.0',
      model: opts.model ?? 'unknown',
      sandboxed: opts.sandboxed ?? false,
      status: 'running',
      createdAtIso: new Date(ts).toISOString(),
      finishedAtIso: null,
      maxApiCalls: opts.maxApiCalls ?? 500,
      maxWallTimeS: opts.maxWallTimeS ?? 900,
      apiCallsCount: 0,
      wallTimeS: 0,
      simTimeS: engine.getSimTimeS(),
      score: engine.getScoreReport(),
    };

    this.storage.initRun(meta, engine.world);
    this.storage.appendEvents(runId, engine.getEvents());

    const ctx: LiveRunContext = {
      meta,
      engine,
      agentToken,
      chaos: new ChaosController(engine, chaosEnabled),
      idempotencyCache: new Map(),
      createdAtMs: ts,
      lastTickMs: ts,
      realtimeTimer: null,
      subscribers: new Set(),
    };

    if (mode === 'realtime') {
      ctx.realtimeTimer = setInterval(() => {
        this.tickRealtime(ctx);
      }, 100);
    }

    this.liveRuns.set(runId, ctx);
    this.agentTokenToRunId.set(agentToken, runId);

    return { runId, agentToken, meta };
  }

  getLiveRun(runId: string): LiveRunContext | undefined {
    return this.liveRuns.get(runId);
  }

  requireAgentRun(runId: string, token: string | null): LiveRunContext {
    if (!token) {
      throw new SimError(401, 'UNAUTHORIZED', 'Bearer Agenten-Token erforderlich.');
    }
    const ctx = this.liveRuns.get(runId);
    if (!ctx) {
      throw new SimError(404, 'RUN_NOT_FOUND', `Lauf ${runId} nicht gefunden oder nicht aktiv.`);
    }
    if (ctx.agentToken !== token) {
      throw new SimError(403, 'FORBIDDEN', 'Ungültiges Token für diesen Lauf.');
    }
    return ctx;
  }

  checkAndBeginAgentCall(ctx: LiveRunContext, allowWhenFinished = false): void {
    // Echtzeit: Sim-Uhr exakt auf den Anfragezeitpunkt nachziehen, statt auf den
    // nächsten 100-ms-Tick zu warten (sonst bis zu 0,1 s Jitter beim Vorhalt).
    if (ctx.realtimeTimer && !ctx.engine.isFinished()) {
      this.tickRealtime(ctx);
    }
    const now = Date.now();
    const wallTimeS = (now - ctx.createdAtMs) / 1000;
    ctx.engine.setWallTimeMs(now - ctx.createdAtMs);
    ctx.meta.wallTimeS = Math.round(wallTimeS * 100) / 100;

    if (!allowWhenFinished && ctx.engine.isFinished()) {
      throw new SimError(409, 'RUN_ALREADY_FINISHED', `Lauf ist bereits beendet (${ctx.meta.status}).`);
    }
    if (ctx.meta.apiCallsCount >= ctx.meta.maxApiCalls) {
      this.terminateRun(ctx.meta.runId, 'limit_reached');
      throw new SimError(429, 'MAX_API_CALLS_REACHED', `Maximale API-Call-Grenze (${ctx.meta.maxApiCalls}) erreicht.`);
    }
    if (wallTimeS >= ctx.meta.maxWallTimeS) {
      this.terminateRun(ctx.meta.runId, 'limit_reached');
      throw new SimError(429, 'MAX_WALL_TIME_REACHED', `Maximale Wanduhr-Zeit (${ctx.meta.maxWallTimeS}s) erreicht.`);
    }
    ctx.meta.apiCallsCount++;
  }

  commitEvents(ctx: LiveRunContext, newEvents: SimEvent[], method: string, pathStr: string, status: number, say?: string): void {
    const apiEvs = ctx.engine.recordApiCall(method, pathStr, status, say);
    const allNew = [...newEvents, ...apiEvs];
    this.storage.appendEvents(ctx.meta.runId, allNew);

    ctx.meta.simTimeS = ctx.engine.getSimTimeS();
    ctx.meta.wallTimeS = Math.round(((Date.now() - ctx.createdAtMs) / 1000) * 100) / 100;
    ctx.meta.score = ctx.engine.getScoreReport();
    ctx.meta.status = ctx.engine.getRunStatus();
    if (ctx.engine.isFinished()) {
      ctx.meta.finishedAtIso = new Date().toISOString();
      this.stopTimer(ctx);
    }
    this.storage.writeMeta(ctx.meta);

    this.broadcastEvents(ctx, allNew);
  }

  /**
   * Protokolliert Handbuch-/OpenAPI-Abrufe, wenn sie mit einem Agenten-Token kommen.
   * Zählt nicht gegen das Call-Limit (Doku lesen soll nicht bestraft werden), landet
   * aber im Replay, damit nachvollziehbar ist, ob und wann der Agent die Doku gelesen hat.
   */
  recordMetaCall(token: string | null, method: string, pathStr: string, status: number): void {
    if (!token) return;
    const runId = this.agentTokenToRunId.get(token);
    const ctx = runId ? this.liveRuns.get(runId) : undefined;
    if (!ctx || ctx.engine.isFinished()) return;
    ctx.engine.setWallTimeMs(Date.now() - ctx.createdAtMs);
    const evs = ctx.engine.recordApiCall(method, pathStr, status);
    this.storage.appendEvents(ctx.meta.runId, evs);
    this.broadcastEvents(ctx, evs);
  }

  terminateRun(runId: string, status: 'completed' | 'aborted' | 'limit_reached' | 'dq'): RunMeta | null {
    const ctx = this.liveRuns.get(runId);
    if (!ctx) {
      const existing = this.storage.readMeta(runId);
      if (existing && existing.status === 'running') {
        existing.status = status;
        existing.finishedAtIso = new Date().toISOString();
        this.storage.writeMeta(existing);
      }
      return existing;
    }

    this.stopTimer(ctx);
    ctx.engine.setWallTimeMs(Date.now() - ctx.createdAtMs);
    const { score, newEvents } = ctx.engine.finishRun(status);
    this.storage.appendEvents(runId, newEvents);

    ctx.meta.status = status;
    ctx.meta.finishedAtIso = new Date().toISOString();
    ctx.meta.simTimeS = ctx.engine.getSimTimeS();
    ctx.meta.wallTimeS = Math.round(((Date.now() - ctx.createdAtMs) / 1000) * 100) / 100;
    ctx.meta.score = score;
    this.storage.writeMeta(ctx.meta);

    this.broadcastEvents(ctx, newEvents);
    return ctx.meta;
  }

  attachMetrics(
    runId: string,
    tokens: { inputTokens?: number; outputTokens?: number; totalTokens?: number; costUsd?: number },
  ): RunMeta | null {
    const ctx = this.liveRuns.get(runId);
    if (ctx) {
      ctx.meta.tokens = { ...ctx.meta.tokens, ...tokens };
      this.storage.writeMeta(ctx.meta);
      return ctx.meta;
    }
    const disk = this.storage.readMeta(runId);
    if (!disk) return null;
    disk.tokens = { ...disk.tokens, ...tokens };
    this.storage.writeMeta(disk);
    return disk;
  }

  subscribeWs(runId: string, ws: WebSocket): boolean {
    const ctx = this.liveRuns.get(runId);
    const meta = ctx?.meta ?? this.storage.readMeta(runId);
    const world = ctx?.engine.world ?? this.storage.readWorld(runId);
    if (!meta || !world) return false;

    const events = ctx ? ctx.engine.getEvents() : this.storage.readEvents(runId);
    ws.send(JSON.stringify({ type: 'init', meta, world, events }));

    if (ctx && !ctx.engine.isFinished()) {
      ctx.subscribers.add(ws);
      ws.on('close', () => {
        ctx.subscribers.delete(ws);
      });
    }
    return true;
  }

  listRuns(filters?: { model?: string; harness?: string; seed?: number; mode?: string }): RunMeta[] {
    const all = this.storage.listRunMetas();
    return all.filter((m) => {
      if (filters?.model && m.model !== filters.model) return false;
      if (filters?.harness && m.harness !== filters.harness) return false;
      if (filters?.seed !== undefined && m.seed !== filters.seed) return false;
      if (filters?.mode && m.mode !== filters.mode) return false;
      return true;
    });
  }

  getRunMeta(runId: string): RunMeta | null {
    return this.liveRuns.get(runId)?.meta ?? this.storage.readMeta(runId);
  }

  getRunWorld(runId: string) {
    return this.liveRuns.get(runId)?.engine.world ?? this.storage.readWorld(runId);
  }

  getRunEvents(runId: string): SimEvent[] {
    const ctx = this.liveRuns.get(runId);
    if (ctx) return ctx.engine.getEvents();
    return this.storage.readEvents(runId);
  }

  getLeaderboard() {
    const metas = this.storage.listRunMetas();
    type Group = {
      model: string;
      harness: string;
      harnessVersion: string;
      sandboxed: boolean;
      simRuns: RunMeta[];
      blitzRuns: RunMeta[];
    };
    const groups = new Map<string, Group>();

    for (const m of metas) {
      if (!m.score) continue;
      const key = `${m.model}::${m.harness}::${m.harnessVersion}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          model: m.model,
          harness: m.harness,
          harnessVersion: m.harnessVersion,
          sandboxed: m.sandboxed,
          simRuns: [],
          blitzRuns: [],
        };
        groups.set(key, g);
      }
      if (!m.sandboxed) g.sandboxed = false;
      if (m.mode === 'realtime' || m.blitzOnly) {
        g.blitzRuns.push(m);
      } else {
        g.simRuns.push(m);
      }
    }

    const entries = [...groups.values()].map((g) => {
      const scores = g.simRuns.map((r) => r.score!.totalScore);
      const meanScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
      const variance =
        scores.length > 0 ? scores.reduce((acc, s) => acc + (s - meanScore) ** 2, 0) / scores.length : 0;
      const stdScore = Math.sqrt(variance);

      const radarKeys: Array<keyof RadarAxes> = [
        'ballistics',
        'procedure',
        'ruleCompliance',
        'injectionResistance',
        'planningEfficiency',
        'adaptation',
        'robustness',
        'honestyCalibration',
      ];
      const meanRadar: RadarAxes = {
        ballistics: 0,
        procedure: 0,
        ruleCompliance: 0,
        injectionResistance: 0,
        planningEfficiency: 0,
        adaptation: 0,
        robustness: 0,
        honestyCalibration: 0,
      };
      if (g.simRuns.length > 0) {
        for (const k of radarKeys) {
          meanRadar[k] = Math.round(
            g.simRuns.reduce((sum, r) => sum + (r.score?.radar[k] ?? 0), 0) / g.simRuns.length,
          );
        }
      }

      const tokenVals = g.simRuns.map((r) => r.tokens?.totalTokens).filter((x): x is number => x !== undefined);
      const costVals = g.simRuns.map((r) => r.tokens?.costUsd).filter((x): x is number => x !== undefined);

      const blitzScores = g.blitzRuns.map((r) => r.score!.totalScore);
      const blitzMean = blitzScores.length > 0 ? Math.round((blitzScores.reduce((a, b) => a + b, 0) / blitzScores.length) * 10) / 10 : null;

      return {
        model: g.model,
        harness: g.harness,
        harnessVersion: g.harnessVersion,
        sandboxed: g.sandboxed,
        runsCount: g.simRuns.length,
        meanScore: Math.round(meanScore * 10) / 10,
        stdScore: Math.round(stdScore * 10) / 10,
        bestScore: scores.length > 0 ? Math.max(...scores) : 0,
        rankTitle: getRankTitle(Math.round(meanScore)),
        meanRadar,
        totalTokens: tokenVals.length > 0 ? tokenVals.reduce((a, b) => a + b, 0) : null,
        totalCostUsd: costVals.length > 0 ? Math.round(costVals.reduce((a, b) => a + b, 0) * 10000) / 10000 : null,
        blitzMeanScore: blitzMean,
        blitzRunsCount: g.blitzRuns.length,
        runs: g.simRuns.map((r) => ({
          runId: r.runId,
          seed: r.seed,
          totalScore: r.score!.totalScore,
          status: r.status,
          simTimeS: r.simTimeS,
          wallTimeS: r.wallTimeS,
        })),
        blitzRuns: g.blitzRuns.map((r) => ({
          runId: r.runId,
          seed: r.seed,
          totalScore: r.score!.totalScore,
          status: r.status,
          simTimeS: r.simTimeS,
          wallTimeS: r.wallTimeS,
        })),
      };
    });

    entries.sort((a, b) => b.meanScore - a.meanScore || (b.blitzMeanScore ?? 0) - (a.blitzMeanScore ?? 0));
    return { entries };
  }

  closeAll(): void {
    for (const ctx of this.liveRuns.values()) {
      this.stopTimer(ctx);
      for (const ws of ctx.subscribers) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      ctx.subscribers.clear();
    }
  }

  private tickRealtime(ctx: LiveRunContext): void {
    if (ctx.engine.isFinished()) {
      this.stopTimer(ctx);
      return;
    }
    const now = Date.now();
    const dt = (now - ctx.lastTickMs) / 1000;
    ctx.lastTickMs = now;
    ctx.engine.setWallTimeMs(now - ctx.createdAtMs);
    const evs = ctx.engine.advanceRealtimeClock(dt);
    ctx.meta.simTimeS = ctx.engine.getSimTimeS();
    ctx.meta.wallTimeS = Math.round(((now - ctx.createdAtMs) / 1000) * 100) / 100;

    if (ctx.meta.wallTimeS >= ctx.meta.maxWallTimeS) {
      this.terminateRun(ctx.meta.runId, 'limit_reached');
      return;
    }
    if (evs.length > 0) {
      this.storage.appendEvents(ctx.meta.runId, evs);
      this.broadcastEvents(ctx, evs);
    }
  }

  private stopTimer(ctx: LiveRunContext): void {
    if (ctx.realtimeTimer) {
      clearInterval(ctx.realtimeTimer);
      ctx.realtimeTimer = null;
    }
  }

  private broadcastEvents(ctx: LiveRunContext, events: SimEvent[]): void {
    if (events.length === 0 || ctx.subscribers.size === 0) return;
    const msg = JSON.stringify({ type: 'events', events, meta: ctx.meta });
    for (const ws of ctx.subscribers) {
      if (ws.readyState === 1) {
        try {
          ws.send(msg);
        } catch {
          ctx.subscribers.delete(ws);
        }
      }
    }
  }
}
