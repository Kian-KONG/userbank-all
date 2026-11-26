import { registerTool } from '../registry.js';
import { isWebSearchConfigured, searchWeb } from '../search-web.js';
import type { AgentTool, ToolExecuteResult } from '../types.js';

function argQuery(args: Record<string, unknown>): string {
  return typeof args.query === 'string' ? args.query.trim() : '';
}

const webSearchTool: AgentTool = {
  name: 'web_search',
  description: 'Search the public internet for current facts, news, or product information. Args: {"query": "search string"}',
  async execute(args, ctx) {
    const query = argQuery(args);
    if (!query) {
      return {
        ok: false,
        summary: 'web_search requires a query',
        detail: 'Missing args.query',
        citations: [],
      };
    }

    if (!isWebSearchConfigured()) {
      return {
        ok: false,
        summary: 'Web search is not configured',
        detail: 'No DeepSeek, Tavily, Exa, or DDG search endpoint is set.',
        citations: [],
      };
    }

    try {
      const { engine, hits: results } = await searchWeb(query, 8, { oriQuestion: ctx.question });
      if (results.length === 0) {
        return {
          ok: false,
          summary: 'Web search skipped',
          detail: 'No relevant web hits from DeepSeek, Tavily, Exa, or DuckDuckGo.',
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
        summary: `Found ${results.length} web results via ${engine}`,
        detail,
        citations,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        summary: 'Web search skipped',
        detail: message,
        citations: [],
      };
    }
  },
};

registerTool(webSearchTool);
