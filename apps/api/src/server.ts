import { buildApp } from './app.js';
import { initDB, closeDB } from './plugins/db.js';
import { initAuth } from './modules/auth/init-auth.js';
import { MIGRATION_SCHEMA_VERSION } from './plugins/db/migrations.js';
import { env } from './config/env.js';
import { checkKnowledgeStorage } from './modules/knowledge/indexer/oss-storage.js';
import { isRagServiceConfigured } from './modules/rag/rag.client.js';

// Load skills at startup to register them
import './modules/skills/persona-distiller.js';
import './modules/skills/memory-extractor.js';
import './modules/agent/register.js';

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
  console.info(`[startup] rag_service=${isRagServiceConfigured() ? env.RAG_SERVICE_URL : '(disabled)'}`);
  console.info(`[startup] knowledge_upload=${env.KNOWLEDGE_UPLOAD_ENABLED ? 'enabled' : 'disabled'}`);
  console.info(`[startup] agent_tools=${env.AGENT_TOOLS_ENABLED ? 'enabled' : 'disabled'}`);
  console.info(
    `[startup] web_search=${[
      env.DEEPSEEK_API_KEY.trim() ? 'deepseek' : null,
      env.TAVILY_API_KEY.trim() ? 'tavily' : null,
      env.EXA_API_KEY.trim() ? 'exa' : null,
      env.DDG_HTML_URL.trim() ? 'ddg' : null,
    ].filter(Boolean).join('>') || '(unset)'} proxy=${(env.SEARCH_HTTPS_PROXY || env.EXA_HTTPS_PROXY).trim() || 'direct'}`,
  );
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
    'auth',
    initAuth,
    'Verify PostgreSQL can create Better Auth tables and bootstrap the local login user.',
  );

  // Local disk for avatars/media. Never block boot on a missing data volume.
  try {
    await checkKnowledgeStorageBackend();
    console.info('[startup] check: knowledge-storage OK (optional)');
  } catch (err) {
    console.warn('[startup] check: knowledge-storage skipped:', err instanceof Error ? err.message : err);
  }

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

  // Knowledge HTTP upload/index worker intentionally not started on rollback
  // (SSH → userbank-rag). Redis is no longer required to boot or chat.

  // ── Graceful shutdown ─────────────────────────────────────────
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}, shutting down...`);

    clearInterval(memCheck);

    try { await app.close(); } catch (err) { app.log.warn({ err }, 'Fastify close error'); }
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
