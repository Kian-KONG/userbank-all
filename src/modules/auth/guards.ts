import type { FastifyReply } from 'fastify';
import { resolveOrgFeatures } from './org-features.js';
import {
  canAccessGroup,
  canAccessSeedOrGroup,
  resolveOrganizationScope,
  shouldFilterByGroupId,
  type OrganizationScope,
} from './organization-scope.js';
import type { LogtoUser } from './logto.js';

export {
  canAccessGroup,
  canAccessSeedOrGroup,
  resolveOrganizationScope,
  shouldFilterByGroupId,
  type OrganizationAccessMode,
  type OrganizationScope,
} from './organization-scope.js';

export function requireOrgId(user: LogtoUser, reply: FastifyReply): string | null {
  if (!user.orgId) {
    reply.status(403).send({ error: 'Organization context is required' });
    return null;
  }
  return user.orgId;
}

export function requireOrganizationScope(
  user: LogtoUser,
  reply: FastifyReply,
): OrganizationScope | null {
  const scope = resolveOrganizationScope(user);
  if (!scope) {
    reply.status(403).send({ error: 'Organization context is required' });
    return null;
  }
  return scope;
}

/** Fixed-tenant check used by current routes. Super-org should use canAccessGroup(scope, ...). */
export function hasGroupAccess(resourceGroupId: string | null | undefined, orgId: string): boolean {
  return canAccessGroup({ orgId, accessMode: 'fixed' }, resourceGroupId);
}

export function hasGroupAccessForUser(
  user: LogtoUser,
  resourceGroupId: string | null | undefined,
): boolean {
  const scope = resolveOrganizationScope(user);
  if (!scope) {
    return false;
  }
  return canAccessGroup(scope, resourceGroupId);
}

export function hasSeedOrGroupAccess(
  source: string | null | undefined,
  resourceGroupId: string | null | undefined,
  orgId: string,
): boolean {
  return canAccessSeedOrGroup({ orgId, accessMode: 'fixed' }, source, resourceGroupId);
}

export function hasSeedOrGroupAccessForUser(
  user: LogtoUser,
  source: string | null | undefined,
  resourceGroupId: string | null | undefined,
): boolean {
  const scope = resolveOrganizationScope(user);
  if (!scope) {
    return false;
  }
  return canAccessSeedOrGroup(scope, source, resourceGroupId);
}

export async function requireKnowledgeLibrary(
  user: LogtoUser,
  reply: FastifyReply,
): Promise<string | null> {
  const orgId = requireOrgId(user, reply);
  if (!orgId) {
    return null;
  }

  const features = await resolveOrgFeatures(orgId);
  if (!features.knowledgeLibrary) {
    reply.status(403).send({ error: 'FEATURE_NOT_AVAILABLE', feature: 'knowledgeLibrary' });
    return null;
  }

  return orgId;
}
