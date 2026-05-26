import { buildApp } from './app.js';
import { initDB, closeDB } from './plugins/db.js';
import { env } from './config/env.js';
import { isOssEnabled, getOssClient } from './plugins/oss.js';
import { startIndexingWorker } from './modules/indexing/indexing.worker.js';
import { ensureCollection } from './modules/indexing/vectorStore.client.js';
import { getRedis, disconnectRedis } from './plugins/queue.js';

// Load skills at startup to register them
import './modules/skills/persona-distiller.js';
import './modules/skills/rag-strategy.js';
import './modules/skills/memory-extractor.js';
import './modules/skills/rag-trigger.js';
import { seedPersonas } from './modules/persona/persona-seed.js';

const STARTUP_TIMEOUT_MS = 30_000;

async function checkRedis(): Promise<void> {
  try {
    await getRedis().ping();
  } catch {
    console.error('❌ Redis is not running.');
    console.error('   Start it with: docker compose -f docker-compose.infra.yml up -d');
    console.error(`   Expected at: ${env.REDIS_URL}`);
    process.exit(1);
  }
}

async function checkVectorStore(): Promise<void> {
  try {
    await ensureCollection();
  } catch {
    console.error('❌ pgvector is not ready.');
    console.error('   Start it with: docker compose -f docker-compose.infra.yml up -d');
    console.error(`   Expected PostgreSQL at: ${env.DATABASE_URL}`);
    process.exit(1);
  }
}

async function checkOss(): Promise<void> {
  if (!isOssEnabled()) return;
  try {
    await getOssClient().headBucket(env.OSS_BUCKET!);
  } catch {
    console.error('❌ OSS is not reachable.');
    console.error(`   Bucket: ${env.OSS_BUCKET}, Region: ${env.OSS_REGION}`);
    process.exit(1);
  }
}

async function main() {
  await initDB();
  await seedPersonas();
  await checkRedis();
  await checkVectorStore();
  await checkOss();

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

  // ── Graceful shutdown ─────────────────────────────────────────
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}, shutting down...`);

    clearInterval(memCheck);

    // Close worker with 5s timeout
    try { await Promise.race([worker.close(), new Promise(r => setTimeout(r, 5000))]); } catch (err) { app.log.warn({ err }, 'Worker close error'); }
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
