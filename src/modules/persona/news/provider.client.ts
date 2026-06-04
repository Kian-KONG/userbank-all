import { env } from '../../../config/env.js';
import { releaseProviderUsage, reserveProviderUsage } from './quota.repository.js';
import type { NewsProvider, ProviderSearchOutcome, SearchResult } from './news.types.js';

export async function searchWithProvider(
  provider: NewsProvider,
  query: string,
  limit: number,
): Promise<ProviderSearchOutcome> {
  const reserved = await reserveProviderUsage(provider);
  if (!reserved) return { results: [], status: 'limited' };

  try {
    const results = provider === 'exa'
      ? await searchExa(query, limit)
      : await searchTavily(query, limit);
    return { results, status: 'success' };
  } catch (error) {
    await releaseProviderUsage(provider);
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[persona-news] ${provider} search failed: ${message}`);
    return { results: [], status: 'failed' };
  }
}

async function searchExa(query: string, limit: number): Promise<SearchResult[]> {
  if (!env.EXA_API_KEY) return [];

  const res = await fetch(env.EXA_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.EXA_API_KEY,
    },
    body: JSON.stringify({
      query,
      numResults: limit,
      type: 'neural',
      contents: { text: { maxCharacters: 300 } },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Exa search failed (${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`);
  }

  const data = await res.json() as {
    results?: Array<{
      title?: string;
      url?: string;
      text?: string;
      publishedDate?: string;
    }>;
  };

  return (data.results ?? []).map((result) => ({
    title: result.title ?? '',
    url: result.url ?? '',
    snippet: result.text ?? '',
    publishedAt: result.publishedDate ?? null,
    provider: 'exa',
    raw: result,
  }));
}

async function searchTavily(query: string, limit: number): Promise<SearchResult[]> {
  if (!env.TAVILY_API_KEY) return [];

  const res = await fetch(env.TAVILY_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.TAVILY_API_KEY,
      query,
      search_depth: 'advanced',
      max_results: limit,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Tavily search failed (${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`);
  }

  const data = await res.json() as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      published_date?: string;
    }>;
  };

  return (data.results ?? []).map((result) => ({
    title: result.title ?? '',
    url: result.url ?? '',
    snippet: result.content ?? '',
    publishedAt: result.published_date ?? null,
    provider: 'tavily',
    raw: result,
  }));
}
