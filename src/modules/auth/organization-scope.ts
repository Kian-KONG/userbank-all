import type { LogtoUser } from './logto.js';

/**
 * fixed — access only rows where group_id matches the user's org (default).
 * all   — reserved for a future super-org / platform BU that can read every tenant.
 */
export type OrganizationAccessMode = 'fixed' | 'all';

export interface OrganizationScope {
  orgId: string;
  accessMode: OrganizationAccessMode;
}

export function resolveOrganizationScope(user: LogtoUser): OrganizationScope | null {
  if (!user.orgId) {
    return null;
  }

  return {
    orgId: user.orgId,
    accessMode: user.accessMode ?? 'fixed',
  };
}

/** Whether list/query layers should add a group_id filter. */
export function shouldFilterByGroupId(scope: OrganizationScope): boolean {
  return scope.accessMode === 'fixed';
}

export function canAccessGroup(
  scope: OrganizationScope,
  resourceGroupId: string | null | undefined,
): boolean {
  if (scope.accessMode === 'all') {
    return true;
  }
  return Boolean(resourceGroupId) && resourceGroupId === scope.orgId;
}

export function canAccessSeedOrGroup(
  scope: OrganizationScope,
  source: string | null | undefined,
  resourceGroupId: string | null | undefined,
): boolean {
  return canAccessGroup(scope, resourceGroupId);
}
