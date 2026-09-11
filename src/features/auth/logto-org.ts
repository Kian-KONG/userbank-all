import { resolveOrganizationContext } from '@/features/auth/organization-context';

/** Returns the BU org id used for API token acquisition. */
export async function resolveOrganizationId(
  getIdTokenClaims: () => Promise<unknown>,
): Promise<string | null> {
  const context = await resolveOrganizationContext(getIdTokenClaims);
  return context?.orgId ?? null;
}
