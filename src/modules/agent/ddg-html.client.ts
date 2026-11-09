import { env } from '../../config/env.js';
import { mapSearxngResults, type SearxngHit } from './searxng.client.js';

export function isDdgHtmlConfigured(): boolean {
  return Boolean(env.DDG_HTML_URL.trim());
}

export async function searchDdgHtml(query: string, limit: number): Promise<SearxngHit[]> {
  const base = env.DDG_HTML_URL.trim().replace(/\/$/, '');
  if (!base) return [];
  const url = new URL(`${base}/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');

  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`DDG HTML search failed (${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  const data = await res.json() as unknown;
  return mapSearxngResults(data, Math.min(Math.max(limit, 1), 10));
}
