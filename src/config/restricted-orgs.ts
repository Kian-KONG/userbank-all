import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

interface RestrictedOrgsFile {
  uploadDisabled?: string[];
}

interface RestrictedOrgsState {
  ids: Set<string>;
  mtimeMs: number;
}

const DEFAULT_PATH = join(process.cwd(), 'data', 'restricted-orgs.json');

let cached: RestrictedOrgsState | null = null;

async function loadFromDisk(): Promise<RestrictedOrgsState> {
  const path = process.env.RESTRICTED_ORGS_PATH ?? DEFAULT_PATH;
  try {
    const [raw, stats] = await Promise.all([
      readFile(path, 'utf-8'),
      stat(path),
    ]);
    const parsed = JSON.parse(raw) as RestrictedOrgsFile;
    const ids = new Set(
      (parsed.uploadDisabled ?? [])
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    );
    return { ids, mtimeMs: stats.mtimeMs };
  } catch {
    return { ids: new Set(), mtimeMs: 0 };
  }
}

export async function getRestrictedOrgs(): Promise<RestrictedOrgsState> {
  const path = process.env.RESTRICTED_ORGS_PATH ?? DEFAULT_PATH;
  try {
    const stats = await stat(path);
    if (cached && stats.mtimeMs === cached.mtimeMs) {
      return cached;
    }
  } catch {
    if (cached) return cached;
    return { ids: new Set(), mtimeMs: 0 };
  }

  cached = await loadFromDisk();
  return cached;
}

export async function isFileUploadDisabled(orgId: string): Promise<boolean> {
  if (!orgId || !orgId.trim()) return false;
  const { ids } = await getRestrictedOrgs();
  return ids.has(orgId.trim());
}

export function resetRestrictedOrgsCache(): void {
  cached = null;
}
