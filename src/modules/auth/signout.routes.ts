import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { signout, SignoutError } from './signout.service.js';

const BEARER_PREFIX = 'Bearer ';

function extractBearerToken(header: string | undefined): string | null {
  if (!header?.startsWith(BEARER_PREFIX)) {
    return null;
  }
  const token = header.slice(BEARER_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

export async function signoutRoutes(app: FastifyInstance) {
  app.post('/auth/signout', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      return reply.status(401).send({ error: 'Missing authorization token' });
    }

    try {
      await signout(token);
      return reply.send({ success: true });
    } catch (error) {
      if (error instanceof SignoutError) {
        request.log.error({ err: error }, 'Signout revocation failed');
        return reply.status(error.statusCode).send({ error: error.message });
      }
      request.log.error({ err: error }, 'Unexpected signout error');
      return reply.status(500).send({ error: 'Signout failed' });
    }
  });
}