import { FastifyInstance } from 'fastify';
import { env } from '../../config/env.js';
import { findOrCreateUser, createGroup, joinGroup, setActiveGroup, getUserGroups, listGroupMembers } from './auth.service.js';
import { generateJWT } from './auth.middleware.js';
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
    const groupList = await getUserGroups(user.id);

    return reply.send({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, activeGroupId: user.activeGroupId },
      groups: groupList,
    });
  });

  app.put('/auth/active-group', async (request, reply) => {
    const { user } = request as { user: AuthUser };
    const body = request.body as { groupId?: string };
    const groupId = body.groupId;
    if (!groupId) return reply.status(400).send({ error: 'groupId is required' });

    const belongs = user.groupIds.includes(groupId);
    if (!belongs) return reply.status(403).send({ error: 'Not a member of this group' });

    await setActiveGroup(user.id, groupId);
    const token = await generateJWT({ id: user.id, email: user.email, role: user.role, activeGroupId: groupId });
    return reply.send({ token, activeGroupId: groupId });
  });

  app.post('/groups', async (request, reply) => {
    const { user } = request as { user: AuthUser };
    const body = request.body as { name?: string };
    const name = body.name?.trim();
    if (!name) return reply.status(400).send({ error: 'name is required' });

    const group = await createGroup(name, user.id);
    const token = await generateJWT({ id: user.id, email: user.email, role: user.role, activeGroupId: group.id });
    const groupList = await getUserGroups(user.id);
    return reply.status(201).send({ group, token, activeGroupId: group.id, groups: groupList });
  });

  app.post('/groups/join', async (request, reply) => {
    const { user } = request as { user: AuthUser };
    const body = request.body as { groupId?: string };
    const groupId = body.groupId;
    if (!groupId) return reply.status(400).send({ error: 'groupId is required' });

    const ok = await joinGroup(user.id, groupId);
    if (!ok) return reply.send({ message: 'Already a member' });

    const groupList = await getUserGroups(user.id);
    const token = await generateJWT({ id: user.id, email: user.email, role: user.role, activeGroupId: user.activeGroupId });
    return reply.send({ message: 'Joined', groups: groupList, token });
  });

  app.get('/groups/:id/members', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: AuthUser };
    if (!user.groupIds.includes(id)) return reply.status(403).send({ error: 'Not a member of this group' });

    return reply.send(await listGroupMembers(id));
  });
}
