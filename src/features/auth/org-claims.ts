const LOGTO_ORG_AUD_PREFIX = 'urn:logto:organization:';

/**
 * Org ids carried on Logto ID / access tokens.
 * `organization_roles` is `{organizationId}:{roleName}` and is present even when
 * the `organizations` array is omitted from the ID token.
 */
export function extractOrgIdsFromClaims(claims: unknown): string[] {
  if (!claims || typeof claims !== 'object') {
    return [];
  }

  const record = claims as Record<string, unknown>;
  const ids: string[] = [];

  const directId =
    readString(record.organization_id)
    ?? readString(record.organizationId)
    ?? readString(record.org_id)
    ?? readString(record.orgId);
  if (directId) {
    ids.push(directId);
  }

  pushIdLike(ids, record.organization_data);
  pushIdLike(ids, record.organizations);
  pushOrganizationRoleOrgIds(ids, record.organization_roles);

  const audOrgId = extractOrgIdFromAudience(record.aud);
  if (audOrgId) {
    ids.push(audOrgId);
  }

  return [...new Set(ids)];
}

export function extractPrimaryOrgIdFromClaims(claims: unknown): string | null {
  const ids = extractOrgIdsFromClaims(claims);
  return ids[0] ?? null;
}

/** Unverified JWT payload decode for client-side org discovery. */
export function decodeJwtPayload(token: string | null | undefined): unknown {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded)) as unknown;
  } catch {
    return null;
  }
}

function pushIdLike(ids: string[], value: unknown): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === 'string' && entry.length > 0) {
        ids.push(entry);
        continue;
      }
      const id = extractObjectId(entry);
      if (id) ids.push(id);
    }
    return;
  }
  if (typeof value === 'string' && value.length > 0) {
    ids.push(value);
    return;
  }
  const id = extractObjectId(value);
  if (id) ids.push(id);
}

function pushOrganizationRoleOrgIds(ids: string[], value: unknown): void {
  if (typeof value === 'string' && value.length > 0) {
    const orgId = orgIdFromRoleClaim(value);
    if (orgId) ids.push(orgId);
    return;
  }
  if (!Array.isArray(value)) return;
  for (const entry of value) {
    if (typeof entry === 'string') {
      const orgId = orgIdFromRoleClaim(entry);
      if (orgId) ids.push(orgId);
    }
  }
}

function orgIdFromRoleClaim(value: string): string | null {
  const separator = value.indexOf(':');
  if (separator <= 0) return null;
  const orgId = value.slice(0, separator).trim();
  return orgId.length > 0 ? orgId : null;
}

function extractObjectId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return readString(record.id) ?? readString(record.organizationId) ?? readString(record.orgId);
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function extractOrgIdFromAudience(aud: unknown): string | null {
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
