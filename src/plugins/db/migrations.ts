import type { Pool } from 'pg';
import { env } from '../../config/env.js';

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
      embedding ${env.VECTOR_STORE_HALFVEC ? 'HALFVEC' : 'VECTOR'}(${env.VECTOR_STORE_DIMENSION}) NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, chunk_index)
    )`,
    `CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx ON document_chunks (document_id, chunk_index)`,
    // Drop the HNSW index before ALTER TYPE because the operator class must
    // match the column type. Then recreate it after the column is converted.
    `DROP INDEX IF EXISTS document_chunks_embedding_hnsw_idx`,
    env.VECTOR_STORE_HALFVEC
      ? `ALTER TABLE document_chunks ALTER COLUMN embedding TYPE HALFVEC(${env.VECTOR_STORE_DIMENSION}) USING embedding::halfvec(${env.VECTOR_STORE_DIMENSION})`
      : `ALTER TABLE document_chunks ALTER COLUMN embedding TYPE VECTOR(${env.VECTOR_STORE_DIMENSION}) USING embedding::vector(${env.VECTOR_STORE_DIMENSION})`,
    env.VECTOR_STORE_HALFVEC
      ? `CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx ON document_chunks USING hnsw (embedding halfvec_cosine_ops)`
      : `CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx ON document_chunks USING hnsw (embedding vector_cosine_ops)`,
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
    `ALTER TABLE documents ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'user'`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS persona_ids JSONB`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS evaluations JSONB`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'single'`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS style_id TEXT`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS persona_id TEXT`,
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
      embedding HALFVEC(1024) NOT NULL,
      text_oss_key TEXT NOT NULL,
      image_oss_key TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, page_number)
    )`,
    `CREATE INDEX IF NOT EXISTS knowledge_chunks_doc_idx ON knowledge_chunks (document_id, page_number)`,
    `ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS user_id TEXT`,
    `DROP TABLE IF EXISTS shared_conversations`,
    `DROP TABLE IF EXISTS orgs`,
  ];
}

export async function runDbMigrations(pool: Pool): Promise<void> {
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to enable pgvector extension. Ensure PostgreSQL has the vector extension installed: ${message}`);
  }

  if (env.PURGE_LEGACY_DIMENSION_CHUNKS) {
    await purgeLegacyDimensionChunks(pool);
  }

  for (const stmt of getMigrationStatements()) {
    await pool.query(stmt);
  }

  await backfillLegacyGroupIds(pool);
  await backfillConversationPersonas(pool);
  await cleanupDeprecatedLeiJunSeedData(pool);
  await cleanupOrphanConversations(pool);
  await cleanupLegacySingleSeedChats(pool);
  await backfillSeedConversationTitles(pool);
  await cleanupDuplicateSegmentationKnowledgeDocuments(pool);
  await cleanupSeedPersonaDocuments(pool);
  await cleanupSeedKnowledgeDocuments(pool);
    await cleanupSeedPersonaNews(pool);
}

/**
 * Defensive: drop any user-uploaded knowledge chunks whose vector
 * dimension does not match the configured VECTOR_STORE_DIMENSION.
 * These cannot coexist with new-dimension vectors in the same column
 * after the dimension migration.
 */
async function purgeLegacyDimensionChunks(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ deleted: number }>(
    `WITH old_dim AS (
       SELECT id FROM document_chunks
       WHERE vector_dims(embedding) <> $1
       LIMIT 1000
     )
     DELETE FROM document_chunks
     WHERE id IN (SELECT id FROM old_dim)
     RETURNING id`,
    [env.VECTOR_STORE_DIMENSION],
  );
  if (rows.length > 0) {
    console.warn(
      `[migration] Purged ${rows.length} document_chunks row(s) with mismatched embedding dimension (expected ${env.VECTOR_STORE_DIMENSION})`,
    );
  }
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
