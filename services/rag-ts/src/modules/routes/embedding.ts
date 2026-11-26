import type { FastifyPluginAsync } from 'fastify';

import { BadRequestError, ExternalServiceError } from '../../core/errors.js';
import type { BuildAppOptions } from '../../core/types.js';
import { embedSchema, type EmbedRequest } from '../schemas.js';
import { verifyRagSecret } from '../../core/auth.js';
import { EmbeddingError } from '../../services/embedding.js';

export function embeddingRoutes(options: BuildAppOptions): FastifyPluginAsync {
  return async (app) => {
    app.addHook('preHandler', async (request, reply) => {
      await verifyRagSecret(request, reply, options.config.ragInternalSecret);
    });
    app.post('/api/v1/embeddings', async (request) => {
      const body = embedSchema.parse(request.body) as EmbedRequest;
      if (!body.texts.length) throw new BadRequestError('Empty texts');
      try {
        const embeddings = await options.deps.embedding.embed(
          body.texts,
          body.model ?? undefined,
          body.input_type,
        );
        return {
          embeddings,
          dimension: embeddings[0]?.length ?? 0,
          model: body.model ?? options.config.embeddingModel,
        };
      } catch (error) {
        if (error instanceof EmbeddingError && error.statusCode === 400) {
          throw new BadRequestError(error.detail);
        }
        throw new ExternalServiceError('embedding failed');
      }
    });
  };
}
