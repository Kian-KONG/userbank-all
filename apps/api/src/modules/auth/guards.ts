import type { FastifyReply } from 'fastify';
import { canWriteKnowledge } from '../../plugins/db/seed-manifest.js';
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

export function canAccessConversation(
  conversation: { groupId: string | null | undefined; userId?: string | null },
  orgId: string,
  userSub: string,
): boolean {
  if (!hasGroupAccess(conversation.groupId, orgId)) {
    return false;
  }
  return conversation.userId === userSub;
}

export function canReadPersonaResource(
  persona: { source?: string | null; groupId: string | null | undefined; userId?: string | null },
  orgId: string,
  userSub: string,
): boolean {
  if (!hasGroupAccess(persona.groupId, orgId)) {
    return false;
  }
  if (persona.source === 'seed') {
    return true;
  }
  return persona.userId === userSub;
}

export function canWritePersonaResource(
  persona: { source?: string | null; groupId: string | null | undefined; userId?: string | null },
  orgId: string,
  userSub: string,
): boolean {
  if (!canReadPersonaResource(persona, orgId, userSub)) {
    return false;
  }
  if (persona.source === 'seed') {
    return false;
  }
  return persona.userId === userSub;
}

/**
 * Guard for file upload routes. Returns the orgId on success, or null after
 * sending 403. Allows upload only for knowledge writers (org allowlist or env).
 */
export async function requireFileUpload(
  user: LogtoUser,
  reply: FastifyReply,
): Promise<string | null> {
  const orgId = requireOrgId(user, reply);
  if (!orgId) {
    return null;
  }
  if (!(await canWriteKnowledge(orgId, user.sub))) {
    reply.status(403).send({ error: 'FILE_UPLOAD_DISABLED' });
    return null;
  }
  return orgId;
}
