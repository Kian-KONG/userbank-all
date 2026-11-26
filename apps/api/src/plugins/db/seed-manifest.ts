import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { env } from '../../config/env.js';
import type { OrganizationAccessMode } from '../../modules/auth/organization-scope.js';

export type SeedResource = 'personas' | 'products' | 'persona-chats' | 'group-chats';

/**
 * Unified org capability profile.
 * One org → one profile describing all feature toggles.
 */
export interface OrgProfile {
  /** Seed pack name (e.g. "eb", "default", "empty"). */
  pack: string;
  /** Whether the org can use the chat model lab (custom model / endpoint / key). */
  chatModelLab: boolean;
  /** Whether the org can upload knowledge files. */
  fileUpload: boolean;
  /**
   * Logto user `sub` ids allowed to write knowledge when `fileUpload` is false
   * (or in addition to open upload). Empty = no writer allowlist.
   */
  knowledgeWriters: string[];
  /** Optional human-readable label for logs / admin UI. */
  label?: string;
  /** Pages per Qwen vision API request for image indexing (1–10). */
  visionPagesPerRequest?: number;
}

export interface OrgProfileTemplate {
  pack?: string;
  chatModelLab?: boolean;
  fileUpload?: boolean;
  knowledgeWriters?: string[];
  label?: string;
  visionPagesPerRequest?: number;
}

export interface OrgProfileEntry {
  pack?: string;
  chatModelLab?: boolean;
  fileUpload?: boolean;
  knowledgeWriters?: string[];
  label?: string;
  visionPagesPerRequest?: number;
  /** Reference to a named template in `orgProfileTemplates`. */
  profile?: string;
}

type SeedManifestFile = {
  defaultPack?: string;
  orgPacks?: Record<string, string>;
  /**
   * @deprecated Org-level Model Lab allowlist. Ignored for access checks;
   * use `chatModelLabUsers` instead. Kept for older manifests.
   */
  chatModelTestOrgs?: string[];
  /** Logto user `sub` ids allowed to use Model Lab (any org). Empty = nobody. */
  chatModelLabUsers?: string[];
  /** Logto user `sub` ids allowed to upload/manage knowledge (any org). */
  knowledgeWriterUsers?: string[];
  /** Logto user `sub` ids allowed to reset org member passwords (any org). */
  passwordAdmins?: string[];
  /** Unified org capability profiles (new). */
  orgProfileTemplates?: Record<string, OrgProfileTemplate>;
  orgProfiles?: Record<string, OrgProfileEntry>;
};

export type { SeedManifestFile };

let cachedManifest: SeedManifestFile | null | undefined;

export function parseOrgPackOverrides(raw: string): Record<string, string> {
  const mapping: Record<string, string> = {};

  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;

    const separator = trimmed.includes('=') ? '=' : ':';
    const [orgId, packName] = trimmed.split(separator).map((part) => part.trim());
    if (!orgId || !packName) continue;
    mapping[orgId] = packName;
  }

  return mapping;
}

function getOrgPackOverrides(): Record<string, string> {
  const raw = process.env.LOGTO_SEED_ORG_PACKS ?? env.LOGTO_SEED_ORG_PACKS;
  return parseOrgPackOverrides(raw);
}

function getChatModelLabUserOverrides(): Set<string> {
  const raw = process.env.LOGTO_CHAT_MODEL_LAB_USER_IDS
    ?? env.LOGTO_CHAT_MODEL_LAB_USER_IDS
    ?? '';
  return new Set(
    raw.split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

function getChatModelLabUserIds(manifest?: SeedManifestFile | null): Set<string> {
  const ids = new Set(
    (manifest?.chatModelLabUsers ?? [])
      .map((id) => id.trim())
      .filter(Boolean),
  );
  for (const id of getChatModelLabUserOverrides()) {
    ids.add(id);
  }
  return ids;
}

function getGlobalKnowledgeWriterUserIds(manifest?: SeedManifestFile | null): Set<string> {
  const ids = new Set(
    (manifest?.knowledgeWriterUsers ?? ['prian6in9pnr', '8kwovp00wuwu'])
      .map((id) => id.trim())
      .filter(Boolean),
  );
  for (const id of env.LOGTO_KNOWLEDGE_WRITER_USER_IDS.split(',')) {
    const trimmed = id.trim();
    if (trimmed) ids.add(trimmed);
  }
  return ids;
}

/** @deprecated Org-level overrides; Model Lab is user-scoped now. */
function getChatModelTestOrgOverrides(): Set<string> {
  const raw = process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS
    ?? env.LOGTO_CHAT_MODEL_TEST_ORG_IDS
    ?? process.env.LOGTO_CHAT_MODEL_SWITCH_ORG_IDS
    ?? env.LOGTO_CHAT_MODEL_SWITCH_ORG_IDS;
  return new Set(
    raw.split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/** @deprecated Kept only for OrgProfile.chatModelLab resolution (display/legacy). */
function getChatModelTestOrgIds(manifest?: SeedManifestFile | null): Set<string> {
  const ids = new Set(
    (manifest?.chatModelTestOrgs ?? [])
      .map((id) => id.trim())
      .filter(Boolean),
  );
  for (const id of getChatModelTestOrgOverrides()) {
    ids.add(id);
  }
  return ids;
}

function getConfiguredDefaultPack(manifest?: SeedManifestFile | null): string {
  return manifest?.defaultPack?.trim()
    || (process.env.LOGTO_SEED_DEFAULT_PACK ?? env.LOGTO_SEED_DEFAULT_PACK).trim()
    || 'default';
}

export function hasExplicitOrgPackMapping(
  orgId: string,
  manifest?: SeedManifestFile | null,
): boolean {
  const envOverrides = getOrgPackOverrides();
  if (envOverrides[orgId]) {
    return true;
  }

  const fileMapping = manifest?.orgPacks ?? {};
  return Boolean(fileMapping[orgId]);
}

export function resolveSeedPackForOrg(orgId: string, manifest?: SeedManifestFile | null): string {
  const envOverrides = getOrgPackOverrides();
  if (envOverrides[orgId]) {
    return envOverrides[orgId];
  }

  const fileMapping = manifest?.orgPacks ?? {};
  if (fileMapping[orgId]) {
    return fileMapping[orgId];
  }

  return getConfiguredDefaultPack(manifest);
}

/**
 * Users allowed to use the chat model lab (custom model / endpoint / API key).
 * Configured in seed/manifest.json `chatModelLabUsers` or LOGTO_CHAT_MODEL_LAB_USER_IDS.
 * Super-org accessMode `all` always allowed. Orgs are not granted access by default.
 */
export function hasChatModelLabAccess(
  userSub: string,
  accessMode: OrganizationAccessMode = 'fixed',
  manifest?: SeedManifestFile | null,
): boolean {
  if (accessMode === 'all') return true;
  const id = userSub?.trim();
  if (!id) return false;
  return getChatModelLabUserIds(manifest).has(id);
}

export async function isChatModelLabEnabled(
  userSub: string,
  accessMode: OrganizationAccessMode = 'fixed',
): Promise<boolean> {
  const manifest = await loadSeedManifest();
  return hasChatModelLabAccess(userSub, accessMode, manifest);
}

function getPasswordAdminUserOverrides(): Set<string> {
  const raw = process.env.LOGTO_PASSWORD_ADMIN_USER_IDS
    ?? env.LOGTO_PASSWORD_ADMIN_USER_IDS
    ?? '';
  return new Set(
    raw.split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

function getPasswordAdminUserIds(manifest?: SeedManifestFile | null): Set<string> {
  const ids = new Set(
    (manifest?.passwordAdmins ?? [])
      .map((id) => id.trim())
      .filter(Boolean),
  );
  for (const id of getPasswordAdminUserOverrides()) {
    ids.add(id);
  }
  return ids;
}

export function hasPasswordAdminAccess(
  userSub: string,
  accessMode: OrganizationAccessMode = 'fixed',
  manifest?: SeedManifestFile | null,
): boolean {
  if (accessMode === 'all') return true;
  const id = userSub?.trim();
  if (!id) return false;
  return getPasswordAdminUserIds(manifest).has(id);
}

export async function isPasswordAdminEnabled(
  userSub: string,
  accessMode: OrganizationAccessMode = 'fixed',
): Promise<boolean> {
  const manifest = await loadSeedManifest();
  return hasPasswordAdminAccess(userSub, accessMode, manifest);
}

/** @deprecated Use hasChatModelLabAccess */
export const hasChatModelSwitchAccess = hasChatModelLabAccess;

/** @deprecated Use isChatModelLabEnabled */
export const isChatModelSwitchEnabled = isChatModelLabEnabled;

export async function loadSeedManifest(): Promise<SeedManifestFile | null> {
  if (cachedManifest !== undefined) {
    return cachedManifest;
  }

  const manifestPath = resolveManifestPath();
  try {
    const raw = await readFile(manifestPath, 'utf-8');
    cachedManifest = JSON.parse(raw) as SeedManifestFile;
  } catch {
    cachedManifest = null;
  }

  return cachedManifest;
}

export function resetSeedManifestCache(): void {
  cachedManifest = undefined;
}

export async function resolveSeedFileCandidates(
  orgId: string,
  resource: SeedResource,
): Promise<string[]> {
  const manifest = await loadSeedManifest();
  const pack = resolveSeedPackForOrg(orgId, manifest);
  const fileName = resource === 'personas'
    ? 'seed-personas.json'
    : resource === 'persona-chats'
      ? 'seed-persona-chats.json'
      : resource === 'group-chats'
        ? 'seed-group-chats.json'
        : 'seed-products.json';
  const cwd = process.cwd();
  const primary = join(cwd, 'seed', 'packs', pack, fileName);

  // Do not fall back to the default seed pack when an org is explicitly mapped to
  // empty (or any non-default pack). Otherwise "no seed" orgs would still get demo data.
  if (pack === 'empty' || hasExplicitOrgPackMapping(orgId, manifest)) {
    return [primary];
  }

  return [
    primary,
    join(cwd, 'seed', 'packs', 'default', fileName),
    join(cwd, 'seed', fileName),
    join(cwd, 'data', fileName),
  ];
}

export async function resolveSeedKnowledgeDir(orgId: string): Promise<string | null> {
  const manifest = await loadSeedManifest();
  const pack = resolveSeedPackForOrg(orgId, manifest);
  const dir = join(process.cwd(), 'seed', 'packs', pack, 'knowledge');
  try {
    const { stat } = await import('node:fs/promises');
    const s = await stat(dir);
    return s.isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

export async function resolveSeedPersonaDocsDir(orgId: string): Promise<string | null> {
  const manifest = await loadSeedManifest();
  const pack = resolveSeedPackForOrg(orgId, manifest);
  const dir = join(process.cwd(), 'seed', 'packs', pack, 'persona-docs');
  try {
    const { stat } = await import('node:fs/promises');
    const s = await stat(dir);
    return s.isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

export function isSafeSeedPackName(pack: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/.test(pack);
}

export function isSafeSeedAvatarFilename(filename: string): boolean {
  return !filename.includes('..') && !filename.includes('/') && !filename.includes('\\');
}

const SEED_AVATAR_FALLBACK_EXTS = ['.jpg', '.jpeg', '.webp', '.png', '.svg'];

/** Prefer the requested name, then common image extensions for legacy .svg URLs. */
export function seedAvatarFilenameCandidates(filename: string): string[] {
  const candidates = [filename];
  const match = filename.match(/^(.*)(\.[^.]+)$/);
  if (!match) return candidates;
  const [, base, ext] = match;
  for (const next of SEED_AVATAR_FALLBACK_EXTS) {
    if (next.toLowerCase() !== ext.toLowerCase()) {
      candidates.push(`${base}${next}`);
    }
  }
  return candidates;
}

export function buildSeedAvatarUrl(pack: string, filename: string): string {
  return `/api/persona-avatars/seed/${encodeURIComponent(pack)}/${encodeURIComponent(filename)}`;
}

export function resolveSeedAvatarFilePath(pack: string, filename: string): string {
  return join(process.cwd(), 'seed', 'assets', 'persona-avatars', 'packs', pack, filename);
}

function resolveManifestPath(): string {
  const configured = (process.env.LOGTO_SEED_MANIFEST_PATH ?? env.LOGTO_SEED_MANIFEST_PATH).trim();
  if (!configured) {
    return join(process.cwd(), 'seed', 'manifest.json');
  }
  return isAbsolute(configured) ? configured : join(process.cwd(), configured);
}

/* ────────────────────────────────────────────────────────────────────────── *
 * Unified org profile resolution
 *
 * Merges the three legacy config sources into one OrgProfile:
 *   1. Env overrides (LOGTO_SEED_ORG_PACKS, LOGTO_CHAT_MODEL_TEST_ORG_IDS)
 *   2. manifest.json orgProfiles (new, preferred)
 *   3. manifest.json orgPacks / chatModelTestOrgs (legacy)
 *   4. data/restricted-orgs.json uploadDisabled (legacy, hot-reloaded)
 *   5. defaults (pack=empty, chatModelLab=false, fileUpload=true)
 * ────────────────────────────────────────────────────────────────────────── */

const DEFAULT_PROFILE: OrgProfile = {
  pack: 'empty',
  chatModelLab: false,
  fileUpload: true,
  knowledgeWriters: [],
};

function normalizeKnowledgeWriters(raw: string[] | undefined): string[] {
  if (!raw?.length) return [];
  const seen = new Set<string>();
  const writers: string[] = [];
  for (const entry of raw) {
    const id = entry?.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    writers.push(id);
  }
  return writers;
}

/**
 * Resolve the org profile synchronously from the manifest + env.
 * `fileUpload` is resolved from the manifest only; for the full
 * resolution (including restricted-orgs.json) use `resolveOrgProfileForOrgAsync`.
 */
export function resolveOrgProfileForOrg(
  orgId: string,
  manifest?: SeedManifestFile | null,
): OrgProfile {
  const id = orgId?.trim();
  if (!id) return { ...DEFAULT_PROFILE };

  const templates = manifest?.orgProfileTemplates ?? {};
  const entry = manifest?.orgProfiles?.[id];
  const template = entry?.profile ? templates[entry.profile] : undefined;

  // --- pack: env > orgProfiles.pack > template.pack > orgPacks > defaultPack ---
  const envPacks = getOrgPackOverrides();
  const pack =
    envPacks[id]
    ?? entry?.pack
    ?? template?.pack
    ?? manifest?.orgPacks?.[id]
    ?? getConfiguredDefaultPack(manifest);

  // --- chatModelLab (legacy org flag; access is user-scoped via chatModelLabUsers) ---
  // Still resolved for profile completeness, but GET /me ignores it for gating.
  const envLabOrgs = getChatModelTestOrgIds(manifest);
  const chatModelLab = envLabOrgs.has(id)
    || Boolean(entry?.chatModelLab ?? template?.chatModelLab)
    || (manifest?.chatModelTestOrgs?.includes(id) ?? false);

  // --- fileUpload: manifest only (restricted-orgs.json resolved in async variant) ---
  const manifestDeclaredFileUpload = entry?.fileUpload !== undefined || template?.fileUpload !== undefined;
  const fileUpload = manifestDeclaredFileUpload
    ? Boolean(entry?.fileUpload ?? template?.fileUpload ?? true)
    : true;

  const label = entry?.label ?? template?.label;
  const visionPagesPerRequest = entry?.visionPagesPerRequest ?? template?.visionPagesPerRequest;
  // Entry writers replace template writers when the entry declares the field.
  const knowledgeWriters = normalizeKnowledgeWriters(
    entry?.knowledgeWriters !== undefined
      ? entry.knowledgeWriters
      : template?.knowledgeWriters,
  );

  return {
    pack,
    chatModelLab: Boolean(chatModelLab),
    fileUpload,
    knowledgeWriters,
    label,
    ...(visionPagesPerRequest !== undefined ? { visionPagesPerRequest } : {}),
  };
}

/** Whether `userSub` may upload or manage org knowledge (org allowlist or global env). */
export function isKnowledgeWriter(
  profile: Pick<OrgProfile, 'knowledgeWriters'>,
  userSub: string,
  manifest?: SeedManifestFile | null,
): boolean {
  const id = userSub?.trim();
  if (!id) return false;
  if (getGlobalKnowledgeWriterUserIds(manifest).has(id)) return true;
  return profile.knowledgeWriters.includes(id);
}

/** Whether the user may upload / write knowledge. Writers only (not open org upload). */
export async function canWriteKnowledge(orgId: string, userSub: string): Promise<boolean> {
  if (!env.KNOWLEDGE_UPLOAD_ENABLED) return false;
  const id = orgId?.trim();
  if (!id) return false;
  const manifest = await loadSeedManifest();
  const profile = await resolveOrgProfileForOrgAsync(id, manifest);
  return isKnowledgeWriter(profile, userSub, manifest);
}

/**
 * Full async resolution: falls back to data/restricted-orgs.json for
 * `fileUpload` when the manifest didn't explicitly declare it.
 */
export async function resolveOrgProfileForOrgAsync(
  orgId: string,
  manifest?: SeedManifestFile | null,
): Promise<OrgProfile> {
  const profile = resolveOrgProfileForOrg(orgId, manifest);

  const id = orgId?.trim();
  if (!id) return profile;

  const entry = manifest?.orgProfiles?.[id];
  const template = entry?.profile ? manifest?.orgProfileTemplates?.[entry.profile] : undefined;
  const manifestDeclaredFileUpload =
    entry?.fileUpload !== undefined || template?.fileUpload !== undefined;

  if (!manifestDeclaredFileUpload) {
    // Fallback to the legacy restricted-orgs.json file. We call the low-level
    // reader directly to avoid a circular import back into this module.
    const { getRestrictedOrgs } = await import('../../config/restricted-orgs.js');
    const { uploadDisabledIds } = await getRestrictedOrgs();
    profile.fileUpload = !uploadDisabledIds.has(id);
  }

  return profile;
}
