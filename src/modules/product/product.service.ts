import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { env } from '../../config/env.js';
import { streamChat } from '../chat/llm.client.js';
import type { ChatMessage, LLMStreamResult } from '../chat/types.js';

export async function uploadMedia(filename: string, filePath: string) {
  const ext = filename.split('.').pop() || 'bin';
  const storedName = `${randomUUID()}.${ext}`;
  const buffer = await readFile(filePath);

  const ossKey = `media/${storedName}`;

  if (env.OSS_BUCKET && env.OSS_ACCESS_KEY_ID) {
    const OSS = (await import('ali-oss')).default;
    const client = new OSS({
      region: env.OSS_REGION!,
      bucket: env.OSS_BUCKET,
      accessKeyId: env.OSS_ACCESS_KEY_ID,
      accessKeySecret: env.OSS_ACCESS_KEY_SECRET!,
      endpoint: env.OSS_ENDPOINT || undefined,
    });
    await client.put(ossKey, buffer);

    const url = client.signatureUrl(ossKey, { expires: 86400 });

    return {
      mediaId: storedName.replace(/\.[^.]+$/, ''),
      filename: storedName,
      url,
      message: 'Media uploaded',
    };
  }

  // Local filesystem fallback
  const { mkdir, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const mediaDir = join(process.cwd(), 'data', 'media');
  await mkdir(mediaDir, { recursive: true });
  const destPath = join(mediaDir, storedName);
  await writeFile(destPath, buffer);

  return {
    mediaId: storedName.replace(/\.[^.]+$/, ''),
    filename: storedName,
    url: `/media/${storedName}`,
    message: 'Media uploaded',
  };
}

export async function analyzeProduct(
  messages: ChatMessage[],
  productId?: string,
): Promise<LLMStreamResult> {
  return streamChat(env.LLM_API_URL, env.LLM_API_KEY, env.LLM_MODEL, messages);
}
