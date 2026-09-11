import { logtoOrganizationId, organizationBinding } from '@/features/auth/logto-config';

const LOGTO_ORG_AUD_PREFIX = 'urn:logto:organization:';

/**
 * fixed — one BU deployment, no org switching in the UI.
 * all   — reserved for a future platform BU that may switch/read across orgs.
 */
export type OrganizationAccessMode = 'fixed' | 'all';

export interface OrganizationContext {
  orgId: string;
  accessMode: OrganizationAccessMode;
  /**
   * Reserved for future org switching.
   * Today this is a single id bound to the deployment BU.
   */
  availableOrgIds: readonly string[];
}

export interface OrganizationContextResolver {
  resolveOrganizationContext: () => Promise<OrganizationContext | null>;
  /**
   * Reserved: no-op today. Future super-org UI will call this after org selection.
   */
  switchOrganization?: (orgId: string) => Promise<void>;
}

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

  const organizationData = record.organization_data;
  if (Array.isArray(organizationData)) {
    for (const entry of organizationData) {
      const id = extractObjectId(entry);
      if (id) ids.push(id);
    }
  } else {
    const id = extractObjectId(organizationData);
    if (id) ids.push(id);
  }

  const organizations = record.organizations;
  if (Array.isArray(organizations)) {
    for (const entry of organizations) {
      if (typeof entry === 'string' && entry.length > 0) {
        ids.push(entry);
        continue;
      }
      const id = extractObjectId(entry);
      if (id) ids.push(id);
    }
  } else if (typeof organizations === 'string' && organizations.length > 0) {
    ids.push(organizations);
  } else {
    const id = extractObjectId(organizations);
    if (id) ids.push(id);
  }

  return [...new Set(ids)];
}

export function buildFixedOrganizationContext(orgId: string): OrganizationContext {
  return {
    orgId,
    accessMode: 'fixed',
    availableOrgIds: [orgId],
  };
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

  const organizationData = record.organization_data;
  if (Array.isArray(organizationData) && organizationData.length > 0) {
    return extractObjectId(organizationData[0]);
  }
  const organizationDataId = extractObjectId(organizationData);
  if (organizationDataId) {
    return organizationDataId;
  }

  const organizations = record.organizations;
  if (Array.isArray(organizations) && organizations.length > 0) {
    const first = organizations[0];
    if (typeof first === 'string') {
      return first;
    }
    return extractObjectId(first);
  }
  if (typeof organizations === 'string') {
    return organizations;
  }
  const organizationsId = extractObjectId(organizations);
  if (organizationsId) {
    return organizationsId;
  }

  return extractOrgIdFromAudience(record.aud);
}

export function pickFixedOrganizationId(
  primaryOrgId: string | null,
  claimOrgIds: string[] = [],
): string | null {
  if (organizationBinding === 'env' && logtoOrganizationId) {
    // Single-BU deployment: token claims must include the configured org.
    if (primaryOrgId && primaryOrgId !== logtoOrganizationId) {
      return null;
    }
    if (claimOrgIds.length > 0 && !claimOrgIds.includes(logtoOrganizationId)) {
      return null;
    }
    return logtoOrganizationId;
  }

  // Shared frontend: each BU is a separate Logto org; resolve the user's primary org.
  return primaryOrgId;
}

export async function resolveOrganizationContext(
  getIdTokenClaims: () => Promise<unknown>,
): Promise<OrganizationContext | null> {
  try {
    const claims = await getIdTokenClaims();
    const primaryOrgId = extractPrimaryOrgIdFromClaims(claims);
    const claimOrgIds = extractOrgIdsFromClaims(claims);
    const orgId = pickFixedOrganizationId(primaryOrgId, claimOrgIds);
    if (!orgId) {
      authContextDebug('organization resolution failed', {
        organizationBinding,
        primaryOrgId,
        claimOrgIds,
        configuredOrgId: logtoOrganizationId ?? null,
      });
      return null;
    }
    authContextDebug('organization resolved', { orgId, organizationBinding, claimOrgIds });
    return buildFixedOrganizationContext(orgId);
  } catch (error) {
    authContextDebug('failed to read id token claims', {
      organizationBinding,
      error: error instanceof Error ? error.message : String(error),
    });
    return organizationBinding === 'env' && logtoOrganizationId
      ? buildFixedOrganizationContext(logtoOrganizationId)
      : null;
  }
}

export function createOrganizationContextResolver(
  getIdTokenClaims: () => Promise<unknown>,
): OrganizationContextResolver {
  return {
    resolveOrganizationContext: () => resolveOrganizationContext(getIdTokenClaims),
    switchOrganization: async () => {
      // Reserved for a future platform BU with cross-org access.
    },
  };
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

function authContextDebug(message: string, detail?: Record<string, unknown>): void {
  if (!import.meta.env.DEV) return;
  if (detail) {
    console.info('[auth-org]', message, detail);
    return;
  }
  console.info('[auth-org]', message);
}
