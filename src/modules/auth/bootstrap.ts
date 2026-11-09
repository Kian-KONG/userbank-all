import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { env } from '../../config/env.js';
import { pool } from '../../plugins/db.js';
import {
  normalizeAuthEmail,
  parseEmailOrgMap,
  resolveSignupOrgId,
} from './email-allowlist.js';

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'org';
}

async function ensureOrganization(orgId: string, name: string): Promise<void> {
  await pool.query(
    `INSERT INTO organization (id, name, slug, "createdAt")
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (id) DO NOTHING`,
    [orgId, name, slugify(orgId)],
  );
}

async function ensureUser(userId: string, email: string, password: string): Promise<string> {
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM "user" WHERE email = $1 LIMIT 1`,
    [email],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const passwordHash = await hashPassword(password);
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, true, NOW(), NOW())`,
    [userId, email.split('@')[0] || userId, email],
  );
  await pool.query(
    `INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, NOW(), NOW())`,
    [randomUUID(), userId, userId, passwordHash],
  );
  return userId;
}

export async function ensureMembership(
  orgId: string,
  userId: string,
  role: 'owner' | 'member' = 'owner',
): Promise<void> {
  const existing = await pool.query(
    `SELECT id FROM member WHERE "organizationId" = $1 AND "userId" = $2 LIMIT 1`,
    [orgId, userId],
  );
  if (existing.rows[0]) {
    return;
  }

  await pool.query(
    `INSERT INTO member (id, "organizationId", "userId", role, "createdAt")
     VALUES ($1, $2, $3, $4, NOW())`,
    [randomUUID(), orgId, userId, role],
  );
}

export async function addUserToSignupOrg(
  userId: string,
  email: string,
  role: 'owner' | 'member' = 'member',
): Promise<void> {
  const fallback = env.AUTH_BOOTSTRAP_ORG_ID.trim() || env.DEV_AUTH_DEFAULT_ORG_ID.trim();
  const orgId = resolveSignupOrgId(email, parseEmailOrgMap(env.AUTH_EMAIL_ORG_MAP), fallback);
  if (!orgId) {
    return;
  }
  await ensureOrganization(orgId, orgId);
  await ensureMembership(orgId, userId, role);
}

export async function addUserToBootstrapOrg(
  userId: string,
  role: 'owner' | 'member' = 'member',
): Promise<void> {
  await addUserToSignupOrg(userId, '', role);
}

async function ensureMappedOrgMemberships(): Promise<void> {
  const emailOrgMap = parseEmailOrgMap(env.AUTH_EMAIL_ORG_MAP);
  for (const [email, orgId] of Object.entries(emailOrgMap)) {
    await ensureOrganization(orgId, orgId);
    const existing = await pool.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = $1 LIMIT 1`,
      [normalizeAuthEmail(email)],
    );
    if (existing.rows[0]) {
      await ensureMembership(orgId, existing.rows[0].id, 'member');
    }
  }
}

export async function bootstrapAuth(): Promise<void> {
  const orgIds = new Set(
    env.LOGTO_SEED_ORG_IDS
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );

  const bootstrapOrgId = env.AUTH_BOOTSTRAP_ORG_ID.trim() || env.DEV_AUTH_DEFAULT_ORG_ID.trim();
  if (bootstrapOrgId) {
    orgIds.add(bootstrapOrgId);
  }

  for (const orgId of orgIds) {
    await ensureOrganization(orgId, orgId);
  }

  await ensureMappedOrgMemberships();

  const email = (env.AUTH_BOOTSTRAP_EMAIL.trim() || env.DEV_AUTH_DEFAULT_EMAIL.trim()).toLowerCase();
  const password = env.AUTH_BOOTSTRAP_PASSWORD.trim();
  if (!email || !password) {
    return;
  }

  const userId = env.AUTH_BOOTSTRAP_USER_ID.trim() || env.DEV_AUTH_DEFAULT_SUB.trim() || randomUUID();
  const resolvedUserId = await ensureUser(userId, email, password);
  if (bootstrapOrgId) {
    await ensureMembership(bootstrapOrgId, resolvedUserId);
  }

  console.info(`[auth] bootstrap user=${email} org=${bootstrapOrgId || '(none)'}`);
}
