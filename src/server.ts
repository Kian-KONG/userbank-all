import { buildApp } from './app.js';
import { initDB, closeDB } from './plugins/db.js';
import { MIGRATION_SCHEMA_VERSION } from './plugins/db/migrations.js';
import { env } from './config/env.js';
import { checkKnowledgeStorage } from './modules/knowledge/indexer/oss-storage.js';
import { getRedis, disconnectRedis } from './plugins/queue.js';

// Load skills at startup to register them
import './modules/skills/persona-distiller.js';
import './modules/skills/memory-extractor.js';
import './modules/skills/rag-trigger.js';
import { startKnowledgeWorker } from './modules/knowledge/queue/knowledge.worker.js';
import { backfillKnowledgeSearchIndex } from './modules/knowledge/index.js';

const STARTUP_TIMEOUT_MS = 30_000;

function redactConnectionUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return url.replace(/:([^:@/]+)@/, ':***@');
  }
}

function logStartupBanner(): void {
  console.info('[startup] rag-backend boot');
  console.info(`[startup] node=${process.version} env=${env.NODE_ENV} migration_schema=${MIGRATION_SCHEMA_VERSION}`);
  console.info(`[startup] build git=${process.env.APP_GIT_SHA ?? 'unknown'} time=${process.env.APP_BUILD_TIME ?? 'unknown'}`);
  console.info(`[startup] database=${redactConnectionUrl(env.DATABASE_URL)}`);
  console.info(`[startup] redis=${redactConnectionUrl(env.REDIS_URL)}`);
  console.info(`[startup] vector_dim=${env.VECTOR_STORE_DIMENSION}`);
  console.info(`[startup] max_image_document_pages=${env.MAX_IMAGE_DOCUMENT_PAGES}`);
}

async function runStartupCheck(name: string, fn: () => Promise<void>, hint: string): Promise<void> {
  const startedAt = Date.now();
  console.info(`[startup] check: ${name} ...`);
  try {
    await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`timed out after ${STARTUP_TIMEOUT_MS}ms`)), STARTUP_TIMEOUT_MS);
      }),
    ]);
    const elapsedMs = Date.now() - startedAt;
    console.info(`[startup] check: ${name} OK (${elapsedMs}ms)`);
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    const reason = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    console.error(`[startup] check: ${name} FAILED (${elapsedMs}ms)`);
    console.error(`[startup] reason: ${reason}`);
    if (stack) {
      console.error(`[startup] stack: ${stack}`);
    }
    console.error(`[startup] hint: ${hint}`);
    process.exit(1);
  }
}

async function checkRedis(): Promise<void> {
  await getRedis().ping();
}

async function checkKnowledgeStorageBackend(): Promise<void> {
  await checkKnowledgeStorage();
}

async function main() {
  logStartupBanner();

  await runStartupCheck(
    'database',
    initDB,
    `Verify DATABASE_URL (${redactConnectionUrl(env.DATABASE_URL)}) and database network reachability.`,
  );
  await runStartupCheck(
    'redis',
    checkRedis,
    `Verify REDIS_URL (${env.REDIS_URL}) and REDIS_TLS/REDIS_PASSWORD settings.`,
  );
  await runStartupCheck(
    'knowledge-storage',
    checkKnowledgeStorageBackend,
    'Ensure /app/data/knowledge is writable (Docker volume + entrypoint), or configure OSS (including OSS_SECURITY_TOKEN for STS credentials).',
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

  // ── Knowledge Worker ───────────────────────────────────────
  const knowledgeWorker = startKnowledgeWorker();
  knowledgeWorker.on('error', (err) => app.log.error({ err: err.message }, 'Knowledge worker error'));

  // ── Knowledge search index backfill (pgvector + pg_textsearch) ──
  try {
    await backfillKnowledgeSearchIndex();
  } catch (err) {
    app.log.warn({ err }, 'Knowledge search index backfill failed (hybrid RAG may be incomplete until next run)');
  }

  // ── Graceful shutdown ─────────────────────────────────────────
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}, shutting down...`);

    clearInterval(memCheck);

    // Close worker with 5s timeout
    try { await Promise.race([knowledgeWorker.close(), new Promise(r => setTimeout(r, 5000))]); } catch (err) { app.log.warn({ err }, 'Knowledge worker close error'); }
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
