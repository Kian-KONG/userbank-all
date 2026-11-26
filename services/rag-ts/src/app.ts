import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import { AppError } from './core/errors.js';
import type { BuildAppOptions } from './core/types.js';
import { auxiliaryRoutes } from './modules/routes/auxiliary.js';
import { embeddingRoutes } from './modules/routes/embedding.js';
import { readyRoutes } from './modules/routes/health.js';
import { indexingRoutes } from './modules/routes/indexing.js';
import { rerankRoutes } from './modules/routes/rerank.js';
import { retrievalRoutes } from './modules/routes/retrieval.js';

function validationDetail(error: ZodError): string {
  return error.issues.map((issue) => {
    const path = issue.path.length ? `${issue.path.join('.')}: ` : '';
    return `${path}${issue.message}`;
  }).join('; ');
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 * 1024 });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ detail: validationDetail(error) });
    }
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({ detail: error.message });
    }
    const fastifyCode = (error as { code?: string }).code;
    if (fastifyCode === 'FST_ERR_CTP_INVALID_JSON_BODY' || fastifyCode === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
      return reply.code(400).send({ detail: error instanceof Error ? error.message : 'Invalid JSON body' });
    }
    request.log.error({ err: error }, 'unexpected request failure');
    return reply.code(502).send({ detail: 'upstream service failed' });
  });

  await app.register(readyRoutes(options));
  await app.register(embeddingRoutes(options));
  await app.register(rerankRoutes(options));
  await app.register(indexingRoutes(options));
  await app.register(retrievalRoutes(options));
  await app.register(auxiliaryRoutes(options));
  return app;
}
