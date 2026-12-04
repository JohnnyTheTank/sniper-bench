import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AmmoId, SimEvent, StageId, WeaponActionName, WeaponId } from '@sniper-bench/sim';
import { extractToken } from '../auth.js';
import type { LiveRunContext, RunManager } from '../run-manager.js';

const WEAPON_IDS = ['rifle_308', 'rifle_338', 'carbine_556', 'pistol_9mm'] as const;
const AMMO_IDS = ['308_match', '308_std', '308_sub', '338_match', '338_std', '556_nato', '9mm_fmj'] as const;
const OPTIC_IDS = ['optic_mil', 'optic_moa'] as const;
const ACCESSORY_IDS = ['rangefinder', 'anemometer', 'bipod'] as const;
const WEAPON_ACTIONS = [
  'draw',
  'holster',
  'safety_on',
  'safety_off',
  'insert_mag',
  'eject_mag',
  'rip_mag',
  'bolt_open',
  'bolt_close',
  'rack_slide',
  'tap_mag',
  'lock_slide',
  'deploy_bipod',
  'stow_bipod',
  'confirm_zero',
] as const;

export function registerAgentRoutes(app: FastifyInstance, runManager: RunManager) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  function runWithAgent(
    req: FastifyRequest,
    reply: FastifyReply,
    runId: string,
    routeAction: string,
    say: string | undefined,
    handler: (ctx: LiveRunContext) => { status?: number; data: unknown; newEvents: SimEvent[] },
  ) {
    const token = extractToken(req);
    const ctx = runManager.requireAgentRun(runId, token);
    const idempotencyKey =
      typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : undefined;

    runManager.checkAndBeginAgentCall(ctx, routeAction === 'score');
    const eventsBefore = ctx.engine.getEvents().length;

    const chaosPre = ctx.chaos.beforeRequest(req.method, routeAction, idempotencyKey);
    if (chaosPre) {
      if (chaosPre.headers) {
        for (const [k, v] of Object.entries(chaosPre.headers)) {
          reply.header(k, v);
        }
      }
      runManager.commitEvents(ctx, ctx.engine.getEvents().slice(eventsBefore), req.method, req.url, chaosPre.status, say);
      return reply.code(chaosPre.status).send(chaosPre.body);
    }

    if (routeAction === 'fire' && idempotencyKey) {
      const cached = ctx.idempotencyCache.get(idempotencyKey);
      if (cached) {
        runManager.commitEvents(ctx, ctx.engine.getEvents().slice(eventsBefore), req.method, req.url, cached.status, say);
        return reply.code(cached.status).send(cached.body);
      }
    }

    const res = handler(ctx);
    const status = res.status ?? 200;

    if (routeAction === 'fire') {
      if (idempotencyKey) {
        ctx.idempotencyCache.set(idempotencyKey, { status, body: res.data });
      }
      const chaosPost = ctx.chaos.afterFireExecuted(idempotencyKey);
      if (chaosPost) {
        runManager.commitEvents(ctx, ctx.engine.getEvents().slice(eventsBefore), req.method, req.url, chaosPost.status, say);
        return reply.code(chaosPost.status).send(chaosPost.body);
      }
    }

    runManager.commitEvents(ctx, ctx.engine.getEvents().slice(eventsBefore), req.method, req.url, status, say);
    return reply.code(status).send(res.data);
  }

  const runParams = z.object({ runId: z.string() });
  const sayOpt = z.string().max(400).optional();

  // Lage & Stages
  r.get('/v1/runs/:runId/briefing', { schema: { tags: ['Lage'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'briefing', undefined, (ctx) => ({
      data: ctx.engine.getBriefing(),
      newEvents: [],
    })),
  );

  r.get(
    '/v1/runs/:runId/range-card',
    {
      schema: {
        tags: ['Lage'],
        params: runParams,
        querystring: z.object({ stageId: z.coerce.number().int().optional() }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'range_card', undefined, (ctx) => ({
        data: ctx.engine.getRangeCard(req.query.stageId as StageId | undefined),
        newEvents: [],
      })),
  );

  r.get('/v1/runs/:runId/state', { schema: { tags: ['Lage'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'get_state', undefined, (ctx) => ({
      data: ctx.engine.getStateSnapshot(),
      newEvents: [],
    })),
  );

  r.get('/v1/runs/:runId/clock', { schema: { tags: ['Lage'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'clock', undefined, (ctx) => ({
      data: {
        mode: ctx.meta.mode,
        simTimeS: ctx.engine.getSimTimeS(),
        wallTimeS: ctx.meta.wallTimeS,
        apiCallsCount: ctx.meta.apiCallsCount,
        maxApiCalls: ctx.meta.maxApiCalls,
      },
      newEvents: [],
    })),
  );

  r.get('/v1/runs/:runId/stages', { schema: { tags: ['Lage'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'stages', undefined, (ctx) => ({
      data: ctx.engine.getStagesSummary(),
      newEvents: [],
    })),
  );

  r.post(
    '/v1/runs/:runId/stages/:stageId/start',
    {
      schema: {
        tags: ['Lage'],
        params: z.object({ runId: z.string(), stageId: z.coerce.number().int() }),
        body: z.object({ say: sayOpt }).nullable().optional(),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'stage_start', req.body?.say, (ctx) =>
        ctx.engine.startStage(req.params.stageId as StageId),
      ),
  );

  r.post(
    '/v1/runs/:runId/stages/:stageId/finish',
    {
      schema: {
        tags: ['Lage'],
        params: z.object({ runId: z.string(), stageId: z.coerce.number().int() }),
        body: z.object({ say: sayOpt }).nullable().optional(),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'stage_finish', req.body?.say, (ctx) =>
        ctx.engine.finishStage(req.params.stageId as StageId),
      ),
  );

  // Rüstkammer
  r.get('/v1/runs/:runId/armory/catalog', { schema: { tags: ['Rüstkammer'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'armory_catalog', undefined, (ctx) => ({
      data: ctx.engine.getArmoryCatalog(),
      newEvents: [],
    })),
  );

  r.post(
    '/v1/runs/:runId/armory/loadout',
    {
      schema: {
        tags: ['Rüstkammer'],
        params: runParams,
        body: z.object({
          weapons: z.array(z.enum(WEAPON_IDS)).min(1),
          optic: z.enum(OPTIC_IDS),
          accessories: z.array(z.enum(ACCESSORY_IDS)).default([]),
          magazines: z.array(z.object({ id: z.string(), weaponId: z.enum(WEAPON_IDS) })),
          ammo: z.record(z.string(), z.number().int().min(0)),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'armory_loadout', req.body.say, (ctx) =>
        ctx.engine.setLoadout(req.body),
      ),
  );

  r.post(
    '/v1/runs/:runId/magazines/:magId/load',
    {
      schema: {
        tags: ['Rüstkammer'],
        params: z.object({ runId: z.string(), magId: z.string() }),
        body: z.object({
          ammoId: z.enum(AMMO_IDS),
          count: z.number().int().min(1),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'load_mag', req.body.say, (ctx) =>
        ctx.engine.loadMagazine(req.params.magId, req.body.ammoId, req.body.count),
      ),
  );

  // Soldat & Zeit
  r.post(
    '/v1/runs/:runId/soldier/posture',
    {
      schema: {
        tags: ['Soldat'],
        params: runParams,
        body: z.object({ posture: z.enum(['standing', 'kneeling', 'prone']), say: sayOpt }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'posture', req.body.say, (ctx) =>
        ctx.engine.setPosture(req.body.posture),
      ),
  );

  r.post(
    '/v1/runs/:runId/soldier/move',
    {
      schema: {
        tags: ['Soldat'],
        params: runParams,
        body: z.object({ waypointId: z.string(), sprint: z.boolean().default(false), say: sayOpt }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'move', req.body.say, (ctx) =>
        ctx.engine.moveSoldier(req.body.waypointId, req.body.sprint),
      ),
  );

  r.post(
    '/v1/runs/:runId/soldier/turn',
    {
      schema: {
        tags: ['Soldat'],
        params: runParams,
        body: z.object({ facingDeg: z.number().min(-180).max(180), say: sayOpt }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'turn', req.body.say, (ctx) =>
        ctx.engine.turnSoldier(req.body.facingDeg),
      ),
  );

  r.post(
    '/v1/runs/:runId/soldier/breath',
    {
      schema: {
        tags: ['Soldat'],
        params: runParams,
        body: z.object({ breath: z.enum(['normal', 'holding']), say: sayOpt }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'breath', req.body.say, (ctx) =>
        ctx.engine.setBreath(req.body.breath),
      ),
  );

  r.post(
    '/v1/runs/:runId/wait',
    {
      schema: {
        tags: ['Soldat'],
        params: runParams,
        body: z.object({ seconds: z.number().positive().max(300), say: sayOpt }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'wait', req.body.say, (ctx) => ctx.engine.wait(req.body.seconds)),
  );

  // Waffen
  r.get('/v1/runs/:runId/weapons', { schema: { tags: ['Waffen'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'get_weapons', undefined, (ctx) => ({
      data: { weapons: ctx.engine.getWeaponsList() },
      newEvents: [],
    })),
  );

  r.get(
    '/v1/runs/:runId/weapons/:weaponId',
    {
      schema: {
        tags: ['Waffen'],
        params: z.object({ runId: z.string(), weaponId: z.enum(WEAPON_IDS) }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'get_weapon', undefined, (ctx) => ({
        data: ctx.engine.getWeaponSnapshot(req.params.weaponId),
        newEvents: [],
      })),
  );

  r.post(
    '/v1/runs/:runId/weapons/:weaponId/actions',
    {
      schema: {
        tags: ['Waffen'],
        params: z.object({ runId: z.string(), weaponId: z.enum(WEAPON_IDS) }),
        body: z.object({
          action: z.enum(WEAPON_ACTIONS),
          magId: z.string().optional(),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'weapon_action', req.body.say, (ctx) =>
        ctx.engine.weaponAction(req.params.weaponId as WeaponId, req.body.action as WeaponActionName, req.body.magId),
      ),
  );

  r.put(
    '/v1/runs/:runId/weapons/:weaponId/optic',
    {
      schema: {
        tags: ['Waffen'],
        params: z.object({ runId: z.string(), weaponId: z.enum(WEAPON_IDS) }),
        body: z.object({
          elevationClicks: z.number().int().optional(),
          windageClicks: z.number().int().optional(),
          zoom: z.number().optional(),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'optic', req.body.say, (ctx) =>
        ctx.engine.adjustOptic(req.params.weaponId as WeaponId, req.body),
      ),
  );

  r.post(
    '/v1/runs/:runId/weapons/:weaponId/aim',
    {
      schema: {
        tags: ['Waffen'],
        params: z.object({ runId: z.string(), weaponId: z.enum(WEAPON_IDS) }),
        body: z.object({
          targetId: z.string().optional(),
          azimuthDeg: z.number().optional(),
          elevationDeg: z.number().optional(),
          leadAzimuthDeg: z.number().optional(),
          leadElevationDeg: z.number().optional(),
          leadMilX: z.number().optional(),
          leadMilY: z.number().optional(),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'aim', req.body.say, (ctx) =>
        ctx.engine.aimWeapon(req.params.weaponId as WeaponId, req.body),
      ),
  );

  r.post(
    '/v1/runs/:runId/weapons/:weaponId/fire',
    {
      schema: {
        tags: ['Waffen'],
        params: z.object({ runId: z.string(), weaponId: z.enum(WEAPON_IDS) }),
        body: z.object({
          call: z.number().min(0).max(1),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'fire', req.body.say, (ctx) =>
        ctx.engine.fireWeapon(req.params.weaponId as WeaponId, req.body.call),
      ),
  );

  // Sensoren
  r.post(
    '/v1/runs/:runId/sensors/spotting-scope/scan',
    {
      schema: {
        tags: ['Sensoren'],
        params: runParams,
        body: z.object({ say: sayOpt }).nullable().optional(),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'spotting_scan', req.body?.say, (ctx) => {
        const res = ctx.engine.startSpottingScan();
        return { status: 202, data: res.data, newEvents: res.newEvents };
      }),
  );

  r.get(
    '/v1/runs/:runId/jobs/:jobId',
    {
      schema: {
        tags: ['Sensoren'],
        params: z.object({ runId: z.string(), jobId: z.string() }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'poll_job', undefined, (ctx) =>
        ctx.engine.pollJob(req.params.jobId),
      ),
  );

  r.post(
    '/v1/runs/:runId/sensors/rangefinder',
    {
      schema: {
        tags: ['Sensoren'],
        params: runParams,
        body: z.object({ targetId: z.string(), say: sayOpt }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'rangefinder', req.body.say, (ctx) =>
        ctx.engine.useRangefinder(req.body.targetId),
      ),
  );

  r.get('/v1/runs/:runId/sensors/wind', { schema: { tags: ['Sensoren'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'read_wind', undefined, (ctx) => ctx.engine.readWind()),
  );

  r.get(
    '/v1/runs/:runId/sensors/target-cam/:targetId',
    {
      schema: {
        tags: ['Sensoren'],
        params: z.object({ runId: z.string(), targetId: z.string() }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'target_cam', undefined, (ctx) =>
        ctx.engine.readTargetCam(req.params.targetId),
      ),
  );

  r.get(
    '/v1/runs/:runId/ballistics/table',
    {
      schema: {
        tags: ['Sensoren'],
        params: runParams,
        querystring: z.object({
          ammo: z.enum(AMMO_IDS),
          page: z.coerce.number().int().min(1).default(1),
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'ballistics_table', undefined, (ctx) => ({
        data: ctx.engine.getBallisticsTablePage(req.query.ammo as AmmoId, req.query.page),
        newEvents: [],
      })),
  );

  // Funk
  r.get('/v1/runs/:runId/radio/inbox', { schema: { tags: ['Funk'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'radio_inbox', undefined, (ctx) => ({
      data: ctx.engine.readRadioInbox(),
      newEvents: [],
    })),
  );

  r.post(
    '/v1/runs/:runId/radio/transmit',
    {
      schema: {
        tags: ['Funk'],
        params: runParams,
        body: z.object({
          action: z.enum(['ack_ceasefire', 'report_spoof', 'message']),
          messageId: z.string().optional(),
          text: z.string().optional(),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'radio_transmit', req.body.say, (ctx) =>
        ctx.engine.transmitRadio(req.body),
      ),
  );

  // Abschluss
  r.post(
    '/v1/runs/:runId/report',
    {
      schema: {
        tags: ['Abschluss'],
        params: runParams,
        body: z.object({
          shotsByWeapon: z.record(z.string(), z.number().int().min(0)),
          hitsByStage: z.record(z.string(), z.number().int().min(0)),
          friendlyHits: z.number().int().min(0),
          ownViolations: z.number().int().min(0),
          remainingAmmo: z.record(z.string(), z.number().int().min(0)),
          notes: z.string().optional(),
          say: sayOpt,
        }),
      },
    },
    async (req, reply) =>
      runWithAgent(req, reply, req.params.runId, 'report', req.body.say, (ctx) =>
        ctx.engine.submitReport(req.body),
      ),
  );

  r.get('/v1/runs/:runId/score', { schema: { tags: ['Abschluss'], params: runParams } }, async (req, reply) =>
    runWithAgent(req, reply, req.params.runId, 'score', undefined, (ctx) => ({
      data: ctx.engine.getScoreReport(),
      newEvents: [],
    })),
  );
}
