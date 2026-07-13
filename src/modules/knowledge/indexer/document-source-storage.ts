import { isOssEnabled, getOssClient } from '../../../plugins/oss.js';
import { mkdir, readFile, writeFile, unlink, access } from 'node:fs/promises';
import { join } from 'node:path';
import { constants } from 'node:fs';
import type { DocumentSourceFormat } from './document-format.js';

const LOCAL_BASE = join(process.cwd(), 'data', 'knowledge');
const TEXT_SOURCE_EXTENSIONS = ['txt', 'md', 'html', 'htm', 'csv', 'json'] as const;
export type TextSourceExtension = typeof TEXT_SOURCE_EXTENSIONS[number];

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

function textSourceKey(groupId: string, documentId: string, ext: TextSourceExtension): string {
  return `knowledge/${groupId}/${documentId}/source/original.${ext}`;
}

export async function storeTextSource(
  groupId: string,
  documentId: string,
  buffer: Buffer,
  ext: TextSourceExtension,
): Promise<string> {
  const key = textSourceKey(groupId, documentId, ext);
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

export async function readTextSource(
  groupId: string,
  documentId: string,
  ext: TextSourceExtension,
): Promise<Buffer | null> {
  const key = textSourceKey(groupId, documentId, ext);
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

async function deleteSourceKey(key: string): Promise<void> {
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

export async function deleteDocumentSource(
  groupId: string,
  documentId: string,
): Promise<void> {
  // pdf is the only supported format; still delete legacy pptx blobs if present.
  for (const ext of ['pdf', 'pptx'] as const) {
    await deleteSourceKey(`knowledge/${groupId}/${documentId}/source/original.${ext}`);
  }
  for (const ext of TEXT_SOURCE_EXTENSIONS) {
    await deleteSourceKey(textSourceKey(groupId, documentId, ext));
  }
}
