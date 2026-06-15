import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { requireOrgId } from './guards.js';
import { resolveOrgFeatures } from './org-features.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const features = await resolveOrgFeatures(orgId);
    return reply.send({ orgId, features });
  });
}
