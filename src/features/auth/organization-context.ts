import { logtoOrganizationId, organizationBinding } from '@/features/auth/logto-config';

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

export function pickFixedOrganizationId(claimOrgIds: string[]): string | null {
  if (organizationBinding === 'env' && logtoOrganizationId) {
    // Single-BU deployment: token claims must include the configured org.
    if (claimOrgIds.length > 0 && !claimOrgIds.includes(logtoOrganizationId)) {
      return null;
    }
    return logtoOrganizationId;
  }

  // Shared frontend: org comes from the user's Logto membership.
  if (claimOrgIds.length === 0) {
    return null;
  }
  if (claimOrgIds.length > 1) {
    return null;
  }
  return claimOrgIds[0] ?? null;
}

export async function resolveOrganizationContext(
  getIdTokenClaims: () => Promise<unknown>,
): Promise<OrganizationContext | null> {
  try {
    const claims = await getIdTokenClaims();
    const claimOrgIds = extractOrgIdsFromClaims(claims);
    const orgId = pickFixedOrganizationId(claimOrgIds);
    if (!orgId) {
      authContextDebug('organization resolution failed', {
        organizationBinding,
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

function authContextDebug(message: string, detail?: Record<string, unknown>): void {
  if (!import.meta.env.DEV) return;
  if (detail) {
    console.info('[auth-org]', message, detail);
    return;
  }
  console.info('[auth-org]', message);
}
