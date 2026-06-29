import { isOssEnabled, getOssClient } from '../../../plugins/oss.js';
import { mkdir, readFile, writeFile, unlink, access } from 'node:fs/promises';
import { join } from 'node:path';
import { constants } from 'node:fs';
import type { DocumentSourceFormat } from './document-renderer.js';

const LOCAL_BASE = join(process.cwd(), 'data', 'knowledge');

function sourceKey(groupId: string, documentId: string, format: DocumentSourceFormat): string {
  return `knowledge/${groupId}/${documentId}/source/original.${format}`;
}

function localPath(key: string): string {
  return join(LOCAL_BASE, key);
}

export async function storeDocumentSource(
  groupId: string,
  documentId: string,
  buffer: Buffer,
  format: DocumentSourceFormat,
): Promise<string> {
  const key = sourceKey(groupId, documentId, format);
  if (!isOssEnabled()) {
    const path = localPath(key);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, buffer);
    return `local://${key}`;
  }
  const client = getOssClient();
  await client.put(key, buffer);
  return key;
}

export async function readDocumentSource(
  groupId: string,
  documentId: string,
  format: DocumentSourceFormat,
): Promise<Buffer | null> {
  const key = sourceKey(groupId, documentId, format);
  try {
    if (!isOssEnabled()) {
      await access(localPath(key), constants.F_OK);
      return readFile(localPath(key));
    }
    const client = getOssClient();
    const result = await client.get(key);
    return result.content as Buffer;
  } catch {
    return null;
  }
}

export async function deleteDocumentSource(
  groupId: string,
  documentId: string,
): Promise<void> {
  for (const ext of ['pdf', 'pptx'] as const) {
    const key = sourceKey(groupId, documentId, ext);
    try {
      if (!isOssEnabled()) {
        await unlink(localPath(key));
      } else {
        await getOssClient().delete(key);
      }
    } catch {
      // ignore missing source blobs
    }
  }
}
