import {
  bm25AddDocuments,
  bm25Clear,
  cosineAddVectors,
  cosineClear,
} from './retriever/index.js';
import { getAllChunksForIndex } from './document.service.js';

export async function loadRetrieverIndex(): Promise<void> {
  bm25Clear();
  cosineClear();

  let total = 0;

  const { pool } = await import('../../plugins/db.js');
  const { rows: groups } = await pool.query<{ group_id: string }>(
    `SELECT DISTINCT group_id FROM knowledge_v2_documents WHERE status = 'completed'`,
  );

  for (const { group_id } of groups) {
    try {
      const chunks = await getAllChunksForIndex(group_id);
      if (chunks.length > 0) {
        bm25AddDocuments(
          chunks.map(c => ({ id: c.id, content: c.content })),
        );
        cosineAddVectors(
          chunks.map(c => ({ id: c.id, embedding: c.embedding })),
        );
        total += chunks.length;
      }
    } catch (err) {
      console.warn(`[knowledge-v2] Failed to load index for group ${group_id}:`, err);
    }
  }

  console.info(`[knowledge-v2] Retriever index loaded: ${total} chunks from ${groups.length} groups`);
}
