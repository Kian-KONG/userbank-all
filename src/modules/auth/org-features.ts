import { env } from '../../config/env.js';
import { loadSeedManifest } from '../../plugins/db/seed-manifest.js';

export interface OrgFeatures {
  knowledgeLibrary: boolean;
}

type OrgFeatureManifest = {
  orgFeatures?: Record<string, { knowledgeLibrary?: boolean }>;
};

const DEFAULT_FEATURES: OrgFeatures = {
  knowledgeLibrary: true,
};

function parseDisabledOrgIds(raw: string): Set<string> {
  return new Set(
    raw.split(',').map((id) => id.trim()).filter(Boolean),
  );
}

function getEnvDisabledOrgIds(): Set<string> {
  const raw = process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS ?? env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS;
  return parseDisabledOrgIds(raw);
}

export function isKnowledgeLibraryDisabled(orgId: string): boolean {
  const trimmed = orgId.trim();
  if (!trimmed) {
    return false;
  }
  return getEnvDisabledOrgIds().has(trimmed);
}

export async function resolveOrgFeatures(
  orgId: string,
  manifestOverride?: OrgFeatureManifest | null,
): Promise<OrgFeatures> {
  const trimmed = orgId.trim();
  if (!trimmed) {
    return { ...DEFAULT_FEATURES };
  }

  let knowledgeLibrary = !isKnowledgeLibraryDisabled(trimmed);

  const manifest = manifestOverride ?? await loadSeedManifest();
  const overrides = manifest?.orgFeatures?.[trimmed];
  if (overrides?.knowledgeLibrary === false) {
    knowledgeLibrary = false;
  }

  return { knowledgeLibrary };
}
