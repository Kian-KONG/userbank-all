import { FastifyRequest, FastifyReply } from 'fastify';
import { AuthServiceUnavailableError, createLogtoAuthAdapter } from './logto-auth-adapter.js';

export interface LogtoUser {
  sub: string;
  email: string;
  orgId: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: LogtoUser;
  }
}

const authAdapter = createLogtoAuthAdapter();

export async function logtoMiddleware(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Missing authorization token' });
  }

  try {
    const token = header.slice(7);
    request.user = await authAdapter.verifyToken(token);
  } catch (error) {
    if (error instanceof AuthServiceUnavailableError) {
      return reply.status(503).send({ error: 'Authentication service unavailable' });
    }
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }
}
