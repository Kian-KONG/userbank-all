import { fromNodeHeaders } from 'better-auth/node';
import type { IncomingHttpHeaders } from 'node:http';
import { env } from '../../config/env.js';
import { pool } from '../../plugins/db.js';
import { auth } from './better-auth.js';
import type { LogtoUser } from './logto.js';
import type { OrganizationAccessMode } from './organization-scope.js';

export function resolveAccessMode(orgId: string | null): OrganizationAccessMode {
  if (!orgId) {
    return 'fixed';
  }

  const superOrgIds = env.LOGTO_SUPER_ORG_IDS
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  return superOrgIds.includes(orgId) ? 'all' : 'fixed';
}

export function userFromSession(input: {
  userId: string;
  email: string;
  orgId: string | null;
}): LogtoUser {
  return {
    sub: input.userId,
    email: input.email || input.userId,
    orgId: input.orgId,
    accessMode: resolveAccessMode(input.orgId),
  };
}

async function firstOrganizationId(userId: string): Promise<string | null> {
  const { rows } = await pool.query<{ organizationId: string }>(
    `SELECT "organizationId" FROM member WHERE "userId" = $1 ORDER BY "createdAt" LIMIT 1`,
    [userId],
  );
  return rows[0]?.organizationId ?? null;
}

export async function resolveUserFromHeaders(headers: IncomingHttpHeaders): Promise<LogtoUser | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(headers) });
  if (!session) {
    return null;
  }

  const orgId = session.session.activeOrganizationId ?? await firstOrganizationId(session.user.id);

  return userFromSession({
    userId: session.user.id,
    email: session.user.email,
    orgId,
  });
}
