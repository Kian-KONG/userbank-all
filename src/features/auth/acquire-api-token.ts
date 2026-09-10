import { logtoResource } from '@/features/auth/logto-config';
import { resolveOrganizationId } from '@/features/auth/logto-org';

type GetAccessToken = (resource?: string, organizationId?: string) => Promise<string | undefined>;
type GetIdTokenClaims = () => Promise<unknown>;

export type ApiTokenFailureReason =
  | 'missing-resource'
  | 'missing-organization'
  | 'token-unavailable';

export type ApiTokenResult =
  | { ok: true; token: string; organizationId: string | null }
  | { ok: false; reason: ApiTokenFailureReason };

export async function acquireApiAccessToken(
  getAccessToken: GetAccessToken,
  getIdTokenClaims: GetIdTokenClaims,
): Promise<ApiTokenResult> {
  if (!logtoResource) {
    return { ok: false, reason: 'missing-resource' };
  }

  const organizationId = await resolveOrganizationId(getIdTokenClaims);

  if (organizationId) {
    const orgToken = await getResourceAccessToken(getAccessToken, logtoResource, organizationId);
    if (isJwt(orgToken)) {
      return { ok: true, token: orgToken, organizationId };
    }
  }

  // Account login may not include org claims. A resource token is enough for
  // the API; org is filled in after login from Management API / GET /me.
  const resourceToken = await getResourceAccessToken(getAccessToken, logtoResource);
  if (isJwt(resourceToken)) {
    return { ok: true, token: resourceToken, organizationId };
  }

  if (!organizationId) {
    return { ok: false, reason: 'missing-organization' };
  }
  return { ok: false, reason: 'token-unavailable' };
}

async function getResourceAccessToken(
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

function isJwt(token: string | null | undefined): token is string {
  return Boolean(token && token.split('.').length === 3);
}
