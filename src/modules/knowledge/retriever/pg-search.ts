import { pool } from '../../../plugins/db.js';
import { env } from '../../../config/env.js';
import { toPgVector } from '../pg-vector.js';

const BM25_INDEX = 'knowledge_chunks_search_text_bm25_idx';

export interface SearchHit {
  id: string;
  score: number;
}

export async function bm25Search(
  groupId: string,
  query: string,
  topK = 20,
): Promise<SearchHit[]> {
  if (!query.trim()) return [];

  try {
    const { rows } = await pool.query<{ id: string; score: number }>(
      `SELECT kc.id,
              (kc.search_text <@> to_bm25query($1, $4)) AS score
       FROM knowledge_chunks kc
       INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
       WHERE kd.group_id = $2
         AND kd.status IN ('completed', 'partial')
         AND kd.deleted_at IS NULL
         AND kc.search_text <> ''
       ORDER BY score
       LIMIT $3`,
      [query, groupId, topK, BM25_INDEX],
    );

    return rows.map((row, rank) => ({
      id: row.id,
      score: Math.max(0.1, 1 - rank * 0.05),
    }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('pg_textsearch') || message.includes('bm25') || message.includes('to_bm25query')) {
      console.warn('[retriever] BM25 search unavailable:', message);
      return [];
    }
    throw err;
  }
}

export async function cosineSearch(
  queryVector: number[],
  topK: number,
  groupId: string,
): Promise<SearchHit[]> {
  if (queryVector.length === 0) return [];

  const { rows } = await pool.query<{ id: string; distance: string }>(
    `SELECT kc.id,
            (kc.embedding_vector <=> $1::vector) AS distance
     FROM knowledge_chunks kc
     INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
     WHERE kd.group_id = $2
       AND kd.status IN ('completed', 'partial')
       AND kd.deleted_at IS NULL
       AND kc.embedding_vector IS NOT NULL
     ORDER BY kc.embedding_vector <=> $1::vector
     LIMIT $3`,
    [toPgVector(queryVector), groupId, topK],
  );

  return rows.map(row => ({
    id: row.id,
    score: 1 - Number(row.distance),
  }));
}

export async function countSearchIndexRows(groupId?: string): Promise<{
  chunks: number;
  searchText: number;
  vectors: number;
}> {
  if (groupId) {
    const { rows } = await pool.query<{ chunks: string; search_text: string; vectors: string }>(
      `SELECT COUNT(*)::text AS chunks,
              COUNT(*) FILTER (WHERE kc.search_text <> '')::text AS search_text,
              COUNT(*) FILTER (WHERE kc.embedding_vector IS NOT NULL)::text AS vectors
       FROM knowledge_chunks kc
       INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
       WHERE kd.group_id = $1
         AND kd.status IN ('completed', 'partial')
         AND kd.deleted_at IS NULL`,
      [groupId],
    );
    const row = rows[0];
    return {
      chunks: parseInt(row?.chunks ?? '0', 10),
      searchText: parseInt(row?.search_text ?? '0', 10),
      vectors: parseInt(row?.vectors ?? '0', 10),
    };
  }

  const { rows } = await pool.query<{ chunks: string; search_text: string; vectors: string }>(
    `SELECT COUNT(*)::text AS chunks,
            COUNT(*) FILTER (WHERE search_text <> '')::text AS search_text,
            COUNT(*) FILTER (WHERE embedding_vector IS NOT NULL)::text AS vectors
     FROM knowledge_chunks kc
     INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
     WHERE kd.status IN ('completed', 'partial')
       AND kd.deleted_at IS NULL`,
  );
  const row = rows[0];
  return {
    chunks: parseInt(row?.chunks ?? '0', 10),
    searchText: parseInt(row?.search_text ?? '0', 10),
    vectors: parseInt(row?.vectors ?? '0', 10),
  };
}

export async function isHybridSearchReady(): Promise<boolean> {
  try {
    await pool.query(`SELECT to_bm25query('probe', $1)`, [BM25_INDEX]);
    return true;
  } catch {
    return false;
  }
}

export const PG_RAG_SEARCH_THRESHOLD = env.RAG_SEARCH_THRESHOLD;
