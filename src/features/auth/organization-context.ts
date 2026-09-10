import { logtoOrganizationId, organizationBinding } from '@/features/auth/logto-config';
import {
  extractOrgIdsFromClaims,
  extractPrimaryOrgIdFromClaims,
} from '@/features/auth/org-claims';

export {
  extractOrgIdsFromClaims,
  extractPrimaryOrgIdFromClaims,
} from '@/features/auth/org-claims';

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

export function buildFixedOrganizationContext(orgId: string): OrganizationContext {
  return {
    orgId,
    accessMode: 'fixed',
    availableOrgIds: [orgId],
  };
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

function authContextDebug(message: string, detail?: Record<string, unknown>): void {
  if (!import.meta.env.DEV) return;
  if (detail) {
    console.info('[auth-org]', message, detail);
    return;
  }
  console.info('[auth-org]', message);
}
