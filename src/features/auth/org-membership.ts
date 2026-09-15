const LOGTO_ORG_AUD_PREFIX = 'urn:logto:organization:';

export interface OrgMembership {
  id: string;
  name: string | null;
}

export function extractOrgMemberships(claims: unknown): OrgMembership[] {
  if (!claims || typeof claims !== 'object') {
    return [];
  }

  const record = claims as Record<string, unknown>;
  const byId = new Map<string, string | null>();

  const remember = (id: string | null, name: string | null = null) => {
    if (!id) return;
    const previous = byId.get(id);
    if (previous === undefined || (!previous && name)) {
      byId.set(id, name);
    }
  };

  remember(
    readString(record.organization_id)
      ?? readString(record.organizationId)
      ?? readString(record.org_id)
      ?? readString(record.orgId),
  );

  const organizationData = record.organization_data;
  if (Array.isArray(organizationData)) {
    for (const entry of organizationData) {
      remember(extractObjectId(entry), extractObjectName(entry));
    }
  } else {
    remember(extractObjectId(organizationData), extractObjectName(organizationData));
  }

  const organizations = record.organizations;
  if (Array.isArray(organizations)) {
    for (const entry of organizations) {
      if (typeof entry === 'string' && entry.length > 0) {
        remember(entry);
        continue;
      }
      remember(extractObjectId(entry), extractObjectName(entry));
    }
  } else if (typeof organizations === 'string' && organizations.length > 0) {
    remember(organizations);
  } else {
    remember(extractObjectId(organizations), extractObjectName(organizations));
  }

  const organizationRoles = record.organization_roles;
  if (Array.isArray(organizationRoles)) {
    for (const entry of organizationRoles) {
      if (typeof entry !== 'string') continue;
      const orgId = entry.split(':')[0]?.trim();
      if (orgId) remember(orgId);
    }
  }

  return [...byId.entries()].map(([id, name]) => ({ id, name }));
}

/**
 * Mirrors backend extractOrgIdFromPayload: prefer explicit organization_id,
 * then organization_data / organizations, then Logto org token aud.
 */
export function extractPrimaryOrgIdFromClaims(claims: unknown): string | null {
  if (!claims || typeof claims !== 'object') {
    return null;
  }

  const record = claims as Record<string, unknown>;
  const directId =
    readString(record.organization_id)
    ?? readString(record.organizationId)
    ?? readString(record.org_id)
    ?? readString(record.orgId);
  if (directId) {
    return directId;
  }

  const memberships = extractOrgMemberships(claims);
  if (memberships[0]) {
    return memberships[0].id;
  }

  return extractOrgIdFromAudience(record.aud);
}

export function pickOrganizationId(input: {
  preferredOrgId: string | null;
  primaryOrgId: string | null;
  membershipIds: readonly string[];
  organizationBinding: 'env' | 'token';
  envOrganizationId: string | undefined;
}): string | null {
  if (input.organizationBinding === 'env' && input.envOrganizationId) {
    if (input.membershipIds.length > 0 && !input.membershipIds.includes(input.envOrganizationId)) {
      return null;
    }
    return input.envOrganizationId;
  }

  if (input.preferredOrgId && input.membershipIds.includes(input.preferredOrgId)) {
    return input.preferredOrgId;
  }
  if (input.primaryOrgId && (
    input.membershipIds.length === 0 || input.membershipIds.includes(input.primaryOrgId)
  )) {
    return input.primaryOrgId;
  }
  return input.membershipIds[0] ?? input.primaryOrgId;
}

export function mergeOrganizationOptions(
  memberships: readonly OrgMembership[],
  fromApi: readonly OrgMembership[],
  currentId: string | null,
  currentName: string | null | undefined,
): OrgMembership[] {
  const names = new Map<string, string>();
  const rememberName = (id: string, name: string | null | undefined) => {
    const trimmed = name?.trim();
    if (id && trimmed) names.set(id, trimmed);
  };
  for (const item of memberships) rememberName(item.id, item.name);
  for (const item of fromApi) rememberName(item.id, item.name);
  if (currentId) rememberName(currentId, currentName);

  const ids: string[] = [];
  const seen = new Set<string>();
  const push = (id: string | null | undefined) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  for (const item of fromApi) push(item.id);
  for (const item of memberships) push(item.id);
  push(currentId);

  return ids.map((id) => ({ id, name: names.get(id) ?? null }));
}

/**
 * Management API memberships are the live source of truth.
 * An empty fetch is treated as a miss (API down / not configured) so the
 * ID-token cache is not wiped.
 */
export function applyFetchedOrgList(
  current: readonly OrgMembership[],
  fromApi: readonly OrgMembership[],
): OrgMembership[] {
  if (fromApi.length === 0) {
    return current.map((item) => ({ id: item.id, name: item.name }));
  }
  return mergeOrganizationOptions(current, fromApi, null, null).filter((item) => (
    fromApi.some((org) => org.id === item.id)
  ));
}

/** Visible org label. Never returns the raw Logto org id. */
export function organizationDisplayName(
  name: string | null | undefined,
  orgId?: string | null,
): string | null {
  const trimmed = name?.trim() || null;
  if (!trimmed) return null;
  if (orgId && trimmed === orgId) return null;
  return trimmed;
}

export function namedOrganizations(list: readonly OrgMembership[]): OrgMembership[] {
  const named: OrgMembership[] = [];
  for (const item of list) {
    const name = organizationDisplayName(item.name, item.id);
    if (!name) continue;
    named.push({ id: item.id, name });
  }
  return named;
}

function extractObjectId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return readString(record.id) ?? readString(record.organizationId) ?? readString(record.orgId);
}

function extractObjectName(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return readString(record.name) ?? readString(record.label);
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
