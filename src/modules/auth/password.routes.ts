import type { FastifyInstance } from 'fastify';
import { logtoMiddleware, type LogtoUser } from './logto.js';
import { isPasswordAdminEnabled } from '../../plugins/db/seed-manifest.js';
import {
  changeOwnPassword,
  listOrgMembers,
  PasswordChangeError,
  resetOrgMemberPassword,
} from './password.service.js';

function bearerToken(header: string | undefined): string {
  if (!header?.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

function sendPasswordError(reply: { status: (code: number) => { send: (body: unknown) => unknown } }, error: unknown) {
  if (error instanceof PasswordChangeError) {
    return reply.status(error.statusCode).send({ error: error.message });
  }
  return reply.status(500).send({ error: 'Unable to update password right now.' });
}

function readPassword(body: unknown, key: string): string {
  if (!body || typeof body !== 'object') return '';
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : '';
}

export async function passwordRoutes(app: FastifyInstance): Promise<void> {
  app.post('/me/password', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    try {
      await changeOwnPassword({
        userId: user.sub,
        accessToken: bearerToken(request.headers.authorization),
        currentPassword: readPassword(request.body, 'currentPassword'),
        newPassword: readPassword(request.body, 'newPassword'),
      });
      return reply.status(204).send();
    } catch (error) {
      return sendPasswordError(reply, error);
    }
  });

  app.get('/org/users', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }
    if (!(await isPasswordAdminEnabled(user.sub, user.accessMode))) {
      return reply.status(403).send({ error: 'Not allowed to manage organization passwords' });
    }
    try {
      const users = await listOrgMembers(user.orgId, bearerToken(request.headers.authorization));
      return reply.send({ users });
    } catch (error) {
      return sendPasswordError(reply, error);
    }
  });

  app.post('/org/users/:userId/password', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const targetUserId = (request.params as { userId?: string }).userId?.trim() ?? '';
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }
    if (!(await isPasswordAdminEnabled(user.sub, user.accessMode))) {
      return reply.status(403).send({ error: 'Not allowed to manage organization passwords' });
    }
    if (!targetUserId) {
      return reply.status(400).send({ error: 'User id is required.' });
    }
    try {
      await resetOrgMemberPassword({
        orgId: user.orgId,
        targetUserId,
        newPassword: readPassword(request.body, 'newPassword'),
        accessToken: bearerToken(request.headers.authorization),
      });
      return reply.status(204).send();
    } catch (error) {
      return sendPasswordError(reply, error);
    }
  });
}
