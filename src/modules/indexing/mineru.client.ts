import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { env } from '../../config/env.js';
import { request } from '../../plugins/httpClient.js';

export interface ParsedDocument {
  markdown: string;
  text: string;
}

interface MineruAgentUploadResponse {
  code: number;
  msg: string;
  data?: {
    task_id: string;
    file_url: string;
  };
}

interface MineruAgentPollResponse {
  code: number;
  msg: string;
  data?: {
    task_id: string;
    state: string;
    markdown_url?: string;
    err_msg?: string;
    err_code?: number;
    full_zip_url?: string;
  };
}

const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS = 5 * 60_000;

const TEXT_EXTS = new Set(['.txt', '.md', '.markdown', '.json', '.xml', '.csv', '.log']);

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const filename = filePath.split('/').pop() || 'document';
  const fileBuffer = await readFile(filePath);
  const fileSize = fileBuffer.byteLength;

  const ext = extname(filename).toLowerCase();

  if (TEXT_EXTS.has(ext)) {
    const content = fileBuffer.toString('utf-8');
    const wrapped = ext === '.md' || ext === '.markdown' ? content : `# ${filename}\n\n${content}`;
    return { markdown: wrapped, text: stripMarkdown(wrapped) };
  }

  if (fileSize <= 10 * 1024 * 1024) {
    return await parseViaAgentUpload(filename, fileBuffer);
  }

  throw new Error(
    `File ${filename} (${(fileSize / 1024 / 1024).toFixed(1)}MB) exceeds Agent API 10MB limit. ` +
    `Upload to a public URL and re-submit, or use a local MinerU instance.`
  );
}

async function parseViaAgentUpload(filename: string, fileBuffer: Buffer): Promise<ParsedDocument> {
  const base = trimTrailingSlash(env.MINERU_API_URL);

  const initBody: Record<string, unknown> = { file_name: filename };
  if (env.MINERU_MODE === 'precision') {
    return await parseViaPrecision(base, fileBuffer, filename);
  }

  const initRes = await fetch(`${base}/api/v1/agent/parse/file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(initBody),
  });

  if (!initRes.ok) {
    const text = await initRes.text();
    throw new Error(`MinerU init failed (${initRes.status}): ${text}`);
  }

  const init = await initRes.json() as MineruAgentUploadResponse;
  if (init.code !== 0 || !init.data?.file_url || !init.data?.task_id) {
    throw new Error(`MinerU init error: ${init.msg}`);
  }

  const putRes = await fetch(init.data.file_url, {
    method: 'PUT',
    body: fileBuffer,
  });

  if (!putRes.ok) {
    throw new Error(`MinerU file upload failed (${putRes.status})`);
  }

  const taskId = init.data.task_id;
  const startedAt = Date.now();

  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));

    const pollRes = await fetch(`${base}/api/v1/agent/parse/${taskId}`);
    if (!pollRes.ok) continue;

    const poll = await pollRes.json() as MineruAgentPollResponse;
    const state = poll.data?.state;

    if (state === 'done' && poll.data?.markdown_url) {
      const mdRes = await fetch(poll.data.markdown_url);
      if (!mdRes.ok) throw new Error(`MinerU markdown download failed (${mdRes.status})`);
      const markdown = await mdRes.text();
      return { markdown, text: stripMarkdown(markdown) };
    }

    if (state === 'failed') {
      throw new Error(poll.data?.err_msg || 'MinerU parsing failed');
    }
  }

  throw new Error(`MinerU task ${taskId} timed out after ${POLL_TIMEOUT_MS}ms`);
}

async function parseViaPrecision(
  base: string,
  fileBuffer: Buffer,
  filename: string,
): Promise<ParsedDocument> {
  const uploadBody = {
    files: [{ name: filename }],
    model_version: 'pipeline',
  };

  const batchRes = await fetch(`${base}/api/v4/file-urls/batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.MINERU_API_KEY}`,
    },
    body: JSON.stringify(uploadBody),
  });

  if (!batchRes.ok) {
    const text = await batchRes.text();
    throw new Error(`MinerU batch init failed (${batchRes.status}): ${text}`);
  }

  const batchData = await batchRes.json() as { code: number; msg: string; data?: { batch_id: string; file_urls: string[] } };
  if (batchData.code !== 0 || !batchData.data?.file_urls?.length) {
    throw new Error(`MinerU batch error: ${batchData.msg}`);
  }

  const fileUrl = batchData.data.file_urls[0];
  const putRes = await fetch(fileUrl, {
    method: 'PUT',
    body: fileBuffer,
  });
  if (!putRes.ok) throw new Error(`MinerU file upload failed (${putRes.status})`);

  const batchId = batchData.data.batch_id;
  const startedAt = Date.now();

  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));

    const pollRes = await fetch(`${base}/api/v4/extract-results/batch/${batchId}`, {
      headers: { 'Authorization': `Bearer ${env.MINERU_API_KEY}` },
    });
    if (!pollRes.ok) continue;

    const pollData = await pollRes.json() as {
      code: number;
      data?: { extract_result?: Array<{ state: string; full_zip_url?: string; err_msg?: string }> };
    };

    const result = pollData.data?.extract_result?.[0];
    if (!result) continue;

    if (result.state === 'done' && result.full_zip_url) {
      return await downloadZipMarkdown(result.full_zip_url);
    }
    if (result.state === 'failed') {
      throw new Error(result.err_msg || 'MinerU precision parsing failed');
    }
  }

  throw new Error(`MinerU batch ${batchId} timed out after ${POLL_TIMEOUT_MS}ms`);
}

async function downloadZipMarkdown(url: string): Promise<ParsedDocument> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`MinerU zip download failed (${res.status})`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const zip = new AdmZip(buffer);
  const markdownEntry = zip.getEntries()
    .filter(entry => !entry.isDirectory && /\.(md|markdown)$/i.test(entry.entryName))
    .sort((a, b) => b.header.size - a.header.size)[0];

  if (!markdownEntry) throw new Error('MinerU archive did not contain a markdown result');

  const markdown = zip.readAsText(markdownEntry, 'utf8').trim();
  if (!markdown) throw new Error('MinerU archive markdown result was empty');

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
