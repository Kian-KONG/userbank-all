import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { env } from '../../config/env.js';
import { request } from '../../plugins/httpClient.js';

export interface ParsedDocument {
  markdown: string;
  text: string;
}

interface MineruTaskPayload {
  task_id?: string;
  taskId?: string;
  status?: string;
  state?: string;
  message?: string;
  error?: string;
  data?: unknown;
  result?: unknown;
  results?: Record<string, { md_content?: string }>;
  md_content?: string;
  markdown?: string;
  full_md?: string;
  extract_result?: string;
  result_url?: string;
  download_url?: string;
  zip_url?: string;
}

const POLL_INTERVAL_MS = 2_000;
const POLL_TIMEOUT_MS = 3 * 60_000;

const TEXT_EXTS = new Set(['.txt', '.md', '.markdown', '.json', '.xml', '.csv', '.log']);

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const filename = filePath.split('/').pop() || 'document';
  const fileBuffer = await readFile(filePath);

  const ext = extname(filename).toLowerCase();

  if (TEXT_EXTS.has(ext)) {
    const content = fileBuffer.toString('utf-8');
    const wrapped = ext === '.md' || ext === '.markdown' ? content : `# ${filename}\n\n${content}`;
    return { markdown: wrapped, text: stripMarkdown(wrapped) };
  }

  const form = new FormData();
  form.set('file', new Blob([fileBuffer], { type: 'application/octet-stream' }), filename);
  form.set('file_name', filename);
  form.set('mode', resolveMineruMode(fileBuffer.byteLength));

  const initial = await postMineruForm('/api/v1/agent/parse/file', form);
  return await resolveParsedDocument(initial);
}

function resolveMineruMode(fileSizeBytes: number): 'agent' | 'precision' {
  if (env.MINERU_MODE === 'agent' || env.MINERU_MODE === 'precision') {
    return env.MINERU_MODE;
  }
  return fileSizeBytes <= 10 * 1024 * 1024 ? 'agent' : 'precision';
}

async function postMineruForm(path: string, form: FormData): Promise<MineruTaskPayload> {
  const res = await fetch(`${trimTrailingSlash(env.MINERU_API_URL)}${path}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.MINERU_API_KEY}`,
    },
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`MinerU request failed (${res.status}): ${text}`);
  }

  return await res.json() as MineruTaskPayload;
}

async function resolveParsedDocument(payload: MineruTaskPayload): Promise<ParsedDocument> {
  const completed = tryExtractMarkdown(payload);
  if (completed) {
    return completed;
  }

  const directArchiveUrl = getArchiveUrl(payload);
  if (directArchiveUrl) {
    return await downloadArchiveResult(directArchiveUrl);
  }

  const taskId = payload.task_id ?? payload.taskId;
  if (!taskId) {
    throw new Error(payload.error || payload.message || 'MinerU response did not include markdown or task_id');
  }

  const startedAt = Date.now();
  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    const polled = await pollTask(taskId);
    const parsed = tryExtractMarkdown(polled);
    if (parsed) {
      return parsed;
    }

    const archiveUrl = getArchiveUrl(polled);
    if (archiveUrl) {
      return await downloadArchiveResult(archiveUrl);
    }

    const status = String(polled.status ?? polled.state ?? '').toLowerCase();
    if (status && ['failed', 'error', 'cancelled'].includes(status)) {
      throw new Error(polled.error || polled.message || `MinerU task failed with status ${status}`);
    }

    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  throw new Error(`MinerU task ${taskId} timed out after ${POLL_TIMEOUT_MS}ms`);
}

async function pollTask(taskId: string): Promise<MineruTaskPayload> {
  const { data } = await request<MineruTaskPayload>(
    `${trimTrailingSlash(env.MINERU_API_URL)}/api/v4/extract/task/${taskId}`,
    {
      headers: {
        'Authorization': `Bearer ${env.MINERU_API_KEY}`,
      },
      retries: 0,
      timeout: 30_000,
    },
  );

  return data;
}

function tryExtractMarkdown(payload: MineruTaskPayload): ParsedDocument | null {
  const markdown = extractMarkdown(payload);
  if (!markdown) return null;
  return { markdown, text: stripMarkdown(markdown) };
}

function extractMarkdown(payload: MineruTaskPayload): string {
  const candidates: unknown[] = [
    payload.md_content,
    payload.markdown,
    payload.full_md,
    payload.extract_result,
    payload.result,
    payload.data,
  ];

  if (payload.results) {
    candidates.push(...Object.values(payload.results).map(result => result?.md_content));
  }

  for (const candidate of candidates) {
    const markdown = findMarkdown(candidate);
    if (markdown) return markdown;
  }

  return '';
}

function findMarkdown(candidate: unknown): string {
  if (!candidate) return '';
  if (typeof candidate === 'string') {
    return candidate.includes('#') || candidate.includes('\n') ? candidate : '';
  }
  if (Array.isArray(candidate)) {
    for (const item of candidate) {
      const markdown = findMarkdown(item);
      if (markdown) return markdown;
    }
    return '';
  }
  if (typeof candidate === 'object') {
    for (const value of Object.values(candidate as Record<string, unknown>)) {
      const markdown = findMarkdown(value);
      if (markdown) return markdown;
    }
  }
  return '';
}

function getArchiveUrl(payload: MineruTaskPayload): string {
  const candidates = [
    payload.result_url,
    payload.download_url,
    payload.zip_url,
  ];

  const nested = [payload.result, payload.data];
  for (const candidate of nested) {
    if (candidate && typeof candidate === 'object') {
      const record = candidate as Record<string, unknown>;
      candidates.push(
        typeof record.result_url === 'string' ? record.result_url : undefined,
        typeof record.download_url === 'string' ? record.download_url : undefined,
        typeof record.zip_url === 'string' ? record.zip_url : undefined,
        typeof record.full_zip_url === 'string' ? record.full_zip_url : undefined,
      );
    }
  }

  return candidates.find((value): value is string => typeof value === 'string' && value.startsWith('http')) ?? '';
}

async function downloadArchiveResult(url: string): Promise<ParsedDocument> {
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`MinerU result download failed (${res.status}): ${text}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const zip = new AdmZip(buffer);
  const markdownEntry = zip.getEntries()
    .filter(entry => !entry.isDirectory && /\.(md|markdown)$/i.test(entry.entryName))
    .sort((a, b) => b.header.size - a.header.size)[0];

  if (!markdownEntry) {
    throw new Error('MinerU archive did not contain a markdown result');
  }

  const markdown = zip.readAsText(markdownEntry, 'utf8').trim();
  if (!markdown) {
    throw new Error('MinerU archive markdown result was empty');
  }

  return { markdown, text: stripMarkdown(markdown) };
}

function trimTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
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
