import type { FastifyReply } from 'fastify';
import type { LogtoUser } from './logto.js';

export function requireOrgId(user: LogtoUser, reply: FastifyReply): string | null {
  if (!user.orgId) {
    reply.status(403).send({ error: 'Organization context is required' });
    return null;
  }
  return user.orgId;
}

export function hasGroupAccess(resourceGroupId: string | null | undefined, orgId: string): boolean {
  return Boolean(resourceGroupId) && resourceGroupId === orgId;
}

export function hasSeedOrGroupAccess(
  source: string | null | undefined,
  resourceGroupId: string | null | undefined,
  orgId: string,
): boolean {
  if (source === 'seed') return true;
  return hasGroupAccess(resourceGroupId, orgId);
}