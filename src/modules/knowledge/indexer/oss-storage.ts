import { isOssEnabled, getOssClient, checkOssConnectivity } from '../../../plugins/oss.js';
import { writeFile, mkdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

const LOCAL_BASE = join(process.cwd(), 'data', 'knowledge');

function prefixKey(groupId: string, documentId: string): string {
  return `knowledge/${groupId}/${documentId}`;
}

function chunkKey(groupId: string, documentId: string, pageNumber: number, suffix: string): string {
  return `${prefixKey(groupId, documentId)}/chunks/page_${String(pageNumber).padStart(3, '0')}.${suffix}`;
}

function imageKey(groupId: string, documentId: string, pageNumber: number): string {
  return `${prefixKey(groupId, documentId)}/images/page_${String(pageNumber).padStart(3, '0')}.png`;
}

export function resolveImageOssKey(
  groupId: string,
  documentId: string,
  pageNumber: number,
): string {
  const key = imageKey(groupId, documentId, pageNumber);
  return isOssEnabled() ? key : `local://${key}`;
}

async function localWrite(key: string, content: Buffer | string): Promise<void> {
  const p = join(LOCAL_BASE, key);
  await mkdir(join(p, '..'), { recursive: true });
  await writeFile(p, content);
}

/** Verify knowledge blobs can be stored (OSS or writable local directory). */
export async function checkKnowledgeStorage(): Promise<'oss' | 'local'> {
  if (isOssEnabled()) {
    await checkOssConnectivity();
    return 'oss';
  }

  await mkdir(LOCAL_BASE, { recursive: true });
  const probe = join(LOCAL_BASE, '._write_probe');
  try {
    await writeFile(probe, 'ok');
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Local knowledge storage is not writable (${LOCAL_BASE}): ${detail}. ` +
      'Ensure the /app/data volume is mounted and writable, or configure OSS_BUCKET + OSS_ACCESS_KEY_ID.',
    );
  } finally {
    await unlink(probe).catch(() => {});
  }
  return 'local';
}

async function localRead(key: string): Promise<Buffer> {
  const p = join(LOCAL_BASE, key);
  if (!existsSync(p)) throw new Error(`File not found: ${p}`);
  return readFile(p);
}

async function localDeletePrefix(prefix: string): Promise<void> {
  const dir = join(LOCAL_BASE, prefix);
  if (existsSync(dir)) {
    const { rm } = await import('node:fs/promises');
    await rm(dir, { recursive: true, force: true });
  }
}

export async function uploadChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  content: string,
  suffix = 'txt',
): Promise<string> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  if (!isOssEnabled()) {
    await localWrite(key, Buffer.from(content, 'utf-8'));
    return `local://${key}`;
  }
  const client = getOssClient();
  await client.put(key, Buffer.from(content, 'utf-8'));
  return key;
}

export function pageTextSuffix(sourceType: 'text' | 'image'): string {
  return sourceType === 'image' ? 'desc.txt' : 'txt';
}

export async function getChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix = 'txt',
): Promise<string> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  if (!isOssEnabled()) {
    const buf = await localRead(key);
    return buf.toString('utf-8');
  }
  const client = getOssClient();
  const result = await client.get(key);
  return result.content.toString('utf-8');
}

export async function getDocumentPageFullText(
  doc: { sourceType: 'text' | 'image'; groupId: string },
  documentId: string,
  pageNumber: number,
): Promise<string> {
  return getChunkText(doc.groupId, documentId, pageNumber, pageTextSuffix(doc.sourceType));
}

export async function uploadPageImage(
  groupId: string,
  documentId: string,
  pageNumber: number,
  buffer: Buffer,
): Promise<string> {
  const key = imageKey(groupId, documentId, pageNumber);
  try {
    if (!isOssEnabled()) {
      await localWrite(key, buffer);
      return `local://${key}`;
    }
    const client = getOssClient();
    await client.put(key, buffer);
    return key;
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
    const detail = err instanceof Error ? err.message : String(err);
    const suffix = code ? ` (${code})` : '';
    throw new Error(`Failed to store page ${pageNumber} image${suffix}: ${detail}`);
  }
}

export async function getPageImage(
  groupId: string,
  documentId: string,
  pageNumber: number,
): Promise<Buffer> {
  const key = imageKey(groupId, documentId, pageNumber);
  if (!isOssEnabled()) {
    return localRead(key);
  }
  const client = getOssClient();
  const result = await client.get(key);
  return result.content;
}

export async function getPageImageUrl(
  groupId: string,
  documentId: string,
  pageNumber: number,
): Promise<string | null> {
  if (!isOssEnabled()) {
    return null;
  }
  const key = imageKey(groupId, documentId, pageNumber);
  return getOssClient().signatureUrl(key, { expires: 3600 });
}

export function hasPageImage(
  groupId: string,
  documentId: string,
  pageNumber: number,
): boolean {
  const key = imageKey(groupId, documentId, pageNumber);
  if (!isOssEnabled()) {
    return existsSync(join(LOCAL_BASE, key));
  }
  return true;
}

export async function deleteDocumentFiles(
  groupId: string,
  documentId: string,
): Promise<void> {
  const prefix = prefixKey(groupId, documentId);
  if (!isOssEnabled()) {
    await localDeletePrefix(prefix);
    return;
  }
  const client = getOssClient() as Record<string, any>;
  const result = await client.list({ prefix, 'max-keys': 1000 }, {});
  if (result.objects && result.objects.length > 0) {
    await client.deleteMulti(result.objects.map((o: { name: string }) => o.name));
  }
}
