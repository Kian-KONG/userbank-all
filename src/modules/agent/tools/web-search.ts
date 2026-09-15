import { env } from '../../../config/env.js';
import { searchWithProviderQuota } from '../../persona/news/provider.client.js';
import { registerTool } from '../registry.js';
import type { AgentTool, ToolExecuteResult } from '../types.js';

function argQuery(args: Record<string, unknown>): string {
  return typeof args.query === 'string' ? args.query.trim() : '';
}

const webSearchTool: AgentTool = {
  name: 'web_search',
  description: 'Search the public internet for current facts, news, or product information. Args: {"query": "search string"}',
  async execute(args) {
    const query = argQuery(args);
    if (!query) {
      return {
        ok: false,
        summary: 'web_search requires a query',
        detail: 'Missing args.query',
        citations: [],
      };
    }
    if (!env.EXA_API_KEY) {
      return {
        ok: false,
        summary: 'Web search is not configured',
        detail: 'EXA_API_KEY is empty.',
        citations: [],
      };
    }

    const outcome = await searchWithProviderQuota('exa', query, 10, 'exa_chat');
    if (outcome.status === 'limited') {
      return {
        ok: false,
        summary: 'Web search quota reached',
        detail: 'Monthly Exa quota for chat search is exhausted.',
        citations: [],
      };
    }
    if (outcome.status === 'failed' || outcome.results.length === 0) {
      return {
        ok: false,
        summary: 'Web search returned no results',
        detail: outcome.status === 'failed' ? 'Exa search failed.' : 'Exa returned no hits.',
        citations: [],
      } satisfies ToolExecuteResult;
    }

    const citations = outcome.results
      .filter((item) => item.url)
      .map((item, index) => ({
        id: item.url || `web-${index}`,
        title: item.title || item.url,
        snippet: item.snippet.slice(0, 400),
        url: item.url,
      }));
    const detail = outcome.results.map((item, index) => (
      `${index + 1}. ${item.title}\n   ${item.url}\n   ${item.snippet}`
    )).join('\n\n');

    return {
      ok: true,
      summary: `Found ${outcome.results.length} web results via Exa`,
      detail,
      citations,
    };
  },
};

registerTool(webSearchTool);
