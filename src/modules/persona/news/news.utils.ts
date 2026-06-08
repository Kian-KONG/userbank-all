import { env } from '../../../config/env.js';
import type { Persona } from '../persona.service.js';
import type { SearchResult } from './news.types.js';

export function buildSearchQuery(persona: Persona): string {
  const context = persona.context ?? {};
  if (context.newsQuery?.trim()) {
    return context.newsQuery.trim();
  }

  const traits = persona.traits;
  const keywords: string[] = [persona.name];
  if (context.aliases?.length) keywords.push(...context.aliases.slice(0, 3));
  if (context.topics?.length) keywords.push(...context.topics.slice(0, 5));
  if (traits?.identity) keywords.push(traits.identity);
  if (traits?.expertise?.length) keywords.push(...traits.expertise.slice(0, 3));
  if (persona.description) keywords.push(persona.description);
  return `${keywords.join(' ')} latest news`;
}

export function hasSearchProvider(): boolean {
  return Boolean(env.EXA_API_KEY || env.TAVILY_API_KEY);
}

export function sortAndLimitResults(results: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  const deduped: SearchResult[] = [];

  for (const result of results) {
    const url = normalizeUrl(result.url);
    if (!result.title.trim() || !url || seen.has(url)) continue;
    seen.add(url);
    deduped.push({ ...result, url });
  }

  return deduped
    .sort((a, b) => {
      const left = a.publishedAt ? Date.parse(a.publishedAt) || 0 : 0;
      const right = b.publishedAt ? Date.parse(b.publishedAt) || 0 : 0;
      return right - left;
    })
    .slice(0, env.NEWS_DAILY_LIMIT);
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return url.trim();
  }
}
