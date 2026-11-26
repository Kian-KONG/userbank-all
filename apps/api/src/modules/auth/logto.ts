import { FastifyRequest, FastifyReply } from 'fastify';
import type { OrganizationAccessMode } from './organization-scope.js';
import { resolveUserFromHeaders } from './session-user.js';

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

export type AuthSessionLookup = (request: FastifyRequest) => Promise<LogtoUser | null>;

let sessionLookup: AuthSessionLookup = (request) => resolveUserFromHeaders(request.headers);

export function setAuthSessionLookup(lookup: AuthSessionLookup | null): void {
  sessionLookup = lookup ?? ((request) => resolveUserFromHeaders(request.headers));
}

export async function logtoMiddleware(request: FastifyRequest, reply: FastifyReply) {
  try {
    const user = await sessionLookup(request);
    if (!user) {
      return reply.status(401).send({ error: 'Unauthorized' });
    }
    request.user = user;
  } catch (error) {
    request.log.error({ err: error }, 'Failed to resolve auth session');
    return reply.status(401).send({ error: 'Unauthorized' });
  }
}
