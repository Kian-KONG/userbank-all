import { env } from '../../config/env.js';
import { db, documents, pool, vectorTypeName, vectorCast, vectorCosineOps } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';

export interface ChunkMetadata {
  text: string;
  sourceFile: string;
  chunkIndex: number;
  documentId: string;
}

export interface SearchResult {
  id: string;
  score: number;
  metadata: ChunkMetadata;
}

interface ChunkRow {
  id: string;
  document_id: string;
  source_file: string;
  chunk_index: number;
  content: string;
  score?: number | string;
}

export async function ensureCollection(): Promise<void> {
  await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
  const vecType = vectorTypeName();
  const cast = vectorCast();
  const ops = vectorCosineOps();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      source_file TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      embedding ${vecType}(${env.VECTOR_STORE_DIMENSION}) NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, chunk_index)
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx ON document_chunks (document_id, chunk_index)');
  await pool.query(`CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx ON document_chunks USING hnsw (embedding ${ops})`);
}

export async function upsertVectors(
  docId: string,
  chunks: { content: string; index: number; filename: string }[],
  vectors: number[][],
): Promise<void> {
  if (chunks.length !== vectors.length) {
    throw new Error(`Chunk/vector count mismatch: ${chunks.length} chunks but ${vectors.length} vectors`);
  }

  for (const [index, vector] of vectors.entries()) {
    if (vector.length !== env.VECTOR_STORE_DIMENSION) {
      throw new Error(`Vector ${index} has dimension ${vector.length}; expected ${env.VECTOR_STORE_DIMENSION}`);
    }
  }

  await pool.query('DELETE FROM document_chunks WHERE document_id = $1', [docId]);

  if (chunks.length > 0) {
    const now = new Date().toISOString();
    const values: Array<string | number> = [];
    const cast = vectorCast();
    const placeholders = chunks.map((chunk, index) => {
      const base = index * 6;
      values.push(
        `${docId}:${chunk.index}`,
        docId,
        chunk.filename,
        chunk.index,
        chunk.content,
        toVectorLiteral(vectors[index]),
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}${cast}, '${now}')`;
    });

    await pool.query(
      `INSERT INTO document_chunks (id, document_id, source_file, chunk_index, content, embedding, created_at)
       VALUES ${placeholders.join(', ')}`,
      values,
    );
  }

  await db.update(documents)
    .set({ chunksCount: chunks.length, externalId: docId })
    .where(eq(documents.id, docId));
}

export async function search(vector: number[], groupId: string, topK: number = 10): Promise<SearchResult[]> {
  if (vector.length !== env.VECTOR_STORE_DIMENSION) {
    throw new Error(`Query vector has dimension ${vector.length}; expected ${env.VECTOR_STORE_DIMENSION}`);
  }

  const cast = vectorCast();
  const result = await pool.query<ChunkRow>(
    `SELECT
        dc.id,
        dc.document_id,
        dc.source_file,
        dc.chunk_index,
        dc.content,
        1 - (dc.embedding <=> $1${cast}) AS score
      FROM document_chunks dc
      JOIN documents d ON d.id = dc.document_id
      WHERE d.group_id = $2
      ORDER BY dc.embedding <=> $1${cast}
      LIMIT $3`,
    [toVectorLiteral(vector), groupId, topK],
  );

  return result.rows.map(row => ({
    id: row.id,
    score: Number(row.score ?? 0),
    metadata: {
      text: row.content,
      sourceFile: row.source_file,
      chunkIndex: row.chunk_index,
      documentId: row.document_id,
    },
  }));
}

export async function pingVectorStore(): Promise<void> {
  const extension = await pool.query<{ installed: boolean }>(
    "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS installed",
  );
  if (!extension.rows[0]?.installed) {
    throw new Error('pgvector extension is not installed');
  }
  await pool.query('SELECT 1 FROM document_chunks LIMIT 1');
}

// Get all document chunks for native (long-context) RAG mode
export interface DocumentChunk {
  documentId: string;
  filename: string;
  content: string;
  index: number;
}

export async function getDocumentChunks(groupId: string): Promise<DocumentChunk[]> {
  const result = await pool.query<ChunkRow>(
    `SELECT dc.id, dc.document_id, dc.source_file, dc.chunk_index, dc.content
     FROM document_chunks dc
     JOIN documents d ON d.id = dc.document_id
     WHERE d.group_id = $1
     ORDER BY dc.document_id, dc.chunk_index`,
    [groupId],
  );

  return result.rows.map(row => ({
    documentId: row.document_id,
    filename: row.source_file,
    content: row.content,
    index: row.chunk_index,
  }));
}

export async function deleteDocumentVectors(documentId: string): Promise<void> {
  await pool.query('DELETE FROM document_chunks WHERE document_id = $1', [documentId]);
}

function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}
