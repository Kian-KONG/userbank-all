import pLimit from 'p-limit';
import { env } from '../../config/env.js';
import type { Persona } from './persona.service.js';
import { findPersonaNews, markFetched, startFetch, storeNews } from './news/news.repository.js';
import { searchWithProvider } from './news/provider.client.js';
import { buildSearchQuery, hasSearchProvider, sortAndLimitResults, today } from './news/news.utils.js';
import type { PersonaNewsItem, PersonaNewsRefreshResult, SearchResult } from './news/news.types.js';

export type { PersonaNewsItem, PersonaNewsRefreshResult } from './news/news.types.js';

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

export async function refreshDailyPersonaNews(
  personasToRefresh: Persona[],
): Promise<{ checked: number; updated: number; failed: number }> {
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

export { findPersonaNews } from './news/news.repository.js';
