import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../../config/env.js';
import type { OrganizationAccessMode } from '../../modules/auth/organization-scope.js';

export type SeedResource = 'personas' | 'products' | 'persona-chats' | 'group-chats';

type SeedManifestFile = {
  defaultPack?: string;
  orgPacks?: Record<string, string>;
  chatModelTestOrgs?: string[];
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
 * Orgs allowed to use the chat model lab (custom model / endpoint / API key).
 * Configured in seed/manifest.json chatModelTestOrgs or LOGTO_CHAT_MODEL_TEST_ORG_IDS.
 */
export function hasChatModelLabAccess(
  orgId: string,
  accessMode: OrganizationAccessMode = 'fixed',
  manifest?: SeedManifestFile | null,
): boolean {
  if (accessMode === 'all') return true;
  if (!orgId?.trim()) return false;
  return getChatModelTestOrgIds(manifest).has(orgId.trim());
}

export async function isChatModelLabEnabled(
  orgId: string,
  accessMode: OrganizationAccessMode = 'fixed',
): Promise<boolean> {
  const manifest = await loadSeedManifest();
  return hasChatModelLabAccess(orgId, accessMode, manifest);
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
  return join(process.cwd(), configured);
}
