import { fromNodeHeaders } from 'better-auth/node';
import { hashPassword } from 'better-auth/crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { pool } from '../../plugins/db.js';
import { auth } from './better-auth.js';

export class PasswordChangeError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'PasswordChangeError';
  }
}

export interface OrgMember {
  id: string;
  username?: string | null;
  primaryEmail?: string | null;
  name?: string | null;
}

const MIN_PASSWORD_LENGTH = 8;

function validateNewPassword(password: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new PasswordChangeError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`, 400);
  }
  return password;
}

function betterAuthErrorStatus(error: unknown): number {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      return status;
    }
  }
  return 400;
}

function betterAuthErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}

export async function changeOwnPassword(input: {
  headers: IncomingHttpHeaders;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const currentPassword = input.currentPassword;
  const newPassword = validateNewPassword(input.newPassword);
  if (!currentPassword) {
    throw new PasswordChangeError('Current password is required.', 400);
  }
  if (currentPassword === newPassword) {
    throw new PasswordChangeError('New password must be different from the current password.', 400);
  }

  try {
    await auth.api.changePassword({
      headers: fromNodeHeaders(input.headers),
      body: {
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      },
    });
  } catch (error) {
    if (error instanceof PasswordChangeError) throw error;
    throw new PasswordChangeError(
      betterAuthErrorMessage(error, 'Unable to update password right now.'),
      betterAuthErrorStatus(error),
    );
  }
}

export async function listOrgMembers(orgId: string): Promise<OrgMember[]> {
  const { rows } = await pool.query<{
    id: string;
    name: string | null;
    email: string | null;
  }>(
    `SELECT u.id, u.name, u.email
     FROM member m
     INNER JOIN "user" u ON u.id = m."userId"
     WHERE m."organizationId" = $1
     ORDER BY u.email`,
    [orgId],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    username: null,
    primaryEmail: row.email,
  }));
}

export async function resetOrgMemberPassword(input: {
  orgId: string;
  targetUserId: string;
  newPassword: string;
}): Promise<void> {
  const newPassword = validateNewPassword(input.newPassword);
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM member WHERE "organizationId" = $1 AND "userId" = $2 LIMIT 1`,
    [input.orgId, input.targetUserId],
  );
  if (!rows[0]) {
    throw new PasswordChangeError('That user is not in this organization.', 404);
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = await pool.query(
    `UPDATE account
     SET password = $1, "updatedAt" = NOW()
     WHERE "userId" = $2 AND "providerId" = 'credential'`,
    [passwordHash, input.targetUserId],
  );
  if (!updated.rowCount) {
    throw new PasswordChangeError('That user does not have a password login.', 404);
  }

  // An admin reset must invalidate the target's existing sessions, matching
  // the self-service reset flow (revokeSessionsOnPasswordReset).
  await revokeUserSessions(input.targetUserId);
}

/** Delete every better-auth session for a user (table `session`, column `userId`). */
export async function revokeUserSessions(userId: string): Promise<number> {
  const deleted = await pool.query(
    `DELETE FROM session WHERE "userId" = $1`,
    [userId],
  );
  return deleted.rowCount ?? 0;
}
