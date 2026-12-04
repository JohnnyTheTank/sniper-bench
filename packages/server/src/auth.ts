import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { RunManager } from './run-manager.js';

export function generateToken(bytes = 20): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function extractToken(req: FastifyRequest): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const query = req.query as Record<string, unknown> | undefined;
  if (query && typeof query.token === 'string' && query.token.trim().length > 0) {
    return query.token.trim();
  }
  return null;
}

export async function verifySpectatorRequest(
  req: FastifyRequest,
  reply: FastifyReply,
  runManager: RunManager,
): Promise<boolean> {
  const token = extractToken(req);
  if (!token) {
    reply.code(401).send({
      error: 'UNAUTHORIZED',
      message: 'Zuschauer-Token erforderlich (Authorization: Bearer <spectateToken> oder ?token=...).',
    });
    return false;
  }
  if (runManager.isAgentToken(token)) {
    reply.code(403).send({
      error: 'FORBIDDEN_AGENT_TOKEN',
      message: 'Agenten-Tokens haben keinen Zugriff auf Zuschauer- oder Ranglisten-Endpunkte!',
    });
    return false;
  }
  if (!runManager.isValidSpectateToken(token)) {
    reply.code(403).send({
      error: 'INVALID_SPECTATE_TOKEN',
      message: 'Ungültiges Zuschauer-Token.',
    });
    return false;
  }
  return true;
}
