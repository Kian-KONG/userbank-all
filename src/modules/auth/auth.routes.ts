import { FastifyInstance } from 'fastify';
import { env } from '../../config/env.js';
import { findOrCreateUser, createGroup, assignToGroup, listGroups, deleteGroup, listGroupMembers, removeMember, getUserGroup, getGroupById } from './auth.service.js';
import { generateJWT, authMiddleware, adminMiddleware } from './auth.middleware.js';
import type { AuthUser } from './auth.middleware.js';

export async function authRoutes(app: FastifyInstance) {
  app.get('/auth/me', async (request, reply) => {
    const email = env.NODE_ENV === 'development'
      ? (env.DEV_USER_EMAIL ?? 'dev@localhost')
      : (request.headers['cf-access-authenticated-user-email'] as string);

    if (!email) {
      return reply.status(401).send({ error: 'No user email from Cloudflare Access' });
    }

    const user = await findOrCreateUser(email);
    const token = await generateJWT(user);
    const group = await getUserGroup(user.id);

    return reply.send({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, groupId: user.groupId },
      group,
    });
  });

  // ─── Admin ───

  app.get('/admin/groups', { preHandler: [authMiddleware, adminMiddleware] }, async (_request, reply) => {
    return reply.send(await listGroups());
  });

  app.post('/admin/groups', { preHandler: [authMiddleware, adminMiddleware] }, async (request, reply) => {
    const { user } = request as { user: AuthUser };
    const body = request.body as { name?: string };
    const name = body.name?.trim();
    if (!name) return reply.status(400).send({ error: 'name is required' });

    const group = await createGroup(name, user.id);
    return reply.status(201).send(group);
  });

  app.delete('/admin/groups/:id', { preHandler: [authMiddleware, adminMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deleteGroup(id);
    if (!deleted) return reply.status(400).send({ error: 'Cannot delete admin group' });
    return reply.status(204).send();
  });

  app.put('/admin/groups/:id/members', { preHandler: [authMiddleware, adminMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { userId?: string };
    const userId = body.userId;
    if (!userId) return reply.status(400).send({ error: 'userId is required' });

    const group = await getGroupById(id);
    if (!group) return reply.status(404).send({ error: 'Group not found' });

    await assignToGroup(userId, id);
    return reply.send({ message: 'Member assigned' });
  });

  app.delete('/admin/groups/:id/members/:userId', { preHandler: [authMiddleware, adminMiddleware] }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    await removeMember(userId);
    return reply.status(204).send();
  });

  app.get('/admin/groups/:id/members', { preHandler: [authMiddleware, adminMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    return reply.send(await listGroupMembers(id));
  });
}
