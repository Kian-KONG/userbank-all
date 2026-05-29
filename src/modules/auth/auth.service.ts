import { randomUUID } from 'node:crypto';
import { db, users, groups, userGroups } from '../../plugins/db.js';
import { eq, and } from 'drizzle-orm';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  activeGroupId: string | null;
  createdAt: string;
}

export interface Group {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
}

export interface JWTPayload {
  sub: string;
  email: string;
  groupIds: string[];
  activeGroupId: string | null;
  role: string;
}

export async function findOrCreateUser(email: string, name?: string): Promise<User> {
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing) return existing as User;

  const now = new Date().toISOString();
  const role = 'member';
  const user: typeof users.$inferInsert = {
    id: randomUUID(),
    email,
    name: name ?? email.split('@')[0],
    role,
    createdAt: now,
  };
  await db.insert(users).values(user);
  return user as User;
}

export async function getUserById(id: string): Promise<User | null> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return (user ?? null) as User | null;
}

export async function getUserGroups(userId: string): Promise<{ groupId: string; groupName: string; role: string }[]> {
  const rows = await db.select({
    groupId: groups.id,
    groupName: groups.name,
    role: userGroups.role,
  })
    .from(userGroups)
    .innerJoin(groups, eq(userGroups.groupId, groups.id))
    .where(eq(userGroups.userId, userId));
  return rows as any[];
}

export async function setActiveGroup(userId: string, groupId: string): Promise<void> {
  await db.update(users).set({ activeGroupId: groupId }).where(eq(users.id, userId));
}

export async function createGroup(name: string, createdBy: string): Promise<Group> {
  const now = new Date().toISOString();
  const grp: typeof groups.$inferInsert = {
    id: randomUUID(),
    name,
    createdBy,
    createdAt: now,
  };
  await db.insert(groups).values(grp);

  await db.insert(userGroups).values({
    userId: createdBy,
    groupId: grp.id,
    role: 'admin',
    createdAt: now,
  });

  return grp as Group;
}

export async function joinGroup(userId: string, groupId: string): Promise<boolean> {
  const [existing] = await db.select().from(userGroups).where(
    and(eq(userGroups.userId, userId), eq(userGroups.groupId, groupId)),
  ).limit(1);
  if (existing) return false;

  const now = new Date().toISOString();
  await db.insert(userGroups).values({ userId, groupId, role: 'member', createdAt: now });
  return true;
}

export async function listGroupMembers(groupId: string): Promise<{ userId: string; email: string; name: string; role: string }[]> {
  const rows = await db.select({
    userId: users.id,
    email: users.email,
    name: users.name,
    role: userGroups.role,
  })
    .from(userGroups)
    .innerJoin(users, eq(userGroups.userId, users.id))
    .where(eq(userGroups.groupId, groupId));
  return rows as any[];
}

export async function getUserGroupIds(userId: string): Promise<string[]> {
  const rows = await db.select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, userId));
  return rows.map(r => r.groupId);
}

export async function userIsInGroup(userId: string, groupId: string): Promise<boolean> {
  const [row] = await db.select().from(userGroups)
    .where(and(eq(userGroups.userId, userId), eq(userGroups.groupId, groupId)))
    .limit(1);
  return !!row;
}
