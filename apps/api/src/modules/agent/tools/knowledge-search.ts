import { isRagServiceConfigured, ragRetrieve } from '../../rag/rag.client.js';
import { registerTool } from '../registry.js';
import type { AgentTool } from '../types.js';

const knowledgeSearchTool: AgentTool = {
  name: 'knowledge_search',
  description: 'Search the organization knowledge base. Args: {"query": "search string"}',
  async execute(args, ctx) {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) {
      return {
        ok: false,
        summary: 'knowledge_search requires a query',
        detail: 'Missing args.query',
        citations: [],
      };
    }
    if (!isRagServiceConfigured()) {
      return {
        ok: false,
        summary: 'Knowledge search is not configured',
        detail: 'RAG_SERVICE_URL is empty.',
        citations: [],
      };
    }

    try {
      const result = await ragRetrieve({
        query,
        groupId: ctx.groupId,
        topK: 4,
      });
      if (result.chunks.length === 0) {
        return {
          ok: true,
          summary: 'No knowledge base hits',
          detail: 'The knowledge base returned no matching passages.',
          citations: [],
        };
      }

      const citations = result.citations.map((item) => ({
        id: item.id,
        title: item.title,
        snippet: item.snippet,
      }));
      const detail = result.chunks.map((chunk, index) => {
        const title = chunk.filename ?? chunk.documentId ?? `chunk-${index + 1}`;
        return `${index + 1}. ${title}\n${chunk.text}`;
      }).join('\n\n');

      return {
        ok: true,
        summary: `Found ${result.chunks.length} knowledge passages`,
        detail,
        citations,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        summary: 'Knowledge search failed',
        detail: message,
        citations: [],
      };
    }
  },
};

registerTool(knowledgeSearchTool);
