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
