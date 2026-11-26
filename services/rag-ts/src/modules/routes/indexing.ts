import type { FastifyPluginAsync } from 'fastify';

import { verifyRagSecret } from '../../core/auth.js';
import { BadRequestError, ExternalServiceError } from '../../core/errors.js';
import type { BuildAppOptions } from '../../core/types.js';
import { batchIndexSchema, indexChunkSchema, type BatchIndexRequest, type IndexChunkRequest } from '../schemas.js';
import { EmbeddingError } from '../../services/embedding.js';

function validateVector(vector: number[] | null | undefined, dimension: number, label: string): void {
  if (vector && vector.length !== dimension) {
    throw new BadRequestError(`${label} dimension ${vector.length} does not match expected ${dimension}`);
  }
}

export function indexingRoutes(options: BuildAppOptions): FastifyPluginAsync {
  const { config, deps } = options;
  return async (app) => {
    app.addHook('preHandler', async (request, reply) => {
      await verifyRagSecret(request, reply, config.ragInternalSecret);
    });

    app.post('/api/v1/index/chunk', async (request) => {
      const body = indexChunkSchema.parse(request.body) as IndexChunkRequest;
      if (!body.document_id || !body.group_id) throw new BadRequestError('document_id and group_id are required');
      const text = body.text.trim();
      if (!text) throw new BadRequestError('text is required');
      validateVector(body.vector, config.vectorDimension, 'vector');
      try {
        let vector = body.vector;
        if (!vector) {
          const embeddings = await deps.embedding.embed([text], undefined, 'document');
          vector = embeddings[0];
          if (!vector) throw new Error('Embedding failed');
        }
        const chunkId = await deps.qdrant.upsert({
          groupId: body.group_id,
          documentId: body.document_id,
          pageNumber: body.page_number,
          text,
          vector,
          ...(body.chunk_id !== undefined ? { chunkId: body.chunk_id } : {}),
          ...(body.filename !== undefined ? { filename: body.filename } : {}),
          ...(body.metadata !== undefined ? { metadata: body.metadata } : {}),
        });
        return { chunk_id: chunkId, page_number: body.page_number };
      } catch (error) {
        if (error instanceof BadRequestError) throw error;
        if (error instanceof EmbeddingError && error.statusCode === 400) throw new BadRequestError(error.detail);
        throw new ExternalServiceError('index chunk failed');
      }
    });

    app.post('/api/v1/index/batch', async (request) => {
      const body = batchIndexSchema.parse(request.body) as BatchIndexRequest;
      if (!body.document_id || !body.group_id) throw new BadRequestError('document_id and group_id are required');
      if (!body.chunks.length) throw new BadRequestError('chunks is required');
      const prepared = body.chunks.map((chunk, index) => {
        const text = chunk.text.trim();
        if (!chunk.chunk_id) throw new BadRequestError(`chunks[${index}].chunk_id is required`);
        if (!text) throw new BadRequestError(`chunks[${index}].text is required`);
        validateVector(chunk.vector, config.vectorDimension, `chunks[${index}].vector`);
        return { ...chunk, text };
      });
      try {
        const missing = prepared.filter((chunk) => !chunk.vector);
        let generated: number[][] = [];
        if (missing.length) generated = await deps.embedding.embed(missing.map((chunk) => chunk.text), undefined, 'document');
        if (generated.length !== missing.length || generated.some((vector) => vector.length !== config.vectorDimension)) {
          throw new Error('Embedding returned an invalid vector set');
        }
        let generatedIndex = 0;
        const inputs = prepared.map((chunk) => {
          const vector = chunk.vector ?? generated[generatedIndex++];
          if (!vector) throw new Error('Embedding returned too few vectors');
          return {
            groupId: body.group_id,
            documentId: body.document_id,
            pageNumber: chunk.page_number,
            text: chunk.text,
            vector,
            chunkId: chunk.chunk_id,
            ...(body.filename !== undefined ? { filename: body.filename } : {}),
            ...(chunk.metadata !== undefined ? { metadata: chunk.metadata } : {}),
          };
        });
        const chunkIds = await deps.qdrant.upsertBatch(inputs);
        return { indexed: chunkIds.length, chunk_ids: chunkIds };
      } catch (error) {
        if (error instanceof BadRequestError) throw error;
        if (error instanceof EmbeddingError && error.statusCode === 400) throw new BadRequestError(error.detail);
        throw new ExternalServiceError('index batch failed');
      }
    });

    app.delete('/api/v1/index/:collection/:document_id', async (request) => {
      const params = request.params as { collection: string; document_id: string };
      if (!params.document_id) throw new BadRequestError('document_id is required');
      try {
        return { deleted_count: await deps.qdrant.deleteDocument(params.collection, params.document_id) };
      } catch {
        throw new ExternalServiceError('index delete failed');
      }
    });
  };
}
