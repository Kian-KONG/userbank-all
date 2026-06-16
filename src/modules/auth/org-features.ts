import { env } from '../../config/env.js';
import { loadSeedManifest } from '../../plugins/db/seed-manifest.js';
import { resolveOrgContext as resolveOrgContextRow } from '../../plugins/org-repository.js';
import type { OrgLifecycleStatus } from './org-lifecycle.js';

export interface OrgFeatures {
  /**
   * Whether the org can browse / search the knowledge library.
   * Trial orgs may keep this true while disabling `knowledgeUpload`.
   */
  knowledgeLibrary: boolean;
  /**
   * Whether the org can upload new documents into the knowledge library.
   * Defaults to `knowledgeLibrary`. Trial orgs typically flip this to false
   * (read-only access to seed data) via the seed manifest.
   *
   * Also disabled when the org's effective status is `expired` — see
   * `requireKnowledgeUpload` in guards.ts.
   */
  knowledgeUpload: boolean;
}

type OrgFeatureManifest = {
  orgFeatures?: Record<string, { knowledgeLibrary?: boolean; knowledgeUpload?: boolean }>;
};

const DEFAULT_FEATURES: OrgFeatures = {
  knowledgeLibrary: true,
  knowledgeUpload: true,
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

export function isKnowledgeUploadDisabled(orgId: string): boolean {
  // Same env knob flips both. Per-org overrides come from the manifest below.
  return isKnowledgeLibraryDisabled(orgId);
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
  let knowledgeUpload = !isKnowledgeUploadDisabled(trimmed);

  const manifest = manifestOverride ?? await loadSeedManifest();
  const overrides = manifest?.orgFeatures?.[trimmed];
  if (overrides?.knowledgeLibrary === false) {
    knowledgeLibrary = false;
  }
  if (overrides?.knowledgeUpload === false) {
    knowledgeUpload = false;
  }

  return { knowledgeLibrary, knowledgeUpload };
}

/**
 * Combined view of an org: lifecycle status + feature flags.
 * Routed through `requireOrgContext` so every guard reads from the same place.
 */
export interface OrgContext {
  orgId: string;
  /** Effective status after applying trial-end expiration. */
  status: OrgLifecycleStatus;
  /** Raw DB status (pre-expiration). Useful for diagnostics in /me. */
  dbStatus: OrgLifecycleStatus;
  /** Trial end date, or null. */
  trialEndsAt: Date | null;
  features: OrgFeatures;
}

export async function resolveOrgContext(
  orgId: string,
  manifestOverride?: OrgFeatureManifest | null,
): Promise<OrgContext> {
  const trimmed = orgId.trim();

  if (!trimmed) {
    return {
      orgId: trimmed,
      status: 'active',
      dbStatus: 'active',
      trialEndsAt: null,
      features: { ...DEFAULT_FEATURES },
    };
  }

  const [row, features] = await Promise.all([
    resolveOrgContextRow(trimmed),
    resolveOrgFeatures(trimmed, manifestOverride),
  ]);

  if (!row) {
    return {
      orgId: trimmed,
      status: 'active',
      dbStatus: 'active',
      trialEndsAt: null,
      features,
    };
  }

  return {
    orgId: row.orgId,
    status: row.effectiveStatus,
    dbStatus: row.dbStatus,
    trialEndsAt: row.trialEndsAt,
    features,
  };
}
