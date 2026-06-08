import { FastifyRequest, FastifyReply } from 'fastify';
import type { OrganizationAccessMode } from './organization-scope.js';
import { AuthServiceUnavailableError, createLogtoAuthAdapter } from './logto-auth-adapter.js';

export interface LogtoUser {
  sub: string;
  email: string;
  orgId: string | null;
  /** fixed = single BU tenant (default). all = reserved super-org access. */
  accessMode: OrganizationAccessMode;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: LogtoUser;
  }
}

const authAdapter = createLogtoAuthAdapter();
const BEARER_PREFIX = 'Bearer ';

function extractBearerToken(header: string | undefined): string | null {
  if (!header?.startsWith(BEARER_PREFIX)) {
    return null;
  }
  const token = header.slice(BEARER_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

export async function logtoMiddleware(request: FastifyRequest, reply: FastifyReply) {
  const token = extractBearerToken(request.headers.authorization);
  if (!token) {
    return reply.status(401).send({ error: 'Missing authorization token' });
  }

  try {
    request.user = await authAdapter.verifyToken(token);
  } catch (error) {
    if (error instanceof AuthServiceUnavailableError) {
      return reply.status(503).send({ error: 'Authentication service unavailable' });
    }
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }
}
