import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { resolveOrgContext } from './org-features.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }

    const ctx = await resolveOrgContext(user.orgId);
    return reply.send({
      orgId: ctx.orgId,
      status: ctx.status,
      dbStatus: ctx.dbStatus,
      trialEndsAt: ctx.trialEndsAt ? ctx.trialEndsAt.toISOString() : null,
      features: ctx.features,
    });
  });
}
