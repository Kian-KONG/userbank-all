import { resolveOrganizationContext } from '@/features/auth/organization-context';
import type { OrgMembership } from '@/features/auth/org-membership';

/** Returns the BU org id used for API token acquisition. */
export async function resolveOrganizationId(
  getIdTokenClaims: () => Promise<unknown>,
  extraMemberships: readonly OrgMembership[] = [],
): Promise<string | null> {
  const context = await resolveOrganizationContext(getIdTokenClaims, extraMemberships);
  return context?.orgId ?? null;
}
