import { env } from '../../config/env.js';
import { extractOrgIdFromPayload, type LogtoOrgClaims } from './logto-org-claims.js';
import { InvalidTokenError } from './auth-errors.js';
import type { OrganizationAccessMode } from './organization-scope.js';
import type { LogtoUser } from './logto.js';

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

export function userFromLogtoClaims(payload: LogtoOrgClaims): LogtoUser {
  if (!payload.sub) {
    throw new InvalidTokenError('Invalid user claims: missing sub');
  }

  const orgId = extractOrgIdFromPayload(payload);

  return {
    sub: payload.sub,
    email: payload.email || payload.sub,
    orgId,
    accessMode: resolveAccessMode(orgId),
  };
}
