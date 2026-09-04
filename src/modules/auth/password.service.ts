import { isDevIssuedToken } from './dev-auth-adapter.js';
import {
  checkPasswordPolicy,
  isLogtoManagementConfigured,
  isOrganizationMember,
  listOrganizationUsers,
  LogtoManagementError,
  updateUserPassword,
  verifyUserPassword,
  type LogtoOrgUser,
} from './logto-management.js';

export class PasswordChangeError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'PasswordChangeError';
  }
}

const MIN_PASSWORD_LENGTH = 8;

function requireManagement(): void {
  if (!isLogtoManagementConfigured()) {
    throw new PasswordChangeError('Password changes are not available yet.', 503);
  }
}

function validateNewPassword(password: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new PasswordChangeError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`, 400);
  }
  return password;
}

function rethrowManagement(error: unknown): never {
  if (error instanceof PasswordChangeError) throw error;
  if (error instanceof LogtoManagementError) {
    throw new PasswordChangeError(error.message, error.status);
  }
  throw new PasswordChangeError('Unable to update password right now.', 502);
}

export async function changeOwnPassword(input: {
  userId: string;
  accessToken: string;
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
  if (isDevIssuedToken(input.accessToken)) {
    throw new PasswordChangeError('Password changes are not available in local dev auth.', 501);
  }
  requireManagement();

  try {
    const matches = await verifyUserPassword(input.userId, currentPassword);
    if (!matches) {
      throw new PasswordChangeError('Current password is incorrect.', 400);
    }
    const policy = await checkPasswordPolicy(newPassword, input.userId);
    if (!policy.ok) {
      throw new PasswordChangeError(policy.message, 400);
    }
    await updateUserPassword(input.userId, newPassword);
  } catch (error) {
    rethrowManagement(error);
  }
}

export async function listOrgMembers(orgId: string, accessToken: string): Promise<LogtoOrgUser[]> {
  if (isDevIssuedToken(accessToken)) {
    throw new PasswordChangeError('Organization members are not available in local dev auth.', 501);
  }
  requireManagement();
  try {
    return await listOrganizationUsers(orgId);
  } catch (error) {
    rethrowManagement(error);
  }
}

export async function resetOrgMemberPassword(input: {
  orgId: string;
  targetUserId: string;
  newPassword: string;
  accessToken: string;
}): Promise<void> {
  const newPassword = validateNewPassword(input.newPassword);
  if (isDevIssuedToken(input.accessToken)) {
    throw new PasswordChangeError('Password resets are not available in local dev auth.', 501);
  }
  requireManagement();

  try {
    const belongs = await isOrganizationMember(input.orgId, input.targetUserId);
    if (!belongs) {
      throw new PasswordChangeError('That user is not in this organization.', 404);
    }
    const policy = await checkPasswordPolicy(newPassword, input.targetUserId);
    if (!policy.ok) {
      throw new PasswordChangeError(policy.message, 400);
    }
    await updateUserPassword(input.targetUserId, newPassword);
  } catch (error) {
    rethrowManagement(error);
  }
}
