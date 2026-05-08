import { stat } from 'node:fs/promises';
import { env } from '../../config/env.js';

interface MineruResponse {
  markdown: string;
  content?: string;
  [key: string]: unknown;
}

export interface ParsedDocument {
  markdown: string;
  text: string;
}

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const fileBuffer = await import('node:fs/promises').then(m => m.readFile(filePath));
  const blob = new Blob([fileBuffer], { type: 'application/octet-stream' });
  const filename = filePath.split('/').pop() || 'document';

  const formData = new FormData();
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
  const markdown = data.markdown ?? data.content ?? '';
  const text = stripMarkdown(markdown);

  return { markdown, text };
}

function stripMarkdown(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*{1,3}|_{1,3}|`{1,3}|~~)(.*?)\1/g, '$2')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/>\s+/gm, '')
    .replace(/[-*+]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
