import { isOssEnabled, getOssClient } from '../../plugins/oss.js';
import { writeFileSync, mkdirSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const LOCAL_STORAGE = join(process.cwd(), 'data', 'markdown');

function objectKey(docId: string): string {
  return `markdown/${docId}/raw.md`;
}

function localPath(docId: string): string {
  return join(LOCAL_STORAGE, `${docId}.md`);
}

export async function uploadMarkdown(docId: string, markdown: string): Promise<string> {
  if (!isOssEnabled()) {
    mkdirSync(LOCAL_STORAGE, { recursive: true });
    writeFileSync(localPath(docId), markdown, 'utf-8');
    return `local://${docId}`;
  }
  const client = getOssClient();
  const key = objectKey(docId);
  await client.put(key, Buffer.from(markdown, 'utf-8'));
  return key;
}

export async function getMarkdown(docId: string): Promise<string> {
  if (!isOssEnabled()) {
    const path = localPath(docId);
    if (!existsSync(path)) throw new Error(`Markdown not found: ${docId}`);
    return readFileSync(path, 'utf-8');
  }
  const client = getOssClient();
  const key = objectKey(docId);
  const result = await client.get(key);
  return result.content.toString('utf-8');
}

export async function deleteMarkdown(docId: string): Promise<void> {
  if (!isOssEnabled()) {
    const path = localPath(docId);
    if (existsSync(path)) unlinkSync(path);
    return;
  }
  const client = getOssClient();
  const key = objectKey(docId);
  await client.delete(key).catch(() => {});
}
