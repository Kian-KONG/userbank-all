import { buildApp } from './app.js';
import { initDB, closeDB } from './plugins/db.js';
import { env } from './config/env.js';
import { checkOssConnectivity } from './plugins/oss.js';
import { startIndexingWorker } from './modules/indexing/indexing.worker.js';
import { ensureCollection } from './modules/indexing/vectorStore.client.js';
import { getRedis, disconnectRedis } from './plugins/queue.js';

// Load skills at startup to register them
import './modules/skills/persona-distiller.js';
import './modules/skills/rag-strategy.js';
import './modules/skills/memory-extractor.js';
import './modules/skills/rag-trigger.js';
import { startKnowledgeV2Worker } from './modules/knowledge-v2/queue/knowledge.worker.js';
import { loadRetrieverIndex } from './modules/knowledge-v2/index.js';

const STARTUP_TIMEOUT_MS = 30_000;

async function runStartupCheck(name: string, fn: () => Promise<void>, hint: string): Promise<void> {
  const startedAt = Date.now();
  try {
    await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`timed out after ${STARTUP_TIMEOUT_MS}ms`)), STARTUP_TIMEOUT_MS);
      }),
    ]);
    const elapsedMs = Date.now() - startedAt;
    console.info(`[startup] ${name} OK (${elapsedMs}ms)`);
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[startup] ${name} check failed after ${elapsedMs}ms`);
    console.error(`[startup] reason: ${reason}`);
    console.error(`[startup] hint: ${hint}`);
    process.exit(1);
  }
}

async function checkRedis(): Promise<void> {
  await getRedis().ping();
}

async function checkVectorStore(): Promise<void> {
  await ensureCollection();
}

async function checkOss(): Promise<void> {
  await checkOssConnectivity();
}

async function main() {
  await runStartupCheck(
    'database',
    initDB,
    `Verify DATABASE_URL (${env.DATABASE_URL}) and database network reachability.`,
  );
  await runStartupCheck(
    'redis',
    checkRedis,
    `Verify REDIS_URL (${env.REDIS_URL}) and REDIS_TLS/REDIS_PASSWORD settings.`,
  );
  await runStartupCheck(
    'pgvector',
    checkVectorStore,
    `Verify DATABASE_URL (${env.DATABASE_URL}) and ensure extension 'vector' is available.`,
  );
  await runStartupCheck(
    'oss',
    checkOss,
    `If OSS is enabled, verify bucket (${env.OSS_BUCKET}) and region (${env.OSS_REGION}) credentials.`,
  );

  const app = await buildApp();

  // ── Memory monitoring (logs warning if heap > 500MB) ──────────
  const memCheck = setInterval(() => {
    const usage = process.memoryUsage();
    const heapMB = Math.round(usage.heapUsed / 1024 / 1024);
    const rssMB = Math.round(usage.rss / 1024 / 1024);
    if (heapMB > 500) {
      app.log.warn({ heapMB, rssMB }, 'High memory usage');
    }
  }, 60_000);

  // ── Worker ────────────────────────────────────────────────────
  const worker = startIndexingWorker();
  worker.on('error', (err) => app.log.error({ err: err.message }, 'Worker error'));

  // ── Knowledge V2 Worker ───────────────────────────────────────
  const kv2Worker = startKnowledgeV2Worker();
  kv2Worker.on('error', (err) => app.log.error({ err: err.message }, 'Knowledge V2 worker error'));

  // ── Knowledge V2 Retriever Index ──────────────────────────────
  try {
    await loadRetrieverIndex();
  } catch (err) {
    app.log.warn({ err }, 'Failed to load knowledge-v2 retriever index (will be empty until first indexing completes)');
  }

  // ── Graceful shutdown ─────────────────────────────────────────
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}, shutting down...`);

    clearInterval(memCheck);

    // Close worker with 5s timeout
    try { await Promise.race([worker.close(), new Promise(r => setTimeout(r, 5000))]); } catch (err) { app.log.warn({ err }, 'Worker close error'); }
    try { await Promise.race([kv2Worker.close(), new Promise(r => setTimeout(r, 5000))]); } catch (err) { app.log.warn({ err }, 'KV2 worker close error'); }
    // Close Fastify
    try { await app.close(); } catch (err) { app.log.warn({ err }, 'Fastify close error'); }
    // Disconnect Redis
    try { await disconnectRedis(); } catch (err) { app.log.warn({ err }, 'Redis disconnect error'); }
    // Close Postgres
    try { await closeDB(); } catch (err) { app.log.warn({ err }, 'DB close error'); }

    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    app.log.error({ err: reason }, 'Unhandled rejection');
  });

  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Server listening on http://${env.HOST}:${env.PORT}`);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
