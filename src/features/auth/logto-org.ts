export {
  buildFixedOrganizationContext,
  createOrganizationContextResolver,
  extractOrgIdsFromClaims,
  extractPrimaryOrgIdFromClaims,
  pickFixedOrganizationId,
  resolveOrganizationContext,
  type OrganizationAccessMode,
  type OrganizationContext,
  type OrganizationContextResolver,
} from '@/features/auth/organization-context';

import { resolveOrganizationContext } from '@/features/auth/organization-context';

/** Returns the fixed BU org id used for API token acquisition. */
export async function resolveOrganizationId(
  getIdTokenClaims: () => Promise<unknown>,
): Promise<string | null> {
  const context = await resolveOrganizationContext(getIdTokenClaims);
  return context?.orgId ?? null;
}
