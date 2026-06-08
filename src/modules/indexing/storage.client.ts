import { isOssEnabled, getOssClient } from '../../plugins/oss.js';
import { writeFileSync, mkdirSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const LOCAL_STORAGE = join(process.cwd(), 'data', 'markdown');

function objectKey(docId: string, groupId?: string | null): string {
  if (groupId) {
    return `orgs/${groupId}/markdown/${docId}/raw.md`;
  }
  return `markdown/${docId}/raw.md`;
}

function localPath(docId: string, groupId?: string | null): string {
  if (groupId) {
    return join(LOCAL_STORAGE, groupId, `${docId}.md`);
  }
  return join(LOCAL_STORAGE, `${docId}.md`);
}

export async function uploadMarkdown(
  docId: string,
  markdown: string,
  groupId?: string | null,
): Promise<string> {
  if (!isOssEnabled()) {
    const path = localPath(docId, groupId);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, markdown, 'utf-8');
    return groupId ? `local://${groupId}/${docId}` : `local://${docId}`;
  }
  const client = getOssClient();
  const key = objectKey(docId, groupId);
  await client.put(key, Buffer.from(markdown, 'utf-8'));
  return key;
}

export async function getMarkdown(docId: string, groupId?: string | null): Promise<string> {
  if (!isOssEnabled()) {
    const path = localPath(docId, groupId);
    if (!existsSync(path)) throw new Error(`Markdown not found: ${docId}`);
    return readFileSync(path, 'utf-8');
  }
  const client = getOssClient();
  const key = objectKey(docId, groupId);
  const result = await client.get(key);
  return result.content.toString('utf-8');
}

export async function deleteMarkdown(docId: string, groupId?: string | null): Promise<void> {
  if (!isOssEnabled()) {
    const path = localPath(docId, groupId);
    if (existsSync(path)) unlinkSync(path);
    return;
  }
  const client = getOssClient();
  const key = objectKey(docId, groupId);
  await client.delete(key).catch(() => {});
}
