import { logtoResource } from '@/features/auth/logto-config';
import { resolveOrganizationId } from '@/features/auth/logto-org';
import { pickFixedOrganizationId } from '@/features/auth/organization-context';
import {
  decodeJwtPayload,
  extractOrgIdsFromClaims,
  extractPrimaryOrgIdFromClaims,
} from '@/features/auth/org-claims';

type GetAccessToken = (resource?: string, organizationId?: string) => Promise<string | undefined>;
type GetIdTokenClaims = () => Promise<unknown>;
type GetOrganizationToken = (organizationId: string) => Promise<string | undefined>;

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
  getOrganizationToken?: GetOrganizationToken,
): Promise<ApiTokenResult> {
  if (!logtoResource) {
    return { ok: false, reason: 'missing-resource' };
  }

  let organizationId = await resolveOrganizationId(getIdTokenClaims);

  if (!organizationId) {
    const resourceToken = await tryGetAccessToken(getAccessToken, logtoResource);
    organizationId = organizationIdFromToken(resourceToken);
    if (organizationId && isJwt(resourceToken)) {
      return { ok: true, token: resourceToken, organizationId };
    }
  }

  if (!organizationId) {
    return { ok: false, reason: 'missing-organization' };
  }

  const orgResourceToken = await tryGetAccessToken(getAccessToken, logtoResource, organizationId);
  if (isJwt(orgResourceToken)) {
    return { ok: true, token: orgResourceToken, organizationId };
  }

  if (getOrganizationToken) {
    const organizationToken = await tryGetOrganizationToken(getOrganizationToken, organizationId);
    if (isJwt(organizationToken)) {
      return { ok: true, token: organizationToken, organizationId };
    }
  }

  return { ok: false, reason: 'token-unavailable' };
}

export function organizationIdFromToken(token: string | null | undefined): string | null {
  const claims = decodeJwtPayload(token);
  return pickFixedOrganizationId(extractPrimaryOrgIdFromClaims(claims), extractOrgIdsFromClaims(claims));
}

async function tryGetAccessToken(
  getAccessToken: GetAccessToken,
  resource: string,
  organizationId?: string,
): Promise<string | undefined> {
  try {
    return await getAccessToken(resource, organizationId);
  } catch (error) {
    console.warn('[auth] getAccessToken failed', error);
    return undefined;
  }
}

async function tryGetOrganizationToken(
  getOrganizationToken: GetOrganizationToken,
  organizationId: string,
): Promise<string | undefined> {
  try {
    return await getOrganizationToken(organizationId);
  } catch (error) {
    console.warn('[auth] getOrganizationToken failed', error);
    return undefined;
  }
}

function isJwt(token: string | null | undefined): token is string {
  return Boolean(token && token.split('.').length === 3);
}
