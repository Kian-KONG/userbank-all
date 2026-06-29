import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '../../../config/env.js';
import {
  resolveOrgProfileForOrg,
  type SeedManifestFile,
} from '../../../plugins/db/seed-manifest.js';

export const DEFAULT_VISION_PAGES_PER_REQUEST = 1;

function clampVisionPagesPerRequest(value: number): number {
  return Math.min(10, Math.max(1, value));
}

export { clampVisionPagesPerRequest };

function resolveManifestPath(): string {
  const configured = env.LOGTO_SEED_MANIFEST_PATH.trim();
  if (!configured) {
    return join(process.cwd(), 'seed', 'manifest.json');
  }
  return join(process.cwd(), configured);
}

function tryLoadManifestSync(): SeedManifestFile | null {
  try {
    const raw = readFileSync(resolveManifestPath(), 'utf-8');
    return JSON.parse(raw) as SeedManifestFile;
  } catch {
    return null;
  }
}

export function resolveVisionPagesPerRequest(groupId: string): number {
  let value = env.VISION_PAGES_PER_REQUEST;

  const manifest = tryLoadManifestSync();
  if (manifest) {
    const profile = resolveOrgProfileForOrg(groupId, manifest);
    if (profile.visionPagesPerRequest !== undefined) {
      value = profile.visionPagesPerRequest;
    }
  }

  return clampVisionPagesPerRequest(value);
}

/** HTTP timeout for a vision API call covering `pageCount` page(s) in one batch. */
export function visionRequestTimeoutMs(pageCount: number): number {
  const pages = Math.max(1, pageCount);
  const base = env.VISION_REQUEST_TIMEOUT_MS;
  const perExtraPage = Math.round(base * 0.75);
  return base + (pages - 1) * perExtraPage;
}
