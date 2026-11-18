import { writeFile, mkdir, readFile, unlink, readdir, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';

/** Strip optional vision-desc format marker from stored page text (legacy blobs). */
function stripVisionDescMarker(raw: string): string {
  return raw.replace(/^<!--vision-desc-v\d+-->\r?\n?/, '');
}

const PAGE_IMAGE_FILE_RE = /^page_(\d+)\.png$/;
const PAGE_DESC_FILE_RE = /^page_(\d+)\.desc\.txt$/;
const DOC_DESC_PATH_RE = /^([^/]+)\/chunks\/page_(\d+)\.desc\.txt$/;

const LOCAL_BASE = join(process.cwd(), 'data', 'knowledge');

/**
 * Storage path segments must be plain identifiers (org ids, UUIDs, local doc
 * ids). Reject anything that could escape LOCAL_BASE when joined (`..`, `/`,
 * `\`, null bytes, empty). Defense in depth: localWrite/localRead also verify
 * the resolved path stays inside LOCAL_BASE.
 */
const SAFE_STORAGE_SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function assertSafeStorageSegment(value: string, label: string): string {
  if (
    !value
    || value === '.'
    || value === '..'
    || !SAFE_STORAGE_SEGMENT_RE.test(value)
    || value.includes('..')
  ) {
    throw new Error(`Unsafe ${label} for knowledge storage: ${JSON.stringify(value)}`);
  }
  return value;
}

/** Resolve a storage key and verify it stays inside LOCAL_BASE. */
function resolveLocalPath(key: string): string {
  const base = resolve(LOCAL_BASE);
  const p = resolve(base, key);
  if (p !== base && !p.startsWith(base + sep)) {
    throw new Error(`Knowledge storage key escapes storage root: ${JSON.stringify(key)}`);
  }
  return p;
}

function prefixKey(groupId: string, documentId: string): string {
  assertSafeStorageSegment(groupId, 'groupId');
  assertSafeStorageSegment(documentId, 'documentId');
  return `knowledge/${groupId}/${documentId}`;
}

function groupPrefixKey(groupId: string): string {
  assertSafeStorageSegment(groupId, 'groupId');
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
  return `local://${imageKey(groupId, documentId, pageNumber)}`;
}

export function resolveChunkTextOssKey(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix = 'txt',
): string {
  return `local://${chunkKey(groupId, documentId, pageNumber, suffix)}`;
}

async function localWrite(key: string, content: Buffer | string): Promise<void> {
  const p = resolveLocalPath(key);
  await mkdir(join(p, '..'), { recursive: true });
  await writeFile(p, content);
}

/** Verify knowledge blobs can be stored on local disk. */
export async function checkKnowledgeStorage(): Promise<'local'> {
  await mkdir(LOCAL_BASE, { recursive: true });
  const probe = join(LOCAL_BASE, '._write_probe');
  try {
    await writeFile(probe, 'ok');
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Local knowledge storage is not writable (${LOCAL_BASE}): ${detail}. ` +
      'Ensure the /app/data volume is mounted and writable.',
    );
  } finally {
    await unlink(probe).catch(() => {});
  }
  return 'local';
}

async function localRead(key: string): Promise<Buffer> {
  const p = resolveLocalPath(key);
  if (!existsSync(p)) throw new Error(`File not found: ${p}`);
  return readFile(p);
}

async function localDeletePrefix(prefix: string): Promise<void> {
  const dir = resolveLocalPath(prefix);
  // Never allow deleting the storage root itself.
  if (dir === resolve(LOCAL_BASE)) {
    throw new Error('Refusing to delete knowledge storage root');
  }
  if (existsSync(dir)) {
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
  await localWrite(key, Buffer.from(content, 'utf-8'));
  return `local://${key}`;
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

export async function hasChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix = 'txt',
): Promise<boolean> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  return existsSync(resolveLocalPath(key));
}

export async function getChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix = 'txt',
): Promise<string> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  const buf = await localRead(key);
  return buf.toString('utf-8');
}

export async function listPageImageNumbers(
  groupId: string,
  documentId: string,
): Promise<number[]> {
  const imagesDir = `${prefixKey(groupId, documentId)}/images/`;
  const filenames = await listLocalDirectoryFilenames(imagesDir);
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
  const filenames = await listLocalDirectoryFilenames(chunksDir);
  return parsePageNumbersFromFiles(filenames, PAGE_DESC_FILE_RE);
}

async function listGroupDescChunkRelativePaths(groupId: string): Promise<string[]> {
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
    await localWrite(key, buffer);
    return `local://${key}`;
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
  return localRead(imageKey(groupId, documentId, pageNumber));
}

export async function getPageImageUrl(
  _groupId: string,
  _documentId: string,
  _pageNumber: number,
): Promise<string | null> {
  return null;
}

export function hasPageImage(
  groupId: string,
  documentId: string,
  pageNumber: number,
): boolean {
  return existsSync(resolveLocalPath(imageKey(groupId, documentId, pageNumber)));
}

export async function deleteDocumentFiles(
  groupId: string,
  documentId: string,
): Promise<void> {
  await localDeletePrefix(prefixKey(groupId, documentId));
}
