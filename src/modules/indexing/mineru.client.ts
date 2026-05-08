import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { env } from '../../config/env.js';

interface MineruResponse {
  content: string;
  [key: string]: unknown;
}

export async function parseDocument(filePath: string): Promise<string> {
  const formData = new FormData();
  const fileSize = await stat(filePath);
  const fileBuffer = await import('node:fs/promises').then(m => m.readFile(filePath));
  const blob = new Blob([fileBuffer], { type: 'application/octet-stream' });
  const filename = filePath.split('/').pop() || 'document';
  formData.append('file', blob, filename);

  const headers: Record<string, string> = {};
  if (env.MINERU_API_KEY) {
    headers['Authorization'] = `Bearer ${env.MINERU_API_KEY}`;
  }

  const response = await fetch(env.MINERU_API_URL, {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`MinerU API error: ${response.status} ${text}`);
  }

  const data = await response.json() as MineruResponse;
  return data.content;
}
