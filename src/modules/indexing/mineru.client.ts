import { readFile, stat } from 'node:fs/promises';
import { env } from '../../config/env.js';

// --- Agent API (v1) types ---

interface AgentCreateResponse {
  code: number;
  msg: string;
  data: { task_id: string; file_url: string };
}

interface AgentResultResponse {
  code: number;
  msg: string;
  data: {
    task_id: string;
    state: string; // waiting-file | uploading | pending | running | done | failed
    markdown_url?: string;
    err_msg?: string;
    err_code?: number;
  };
}

// --- Precision API (v4) types ---

interface V4CreateResponse {
  code: number;
  msg: string;
  data: { batch_id: string; file_urls: string[] };
}

interface V4ResultFile {
  file_name: string;
  state: string;
  full_zip_url?: string;
  err_msg?: string;
}

interface V4ResultResponse {
  code: number;
  msg: string;
  data: {
    batch_id: string;
    extract_result: V4ResultFile[];
  };
}

export interface ParsedDocument {
  markdown: string;
  text: string;
}

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_TIME_MS = 300_000;
const AGENT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

const BASE_URL = env.MINERU_API_URL.replace(/\/$/, '');

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env.MINERU_API_KEY) {
    headers['Authorization'] = `Bearer ${env.MINERU_API_KEY}`;
  }
  return headers;
}

// --- Main entry point (auto-selects API based on file size) ---

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const fileStats = await stat(filePath);
  const filename = filePath.split('/').pop() || 'document';

  if (env.MINERU_MODE === 'agent') {
    return await parseViaAgent(filePath, filename);
  }
  if (env.MINERU_MODE === 'precision') {
    return await parseViaV4(filePath, filename);
  }

  if (fileStats.size <= AGENT_MAX_BYTES) {
    try {
      return await parseViaAgent(filePath, filename);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Agent API failed (${message}), falling back to precision API`);
      return await parseViaV4(filePath, filename);
    }
  }

  return await parseViaV4(filePath, filename);
}

// --- Agent API (v1) — small files ≤10MB / ≤20 pages, no token needed ---

async function parseViaAgent(filePath: string, filename: string): Promise<ParsedDocument> {
  const createUrl = `${BASE_URL}/api/v1/agent/parse/file`;
  const createBody = JSON.stringify({ file_name: filename });

  const createRes = await fetch(createUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: createBody,
  });

  if (!createRes.ok) {
    const text = await createRes.text();
    throw new Error(`Agent create error: ${createRes.status} ${text}`);
  }

  const createData = (await createRes.json()) as AgentCreateResponse;
  if (createData.code !== 0) {
    throw new Error(`Agent create failed: ${createData.msg}`);
  }

  const { task_id, file_url } = createData.data;

  const fileBuffer = await readFile(filePath);
  const putRes = await fetch(file_url, { method: 'PUT', body: fileBuffer });
  if (putRes.status !== 200) {
    throw new Error(`Agent file upload error: HTTP ${putRes.status}`);
  }

  const markdown = await pollAgent(task_id);
  const text = stripMarkdown(markdown);

  return { markdown, text };
}

async function pollAgent(taskId: string): Promise<string> {
  const pollUrl = `${BASE_URL}/api/v1/agent/parse/${taskId}`;
  const startedAt = Date.now();

  while (Date.now() - startedAt < MAX_POLL_TIME_MS) {
    await sleep(POLL_INTERVAL_MS);

    const res = await fetch(pollUrl);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Agent poll error: ${res.status} ${text}`);
    }

    const data = (await res.json()) as AgentResultResponse;
    if (data.code !== 0) {
      throw new Error(`Agent poll failed: ${data.msg}`);
    }

    const { state, markdown_url, err_msg } = data.data;

    if (state === 'done' && markdown_url) {
      const mdRes = await fetch(markdown_url);
      if (!mdRes.ok) {
        throw new Error(`Agent markdown download error: ${mdRes.status}`);
      }
      return await mdRes.text();
    }

    if (state === 'failed') {
      throw new Error(`Agent parsing failed: ${err_msg || 'unknown error'}`);
    }
  }

  throw new Error('Agent parsing timed out');
}

// --- Precision API (v4) — large files ≤200MB / ≤200 pages, token required ---

async function parseViaV4(filePath: string, filename: string): Promise<ParsedDocument> {
  const createUrl = `${BASE_URL}/api/v4/file-urls/batch`;
  const headers = authHeaders();

  const createBody = JSON.stringify({
    files: [{ name: filename }],
    model_version: 'vlm',
  });

  const createRes = await fetch(createUrl, { method: 'POST', headers, body: createBody });
  if (!createRes.ok) {
    const text = await createRes.text();
    throw new Error(`V4 batch create error: ${createRes.status} ${text}`);
  }

  const createData = (await createRes.json()) as V4CreateResponse;
  if (createData.code !== 0) {
    throw new Error(`V4 batch create failed: ${createData.msg}`);
  }

  const { batch_id, file_urls } = createData.data;

  const fileBuffer = await readFile(filePath);
  const putRes = await fetch(file_urls[0], { method: 'PUT', body: fileBuffer });
  if (putRes.status !== 200) {
    throw new Error(`V4 file upload error: HTTP ${putRes.status}`);
  }

  const markdown = await pollV4(batch_id, headers);
  const text = stripMarkdown(markdown);

  return { markdown, text };
}

async function pollV4(batchId: string, headers: Record<string, string>): Promise<string> {
  const pollUrl = `${BASE_URL}/api/v4/extract-results/batch/${batchId}`;
  const startedAt = Date.now();

  while (Date.now() - startedAt < MAX_POLL_TIME_MS) {
    await sleep(POLL_INTERVAL_MS);

    const res = await fetch(pollUrl, { headers });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`V4 poll error: ${res.status} ${text}`);
    }

    const data = (await res.json()) as V4ResultResponse;
    if (data.code !== 0) {
      throw new Error(`V4 poll failed: ${data.msg}`);
    }

    const fileResult = data.data.extract_result[0];
    if (fileResult.state === 'done' && fileResult.full_zip_url) {
      const zipRes = await fetch(fileResult.full_zip_url);
      if (!zipRes.ok) {
        throw new Error(`V4 zip download error: ${zipRes.status}`);
      }

      const zipBuffer = Buffer.from(await zipRes.arrayBuffer());
      return await extractMarkdownFromZip(zipBuffer);
    }

    if (fileResult.state === 'failed') {
      throw new Error(`V4 parsing failed: ${fileResult.err_msg || 'unknown error'}`);
    }
  }

  throw new Error('V4 parsing timed out');
}

async function extractMarkdownFromZip(zipBuffer: Buffer): Promise<string> {
  const AdmZip = (await import('adm-zip')).default;
  const zip = new AdmZip(zipBuffer);

  for (const entry of zip.getEntries()) {
    if (entry.entryName.endsWith('full.md')) return entry.getData().toString('utf-8');
  }

  for (const entry of zip.getEntries()) {
    if (entry.entryName.endsWith('.md')) return entry.getData().toString('utf-8');
  }

  throw new Error('No markdown file found in MinerU result zip');
}

// --- Shared ---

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
