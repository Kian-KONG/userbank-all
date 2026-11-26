import type { FastifyInstance } from 'fastify';
import { fromNodeHeaders } from 'better-auth/node';
import { auth } from './better-auth.js';

export async function signoutRoutes(app: FastifyInstance) {
  app.post('/auth/signout', async (request, reply) => {
    try {
      await auth.api.signOut({
        headers: fromNodeHeaders(request.headers),
      });
      return reply.send({ success: true });
    } catch (error) {
      request.log.error({ err: error }, 'Signout failed');
      return reply.status(500).send({ error: 'Signout failed' });
    }
  });
}
