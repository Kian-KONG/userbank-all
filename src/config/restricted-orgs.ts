import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

interface RestrictedOrgsFile {
  uploadDisabled?: string[];
}

interface RestrictedOrgsState {
  uploadDisabledIds: Set<string>;
  mtimeMs: number;
}

const DEFAULT_PATH = join(process.cwd(), 'data', 'restricted-orgs.json');

function resolveConfigPath(): string {
  return process.env.RESTRICTED_ORGS_PATH ?? DEFAULT_PATH;
}

async function readFileWithIds(path: string): Promise<RestrictedOrgsState> {
  const [raw, stats] = await Promise.all([
    readFile(path, 'utf-8'),
    stat(path),
  ]);
  const parsed = JSON.parse(raw) as RestrictedOrgsFile;
  const uploadDisabledIds = new Set(
    (parsed.uploadDisabled ?? [])
      .map((id) => id.trim())
      .filter((id) => id.length > 0),
  );
  return { uploadDisabledIds, mtimeMs: stats.mtimeMs };
}

const EMPTY_STATE: RestrictedOrgsState = {
  uploadDisabledIds: new Set(),
  mtimeMs: 0,
};

let cached: RestrictedOrgsState | null = null;

export async function getRestrictedOrgs(): Promise<RestrictedOrgsState> {
  const path = resolveConfigPath();

  try {
    const stats = await stat(path);
    if (cached && stats.mtimeMs === cached.mtimeMs) {
      return cached;
    }
  } catch {
    return cached ?? EMPTY_STATE;
  }

  try {
    cached = await readFileWithIds(path);
  } catch {
    cached = EMPTY_STATE;
  }
  return cached;
}

/**
 * Checks whether file upload is disabled for an org.
 *
 * Resolution order:
 *   1. manifest.json orgProfiles[orgId].fileUpload (if explicitly set)
 *   2. data/restricted-orgs.json uploadDisabled (hot-reloaded)
 *   3. default: allowed (false)
 */
export async function isFileUploadDisabled(orgId: string): Promise<boolean> {
  if (!orgId || !orgId.trim()) return false;

  // 1. Check manifest orgProfiles first (unified config source).
  const { loadSeedManifest, resolveOrgProfileForOrg } = await import('../plugins/db/seed-manifest.js');
  const manifest = await loadSeedManifest();
  const id = orgId.trim();
  const entry = manifest?.orgProfiles?.[id];
  const template = entry?.profile ? manifest?.orgProfileTemplates?.[entry.profile] : undefined;

  if (entry?.fileUpload !== undefined || template?.fileUpload !== undefined) {
    return !(entry?.fileUpload ?? template?.fileUpload ?? true);
  }

  // 2. Fallback to restricted-orgs.json.
  const { uploadDisabledIds } = await getRestrictedOrgs();
  return uploadDisabledIds.has(id);
}

export function resetRestrictedOrgsCache(): void {
  cached = null;
}
