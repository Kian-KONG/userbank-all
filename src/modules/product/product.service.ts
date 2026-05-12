import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { env } from '../../config/env.js';
import { streamChat } from '../chat/llm.client.js';
import type { ChatMessage, LLMStreamResult, ImageUrlContent } from '../chat/types.js';

const MEDIA_BASE = join(process.cwd(), 'data', 'media');

async function getPublicUrl(filename: string, filePath: string): Promise<string> {
  const destDir = join(MEDIA_BASE);
  await mkdir(destDir, { recursive: true });
  const destPath = join(destDir, filename);
  await writeFile(destPath, await readFile(filePath));
  // In production, return CDN/MinIO URL. For dev, return a relative note.
  return `/media/${filename}`;
}

export async function uploadMedia(filename: string, filePath: string) {
  const fs = await import('node:fs/promises');
  const mediaDir = join(process.cwd(), 'data', 'media');
  await mkdir(mediaDir, { recursive: true });

  const ext = filename.split('.').pop() || 'bin';
  const storedName = `${randomUUID()}.${ext}`;
  const destPath = join(mediaDir, storedName);

  const buffer = await fs.readFile(filePath);
  await fs.writeFile(destPath, buffer);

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
  // Direct multimodal LLM call — no RAG pipeline
  return streamChat(env.LLM_API_URL, env.LLM_API_KEY, env.LLM_MODEL, messages);
}
