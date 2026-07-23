import { isOssEnabled, getOssClient, checkOssConnectivity } from '../../../plugins/oss.js';
import { writeFile, mkdir, readFile, unlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

/** Strip optional vision-desc format marker from stored page text (legacy blobs). */
function stripVisionDescMarker(raw: string): string {
  return raw.replace(/^<!--vision-desc-v\d+-->\r?\n?/, '');
}

const PAGE_IMAGE_FILE_RE = /^page_(\d+)\.png$/;
const PAGE_DESC_FILE_RE = /^page_(\d+)\.desc\.txt$/;
const DOC_DESC_PATH_RE = /^([^/]+)\/chunks\/page_(\d+)\.desc\.txt$/;

const LOCAL_BASE = join(process.cwd(), 'data', 'knowledge');

function prefixKey(groupId: string, documentId: string): string {
  return `knowledge/${groupId}/${documentId}`;
}

function groupPrefixKey(groupId: string): string {
  return `knowledge/${groupId}`;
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

export function resolveChunkTextOssKey(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix = 'txt',
): string {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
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
    try {
      await checkOssConnectivity();
      return 'oss';
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.warn(`[knowledge-storage] OSS unavailable (${detail}); falling back to local disk`);
    }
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

function parsePageNumbersFromFiles(
  filenames: string[],
  pattern: RegExp,
): number[] {
  const pages = new Set<number>();
  for (const name of filenames) {
    const match = pattern.exec(name);
    if (match) pages.add(parseInt(match[1], 10));
  }
  return [...pages].sort((a, b) => a - b);
}

async function listLocalDirectoryFilenames(relativeDir: string): Promise<string[]> {
  const dir = join(LOCAL_BASE, relativeDir);
  if (!existsSync(dir)) return [];
  return readdir(dir);
}

async function listOssObjectNames(prefix: string): Promise<string[]> {
  const client = getOssClient() as unknown as Record<string, (...args: unknown[]) => Promise<{ objects?: Array<{ name: string }> }>>;
  const result = await client.list({ prefix, 'max-keys': 1000 }, {});
  return (result.objects ?? []).map(o => o.name.slice(prefix.length));
}

export async function hasChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix = 'txt',
): Promise<boolean> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  if (!isOssEnabled()) {
    return existsSync(join(LOCAL_BASE, key));
  }
  try {
    await getOssClient().get(key);
    return true;
  } catch {
    return false;
  }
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

export async function listPageImageNumbers(
  groupId: string,
  documentId: string,
): Promise<number[]> {
  const imagesDir = `${prefixKey(groupId, documentId)}/images/`;
  const filenames = isOssEnabled()
    ? await listOssObjectNames(imagesDir)
    : await listLocalDirectoryFilenames(imagesDir);
  return parsePageNumbersFromFiles(filenames, PAGE_IMAGE_FILE_RE);
}

export async function countPageImages(
  groupId: string,
  documentId: string,
): Promise<number> {
  const pages = await listPageImageNumbers(groupId, documentId);
  return pages.length;
}

export async function listDescIndexedPages(
  groupId: string,
  documentId: string,
): Promise<number[]> {
  const chunksDir = `${prefixKey(groupId, documentId)}/chunks/`;
  const filenames = isOssEnabled()
    ? await listOssObjectNames(chunksDir)
    : await listLocalDirectoryFilenames(chunksDir);
  return parsePageNumbersFromFiles(filenames, PAGE_DESC_FILE_RE);
}

async function listGroupDescChunkRelativePaths(groupId: string): Promise<string[]> {
  const groupPrefix = `${groupPrefixKey(groupId)}/`;
  if (isOssEnabled()) {
    return (await listOssObjectNames(groupPrefix)).filter(name => name.includes('/chunks/page_') && name.endsWith('.desc.txt'));
  }

  const groupDir = join(LOCAL_BASE, groupPrefixKey(groupId));
  if (!existsSync(groupDir)) return [];

  const docIds = await readdir(groupDir);
  const paths: string[] = [];
  for (const documentId of docIds) {
    const chunksDir = join(groupDir, documentId, 'chunks');
    if (!existsSync(chunksDir)) continue;
    const filenames = await readdir(chunksDir);
    for (const filename of filenames) {
      if (PAGE_DESC_FILE_RE.test(filename)) {
        paths.push(`${documentId}/chunks/${filename}`);
      }
    }
  }
  return paths;
}

export function countDescPathsInRange(
  relativePaths: string[],
  docs: Array<{ id: string; pageCount: number }>,
): Map<string, number> {
  if (docs.length === 0) return new Map();

  const pageLimits = new Map(docs.map(doc => [doc.id, doc.pageCount]));
  const counts = new Map<string, number>(docs.map(doc => [doc.id, 0]));

  for (const relativePath of relativePaths) {
    const match = DOC_DESC_PATH_RE.exec(relativePath);
    if (!match) continue;
    const documentId = match[1];
    const pageLimit = pageLimits.get(documentId);
    if (pageLimit === undefined) continue;
    const pageNumber = parseInt(match[2], 10);
    if (pageNumber >= 1 && pageNumber <= pageLimit) {
      counts.set(documentId, (counts.get(documentId) ?? 0) + 1);
    }
  }

  return counts;
}

export async function batchCountDescIndexedPagesInRange(
  groupId: string,
  docs: Array<{ id: string; pageCount: number }>,
): Promise<Map<string, number>> {
  if (docs.length === 0) return new Map();
  const relativePaths = await listGroupDescChunkRelativePaths(groupId);
  return countDescPathsInRange(relativePaths, docs);
}

export async function getDocumentPageFullText(
  doc: { sourceType: 'text' | 'image'; groupId: string },
  documentId: string,
  pageNumber: number,
): Promise<string> {
  const raw = await getChunkText(doc.groupId, documentId, pageNumber, pageTextSuffix(doc.sourceType));
  if (doc.sourceType === 'image') {
    return stripVisionDescMarker(raw);
  }
  return raw;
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
