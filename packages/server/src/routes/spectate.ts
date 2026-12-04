import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { verifySpectatorRequest } from '../auth.js';
import type { RunManager } from '../run-manager.js';

export function registerSpectateRoutes(app: FastifyInstance, runManager: RunManager) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/v1/spectate/runs',
    {
      schema: {
        tags: ['Spectate'],
        querystring: z.object({
          model: z.string().optional(),
          harness: z.string().optional(),
          seed: z.coerce.number().int().optional(),
          mode: z.string().optional(),
        }),
      },
    },
    async (req, reply) => {
      if (!(await verifySpectatorRequest(req, reply, runManager))) return;
      return { runs: runManager.listRuns(req.query) };
    },
  );

  r.get(
    '/v1/spectate/runs/:runId/meta',
    {
      schema: { tags: ['Spectate'], params: z.object({ runId: z.string() }) },
    },
    async (req, reply) => {
      if (!(await verifySpectatorRequest(req, reply, runManager))) return;
      const meta = runManager.getRunMeta(req.params.runId);
      if (!meta) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
      return meta;
    },
  );

  r.get(
    '/v1/spectate/runs/:runId/world',
    {
      schema: { tags: ['Spectate'], params: z.object({ runId: z.string() }) },
    },
    async (req, reply) => {
      if (!(await verifySpectatorRequest(req, reply, runManager))) return;
      const world = runManager.getRunWorld(req.params.runId);
      if (!world) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
      return world;
    },
  );

  r.get(
    '/v1/spectate/runs/:runId/events',
    {
      schema: {
        tags: ['Spectate'],
        params: z.object({ runId: z.string() }),
        querystring: z.object({ format: z.enum(['json', 'jsonl']).default('json') }),
      },
    },
    async (req, reply) => {
      if (!(await verifySpectatorRequest(req, reply, runManager))) return;
      const meta = runManager.getRunMeta(req.params.runId);
      if (!meta) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
      const events = runManager.getRunEvents(req.params.runId);
      if (req.query.format === 'jsonl') {
        reply.header('Content-Type', 'application/x-ndjson; charset=utf-8');
        return events.map((e) => JSON.stringify(e)).join('\n') + (events.length ? '\n' : '');
      }
      return { events };
    },
  );

  r.post(
    '/v1/spectate/runs/:runId/abort',
    {
      schema: {
        tags: ['Spectate'],
        params: z.object({ runId: z.string() }),
        body: z.object({ reason: z.enum(['aborted', 'limit_reached']).default('aborted') }).nullable().optional(),
      },
    },
    async (req, reply) => {
      if (!(await verifySpectatorRequest(req, reply, runManager))) return;
      const meta = runManager.terminateRun(req.params.runId, req.body?.reason ?? 'aborted');
      if (!meta) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
      return meta;
    },
  );

  r.post(
    '/v1/spectate/runs/:runId/metrics',
    {
      schema: {
        tags: ['Spectate'],
        params: z.object({ runId: z.string() }),
        body: z.object({
          inputTokens: z.number().int().optional(),
          outputTokens: z.number().int().optional(),
          totalTokens: z.number().int().optional(),
          costUsd: z.number().optional(),
        }),
      },
    },
    async (req, reply) => {
      if (!(await verifySpectatorRequest(req, reply, runManager))) return;
      const meta = runManager.attachMetrics(req.params.runId, req.body);
      if (!meta) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
      return meta;
    },
  );

  r.get('/v1/leaderboard', { schema: { tags: ['Spectate'] } }, async (req, reply) => {
    if (!(await verifySpectatorRequest(req, reply, runManager))) return;
    return runManager.getLeaderboard();
  });

  app.get('/v1/spectate/runs/:runId/stream', { websocket: true }, async (socket, req) => {
    // Verify spectator auth manually before subscribing
    const query = req.query as Record<string, unknown>;
    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : null;
    const qTok = typeof query?.token === 'string' ? query.token.trim() : null;
    const token = bearer ?? qTok;

    if (!token || runManager.isAgentToken(token) || !runManager.isValidSpectateToken(token)) {
      socket.close(4403, 'Forbidden');
      return;
    }

    const params = req.params as { runId: string };
    const ok = runManager.subscribeWs(params.runId, socket);
    if (!ok) {
      socket.close(4404, 'Run not found');
    }
  });
}
