import { logtoOrganizationId, organizationBinding } from '@/features/auth/logto-config';
import { readPersistedOrgList } from '@/features/auth/org-list-storage';
import {
  extractOrgMemberships,
  extractPrimaryOrgIdFromClaims,
  mergeOrganizationOptions,
  pickOrganizationId,
  type OrgMembership,
} from '@/features/auth/org-membership';
import { readSelectedOrganization } from '@/features/auth/selected-org-storage';

export type { OrgMembership } from '@/features/auth/org-membership';
export {
  extractOrgMemberships,
  extractPrimaryOrgIdFromClaims,
  pickOrganizationId,
} from '@/features/auth/org-membership';

type OrganizationAccessMode = 'fixed' | 'all';

interface OrganizationContext {
  orgId: string;
  accessMode: OrganizationAccessMode;
  availableOrgIds: readonly string[];
}

export function organizationSwitchingAllowed(): boolean {
  return organizationBinding !== 'env';
}

export async function resolveOrganizationContext(
  getIdTokenClaims: () => Promise<unknown>,
  extraMemberships: readonly OrgMembership[] = [],
): Promise<OrganizationContext | null> {
  try {
    const claims = await getIdTokenClaims();
    const claimMemberships = extractOrgMemberships(claims);
    const primaryOrgId = extractPrimaryOrgIdFromClaims(claims);
    const sub = claims && typeof claims === 'object'
      ? readString((claims as Record<string, unknown>).sub)
      : null;
    const cachedMemberships = mergeOrganizationOptions(
      extraMemberships,
      readPersistedOrgList(sub),
      null,
      null,
    );
    // Live Logto memberships (Management API / Redux) beat a stale ID token.
    const memberships = cachedMemberships.length > 0 ? cachedMemberships : claimMemberships;
    const preferredOrgId = organizationSwitchingAllowed()
      ? readSelectedOrganization(sub)
      : null;
    const orgId = pickOrganizationId({
      preferredOrgId,
      primaryOrgId,
      membershipIds: memberships.map((item) => item.id),
      organizationBinding,
      envOrganizationId: logtoOrganizationId,
    });
    if (!orgId) {
      authContextDebug('organization resolution failed', {
        organizationBinding,
        primaryOrgId,
        membershipIds: memberships.map((item) => item.id),
        preferredOrgId,
        configuredOrgId: logtoOrganizationId ?? null,
      });
      return null;
    }
    authContextDebug('organization resolved', {
      orgId,
      organizationBinding,
      membershipIds: memberships.map((item) => item.id),
    });
    return {
      orgId,
      accessMode: 'fixed',
      availableOrgIds: memberships.length > 0 ? memberships.map((item) => item.id) : [orgId],
    };
  } catch (error) {
    authContextDebug('failed to read id token claims', {
      organizationBinding,
      error: error instanceof Error ? error.message : String(error),
    });
    return organizationBinding === 'env' && logtoOrganizationId
      ? { orgId: logtoOrganizationId, accessMode: 'fixed', availableOrgIds: [logtoOrganizationId] }
      : null;
  }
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
