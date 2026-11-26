import type { FastifyPluginAsync } from 'fastify';

import { verifyRagSecret } from '../../core/auth.js';
import { BadRequestError, ExternalServiceError } from '../../core/errors.js';
import type { BuildAppOptions } from '../../core/types.js';
import { rerankSchema, type RerankRequest } from '../schemas.js';

export function rerankRoutes(options: BuildAppOptions): FastifyPluginAsync {
  return async (app) => {
    app.addHook('preHandler', async (request, reply) => {
      await verifyRagSecret(request, reply, options.config.ragInternalSecret);
    });
    app.post('/api/v1/rerank', async (request) => {
      const body = rerankSchema.parse(request.body) as RerankRequest;
      if (!body.query.trim()) throw new BadRequestError('Empty query');
      if (!body.documents.length) throw new BadRequestError('Empty documents');
      try {
        return { results: await options.deps.reranker.rerank(body.query, body.documents, body.model ?? undefined, body.top_n ?? undefined) };
      } catch {
        throw new ExternalServiceError('rerank failed');
      }
    });
  };
}
