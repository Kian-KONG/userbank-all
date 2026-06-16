import type { FastifyReply } from 'fastify';
import { resolveOrgFeatures, resolveOrgContext, type OrgContext } from './org-features.js';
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

export {
  resolveOrgContext,
  resolveOrgFeatures,
  type OrgContext,
  type OrgFeatures,
} from './org-features.js';

export type { OrgLifecycleStatus } from './org-lifecycle.js';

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

/**
 * Resolve and return the full OrgContext (orgId + lifecycle status + features).
 * Sends 403 if no org context, otherwise returns the context for the caller to use.
 */
export async function requireOrgContext(
  user: LogtoUser,
  reply: FastifyReply,
): Promise<OrgContext | null> {
  const orgId = requireOrgId(user, reply);
  if (!orgId) {
    return null;
  }
  return resolveOrgContext(orgId);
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

export type KnowledgeUploadDenialReason = 'feature_disabled' | 'trial_expired';

export type KnowledgeUploadDecision =
  | { allowed: true }
  | { allowed: false; reason: KnowledgeUploadDenialReason };

/**
 * Pure policy: can this org context perform a knowledge upload?
 * Exported for unit testing; the route-level `requireKnowledgeUpload` is a
 * thin wrapper that maps the result to a 403 reply.
 */
export function evaluateKnowledgeUpload(ctx: OrgContext): KnowledgeUploadDecision {
  if (ctx.status === 'expired') {
    return { allowed: false, reason: 'trial_expired' };
  }
  if (!ctx.features.knowledgeUpload) {
    return { allowed: false, reason: 'feature_disabled' };
  }
  return { allowed: true };
}

/**
 * Knowledge upload guard. Reuses the org context so status + features are resolved once.
 * Use this on write paths (POST /documents/upload, etc.) so trial orgs can still
 * browse / chat over the seeded library without being able to upload.
 *
 * Effective status `expired` (i.e. trial whose `trial_ends_at` has passed) is
 * treated as read-only even if no manifest override exists.
 */
export async function requireKnowledgeUpload(
  user: LogtoUser,
  reply: FastifyReply,
): Promise<OrgContext | null> {
  const ctx = await requireOrgContext(user, reply);
  if (!ctx) {
    return null;
  }
  const decision = evaluateKnowledgeUpload(ctx);
  if (!decision.allowed) {
    if (decision.reason === 'trial_expired') {
      reply.status(403).send({
        error: 'TRIAL_EXPIRED',
        feature: 'knowledgeUpload',
      });
    } else {
      reply.status(403).send({ error: 'FEATURE_NOT_AVAILABLE', feature: 'knowledgeUpload' });
    }
    return null;
  }
  return ctx;
}
