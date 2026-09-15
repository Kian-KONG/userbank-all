import { logtoResource } from '@/features/auth/logto-config';
import { resolveOrganizationId } from '@/features/auth/logto-org';
import type { OrgMembership } from '@/features/auth/org-membership';

type GetAccessToken = (resource?: string, organizationId?: string) => Promise<string | undefined>;
type GetIdTokenClaims = () => Promise<unknown>;

export type ApiTokenFailureReason =
  | 'missing-resource'
  | 'missing-organization'
  | 'token-unavailable';

export type ApiTokenResult =
  | { ok: true; token: string; organizationId: string }
  | { ok: false; reason: ApiTokenFailureReason };

export async function acquireApiAccessToken(
  getAccessToken: GetAccessToken,
  getIdTokenClaims: GetIdTokenClaims,
  extraMemberships: readonly OrgMembership[] = [],
): Promise<ApiTokenResult> {
  const organizationId = await resolveOrganizationId(getIdTokenClaims, extraMemberships);
  if (!organizationId) {
    return { ok: false, reason: 'missing-organization' };
  }

  if (!logtoResource) {
    return { ok: false, reason: 'missing-resource' };
  }

  const token = await getOrgScopedAccessToken(getAccessToken, logtoResource, organizationId);
  if (isJwt(token)) {
    return { ok: true, token, organizationId };
  }

  return { ok: false, reason: 'token-unavailable' };
}

async function getOrgScopedAccessToken(
  getAccessToken: GetAccessToken,
  resource: string,
  organizationId: string,
): Promise<string | undefined> {
  try {
    return await getAccessToken(resource, organizationId);
  } catch (error) {
    console.warn('[auth] getAccessToken failed', error);
    return undefined;
  }
}

function isJwt(token: string | null | undefined): token is string {
  return Boolean(token && token.split('.').length === 3);
}
