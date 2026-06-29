import { FastifyInstance } from 'fastify';
import { getRedis } from '../../plugins/queue.js';
import { pingDB } from '../../plugins/db.js';
import { checkKnowledgeStorage } from '../knowledge/indexer/oss-storage.js';
import { env } from '../../config/env.js';
import { checkQdrantConnectivity } from '../../plugins/qdrant.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async (_request, reply) => {
    const checks: Record<string, string> = {};

    try {
      await getRedis().ping();
      checks.redis = 'ok';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      app.log.warn({ err: msg }, 'Redis health check failed');
      checks.redis = `error: ${msg}`;
    }

    const dbOk = await pingDB();
    checks.database = dbOk ? 'ok' : 'error: connection failed';

    if (env.VECTOR_STORE === 'qdrant') {
      try {
        await checkQdrantConnectivity();
        checks.qdrant = 'ok';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        app.log.warn({ err: msg }, 'Qdrant health check failed');
        checks.qdrant = `error: ${msg}`;
      }
    }

    try {
      const backend = await checkKnowledgeStorage();
      checks.knowledgeStorage = backend === 'oss' ? 'ok (oss)' : 'ok (local)';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      app.log.warn({ err: msg }, 'Knowledge storage health check failed');
      checks.knowledgeStorage = `error: ${msg}`;
    }

    const allOk = Object.values(checks).every(
      (v) => v === 'ok' || v.startsWith('ok ('),
    );
    reply.code(allOk ? 200 : 503).send({ status: allOk ? 'healthy' : 'degraded', checks });
  });
}
