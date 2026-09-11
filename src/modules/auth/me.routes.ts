import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { env } from '../../config/env.js';
import { CHAT_MODELS } from '../../config/chat-models.js';
import {
  canWriteKnowledge,
  isKnowledgeWriter,
  isChatModelLabEnabled,
  isPasswordAdminEnabled,
  loadSeedManifest,
  resolveOrgProfileForOrg,
  resolveOrgProfileForOrgAsync,
} from '../../plugins/db/seed-manifest.js';
import {
  getOrganization,
  isLogtoManagementConfigured,
  listUserOrganizations,
  type LogtoOrganization,
} from './logto-management.js';
import { pickOrgDisplayName } from './org-display-name.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }

    const manifest = await loadSeedManifest();
    const profile = await resolveOrgProfileForOrgAsync(user.orgId, manifest);

    // Model Lab is user-scoped (manifest chatModelLabUsers / env); not org-default.
    const canAccessChatModelLab = await isChatModelLabEnabled(user.sub, user.accessMode);
    const canResetOrgPasswords = await isPasswordAdminEnabled(user.sub, user.accessMode);

    const canManageOrgKnowledge = isKnowledgeWriter(profile, user.sub, manifest);

    // Knowledge library browsing is independent of upload permission.
    // `features.knowledgeLibrary` is kept for older web clients that gate
    // route access separately from upload controls.
    const canAccessKnowledgeLibrary = true;

    let orgName = pickOrgDisplayName({
      seedLabel: profile.label,
      logtoName: null,
    });
    if (!orgName) {
      orgName = await loadLogtoOrganizationName(user.orgId, request.log);
    }

    return reply.send({
      orgId: user.orgId,
      canUploadFiles: env.KNOWLEDGE_UPLOAD_ENABLED
        ? await canWriteKnowledge(user.orgId, user.sub)
        : false,
      orgFileUploadEnabled: env.KNOWLEDGE_UPLOAD_ENABLED ? profile.fileUpload : false,
      canManageOrgKnowledge: env.KNOWLEDGE_UPLOAD_ENABLED ? canManageOrgKnowledge : false,
      canAccessKnowledgeLibrary,
      knowledgeUploadDisabledReason: env.KNOWLEDGE_UPLOAD_ENABLED
        ? undefined
        : 'Knowledge upload is temporarily disabled. Content is ingested via SSH to userbank-rag.',
      features: {
        knowledgeLibrary: canAccessKnowledgeLibrary,
      },
      canEditSystemPrompt: user.accessMode === 'all',
      canAccessChatModelLab,
      canResetOrgPasswords,
      canSwitchChatModel: canAccessChatModelLab,
      chatModels: [...CHAT_MODELS],
      defaultLlmApiUrl: env.LLM_API_URL,
      orgName,
    });
  });

  app.get('/me/organizations', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const manifest = await loadSeedManifest();
    const logtoOrgs = await loadLogtoOrganizations(user.sub, request.log);
    return reply.send({
      organizations: decorateOrganizationNames(logtoOrgs, manifest),
    });
  });
}

async function loadLogtoOrganizations(
  userId: string,
  log: { warn: (payload: unknown, msg: string) => void },
): Promise<LogtoOrganization[]> {
  if (!isLogtoManagementConfigured()) return [];
  try {
    return await listUserOrganizations(userId);
  } catch (error) {
    log.warn({ err: error }, 'failed to load Logto organization names');
    return [];
  }
}

async function loadLogtoOrganizationName(
  orgId: string,
  log: { warn: (payload: unknown, msg: string) => void },
): Promise<string | null> {
  if (!isLogtoManagementConfigured()) return null;
  try {
    const org = await getOrganization(orgId);
    return org?.name?.trim() || null;
  } catch (error) {
    log.warn({ err: error, orgId }, 'failed to load Logto organization name');
    return null;
  }
}

function decorateOrganizationNames(
  logtoOrgs: LogtoOrganization[],
  manifest: Awaited<ReturnType<typeof loadSeedManifest>>,
): Array<{ id: string; name: string | null }> {
  return logtoOrgs.map((org) => ({
    id: org.id,
    name: pickOrgDisplayName({
      seedLabel: resolveOrgProfileForOrg(org.id, manifest).label,
      logtoName: org.name,
    }),
  }));
}
