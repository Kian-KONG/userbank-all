import { isDdgHtmlConfigured, searchDdgHtml } from './ddg-html.client.js';
import {
  isDeepSeekConfigured,
  isExaConfigured,
  isTavilyConfigured,
  searchDeepSeek,
  searchExa,
  searchTavily,
} from './paid-search.client.js';
import { filterRelevantHits } from './search-relevance.js';
import type { SearxngHit } from './searxng.client.js';

export interface SearchBackendOptions {
  /** The user's original utterance; helps engines understand a rewritten query. */
  oriQuestion?: string;
}

export interface SearchBackend {
  name: string;
  enabled: () => boolean;
  search: (query: string, limit: number, options?: SearchBackendOptions) => Promise<SearxngHit[]>;
}

export function isWebSearchConfigured(): boolean {
  return isDeepSeekConfigured() || isTavilyConfigured() || isExaConfigured() || isDdgHtmlConfigured();
}

export function defaultSearchBackends(): SearchBackend[] {
  return [
    { name: 'deepseek', enabled: isDeepSeekConfigured, search: searchDeepSeek },
    { name: 'tavily', enabled: isTavilyConfigured, search: searchTavily },
    { name: 'exa', enabled: isExaConfigured, search: searchExa },
    { name: 'ddg', enabled: isDdgHtmlConfigured, search: searchDdgHtml },
  ];
}

export async function searchWebWithBackends(
  query: string,
  limit: number,
  backends: SearchBackend[],
  options?: SearchBackendOptions,
): Promise<{ engine: string; hits: SearxngHit[] }> {
  const cap = Math.min(Math.max(limit, 1), 10);
  for (const backend of backends) {
    if (!backend.enabled()) continue;
    try {
      const raw = await backend.search(query, cap, options);
      const relevant = filterRelevantHits(query, raw);
      console.info(
        `[web_search] engine=${backend.name} q=${query.slice(0, 80)} raw=${raw.length} rel=${relevant.length}`,
      );
      if (relevant.length > 0) {
        return { engine: backend.name, hits: relevant.slice(0, cap) };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[web_search] ${backend.name} failed: ${message}`);
    }
  }
  return { engine: 'none', hits: [] };
}

export async function searchWeb(
  query: string,
  limit = 8,
  options?: SearchBackendOptions,
): Promise<{ engine: string; hits: SearxngHit[] }> {
  return searchWebWithBackends(query, limit, defaultSearchBackends(), options);
}
