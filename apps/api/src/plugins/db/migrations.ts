import type { Pool } from 'pg';
import { env } from '../../config/env.js';
import { toPgVector } from '../../modules/knowledge/pg-vector.js';

/** Bump when hybrid-search migration logic changes (visible in startup logs). */
export const MIGRATION_SCHEMA_VERSION = 'vector-only-v5';

async function runMigrationStep(label: string, fn: () => Promise<void>): Promise<void> {
  const startedAt = Date.now();
  console.info(`[migration] >> ${label}`);
  try {
    await fn();
    console.info(`[migration] << ${label} OK (${Date.now() - startedAt}ms)`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[migration] << ${label} FAILED (${Date.now() - startedAt}ms): ${reason}`);
    throw error;
  }
}

/** Soft-skip optional RAG/extension work so plain Postgres can boot. */
async function runOptionalMigrationStep(label: string, fn: () => Promise<void>): Promise<void> {
  const startedAt = Date.now();
  console.info(`[migration] >> ${label}`);
  try {
    await fn();
    console.info(`[migration] << ${label} OK (${Date.now() - startedAt}ms)`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[migration] << ${label} skipped (${Date.now() - startedAt}ms): ${reason}`);
  }
}

function getMigrationStatements(): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      chunks_count INTEGER DEFAULT 0,
      storage_path TEXT,
      external_id TEXT,
      error_message TEXT,
      size INTEGER DEFAULT 0,
      mime_type TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      error_message TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS personas (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      system_prompt TEXT NOT NULL DEFAULT '',
      description TEXT DEFAULT '',
      model TEXT DEFAULT 'gemini-3.5-flash',
      temperature REAL DEFAULT 0.7,
      avatar TEXT,
      traits JSONB DEFAULT '{}',
      context JSONB DEFAULT '{}',
      news_enabled BOOLEAN NOT NULL DEFAULT false,
      source TEXT DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'user'`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS context JSONB DEFAULT '{}'`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS news_enabled BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE personas ALTER COLUMN model SET DEFAULT 'qwen4-max'`,
    `ALTER TABLE personas ALTER COLUMN model SET DEFAULT 'gemini-4-neon'`,
    `ALTER TABLE personas ALTER COLUMN model SET DEFAULT 'gemini-4-hydrogen'`,
    `CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT DEFAULT '',
      persona_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations JSONB,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'fact',
      content TEXT NOT NULL,
      embedding TEXT,
      created_at TEXT NOT NULL
    )`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS traits JSONB DEFAULT '{}'`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS citations JSONB`,
    `CREATE TABLE IF NOT EXISTS persona_documents (
      id TEXT PRIMARY KEY,
      persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      structure TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      source_file TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, chunk_index)
    )`,
    `CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx ON document_chunks (document_id, chunk_index)`,
    `CREATE TABLE IF NOT EXISTS reply_styles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      prompt TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS persona_generators (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      prompt TEXT NOT NULL,
      category TEXT DEFAULT 'general',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS product_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      problem_statement TEXT DEFAULT '',
      value_proposition TEXT DEFAULT '',
      competitive_landscape TEXT DEFAULT '',
      sales_model TEXT DEFAULT '',
      technical_factors TEXT DEFAULT '',
      csv_data JSONB,
      csv_filename TEXT,
      persona_id TEXT,
      persona_ids JSONB,
      group_id TEXT,
      source TEXT DEFAULT 'user',
      status TEXT DEFAULT 'draft',
      evaluation JSONB,
      evaluations JSONB,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS persona_news (
      id TEXT PRIMARY KEY,
      persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      snippet TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'exa',
      provider TEXT NOT NULL DEFAULT 'exa',
      published_at TEXT,
      fetched_at TEXT,
      raw JSONB,
      group_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `ALTER TABLE persona_news ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'exa'`,
    `ALTER TABLE persona_news ADD COLUMN IF NOT EXISTS fetched_at TEXT`,
    `ALTER TABLE persona_news ADD COLUMN IF NOT EXISTS raw JSONB`,
    `UPDATE persona_news SET provider = source WHERE provider IS NULL`,
    `DELETE FROM persona_news a USING persona_news b
      WHERE a.ctid < b.ctid
      AND a.persona_id = b.persona_id
      AND a.url = b.url`,
    `CREATE UNIQUE INDEX IF NOT EXISTS persona_news_persona_url_idx ON persona_news (persona_id, url)`,
    `CREATE INDEX IF NOT EXISTS persona_news_persona_published_idx ON persona_news (persona_id, published_at DESC, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS api_usage_monthly (
      provider TEXT NOT NULL,
      month TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (provider, month)
    )`,
    `CREATE TABLE IF NOT EXISTS persona_news_fetches (
      persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
      fetch_date TEXT NOT NULL,
      group_id TEXT,
      status TEXT NOT NULL DEFAULT 'skipped',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (persona_id, fetch_date)
    )`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS last_news_fetch_at TEXT`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS user_id TEXT`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS user_id TEXT`,
    `ALTER TABLE documents ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'user'`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS persona_ids JSONB`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS evaluations JSONB`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'single'`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS style_id TEXT`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS persona_id TEXT`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS evidence TEXT`,
    `CREATE TABLE IF NOT EXISTS conversation_personas (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      persona_id TEXT NOT NULL REFERENCES personas(id),
      position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (conversation_id, persona_id)
    )`,
    `ALTER TABLE conversation_personas ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE persona_documents ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'upload'`,
    `ALTER TABLE documents ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'upload'`,
    `ALTER TABLE product_projects DROP COLUMN IF EXISTS idea_description`,
    `ALTER TABLE product_projects DROP COLUMN IF EXISTS target_audience`,
    `CREATE TABLE IF NOT EXISTS knowledge_documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      source_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      page_count INTEGER,
      size INTEGER DEFAULT 0,
      group_id TEXT NOT NULL,
      error_msg TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS knowledge_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      embedding TEXT,
      text_oss_key TEXT NOT NULL,
      image_oss_key TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, page_number)
    )`,
    `CREATE INDEX IF NOT EXISTS knowledge_chunks_doc_idx ON knowledge_chunks (document_id, page_number)`,
    `ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS user_id TEXT`,
    `ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS deleted_at TEXT`,
    `ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS deleted_by TEXT`,
    `CREATE TABLE IF NOT EXISTS knowledge_audit_events (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      document_id TEXT,
      action TEXT NOT NULL,
      filename TEXT,
      source_type TEXT,
      metadata JSONB DEFAULT '{}',
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS knowledge_audit_events_group_created_idx
      ON knowledge_audit_events (group_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS knowledge_documents_group_active_idx
      ON knowledge_documents (group_id, created_at DESC)
      WHERE deleted_at IS NULL`,
    `DROP TABLE IF EXISTS shared_conversations`,
    `DROP TABLE IF EXISTS orgs`,
  ];
}

export async function runDbMigrations(pool: Pool): Promise<void> {
  console.info(
    `[migration] begin schema=${MIGRATION_SCHEMA_VERSION} vector_dim=${env.VECTOR_STORE_DIMENSION}`,
  );

  await runMigrationStep('base DDL', async () => {
    for (const stmt of getMigrationStatements()) {
      await pool.query(stmt);
    }
  });

  // Drop leftover BM25 indexes from the old RAG postgres image before any
  // knowledge_chunks scans — otherwise plain alpine Postgres fails with:
  // "pg_textsearch must be loaded via shared_preload_libraries".
  await runOptionalMigrationStep('drop legacy hybrid indexes', () => dropLegacyHybridIndexes(pool));

  // Embedding / hybrid columns are optional on rollback (LLM-only + remote RAG).
  await runOptionalMigrationStep('knowledge chunk embedding column', () => ensureKnowledgeChunkEmbeddingColumn(pool));
  await runOptionalMigrationStep('knowledge hybrid search', () => ensureKnowledgeHybridSearch(pool));
  await runMigrationStep('knowledge content hash', () => ensureKnowledgeContentHash(pool));
  await runMigrationStep('legacy group ids', () => backfillLegacyGroupIds(pool));
  await runMigrationStep('conversation personas', () => backfillConversationPersonas(pool));
  await runMigrationStep('deprecated seed cleanup', () => cleanupDeprecatedLeiJunSeedData(pool));
  await runMigrationStep('orphan conversations', () => cleanupOrphanConversations(pool));
  await runMigrationStep('legacy single seed chats', () => cleanupLegacySingleSeedChats(pool));
  await runMigrationStep('seed conversation titles', () => backfillSeedConversationTitles(pool));
  await runMigrationStep('duplicate segmentation docs', () => cleanupDuplicateSegmentationKnowledgeDocuments(pool));
  await runMigrationStep('seed persona documents', () => cleanupSeedPersonaDocuments(pool));
  await runMigrationStep('seed knowledge documents', () => cleanupSeedKnowledgeDocuments(pool));
  await runMigrationStep('seed persona news', () => cleanupSeedPersonaNews(pool));
  await runMigrationStep('resource ownership isolation', () => applyResourceOwnershipIsolation(pool));

  console.info(`[migration] complete schema=${MIGRATION_SCHEMA_VERSION}`);
}

/** Normalize knowledge to org-owned; chat/persona user columns added via DDL above. */
async function applyResourceOwnershipIsolation(pool: Pool): Promise<void> {
  await pool.query(`UPDATE knowledge_documents SET user_id = NULL WHERE user_id IS NOT NULL`);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS conversations_group_user_idx
    ON conversations (group_id, user_id)
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS personas_group_user_idx
    ON personas (group_id, user_id)
    WHERE source <> 'seed'
  `);
}

/** Keep knowledge chunk embeddings in PostgreSQL for pgvector search. */
async function ensureKnowledgeChunkEmbeddingColumn(pool: Pool): Promise<void> {
  await ensureKnowledgeEmbeddingTextColumn(pool);
}

/** pgvector + pg_textsearch BM25 columns and indexes for multi-instance hybrid RAG. */
async function ensureKnowledgeHybridSearch(pool: Pool): Promise<void> {
  const dim = env.VECTOR_STORE_DIMENSION;
  console.info(`[migration] knowledge hybrid search schema: ${MIGRATION_SCHEMA_VERSION}`);

  // Legacy halfvec may live on embedding (JSON text) — fix before any column reads.
  await ensureKnowledgeEmbeddingTextColumn(pool);
  await recreateKnowledgeEmbeddingVectorColumnIfNeeded(pool, dim);

  await pool.query(`CREATE EXTENSION IF NOT EXISTS vector`);
  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS pg_textsearch`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[migration] pg_textsearch unavailable: ${message}`);
    console.warn('[migration] Install pg_textsearch for BM25 keyword search (see docker/postgres/Dockerfile).');
  }

  await logPostgresExtensionVersions(pool);

  await pool.query(`ALTER TABLE knowledge_chunks ADD COLUMN IF NOT EXISTS search_text TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE knowledge_chunks ADD COLUMN IF NOT EXISTS source_page_number INTEGER`);

  await pool.query(`
    UPDATE knowledge_chunks
    SET search_text = content
    WHERE search_text = '' AND content <> ''
  `);

  await backfillKnowledgeEmbeddingVectors(pool, dim);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS knowledge_chunks_doc_group_idx
    ON knowledge_chunks (document_id)
  `);

  try {
    await pool.query(`
      CREATE INDEX IF NOT EXISTS knowledge_chunks_embedding_hnsw_idx
      ON knowledge_chunks USING hnsw (embedding_vector vector_cosine_ops)
      WITH (m = 16, ef_construction = 64)
      WHERE embedding_vector IS NOT NULL
    `);
    console.info('[migration] HNSW vector index OK');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[migration] HNSW vector index skipped: ${message}`);
  }

  try {
    await pool.query(`
      CREATE INDEX IF NOT EXISTS knowledge_chunks_search_text_bm25_idx
      ON knowledge_chunks USING bm25(search_text)
      WITH (text_config='simple')
      WHERE search_text <> ''
    `);
    console.info('[migration] BM25 index OK');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[migration] BM25 index skipped: ${message}`);
  }

  await logKnowledgeSchemaSummary(pool, dim);
}

async function getKnowledgeColumnType(pool: Pool, column: string): Promise<string | null> {
  const { rows } = await pool.query<{ typname: string | null }>(
    `SELECT t.typname
     FROM pg_attribute a
     INNER JOIN pg_class c ON c.oid = a.attrelid
     INNER JOIN pg_type t ON t.oid = a.atttypid
     INNER JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'knowledge_chunks'
       AND a.attname = $1
       AND a.attnum > 0
       AND NOT a.attisdropped`,
    [column],
  );
  return rows[0]?.typname ?? null;
}

async function getKnowledgeEmbeddingVectorType(pool: Pool): Promise<string | null> {
  return getKnowledgeColumnType(pool, 'embedding_vector');
}

function isTextLikeType(typname: string): boolean {
  return typname === 'text' || typname === 'varchar' || typname === 'bpchar';
}

async function probeKnowledgeColumnReadable(pool: Pool, column: 'embedding' | 'embedding_vector'): Promise<boolean> {
  try {
    if (column === 'embedding') {
      await pool.query(`SELECT embedding FROM knowledge_chunks LIMIT 1`);
    } else {
      await pool.query(
        `SELECT COUNT(*) FILTER (WHERE embedding_vector IS NOT NULL)::int AS n
         FROM knowledge_chunks`,
      );
    }
    return true;
  } catch (err) {
    if (isSkippableLegacyStorageError(err)) {
      return false;
    }
    throw err;
  }
}

async function dropLegacyHybridIndexes(pool: Pool): Promise<void> {
  // Known index names from prior hybrid RAG migrations.
  await pool.query(`DROP INDEX IF EXISTS knowledge_chunks_search_text_bm25_idx`);
  await pool.query(`DROP INDEX IF EXISTS knowledge_chunks_embedding_hnsw_idx`);

  const { rows } = await pool.query<{ indexname: string; indexdef: string }>(
    `SELECT indexname, indexdef
     FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = 'knowledge_chunks'`,
  );
  for (const row of rows) {
    const def = row.indexdef.toLowerCase();
    if (
      def.includes('bm25')
      || def.includes('halfvec')
      || def.includes('hnsw')
      || def.includes('pg_textsearch')
    ) {
      console.warn(`[migration] dropping legacy hybrid index: ${row.indexname}`);
      await pool.query(`DROP INDEX IF EXISTS ${quoteIdent(row.indexname)}`);
    }
  }
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

async function dropLegacyKnowledgeChunkIndexes(pool: Pool): Promise<void> {
  await dropLegacyHybridIndexes(pool);
}

async function forceRecreateKnowledgeEmbeddingTextColumn(pool: Pool, reason: string): Promise<void> {
  console.warn(`[migration] force recreating embedding TEXT column: ${reason}`);
  await dropLegacyKnowledgeChunkIndexes(pool);
  await pool.query(`ALTER TABLE knowledge_chunks DROP COLUMN IF EXISTS embedding`);
  await pool.query(`ALTER TABLE knowledge_chunks ADD COLUMN embedding TEXT`);
  const after = await getKnowledgeColumnType(pool, 'embedding');
  console.info(`[migration] embedding column after force recreate: ${after ?? 'missing'}`);
}

/** embedding must be TEXT (JSON array); legacy deployments may have halfvec here instead. */
async function ensureKnowledgeEmbeddingTextColumn(pool: Pool): Promise<void> {
  const typname = await getKnowledgeColumnType(pool, 'embedding');
  console.info(`[migration] embedding column: ${typname ?? 'absent'} (target text)`);

  if (typname === null) {
    await pool.query(`ALTER TABLE knowledge_chunks ADD COLUMN embedding TEXT`);
    return;
  }

  if (isTextLikeType(typname)) {
    const readable = await probeKnowledgeColumnReadable(pool, 'embedding');
    if (readable) {
      return;
    }
    await forceRecreateKnowledgeEmbeddingTextColumn(pool, 'TEXT catalog type but tuple data unreadable');
    return;
  }

  await forceRecreateKnowledgeEmbeddingTextColumn(
    pool,
    typname === 'halfvec' ? 'legacy halfvec catalog type on embedding' : `unexpected type ${typname}`,
  );
}

function isHalfvecError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes('halfvec');
}

/** Errors from leftover pg_textsearch / pgvector state on plain Postgres. */
function isSkippableLegacyStorageError(err: unknown): boolean {
  const message = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    message.includes('halfvec')
    || message.includes('pg_textsearch')
    || message.includes('shared_preload_libraries')
    || message.includes('extension "vector"')
    || message.includes('type "vector"')
    || message.includes('operator class "vector_')
  );
}

/** Drop and recreate embedding_vector regardless of catalog type (clears legacy halfvec tuple data). */
async function forceRecreateKnowledgeEmbeddingVectorColumn(
  pool: Pool,
  dim: number,
  reason: string,
): Promise<void> {
  console.warn(`[migration] force recreating embedding_vector vector(${dim}): ${reason}`);
  await dropLegacyKnowledgeChunkIndexes(pool);
  await pool.query(`DROP INDEX IF EXISTS knowledge_chunks_embedding_hnsw_idx`);
  await pool.query(`ALTER TABLE knowledge_chunks DROP COLUMN IF EXISTS embedding_vector`);
  await pool.query(`ALTER TABLE knowledge_chunks ADD COLUMN embedding_vector vector(${dim})`);
  const after = await getKnowledgeEmbeddingVectorType(pool);
  console.info(`[migration] embedding_vector column after force recreate: ${after ?? 'missing'}`);
}

/** Returns false when tuple data cannot be read (legacy halfvec bytes under a vector catalog type). */
async function probeEmbeddingVectorReadable(pool: Pool): Promise<boolean> {
  return probeKnowledgeColumnReadable(pool, 'embedding_vector');
}

async function recreateKnowledgeEmbeddingVectorColumnIfNeeded(pool: Pool, dim: number): Promise<void> {
  const typname = await getKnowledgeEmbeddingVectorType(pool);
  console.info(`[migration] embedding_vector column: ${typname ?? 'absent'} (target vector(${dim}))`);

  if (typname !== 'vector') {
    await forceRecreateKnowledgeEmbeddingVectorColumn(
      pool,
      dim,
      typname ? `legacy catalog type ${typname}` : 'column absent',
    );
    return;
  }

  const readable = await probeEmbeddingVectorReadable(pool);
  if (!readable) {
    await forceRecreateKnowledgeEmbeddingVectorColumn(
      pool,
      dim,
      'catalog type vector but tuple data unreadable (legacy halfvec)',
    );
  }
}

async function logPostgresExtensionVersions(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ extname: string; extversion: string | null }>(
    `SELECT extname, extversion FROM pg_extension
     WHERE extname IN ('vector', 'pg_textsearch')
     ORDER BY extname`,
  );
  if (rows.length === 0) {
    console.warn('[migration] postgres extensions: none of vector/pg_textsearch installed');
    return;
  }
  console.info(
    `[migration] postgres extensions: ${rows.map((r) => `${r.extname}@${r.extversion ?? '?'}`).join(', ')}`,
  );
}

async function logKnowledgeSchemaSummary(pool: Pool, dim: number): Promise<void> {
  try {
    await logKnowledgeSchemaSummaryInner(pool, dim);
  } catch (err) {
    if (!isSkippableLegacyStorageError(err)) {
      throw err;
    }
    console.warn('[migration] schema summary hit halfvec; repairing embedding columns');
    await ensureKnowledgeEmbeddingTextColumn(pool);
    await forceRecreateKnowledgeEmbeddingVectorColumn(pool, dim, 'schema summary halfvec error');
    await logKnowledgeSchemaSummaryInner(pool, dim);
  }
}

async function logKnowledgeSchemaSummaryInner(pool: Pool, dim: number): Promise<void> {
  const typname = await getKnowledgeEmbeddingVectorType(pool);
  const { rows } = await pool.query<{ total: string; with_json: string; with_vector: string }>(
    `SELECT COUNT(*)::text AS total,
            COUNT(*) FILTER (WHERE embedding IS NOT NULL AND embedding <> '')::text AS with_json,
            COUNT(*) FILTER (WHERE embedding_vector IS NOT NULL)::text AS with_vector
     FROM knowledge_chunks`,
  );
  const counts = rows[0];
  console.info(
    `[migration] schema summary: version=${MIGRATION_SCHEMA_VERSION} column=${typname ?? 'missing'} dim=${dim} chunks=${counts?.total ?? '?'} json=${counts?.with_json ?? '?'} vectors=${counts?.with_vector ?? '?'}`,
  );
}

async function backfillKnowledgeEmbeddingVectors(pool: Pool, dim: number): Promise<void> {
  try {
    await backfillKnowledgeEmbeddingVectorsInner(pool, dim);
  } catch (err) {
    if (!isSkippableLegacyStorageError(err)) {
      throw err;
    }
    console.warn('[migration] embedding backfill hit legacy halfvec data; repairing embedding columns');
    await ensureKnowledgeEmbeddingTextColumn(pool);
    await forceRecreateKnowledgeEmbeddingVectorColumn(pool, dim, 'backfill halfvec error');
  }
}

async function backfillKnowledgeEmbeddingVectorsInner(pool: Pool, dim: number): Promise<void> {
  const { rows } = await pool.query<{ id: string; embedding: string }>(
    `SELECT id, embedding
     FROM knowledge_chunks
     WHERE embedding IS NOT NULL
       AND embedding <> ''
       AND embedding_vector IS NULL`,
  );

  console.info(`[migration] embedding_vector backfill candidates: ${rows.length}`);

  let updated = 0;
  let skipped = 0;

  for (const row of rows) {
    try {
      const parsed: unknown = JSON.parse(row.embedding);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        skipped++;
        continue;
      }
      if (parsed.length !== dim) {
        skipped++;
        continue;
      }
      if (!parsed.every((value) => typeof value === 'number' && Number.isFinite(value))) {
        skipped++;
        continue;
      }
      await pool.query(
        `UPDATE knowledge_chunks SET embedding_vector = $1::vector WHERE id = $2`,
        [toPgVector(parsed as number[]), row.id],
      );
      updated++;
    } catch {
      skipped++;
    }
  }

  console.info(`[migration] embedding_vector backfill: ${updated} updated, ${skipped} skipped`);
}

/** SHA-256 content hash for upload deduplication within a group + user. */
async function ensureKnowledgeContentHash(pool: Pool): Promise<void> {
  await pool.query(`ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS content_hash TEXT`);
  await pool.query(`ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS expected_page_count INTEGER`);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS knowledge_documents_dedup_idx
    ON knowledge_documents (group_id, user_id, content_hash, source_type)
    WHERE content_hash IS NOT NULL
  `);
}

async function cleanupSeedPersonaNews(pool: Pool): Promise<void> {
  await pool.query(
    `DELETE FROM persona_news
     WHERE source = 'seed' OR provider = 'seed' OR id LIKE '%::seed-news::%'`,
  );
}

async function cleanupSeedPersonaDocuments(pool: Pool): Promise<void> {
  await pool.query(
    `DELETE FROM persona_documents
     WHERE source = 'seed' OR id LIKE '%::seed-doc::%'`,
  );
}

async function cleanupSeedKnowledgeDocuments(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id
     FROM documents
     WHERE source = 'seed' OR id LIKE '%::seed-knowledge::%'`,
  );

  if (rows.length === 0) {
    return;
  }

  const staleIds = rows.map((row) => row.id);
  await pool.query(`DELETE FROM document_chunks WHERE document_id = ANY($1::text[])`, [staleIds]);
  await pool.query(`DELETE FROM tasks WHERE document_id = ANY($1::text[])`, [staleIds]);
  await pool.query(`DELETE FROM documents WHERE id = ANY($1::text[])`, [staleIds]);
}

async function cleanupDuplicateSegmentationKnowledgeDocuments(pool: Pool): Promise<void> {
  const filenames = [
    'Bosch HC Segmentation B2C Profiles.pdf',
    'Bosch HC Segmentation B2B Profiles.pdf',
    'B2B Partner Segmentation Profiles.pdf',
  ];

  const { rows } = await pool.query<{ id: string }>(
    `SELECT id
     FROM documents
     WHERE filename = ANY($1::text[])
       AND id NOT LIKE '%::seed-knowledge::%'`,
    [filenames],
  );

  if (rows.length === 0) {
    return;
  }

  const staleIds = rows.map((row) => row.id);
  await pool.query(`DELETE FROM document_chunks WHERE document_id = ANY($1::text[])`, [staleIds]);
  await pool.query(`DELETE FROM tasks WHERE document_id = ANY($1::text[])`, [staleIds]);
  await pool.query(`DELETE FROM documents WHERE id = ANY($1::text[])`, [staleIds]);
}

/** Remove legacy seed-lei-jun (雷军) data; keep other seed interviews. */
async function cleanupDeprecatedLeiJunSeedData(pool: Pool): Promise<void> {
  await pool.query(
    `DELETE FROM messages
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE persona_id LIKE '%seed-lei-jun%'
          OR id LIKE '%seed-lei-jun%'
          OR title ILIKE 'Seed Interview - %雷军%'
     )`,
  );
  await pool.query(
    `DELETE FROM memories
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE persona_id LIKE '%seed-lei-jun%'
          OR id LIKE '%seed-lei-jun%'
          OR title ILIKE 'Seed Interview - %雷军%'
     )`,
  );
  await pool.query(
    `DELETE FROM conversation_personas
     WHERE persona_id LIKE '%seed-lei-jun%'
        OR conversation_id LIKE '%seed-lei-jun%'`,
  );
  await pool.query(
    `DELETE FROM conversations
     WHERE persona_id LIKE '%seed-lei-jun%'
        OR id LIKE '%seed-lei-jun%'
        OR title ILIKE 'Seed Interview - %雷军%'`,
  );
  await pool.query(`DELETE FROM personas WHERE id LIKE '%seed-lei-jun%'`);
}

/** Drop old single seed-chat rows for non-Alexander personas (replaced by multi-chat seed). */
async function cleanupLegacySingleSeedChats(pool: Pool): Promise<void> {
  await pool.query(
    `DELETE FROM messages
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE id LIKE '%::seed-chat'
         AND id NOT LIKE '%::seed-chat::%'
         AND persona_id NOT LIKE '%seed-b2c-alexander-schmidt%'
     )`,
  );
  await pool.query(
    `DELETE FROM conversation_personas
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE id LIKE '%::seed-chat'
         AND id NOT LIKE '%::seed-chat::%'
         AND persona_id NOT LIKE '%seed-b2c-alexander-schmidt%'
     )`,
  );
  await pool.query(
    `DELETE FROM conversations
     WHERE id LIKE '%::seed-chat'
       AND id NOT LIKE '%::seed-chat::%'
       AND persona_id NOT LIKE '%seed-b2c-alexander-schmidt%'`,
  );
}

/** Replace legacy "Seed Interview - {name}" titles with the latest user question. */
async function backfillSeedConversationTitles(pool: Pool): Promise<void> {
  await pool.query(
    `UPDATE conversations c
     SET title = LEFT(TRIM(latest.content), 80)
     FROM (
       SELECT DISTINCT ON (conversation_id)
         conversation_id,
         content
       FROM messages
       WHERE role = 'user'
       ORDER BY conversation_id, created_at DESC
     ) latest
     WHERE c.id = latest.conversation_id
       AND TRIM(latest.content) <> ''
       AND (
         c.id LIKE '%::seed-chat'
         OR c.title ILIKE 'Seed Interview - %'
       )`,
  );
}

/** Remove conversations whose personas no longer exist (e.g. after seed pack changes). */
async function cleanupOrphanConversations(pool: Pool): Promise<void> {
  await pool.query(
    `DELETE FROM conversation_personas cp
     WHERE NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = cp.persona_id)`,
  );
  await pool.query(
    `DELETE FROM messages m
     USING conversations c
     WHERE m.conversation_id = c.id
       AND c.persona_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = c.persona_id)`,
  );
  await pool.query(
    `DELETE FROM memories m
     USING conversations c
     WHERE m.conversation_id = c.id
       AND c.persona_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = c.persona_id)`,
  );
  await pool.query(
    `DELETE FROM conversations c
     WHERE c.persona_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = c.persona_id)`,
  );
}

async function backfillConversationPersonas(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'conversation_personas'
         AND column_name = 'created_at'
     ) AS exists`,
  );
  const hasCreatedAt = Boolean(rows[0]?.exists);

  const backfillWhere = `
    WHERE c.persona_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM personas p WHERE p.id = c.persona_id)
      AND NOT EXISTS (
        SELECT 1 FROM conversation_personas cp
        WHERE cp.conversation_id = c.id AND cp.persona_id = c.persona_id
      )`;

  if (hasCreatedAt) {
    await pool.query(
      `INSERT INTO conversation_personas (conversation_id, persona_id, position, created_at)
       SELECT c.id, c.persona_id, 0, c.created_at
       FROM conversations c
       ${backfillWhere}`,
    );
    return;
  }

  await pool.query(
    `INSERT INTO conversation_personas (conversation_id, persona_id, position)
     SELECT c.id, c.persona_id, 0
     FROM conversations c
     ${backfillWhere}`,
  );
}

async function backfillLegacyGroupIds(pool: Pool): Promise<void> {
  await pool.query(
    `UPDATE conversations c
     SET group_id = p.group_id
     FROM personas p
     WHERE c.group_id IS NULL
       AND c.persona_id = p.id
       AND p.group_id IS NOT NULL`,
  );

  await pool.query(
    `UPDATE product_projects pr
     SET group_id = p.group_id
     FROM personas p
     WHERE pr.group_id IS NULL
       AND pr.source <> 'seed'
       AND pr.persona_id = p.id
       AND p.group_id IS NOT NULL`,
  );

  await pool.query(
    `UPDATE persona_news pn
     SET group_id = p.group_id
     FROM personas p
     WHERE pn.group_id IS NULL
       AND pn.persona_id = p.id
       AND p.group_id IS NOT NULL`,
  );

  await pool.query(
    `UPDATE persona_news_fetches pf
     SET group_id = p.group_id
     FROM personas p
     WHERE pf.group_id IS NULL
       AND pf.persona_id = p.id
       AND p.group_id IS NOT NULL`,
  );

  const fallbackGroupId = env.LEGACY_DEFAULT_GROUP_ID.trim();
  if (fallbackGroupId) {
    await pool.query('UPDATE documents SET group_id = $1 WHERE group_id IS NULL', [fallbackGroupId]);
    await pool.query('UPDATE conversations SET group_id = $1 WHERE group_id IS NULL', [fallbackGroupId]);
    await pool.query(`UPDATE personas SET group_id = $1 WHERE source <> 'seed' AND group_id IS NULL`, [fallbackGroupId]);
    await pool.query(`UPDATE product_projects SET group_id = $1 WHERE source <> 'seed' AND group_id IS NULL`, [fallbackGroupId]);
    await pool.query('UPDATE persona_news SET group_id = $1 WHERE group_id IS NULL', [fallbackGroupId]);
    await pool.query('UPDATE persona_news_fetches SET group_id = $1 WHERE group_id IS NULL', [fallbackGroupId]);
    return;
  }

  const { rows } = await pool.query<{
    documents_null: number;
    conversations_null: number;
    personas_null: number;
    product_projects_null: number;
  }>(
    `SELECT
      (SELECT COUNT(*)::int FROM documents WHERE group_id IS NULL) AS documents_null,
      (SELECT COUNT(*)::int FROM conversations WHERE group_id IS NULL) AS conversations_null,
      (SELECT COUNT(*)::int FROM personas WHERE source <> 'seed' AND group_id IS NULL) AS personas_null,
      (SELECT COUNT(*)::int FROM product_projects WHERE source <> 'seed' AND group_id IS NULL) AS product_projects_null`,
  );

  const counts = rows[0];
  const unresolved = counts.documents_null + counts.conversations_null + counts.personas_null + counts.product_projects_null;
  if (unresolved > 0) {
    console.warn(
      `[auth-migration] Found legacy rows without group_id: documents=${counts.documents_null}, conversations=${counts.conversations_null}, personas=${counts.personas_null}, product_projects=${counts.product_projects_null}. Set LEGACY_DEFAULT_GROUP_ID to backfill remaining rows if appropriate.`,
    );
  }
}
