import type { JWTPayload } from 'jose';

export const LOGTO_ORG_AUD_PREFIX = 'urn:logto:organization:';

export type LogtoOrgClaims = JWTPayload & {
  email?: string;
  organization_data?:
    | Array<{ id?: string; organizationId?: string; orgId?: string }>
    | { id?: string; organizationId?: string; orgId?: string };
  organizations?:
    | Array<string | { id?: string; organizationId?: string; orgId?: string }>
    | string
    | { id?: string; organizationId?: string; orgId?: string };
  organization_id?: string;
  organizationId?: string;
  org_id?: string;
  orgId?: string;
};

/** Primary org id carried by a verified Logto token. */
export function extractOrgIdFromPayload(payload: LogtoOrgClaims): string | null {
  const directOrgId =
    readStringClaim(payload, 'organization_id')
    ?? readStringClaim(payload, 'organizationId')
    ?? readStringClaim(payload, 'org_id')
    ?? readStringClaim(payload, 'orgId');
  if (directOrgId) {
    return directOrgId;
  }

  const organizationData = payload.organization_data;
  if (Array.isArray(organizationData)) {
    return extractIdLikeClaim(organizationData[0]) ?? null;
  }
  if (organizationData) {
    const id = extractIdLikeClaim(organizationData);
    if (id) {
      return id;
    }
  }

  const organizations = payload.organizations;
  if (Array.isArray(organizations)) {
    const first = organizations[0];
    if (typeof first === 'string') return first;
    return extractIdLikeClaim(first) ?? null;
  }
  if (typeof organizations === 'string') {
    return organizations;
  }
  if (organizations) {
    const id = extractIdLikeClaim(organizations);
    if (id) {
      return id;
    }
  }

  return extractOrgIdFromAudience(payload.aud);
}

function extractOrgIdFromAudience(aud: JWTPayload['aud']): string | null {
  const audiences = Array.isArray(aud) ? aud : aud ? [aud] : [];
  for (const entry of audiences) {
    if (typeof entry !== 'string' || !entry.startsWith(LOGTO_ORG_AUD_PREFIX)) {
      continue;
    }
    const orgId = entry.slice(LOGTO_ORG_AUD_PREFIX.length).trim();
    if (orgId.length > 0) {
      return orgId;
    }
  }
  return null;
}

function readStringClaim(payload: LogtoOrgClaims, key: keyof LogtoOrgClaims): string | null {
  const value = payload[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function extractIdLikeClaim(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const id = record.id ?? record.organizationId ?? record.orgId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}
