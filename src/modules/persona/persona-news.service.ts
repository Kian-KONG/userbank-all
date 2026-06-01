import { createHash } from 'node:crypto';
import pLimit from 'p-limit';
import { db, personas, pool } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import type { Persona } from './persona.service.js';

type NewsProvider = 'exa' | 'tavily';

export interface PersonaNewsItem {
  id: string;
  personaId: string;
  title: string;
  url: string;
  snippet: string;
  source: string;
  provider: string;
  publishedAt: string | null;
  createdAt: string;
}

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedAt: string | null;
  provider: NewsProvider;
  raw: unknown;
}

interface ProviderSearchOutcome {
  results: SearchResult[];
  status: 'success' | 'limited' | 'failed';
}

export interface PersonaNewsRefreshResult {
  news: PersonaNewsItem[];
  refreshed: boolean;
  failed: boolean;
  status: string;
}

const FETCH_STALE_MS = 30 * 60 * 1000;

function buildSearchQuery(persona: Persona): string {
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
  return keywords.join(' ') + ' latest news';
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function reserveProviderUsage(provider: NewsProvider): Promise<boolean> {
  const now = new Date().toISOString();
  const month = currentMonth();
  const softLimit = Math.min(env.NEWS_PROVIDER_SOFT_LIMIT, env.NEWS_MONTHLY_PROVIDER_LIMIT);

  const result = await pool.query<{ count: number }>(
    `INSERT INTO api_usage_monthly (provider, month, count, updated_at)
     VALUES ($1, $2, 1, $3)
     ON CONFLICT (provider, month) DO UPDATE
       SET count = api_usage_monthly.count + 1,
           updated_at = $3
       WHERE api_usage_monthly.count < $4
     RETURNING count`,
    [provider, month, now, softLimit],
  );

  return (result.rowCount ?? 0) > 0;
}

async function releaseProviderUsage(provider: NewsProvider): Promise<void> {
  const month = currentMonth();
  const now = new Date().toISOString();

  await pool.query(
    `UPDATE api_usage_monthly
     SET count = GREATEST(count - 1, 0),
         updated_at = $3
     WHERE provider = $1 AND month = $2`,
    [provider, month, now],
  );
}

function hasSearchProvider(): boolean {
  return Boolean(env.EXA_API_KEY || env.TAVILY_API_KEY);
}

async function startFetch(persona: Persona, fetchDate: string): Promise<boolean> {
  const now = new Date().toISOString();
  const staleBefore = new Date(Date.now() - FETCH_STALE_MS).toISOString();

  const result = await pool.query(
    `INSERT INTO persona_news_fetches (persona_id, fetch_date, group_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, 'processing', $4, $4)
     ON CONFLICT (persona_id, fetch_date) DO UPDATE
       SET status = 'processing',
           group_id = $3,
           updated_at = $4
       WHERE persona_news_fetches.status IN ('failed', 'skipped', 'no_provider')
          OR (persona_news_fetches.status = 'processing' AND persona_news_fetches.updated_at < $5)
     RETURNING status`,
    [persona.id, fetchDate, persona.groupId, now, staleBefore],
  );

  return (result.rowCount ?? 0) > 0;
}

async function markFetched(persona: Persona, fetchDate: string, status: string): Promise<void> {
  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO persona_news_fetches (persona_id, fetch_date, group_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (persona_id, fetch_date) DO UPDATE
       SET status = $4,
           updated_at = $5`,
    [persona.id, fetchDate, persona.groupId, status, now],
  );
  if (status !== 'failed') {
    await db
      .update(personas)
      .set({ lastNewsFetchAt: fetchDate } as any)
      .where(eq(personas.id, persona.id));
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

  const data = await res.json() as { results?: Array<{
    title?: string; url?: string; text?: string; publishedDate?: string;
  }> };

  return (data.results ?? []).map((r) => ({
    title: r.title ?? '',
    url: r.url ?? '',
    snippet: r.text ?? '',
    publishedAt: r.publishedDate ?? null,
    provider: 'exa',
    raw: r,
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

  const data = await res.json() as { results?: Array<{
    title?: string; url?: string; content?: string; published_date?: string;
  }> };

  return (data.results ?? []).map((r) => ({
    title: r.title ?? '',
    url: r.url ?? '',
    snippet: r.content ?? '',
    publishedAt: r.published_date ?? null,
    provider: 'tavily',
    raw: r,
  }));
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

function sortAndLimitResults(results: SearchResult[]): SearchResult[] {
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

async function searchWithProvider(provider: NewsProvider, query: string, limit: number): Promise<ProviderSearchOutcome> {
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

export async function findPersonaNews(personaId: string): Promise<PersonaNewsItem[]> {
  const result = await pool.query<{
    id: string;
    persona_id: string;
    title: string;
    url: string;
    snippet: string | null;
    source: string;
    provider: string;
    published_at: string | null;
    created_at: string;
  }>(
    `SELECT id, persona_id, title, url, snippet, source, provider, published_at, created_at
     FROM persona_news
     WHERE persona_id = $1
     ORDER BY published_at DESC NULLS LAST, created_at DESC`,
    [personaId],
  );

  return result.rows.map((r) => ({
    id: r.id,
    personaId: r.persona_id,
    title: r.title,
    url: r.url,
    snippet: r.snippet ?? '',
    source: r.provider || r.source,
    provider: r.provider || r.source,
    publishedAt: r.published_at ?? null,
    createdAt: r.created_at,
  }));
}

async function storeNews(persona: Persona, results: SearchResult[]): Promise<void> {
  const now = new Date().toISOString();

  for (const result of results) {
    const id = createHash('sha256').update(`${persona.id}:${result.url}`).digest('hex');
    await pool.query(
      `INSERT INTO persona_news
        (id, persona_id, title, url, snippet, source, provider, published_at, fetched_at, raw, group_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $8, $8)
       ON CONFLICT (persona_id, url) DO UPDATE SET
         title = EXCLUDED.title,
         snippet = EXCLUDED.snippet,
         source = EXCLUDED.source,
         provider = EXCLUDED.provider,
         published_at = EXCLUDED.published_at,
         fetched_at = EXCLUDED.fetched_at,
         raw = EXCLUDED.raw,
         group_id = EXCLUDED.group_id,
         updated_at = EXCLUDED.updated_at`,
      [
        id,
        persona.id,
        result.title,
        result.url,
        result.snippet,
        result.provider,
        result.publishedAt,
        now,
        JSON.stringify(result.raw),
        persona.groupId,
      ],
    );
  }
}

export async function refreshPersonaNews(persona: Persona): Promise<PersonaNewsRefreshResult> {
  const fetchDate = today();

  if (!persona.newsEnabled) {
    return {
      news: await findPersonaNews(persona.id),
      refreshed: false,
      failed: false,
      status: 'disabled',
    };
  }

  if (!hasSearchProvider()) {
    return {
      news: await findPersonaNews(persona.id),
      refreshed: false,
      failed: false,
      status: 'no_provider',
    };
  }

  if (!await startFetch(persona, fetchDate)) {
    return {
      news: await findPersonaNews(persona.id),
      refreshed: false,
      failed: false,
      status: 'cached_or_in_progress',
    };
  }

  const query = buildSearchQuery(persona);
  const results: SearchResult[] = [];
  const dailyLimit = env.NEWS_DAILY_LIMIT;
  const providerStatuses: string[] = [];
  let successfulProviders = 0;
  let failedProviders = 0;

  if (env.EXA_API_KEY) {
    const outcome = await searchWithProvider('exa', query, dailyLimit);
    if (outcome.status === 'success') {
      successfulProviders += 1;
      providerStatuses.push('exa');
      results.push(...outcome.results);
    } else {
      if (outcome.status === 'failed') failedProviders += 1;
      providerStatuses.push(`exa:${outcome.status}`);
    }
  }

  const exaResults = sortAndLimitResults(results);
  if (exaResults.length < dailyLimit && env.TAVILY_API_KEY) {
    const outcome = await searchWithProvider('tavily', query, dailyLimit - exaResults.length);
    if (outcome.status === 'success') {
      successfulProviders += 1;
      providerStatuses.push('tavily');
      results.push(...outcome.results);
    } else {
      if (outcome.status === 'failed') failedProviders += 1;
      providerStatuses.push(`tavily:${outcome.status}`);
    }
  }

  const finalResults = sortAndLimitResults(results);
  let status = providerStatuses.join('+') || 'skipped';

  if (finalResults.length > 0) {
    await storeNews(persona, finalResults);
    status = `${status}:stored`;
  } else if (failedProviders > 0 && successfulProviders === 0) {
    status = 'failed';
  } else if (providerStatuses.some((item) => item.endsWith(':limited'))) {
    status = `${status}:limited`;
  } else {
    status = `${status}:empty`;
  }

  await markFetched(persona, fetchDate, status);

  return {
    news: await findPersonaNews(persona.id),
    refreshed: status !== 'failed' && status !== 'cached_or_in_progress',
    failed: status === 'failed',
    status,
  };
}

export async function fetchAndStoreNews(persona: Persona): Promise<PersonaNewsItem[]> {
  const result = await refreshPersonaNews(persona);
  return result.news;
}

export async function refreshDailyPersonaNews(personasToRefresh: Persona[]): Promise<{ checked: number; updated: number; failed: number }> {
  const limit = pLimit(3);
  const results = await Promise.all(personasToRefresh.map((persona) => limit(async () => {
    try {
      return await refreshPersonaNews(persona);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[persona-news] refresh failed for persona ${persona.id}: ${message}`);
      await markFetched(persona, today(), 'failed').catch(() => {});
      return {
        news: [],
        refreshed: false,
        failed: true,
        status: 'failed',
      } satisfies PersonaNewsRefreshResult;
    }
  })));

  return {
    checked: personasToRefresh.length,
    updated: results.filter((result) => result.refreshed).length,
    failed: results.filter((result) => result.failed).length,
  };
}
