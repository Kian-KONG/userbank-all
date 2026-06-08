import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../../config/env.js';

export type SeedResource = 'personas' | 'products';

type SeedManifestFile = {
  defaultPack?: string;
  orgPacks?: Record<string, string>;
};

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

function getConfiguredDefaultPack(manifest?: SeedManifestFile | null): string {
  return manifest?.defaultPack?.trim()
    || (process.env.LOGTO_SEED_DEFAULT_PACK ?? env.LOGTO_SEED_DEFAULT_PACK).trim()
    || 'default';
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
  const fileName = resource === 'personas' ? 'seed-personas.json' : 'seed-products.json';
  const cwd = process.cwd();

  return [
    join(cwd, 'seed', 'packs', pack, fileName),
    join(cwd, 'seed', 'packs', 'default', fileName),
    join(cwd, 'seed', fileName),
    join(cwd, 'data', fileName),
  ];
}

function resolveManifestPath(): string {
  const configured = (process.env.LOGTO_SEED_MANIFEST_PATH ?? env.LOGTO_SEED_MANIFEST_PATH).trim();
  if (!configured) {
    return join(process.cwd(), 'seed', 'manifest.json');
  }
  return join(process.cwd(), configured);
}
