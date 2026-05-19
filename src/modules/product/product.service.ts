import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../../config/env.js';
import { streamChat } from '../chat/llm.client.js';
import type { ChatMessage, LLMStreamResult } from '../chat/types.js';

export async function uploadMedia(filename: string, filePath: string) {
  const mediaDir = join(process.cwd(), 'data', 'media');
  await mkdir(mediaDir, { recursive: true });

  const ext = filename.split('.').pop() || 'bin';
  const storedName = `${randomUUID()}.${ext}`;
  const destPath = join(mediaDir, storedName);

  const buffer = await readFile(filePath);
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
