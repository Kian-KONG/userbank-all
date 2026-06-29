import pLimit from 'p-limit';
import { pool } from '../../plugins/db.js';
import { getDocumentPageFullText } from './indexer/oss-storage.js';
import { toPgVector } from './pg-vector.js';

const BACKFILL_CONCURRENCY = 8;

/** Backfill search_text from OSS and embedding_vector from JSON for legacy rows. */
export async function backfillKnowledgeSearchIndex(): Promise<void> {
  let searchBackfilled = 0;
  let vectorBackfilled = 0;

  const { rows: vectorRows } = await pool.query<{ id: string; embedding: string }>(
    `SELECT id, embedding
     FROM knowledge_chunks
     WHERE embedding IS NOT NULL
       AND embedding <> ''
       AND embedding_vector IS NULL
     LIMIT 5000`,
  );

  for (const row of vectorRows) {
    try {
      const values = JSON.parse(row.embedding) as number[];
      if (!Array.isArray(values) || values.length === 0) continue;
      await pool.query(
        `UPDATE knowledge_chunks SET embedding_vector = $1::vector WHERE id = $2`,
        [toPgVector(values), row.id],
      );
      vectorBackfilled++;
    } catch {
      // skip malformed embedding JSON
    }
  }

  const { rows: textRows } = await pool.query<{
    id: string;
    document_id: string;
    page_number: number;
    source_type: 'text' | 'image';
    group_id: string;
    content: string;
    search_text: string;
  }>(
    `SELECT kc.id, kc.document_id, kc.page_number, kd.source_type, kd.group_id,
            kc.content, kc.search_text
     FROM knowledge_chunks kc
     INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
     WHERE kd.status IN ('completed', 'partial')
       AND (kc.search_text = '' OR length(kc.search_text) <= 200)
     LIMIT 2000`,
  );

  const limit = pLimit(BACKFILL_CONCURRENCY);
  await Promise.all(textRows.map(row => limit(async () => {
    try {
      const fullText = await getDocumentPageFullText(
        { sourceType: row.source_type, groupId: row.group_id },
        row.document_id,
        row.page_number,
      );
      if (!fullText.trim() || fullText === row.search_text) return;
      await pool.query(
        `UPDATE knowledge_chunks SET search_text = $1 WHERE id = $2`,
        [fullText, row.id],
      );
      searchBackfilled++;
    } catch {
      if (row.content && row.search_text === '') {
        await pool.query(
          `UPDATE knowledge_chunks SET search_text = $1 WHERE id = $2`,
          [row.content, row.id],
        );
        searchBackfilled++;
      }
    }
  })));

  if (searchBackfilled > 0 || vectorBackfilled > 0) {
    console.info(
      `[knowledge] Search index backfill: ${searchBackfilled} search_text, ${vectorBackfilled} embedding_vector`,
    );
  }
}

export { countSearchIndexRows, isHybridSearchReady } from './retriever/pg-search.js';
