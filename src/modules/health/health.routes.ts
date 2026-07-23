import { FastifyInstance } from 'fastify';
import { pingDB } from '../../plugins/db.js';
import { checkKnowledgeStorage } from '../knowledge/indexer/oss-storage.js';
import { isRagServiceConfigured, checkRagReady } from '../rag/rag.client.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async (_request, reply) => {
    const checks: Record<string, string> = {};

    const dbOk = await pingDB();
    checks.database = dbOk ? 'ok' : 'error: connection failed';

    try {
      const backend = await checkKnowledgeStorage();
      checks.knowledgeStorage = backend === 'oss' ? 'ok (oss)' : 'ok (local)';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      app.log.warn({ err: msg }, 'Knowledge storage health check failed (optional)');
      checks.knowledgeStorage = `optional: ${msg}`;
    }

    if (isRagServiceConfigured()) {
      const rag = await checkRagReady();
      checks.rag = rag.ok ? 'ok' : `optional: ${rag.detail}`;
    } else {
      checks.rag = 'disabled';
    }

    // Only database is required for a healthy API on rollback.
    const healthy = checks.database === 'ok';
    reply.code(healthy ? 200 : 503).send({
      status: healthy ? 'healthy' : 'degraded',
      checks,
    });
  });
}
