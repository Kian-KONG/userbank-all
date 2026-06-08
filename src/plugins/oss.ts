import { env } from '../config/env.js';
import OSS from 'ali-oss';

let _ossClient: OSS | null = null;

export function isOssEnabled(): boolean {
  return !!env.OSS_BUCKET && !!env.OSS_ACCESS_KEY_ID;
}

/** Alias for isOssEnabled — used by avatar routes. */
export const hasOssEnabled = isOssEnabled;

export function getOssClient(): OSS {
  if (!_ossClient) {
    _ossClient = new OSS({
      region: env.OSS_REGION!,
      bucket: env.OSS_BUCKET!,
      accessKeyId: env.OSS_ACCESS_KEY_ID!,
      accessKeySecret: env.OSS_ACCESS_KEY_SECRET!,
      endpoint: env.OSS_ENDPOINT || undefined,
    });
  }
  return _ossClient;
}

/** Verify OSS bucket accessibility — used by health check. */
export async function checkOssConnectivity(): Promise<void> {
  if (!isOssEnabled()) return;
  await getOssClient().headBucket(env.OSS_BUCKET!);
}
