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
      model TEXT DEFAULT 'deepseek-v4-pro',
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
      embedding VECTOR(${env.VECTOR_STORE_DIMENSION}) NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, chunk_index)
    )`,
    `CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx ON document_chunks (document_id, chunk_index)`,
    `CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx ON document_chunks USING hnsw (embedding vector_cosine_ops)`,
    `CREATE TABLE IF NOT EXISTS shared_conversations (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    )`,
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
      idea_description TEXT DEFAULT '',
      problem_statement TEXT DEFAULT '',
      value_proposition TEXT DEFAULT '',
      competitive_landscape TEXT DEFAULT '',
      sales_model TEXT DEFAULT '',
      technical_factors TEXT DEFAULT '',
      target_audience TEXT DEFAULT '',
      csv_data JSONB,
      csv_filename TEXT,
      persona_id TEXT,
      status TEXT DEFAULT 'draft',
      evaluation JSONB,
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
  ];
}

export async function runDbMigrations(pool: Pool): Promise<void> {
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to enable pgvector extension. Ensure PostgreSQL has the vector extension installed: ${message}`);
  }

  for (const stmt of getMigrationStatements()) {
    await pool.query(stmt);
  }

  await backfillLegacyGroupIds(pool);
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
