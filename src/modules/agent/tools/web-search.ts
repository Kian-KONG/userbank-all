import { registerTool } from '../registry.js';
import { isSearxngConfigured, searchSearxng } from '../searxng.client.js';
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

    if (!isSearxngConfigured()) {
      return {
        ok: false,
        summary: 'Web search is not configured',
        detail: 'SEARXNG_URL is empty.',
        citations: [],
      };
    }

    try {
      const results = await searchSearxng(query, 10);
      if (results.length === 0) {
        return {
          ok: false,
          summary: 'Web search returned no results',
          detail: 'SearXNG returned no hits.',
          citations: [],
        } satisfies ToolExecuteResult;
      }
      const citations = results.map((item, index) => ({
        id: item.url || `web-${index}`,
        title: item.title || item.url,
        snippet: item.snippet,
        url: item.url,
      }));
      const detail = results.map((item, index) => (
        `${index + 1}. ${item.title}\n   ${item.url}\n   ${item.snippet}`
      )).join('\n\n');
      return {
        ok: true,
        summary: `Found ${results.length} web results via SearXNG`,
        detail,
        citations,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        summary: 'Web search returned no results',
        detail: message,
        citations: [],
      };
    }
  },
};

registerTool(webSearchTool);
