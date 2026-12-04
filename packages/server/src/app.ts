import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import websocket from '@fastify/websocket';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { SimError } from '@sniper-bench/sim';
import { RunManager } from './run-manager.js';
import { registerMetaRoutes } from './routes/meta.js';
import { registerAgentRoutes } from './routes/agent.js';
import { registerSpectateRoutes } from './routes/spectate.js';

export interface CreateServerOptions {
  runsDir?: string;
  spectateToken?: string;
  logger?: boolean;
}

export interface ServerBundle {
  app: FastifyInstance;
  runManager: RunManager;
}

export async function createServer(options: CreateServerOptions = {}): Promise<ServerBundle> {
  const runsDir = options.runsDir ?? process.env.SNIPER_RUNS_DIR ?? 'runs';
  const runManager = new RunManager(runsDir, options.spectateToken);

  const app = Fastify({
    logger: options.logger ?? false,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SNIPER-BENCH – Operation Gartenzwerg API',
        version: '1.0.0',
        description: 'Deterministische Schießbahn-API für LLM-Agenten und Live/Replay-Zuschauer.',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(websocket);

  app.setErrorHandler((err: unknown, _req, reply) => {
    if (err instanceof SimError) {
      return reply.code(err.httpStatus).send({
        error: err.code,
        message: err.message,
      });
    }
    const maybe = err as { statusCode?: number; code?: string; message?: string; validation?: unknown };
    if (maybe.validation) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: maybe.message ?? 'Ungültige Eingabedaten.',
        details: maybe.validation,
      });
    }
    const status = maybe.statusCode ?? 500;
    return reply.code(status).send({
      error: maybe.code ?? 'INTERNAL_ERROR',
      message: maybe.message ?? 'Unbekannter Serverfehler.',
    });
  });

  registerMetaRoutes(app, runManager);
  registerAgentRoutes(app, runManager);
  registerSpectateRoutes(app, runManager);

  app.addHook('onClose', async () => {
    runManager.closeAll();
  });

  return { app, runManager };
}
