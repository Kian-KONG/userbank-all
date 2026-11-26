import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { env } from '../../config/env.js';
import { streamChat } from '../chat/llm.client.js';
import type { ChatMessage, LLMStreamResult } from '../chat/types.js';
import { PRODUCT_MEDIA_EXTENSIONS, resolveUploadExtension } from '../../utils/upload-extension.js';

export async function uploadMedia(filename: string, filePath: string) {
  const ext = resolveUploadExtension(filename, PRODUCT_MEDIA_EXTENSIONS);
  const storedName = `${randomUUID()}.${ext}`;
  const buffer = await readFile(filePath);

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
  options?: { temperature?: number },
): Promise<LLMStreamResult> {
  return streamChat(env.LLM_API_URL, env.LLM_API_KEY, env.LLM_MODEL, messages, {
    temperature: options?.temperature,
  });
}
