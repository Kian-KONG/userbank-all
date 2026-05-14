import { readFile, stat } from 'node:fs/promises';
import { env } from '../../config/env.js';
import { request } from '../../plugins/httpClient.js';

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
    state: string;
    markdown_url?: string;
    err_msg?: string;
    err_code?: number;
  };
}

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
const AGENT_MAX_BYTES = 10 * 1024 * 1024;

const BASE_URL = (env.MINERU_API_URL ?? '').replace(/\/$/, '');

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const authHeaders = (): Record<string, string> =>
  env.MINERU_API_KEY ? { Authorization: `Bearer ${env.MINERU_API_KEY}` } : {};

// --- Main entry point ---

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const fileStats = await stat(filePath);
  const filename = filePath.split('/').pop() || 'document';

  if (env.MINERU_MODE === 'local') return parseViaLocal(filePath, filename);
  if (env.MINERU_MODE === 'agent') return parseViaAgent(filePath, filename);
  if (env.MINERU_MODE === 'precision') return parseViaV4(filePath, filename);

  if (fileStats.size <= AGENT_MAX_BYTES) {
    try {
      return await parseViaAgent(filePath, filename);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Agent API failed (${message}), falling back to precision API`);
      return await parseViaV4(filePath, filename);
    }
  }

  return parseViaV4(filePath, filename);
}

// --- Local (Docker CPU) ---

async function parseViaLocal(filePath: string, filename: string): Promise<ParsedDocument> {
  const fileBuffer = await readFile(filePath);

  const form = new FormData();
  form.set('file', new Blob([fileBuffer], { type: 'application/octet-stream' }), filename);

  const res = await fetch(`${env.MINERU_LOCAL_URL}/parse`, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Local MinerU parse failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { markdown: string; error?: string };
  if (data.error) throw new Error(data.error);

  return { markdown: data.markdown, text: stripMarkdown(data.markdown) };
}

// --- Shared upload + poll helpers ---

async function uploadFile(filePath: string, fileUrl: string): Promise<void> {
  const fileBuffer = await readFile(filePath);
  const res = await fetch(fileUrl, { method: 'PUT', body: fileBuffer });
  if (res.status !== 200) {
    throw new Error(`File upload to MinerU failed: HTTP ${res.status}`);
  }
}

async function pollForResult<T>(
  pollUrl: string,
  headers: Record<string, string>,
  label: string,
  extract: (data: any) => { done: boolean; result?: T; failed?: string },
): Promise<T> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < MAX_POLL_TIME_MS) {
    await sleep(POLL_INTERVAL_MS);

    const { data } = await request<any>(pollUrl, { headers, retries: 1 });

    if (data.code !== 0) {
      throw new Error(`${label} poll failed: ${data.msg}`);
    }

    const { done, result, failed } = extract(data);
    if (done && result !== undefined) return result;
    if (failed) throw new Error(`${label} parsing failed: ${failed}`);
  }

  throw new Error(`${label} parsing timed out`);
}

// --- Agent API (v1) ---

async function parseViaAgent(filePath: string, filename: string): Promise<ParsedDocument> {
  const { data } = await request<AgentCreateResponse>(
    `${BASE_URL}/api/v1/agent/parse/file`,
    { method: 'POST', body: JSON.stringify({ file_name: filename }) },
  );

  if (data.code !== 0) throw new Error(`Agent create failed: ${data.msg}`);

  const { task_id, file_url } = data.data;
  await uploadFile(filePath, file_url);

  const markdown = await pollForResult<string>(
    `${BASE_URL}/api/v1/agent/parse/${task_id}`,
    {},
    'Agent',
    (data: AgentResultResponse) => {
      const { state, markdown_url, err_msg } = data.data;
      if (state === 'done' && markdown_url) return { done: true, result: markdown_url };
      if (state === 'failed') return { done: true, failed: err_msg || 'unknown error' };
      return { done: false };
    },
  );

  // markdown is actually a URL - download it
  const mdRes = await fetch(markdown);
  if (!mdRes.ok) throw new Error(`Agent markdown download error: ${mdRes.status}`);
  const mdText = await mdRes.text();

  return { markdown: mdText, text: stripMarkdown(mdText) };
}

// --- Precision API (v4) ---

async function parseViaV4(filePath: string, filename: string): Promise<ParsedDocument> {
  const headers = { 'Content-Type': 'application/json', ...authHeaders() };

  const { data } = await request<V4CreateResponse>(
    `${BASE_URL}/api/v4/file-urls/batch`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ files: [{ name: filename }], model_version: 'vlm' }),
    },
  );

  if (data.code !== 0) throw new Error(`V4 batch create failed: ${data.msg}`);

  const { batch_id, file_urls } = data.data;
  await uploadFile(filePath, file_urls[0]);

  const zipUrl = await pollForResult<string>(
    `${BASE_URL}/api/v4/extract-results/batch/${batch_id}`,
    headers,
    'V4',
    (data: V4ResultResponse) => {
      const file = data.data.extract_result[0];
      if (file.state === 'done' && file.full_zip_url) return { done: true, result: file.full_zip_url };
      if (file.state === 'failed') return { done: true, failed: file.err_msg || 'unknown error' };
      return { done: false };
    },
  );

  const zipRes = await fetch(zipUrl);
  if (!zipRes.ok) throw new Error(`V4 zip download error: ${zipRes.status}`);

  const zipBuffer = Buffer.from(await zipRes.arrayBuffer());
  const markdown = await extractMarkdownFromZip(zipBuffer);

  return { markdown, text: stripMarkdown(markdown) };
}

// --- Zip extraction ---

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
