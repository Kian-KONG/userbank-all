import { FastifyInstance } from 'fastify';
import { redis } from '../../plugins/queue.js';
import { db } from '../../plugins/db.js';
import { pingVectorStore } from '../indexing/vectorStore.client.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async (_request, reply) => {
    const checks: Record<string, string> = {};

    try {
      await redis.ping();
      checks.redis = 'ok';
    } catch (err) {
      checks.redis = `error: ${err instanceof Error ? err.message : String(err)}`;
    }

    try {
      db.run('SELECT 1');
      checks.database = 'ok';
    } catch (err) {
      checks.database = `error: ${err instanceof Error ? err.message : String(err)}`;
    }

    try {
      await pingVectorStore();
      checks.vectorStore = 'ok';
    } catch (err) {
      checks.vectorStore = `error: ${err instanceof Error ? err.message : String(err)}`;
    }

    const allOk = Object.values(checks).every(v => v === 'ok');
    const statusCode = allOk ? 200 : 503;

    reply.code(statusCode).send({ status: allOk ? 'healthy' : 'degraded', checks });
  });
}
