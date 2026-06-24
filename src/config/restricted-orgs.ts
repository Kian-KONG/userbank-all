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

export async function isFileUploadDisabled(orgId: string): Promise<boolean> {
  if (!orgId || !orgId.trim()) return false;
  const { uploadDisabledIds } = await getRestrictedOrgs();
  return uploadDisabledIds.has(orgId.trim());
}

export function resetRestrictedOrgsCache(): void {
  cached = null;
}
