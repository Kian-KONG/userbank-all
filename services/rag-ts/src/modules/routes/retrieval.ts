import type { FastifyPluginAsync, FastifyReply } from 'fastify';

import { verifyRagSecret } from '../../core/auth.js';
import { BadRequestError, ExternalServiceError } from '../../core/errors.js';
import type { BuildAppOptions } from '../../core/types.js';
import { retrieveSchema, searchSchema, type RetrieveRequest, type SearchRequest } from '../schemas.js';
import { classifyEvidence } from '../../services/evidence.js';
import { hybridSearch } from '../../services/hybrid-search.js';

export function retrievalRoutes(options: BuildAppOptions): FastifyPluginAsync {
  const { config, deps } = options;
  return async (app) => {
    app.addHook('preHandler', async (request, reply) => {
      await verifyRagSecret(request, reply, config.ragInternalSecret);
    });

    app.post('/api/v1/retrieve', async (request) => {
      const body = retrieveSchema.parse(request.body) as RetrieveRequest;
      if (!body.query.trim()) throw new BadRequestError('Empty query');
      if (!body.group_id) throw new BadRequestError('group_id is required');
      try {
        const results = await hybridSearch({
          query: body.query,
          groupId: body.group_id,
          config,
          qdrant: deps.qdrant,
          embedding: deps.embedding,
          reranker: deps.reranker,
          ...(body.filters?.document_id !== undefined ? { documentId: body.filters.document_id } : {}),
          ...(body.filters?.document_ids !== undefined ? { documentIds: body.filters.document_ids } : {}),
          ...(body.top_k !== undefined ? { topK: body.top_k } : {}),
          ...(body.rerank_enabled !== undefined ? { rerankEnabled: body.rerank_enabled } : {}),
          hybridEnabled: body.hybrid_enabled,
        });
        const citations = results.map((row) => ({
          chunk_id: row.chunk_id,
          document_id: row.document_id ?? null,
          page_number: row.page_number ?? null,
          filename: row.filename ?? null,
          text: row.text,
          score: row.score,
          dense_score: row.dense_score ?? null,
          score_kind: row.score_kind || 'rrf',
          reranked: Boolean(row.reranked),
          metadata: row.metadata ?? {},
        }));
        return {
          chunks: citations.map((row) => row.text),
          citations,
          evidence: classifyEvidence(results),
          reranked: results.some((row) => Boolean(row.reranked)),
        };
      } catch (error) {
        if (error instanceof BadRequestError) throw error;
        throw new ExternalServiceError('retrieve failed');
      }
    });

    app.post('/api/v1/search', async (request) => {
      const body = searchSchema.parse(request.body) as SearchRequest;
      if (!body.query.trim()) throw new BadRequestError('Empty query');
      if (!body.collection) throw new BadRequestError('collection is required');
      const filters = body.filters ?? {};
      const documentId = typeof filters.document_id === 'string' ? filters.document_id : null;
      const rawDocumentIds = filters.document_ids;
      if (rawDocumentIds !== undefined && rawDocumentIds !== null && (!Array.isArray(rawDocumentIds) || rawDocumentIds.some((entry) => typeof entry !== 'string'))) {
        throw new BadRequestError('document_ids must be a list');
      }
      const documentIds = rawDocumentIds as string[] | null | undefined;
      try {
        const results = await hybridSearch({
          query: body.query,
          groupId: body.collection,
          config,
          qdrant: deps.qdrant,
          embedding: deps.embedding,
          reranker: deps.reranker,
          ...(documentId !== null ? { documentId } : {}),
          ...(documentIds !== undefined ? { documentIds } : {}),
          ...(body.top_k !== undefined ? { topK: body.top_k } : {}),
          ...(body.rerank_enabled !== undefined ? { rerankEnabled: body.rerank_enabled } : {}),
          hybridEnabled: body.hybrid_enabled,
        });
        return {
          results: results.map((row) => ({
            chunk_id: row.chunk_id,
            document_id: row.document_id ?? null,
            page_number: row.page_number ?? null,
            section_id: row.section_id ?? null,
            paragraph_index: row.paragraph_index ?? null,
            section_title: row.section_title ?? null,
            text: row.text,
            score: row.score,
            metadata: {
              ...(row.metadata ?? {}),
              ...(row.filename ? { filename: row.filename } : {}),
            },
          })),
        };
      } catch (error) {
        if (error instanceof BadRequestError) throw error;
        throw new ExternalServiceError('search failed');
      }
    });
  };
}
