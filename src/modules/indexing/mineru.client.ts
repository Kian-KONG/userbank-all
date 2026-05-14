import { readFile } from 'node:fs/promises';
import { env } from '../../config/env.js';

export interface ParsedDocument {
  markdown: string;
  text: string;
}

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const filename = filePath.split('/').pop() || 'document';
  const fileBuffer = await readFile(filePath);

  const form = new FormData();
  form.set('file', new Blob([fileBuffer], { type: 'application/octet-stream' }), filename);

  const res = await fetch(`${env.MINERU_LOCAL_URL}/parse`, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`MinerU parse failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { markdown: string; error?: string };
  if (data.error) throw new Error(data.error);

  return { markdown: data.markdown, text: stripMarkdown(data.markdown) };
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
