import { randomUUID } from 'node:crypto';
import { db, users, groups } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  groupId: string | null;
  createdAt: string;
}

export interface Group {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
}

export async function findOrCreateUser(email: string, name?: string): Promise<User> {
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing) return existing as User;

  const now = new Date().toISOString();
  const isFirstUser = (await db.select().from(users)).length === 0;
  const role = isFirstUser ? 'admin' : 'member';
  const groupId = isFirstUser ? 'seed-admin' : null;

  const user: typeof users.$inferInsert = {
    id: randomUUID(),
    email,
    name: name ?? email.split('@')[0],
    role,
    groupId,
    createdAt: now,
  };
  await db.insert(users).values(user);
  return user as User;
}

export async function getUserById(id: string): Promise<User | null> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return (user ?? null) as User | null;
}

export async function getUserGroup(userId: string): Promise<{ groupId: string; groupName: string } | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.groupId) return null;
  const [grp] = await db.select().from(groups).where(eq(groups.id, user.groupId)).limit(1);
  return grp ? { groupId: grp.id, groupName: grp.name } : null;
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
  return grp as Group;
}

export async function assignToGroup(userId: string, groupId: string): Promise<void> {
  await db.update(users).set({ groupId }).where(eq(users.id, userId));
}

export async function listGroups(): Promise<Group[]> {
  return await db.select().from(groups).orderBy(groups.createdAt) as Group[];
}

export async function deleteGroup(groupId: string): Promise<boolean> {
  if (groupId === 'seed-admin') return false;
  const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!grp) return false;

  await db.update(users).set({ groupId: null }).where(eq(users.groupId, groupId));
  await db.delete(groups).where(eq(groups.id, groupId));
  return true;
}

export async function listGroupMembers(groupId: string): Promise<{ id: string; email: string; name: string; role: string }[]> {
  const rows = await db.select({
    id: users.id,
    email: users.email,
    name: users.name,
    role: users.role,
  })
    .from(users)
    .where(eq(users.groupId, groupId))
    .orderBy(users.createdAt);
  return rows as any[];
}

export async function removeMember(userId: string): Promise<void> {
  await db.update(users).set({ groupId: null }).where(eq(users.id, userId));
}

export async function getGroupById(groupId: string): Promise<Group | null> {
  const [grp] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  return (grp ?? null) as Group | null;
}
