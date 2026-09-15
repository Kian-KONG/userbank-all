import { isDdgHtmlConfigured, searchDdgHtml } from './ddg-html.client.js';
import { filterRelevantHits } from './search-relevance.js';
import type { SearxngHit } from './searxng.client.js';

export function isWebSearchConfigured(): boolean {
  return isDdgHtmlConfigured();
}

export async function searchWeb(query: string, limit = 8): Promise<SearxngHit[]> {
  if (!isDdgHtmlConfigured()) return [];
  const cap = Math.min(Math.max(limit, 1), 10);
  let raw: SearxngHit[] = [];
  try {
    raw = await searchDdgHtml(query, cap);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[web_search] ddg-html failed: ${message}`);
    return [];
  }
  const relevant = filterRelevantHits(query, raw);
  console.info(
    `[web_search] engine=ddg q=${query.slice(0, 80)} raw=${raw.length} rel=${relevant.length}`,
  );
  return relevant.slice(0, cap);
}
