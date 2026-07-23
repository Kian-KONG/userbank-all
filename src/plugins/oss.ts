import { env } from '../config/env.js';
import OSS from 'ali-oss';

let _ossClient: OSS | null = null;

export function isOssEnabled(): boolean {
  const bucket = env.OSS_BUCKET?.trim() ?? '';
  const accessKeyId = env.OSS_ACCESS_KEY_ID?.trim() ?? '';
  if (!bucket || !accessKeyId) return false;
  // Treat template placeholders as unset so local disk is used.
  if (bucket.startsWith('<') || accessKeyId.startsWith('<')) return false;
  return true;
}

function assertOssCredentials(): void {
  const accessKeyId = env.OSS_ACCESS_KEY_ID?.trim() ?? '';
  const securityToken = env.OSS_SECURITY_TOKEN?.trim() ?? '';
  if (accessKeyId.startsWith('STS.') && !securityToken) {
    throw new Error(
      'OSS_ACCESS_KEY_ID is an STS temporary credential; set OSS_SECURITY_TOKEN (or OSS_SECURITY_TOKEN_FILE).',
    );
  }
}

/** Alias for isOssEnabled — used by avatar routes. */
export const hasOssEnabled = isOssEnabled;

export function getOssClient(): OSS {
  if (!_ossClient) {
    assertOssCredentials();
    const securityToken = env.OSS_SECURITY_TOKEN?.trim();
    _ossClient = new OSS({
      region: env.OSS_REGION!,
      bucket: env.OSS_BUCKET!,
      accessKeyId: env.OSS_ACCESS_KEY_ID!,
      accessKeySecret: env.OSS_ACCESS_KEY_SECRET!,
      ...(securityToken ? { stsToken: securityToken } : {}),
      endpoint: env.OSS_ENDPOINT || undefined,
    });
  }
  return _ossClient;
}

const OSS_PROBE_KEY = 'knowledge/_healthcheck/probe.txt';

/** Verify OSS bucket accessibility — used by health check. */
export async function checkOssConnectivity(): Promise<void> {
  if (!isOssEnabled()) return;
  const client = getOssClient();
  // ali-oss has no headBucket (AWS SDK); put+delete proves bucket read/write access.
  await client.put(OSS_PROBE_KEY, Buffer.from('ok'));
  await client.delete(OSS_PROBE_KEY);
}
