import { FastifyInstance } from 'fastify';
import { getRedis } from '../../plugins/queue.js';
import { pingDB } from '../../plugins/db.js';
import { pingVectorStore } from '../indexing/vectorStore.client.js';
import { checkOssConnectivity } from '../../plugins/oss.js';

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

    try {
      await pingVectorStore();
      checks.vectorStore = 'ok';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      app.log.warn({ err: msg }, 'Vector store health check failed');
      checks.vectorStore = `error: ${msg}`;
    }

    try {
      await checkOssConnectivity();
      checks.oss = 'ok';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      app.log.warn({ err: msg }, 'OSS health check failed');
      checks.oss = `error: ${msg}`;
    }

    const allOk = Object.values(checks).every(v => v === 'ok');
    reply.code(allOk ? 200 : 503).send({ status: allOk ? 'healthy' : 'degraded', checks });
  });
}
