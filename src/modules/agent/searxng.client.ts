import { env } from '../../config/env.js';

export interface SearxngHit {
  title: string;
  url: string;
  snippet: string;
}

interface SearxngJson {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
    engine?: string;
  }>;
}

export function isSearxngConfigured(): boolean {
  return Boolean(env.SEARXNG_URL.trim());
}

export function mapSearxngResults(payload: unknown, limit: number): SearxngHit[] {
  const data = payload as SearxngJson;
  const rows = Array.isArray(data?.results) ? data.results : [];
  const hits: SearxngHit[] = [];
  for (const row of rows) {
    const url = typeof row.url === 'string' ? row.url.trim() : '';
    if (!url) continue;
    hits.push({
      title: (typeof row.title === 'string' && row.title.trim()) ? row.title.trim() : url,
      url,
      snippet: typeof row.content === 'string' ? row.content.trim().slice(0, 400) : '',
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

export async function searchSearxng(query: string, limit: number): Promise<SearxngHit[]> {
  const base = env.SEARXNG_URL.trim().replace(/\/$/, '');
  if (!base) return [];
  const engines = env.SEARXNG_ENGINES.trim() || 'bing,duckduckgo';
  const url = new URL(`${base}/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('engines', engines);
  url.searchParams.set('pageno', '1');

  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`SearXNG search failed (${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  const data = await res.json() as unknown;
  return mapSearxngResults(data, Math.min(Math.max(limit, 1), 10));
}
