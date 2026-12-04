import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { extractToken } from '../auth.js';
import { getManualChapter, loadManualChapters } from '../manual.js';
import type { RunManager } from '../run-manager.js';

export function registerMetaRoutes(app: FastifyInstance, runManager: RunManager) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/v1/health',
    {
      schema: {
        summary: 'Health check',
        tags: ['Meta'],
      },
    },
    async () => ({ ok: true, service: 'sniper-bench' }),
  );

  r.post(
    '/v1/runs',
    {
      schema: {
        summary: 'Neuen Benchmark-Lauf anlegen',
        tags: ['Meta'],
        body: z.object({
          seed: z.number().int().min(1).max(1000000).default(1),
          mode: z.enum(['sim', 'realtime']).default('sim'),
          blitzOnly: z.boolean().default(false),
          chaosEnabled: z.boolean().optional(),
          harness: z.string().default('api'),
          harnessVersion: z.string().default('0.1.0'),
          model: z.string().default('unknown'),
          sandboxed: z.boolean().default(false),
          maxApiCalls: z.number().int().min(1).max(5000).default(500),
          maxWallTimeS: z.number().min(1).max(7200).default(900),
        }),
      },
    },
    async (req, reply) => {
      const created = runManager.createRun(req.body);
      return reply.code(201).send({
        runId: created.runId,
        agentToken: created.agentToken,
        seed: created.meta.seed,
        mode: created.meta.mode,
        blitzOnly: created.meta.blitzOnly,
        maxApiCalls: created.meta.maxApiCalls,
        maxWallTimeS: created.meta.maxWallTimeS,
      });
    },
  );

  r.get(
    '/v1/manual',
    {
      schema: {
        summary: 'Liste aller Handbuchkapitel (oder vollständiges Handbuch)',
        tags: ['Meta'],
      },
    },
    async (req) => {
      runManager.recordMetaCall(extractToken(req), 'GET', '/v1/manual', 200);
      const chapters = loadManualChapters();
      return {
        chapters: chapters.map((c) => ({ slug: c.slug, title: c.title, url: `/v1/manual/${c.slug}` })),
        fullMarkdown: chapters.map((c) => c.markdown).join('\n\n---\n\n'),
      };
    },
  );

  r.get(
    '/v1/manual/:chapter',
    {
      schema: {
        summary: 'Einzelnes Handbuchkapitel als Markdown abrufen',
        tags: ['Meta'],
        params: z.object({ chapter: z.string() }),
      },
    },
    async (req, reply) => {
      const chapter = getManualChapter(req.params.chapter);
      runManager.recordMetaCall(extractToken(req), 'GET', `/v1/manual/${req.params.chapter}`, chapter ? 200 : 404);
      if (!chapter) {
        return reply.code(404).send({ error: 'CHAPTER_NOT_FOUND', message: 'Handbuchkapitel nicht gefunden.' });
      }
      return chapter;
    },
  );

  r.get(
    '/v1/openapi.json',
    {
      schema: {
        summary: 'OpenAPI 3.1 Spezifikation',
        tags: ['Meta'],
      },
    },
    async (req) => {
      runManager.recordMetaCall(extractToken(req), 'GET', '/v1/openapi.json', 200);
      return app.swagger();
    },
  );
}
