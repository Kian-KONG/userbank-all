import { ProxyAgent, fetch as undiciFetch } from 'undici';
// DeepSeek is CN-hosted: always direct, never through the HK search proxy.
import { env } from '../../config/env.js';
import type { SearxngHit } from './searxng.client.js';

function searchProxyUrl(): string {
  return (env.SEARCH_HTTPS_PROXY || env.EXA_HTTPS_PROXY || '').trim();
}

let proxyAgent: ProxyAgent | undefined;

function dispatcher(): ProxyAgent | undefined {
  const proxy = searchProxyUrl();
  if (!proxy) return undefined;
  proxyAgent ??= new ProxyAgent(proxy);
  return proxyAgent;
}

async function proxiedFetch(url: string, init: Parameters<typeof undiciFetch>[1]) {
  const agent = dispatcher();
  return undiciFetch(url, {
    ...init,
    ...(agent ? { dispatcher: agent } : {}),
  });
}

function errorWithBody(label: string, status: number, text: string): Error {
  return new Error(`${label} failed (${status})${text ? `: ${text.slice(0, 200)}` : ''}`);
}

export function isTavilyConfigured(): boolean {
  return Boolean(env.TAVILY_API_KEY.trim());
}

export function isExaConfigured(): boolean {
  return Boolean(env.EXA_API_KEY.trim());
}

export function isDeepSeekConfigured(): boolean {
  return Boolean(env.DEEPSEEK_API_KEY.trim());
}

export function mapDeepSeekResults(payload: unknown, limit: number): SearxngHit[] {
  const cap = Math.min(Math.max(limit, 1), 10);
  const rows = (payload as { results?: unknown } | null)?.results;
  if (!Array.isArray(rows)) return [];
  const hits: SearxngHit[] = [];
  for (const row of rows) {
    const item = row as { title?: unknown; url?: unknown; summary?: unknown; snippet?: unknown };
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!url) continue;
    // `summary` is the model-oriented long summary; `snippet` is the short UI blurb.
    const summary = typeof item.summary === 'string' ? item.summary.trim() : '';
    const snippet = typeof item.snippet === 'string' ? item.snippet.trim() : '';
    hits.push({
      title: (typeof item.title === 'string' && item.title.trim()) ? item.title.trim() : url,
      url,
      snippet: (summary || snippet).slice(0, 400),
    });
    if (hits.length >= cap) break;
  }
  return hits;
}

export async function searchDeepSeek(
  query: string,
  limit: number,
  options?: { oriQuestion?: string },
): Promise<SearxngHit[]> {
  if (!isDeepSeekConfigured()) return [];
  const cap = Math.min(Math.max(limit, 1), 10);
  const ori = options?.oriQuestion?.trim().slice(0, 128);
  const res = await undiciFetch(env.DEEPSEEK_SEARCH_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.DEEPSEEK_API_KEY.trim()}`,
    },
    body: JSON.stringify({
      query: query.slice(0, 128),
      count: cap,
      // ori_question improves query understanding for rewritten searches.
      ...(ori && ori !== query.slice(0, 128) ? { ori_question: ori } : {}),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw errorWithBody('DeepSeek search', res.status, text);
  }
  return mapDeepSeekResults(await res.json(), cap);
}

export async function searchTavily(query: string, limit: number): Promise<SearxngHit[]> {
  if (!isTavilyConfigured()) return [];
  const cap = Math.min(Math.max(limit, 1), 10);
  const res = await proxiedFetch(env.TAVILY_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.TAVILY_API_KEY,
      query,
      search_depth: 'basic',
      max_results: cap,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw errorWithBody('Tavily search', res.status, text);
  }
  const data = await res.json() as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };
  const hits: SearxngHit[] = [];
  for (const row of data.results ?? []) {
    const url = typeof row.url === 'string' ? row.url.trim() : '';
    if (!url) continue;
    hits.push({
      title: (typeof row.title === 'string' && row.title.trim()) ? row.title.trim() : url,
      url,
      snippet: typeof row.content === 'string' ? row.content.trim().slice(0, 400) : '',
    });
    if (hits.length >= cap) break;
  }
  return hits;
}

export async function searchExa(query: string, limit: number): Promise<SearxngHit[]> {
  if (!isExaConfigured()) return [];
  const cap = Math.min(Math.max(limit, 1), 10);
  const res = await proxiedFetch(env.EXA_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.EXA_API_KEY,
    },
    body: JSON.stringify({
      query,
      type: 'auto',
      numResults: cap,
      contents: { highlights: true },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw errorWithBody('Exa search', res.status, text);
  }
  const data = await res.json() as {
    results?: Array<{
      title?: string;
      url?: string;
      text?: string;
      highlights?: string[];
    }>;
  };
  const hits: SearxngHit[] = [];
  for (const row of data.results ?? []) {
    const url = typeof row.url === 'string' ? row.url.trim() : '';
    if (!url) continue;
    const snippet = (row.highlights ?? []).filter(Boolean).join(' ').trim() || row.text || '';
    hits.push({
      title: (typeof row.title === 'string' && row.title.trim()) ? row.title.trim() : url,
      url,
      snippet: snippet.slice(0, 400),
    });
    if (hits.length >= cap) break;
  }
  return hits;
}
