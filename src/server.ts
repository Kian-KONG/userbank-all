import { buildApp } from './app.js';
import { initDB } from './plugins/db.js';
import { env } from './config/env.js';
import { startIndexingWorker } from './modules/indexing/indexing.worker.js';
import { ensureCollection } from './modules/indexing/vectorStore.client.js';
import { redis } from './plugins/queue.js';

// Load skills at startup to register them
import './modules/skills/persona-distiller.js';
import './modules/skills/rag-strategy.js';
import './modules/skills/memory-extractor.js';
import './modules/skills/rag-trigger.js';

async function main() {
  await initDB();

  // Ensure vector store collection — non-fatal in dev
  try {
    await ensureCollection();
  } catch (err) {
    console.warn('Vector store unavailable — RAG features disabled:', (err as Error).message);
  }

  const app = await buildApp();

  let worker: ReturnType<typeof startIndexingWorker> | null = null;

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down...`);
    try { await worker?.close(); } catch { /* ignore */ }
    try { await app.close(); } catch { /* ignore */ }
    try { redis.disconnect(); } catch { /* ignore */ }
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    app.log.error({ err: reason }, 'Unhandled rejection');
  });

  // Start indexing worker — non-fatal if Redis is down
  try {
    worker = startIndexingWorker();
    worker.on('error', (err) => {
      app.log.error({ err: err.message }, 'Worker error');
    });
  } catch (err) {
    app.log.warn({ err }, 'Indexing worker unavailable');
  }

  const address = await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Server listening on ${address}`);
}

main().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
