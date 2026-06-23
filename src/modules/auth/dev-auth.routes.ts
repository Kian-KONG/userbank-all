import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { createDevAuthAdapter } from './dev-auth-adapter.js';

const devLoginBodySchema = {
  type: 'object',
  properties: {
    sub: { type: 'string' },
    email: { type: 'string' },
    orgId: { type: 'string' },
  },
};

export async function devAuthRoutes(app: FastifyInstance) {
  if (!env.DEV_AUTH_ENABLED) {
    return;
  }

  const devAuth = createDevAuthAdapter();

  app.post('/auth/dev/login', { schema: { body: devLoginBodySchema } }, async (request, reply) => {
    const body = request.body as { sub?: string; email?: string; orgId?: string };

    const orgId = body.orgId?.trim() || env.DEV_AUTH_DEFAULT_ORG_ID;
    const email = body.email?.trim() || env.DEV_AUTH_DEFAULT_EMAIL;
    const sub = body.sub?.trim() || env.DEV_AUTH_DEFAULT_SUB.trim() || `dev-${randomUUID()}`;

    const accessToken = await devAuth.issueToken({ sub, email, orgId });
    const user = await devAuth.verifyToken(accessToken);

    app.log.warn(
      { sub, email, orgId },
      'DEV_AUTH_ENABLED: issued local dev token (Logto bypass)',
    );

    return reply.send({ accessToken, user });
  });
}
