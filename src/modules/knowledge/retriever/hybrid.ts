import { embed } from '../../indexing/embedding.client.js';
import { rerank } from '../../chat/reranker.client.js';
import { bm25Search } from './bm25.js';
import { cosineSearch } from './vector-store.js';
import { getDocumentPageFullText } from '../indexer/oss-storage.js';
import { getCachedEmbedding, setCachedEmbedding } from '../../chat/cache.js';
import { filterAccessibleChunkIds, getDocumentSourceTypes } from '../document.service.js';

function mergeResults(
  bm25: Array<{ id: string; score: number }>,
  cosine: Array<{ id: string; score: number }>,
  topK = 20,
): Array<{ id: string; score: number }> {
  const map = new Map<string, number>();
  for (const r of bm25) {
    map.set(r.id, r.score);
  }
  for (const r of cosine) {
    const existing = map.get(r.id);
    if (existing === undefined || r.score > existing) {
      map.set(r.id, r.score);
    }
  }
  return [...map.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export interface RetrieveResult {
  chunkId: string;
  documentId: string;
  pageNumber: number;
  text: string;
  score: number;
}

export async function retrieve(
  query: string,
  groupId: string,
  options?: { topK?: number; userSub?: string },
): Promise<RetrieveResult[]> {
  const topK = options?.topK ?? 4;
  const userSub = options?.userSub;
  if (!query.trim()) return [];

  const bm25Results = bm25Search(query, 20);

  let queryVector: number[] | undefined;
  const cachedEmb = await getCachedEmbedding(query);
  if (cachedEmb) {
    queryVector = cachedEmb;
  } else {
    const vectors = await embed([query], { softFail: true });
    if (vectors?.[0]) {
      queryVector = vectors[0];
      await setCachedEmbedding(query, queryVector);
    }
  }

  let cosineResults: Array<{ id: string; score: number }> = [];
  if (queryVector) {
    cosineResults = await cosineSearch(queryVector, 20, groupId);
  }

  const merged = mergeResults(bm25Results, cosineResults, 20);
  if (merged.length === 0) return [];

  let candidates = merged.map(r => r.id);
  if (userSub) {
    candidates = await filterAccessibleChunkIds(candidates, groupId, userSub);
  }
  if (candidates.length === 0) return [];

  const docIds = [...new Set(candidates.map(id => id.split(':')[0]))];
  const sourceTypes = await getDocumentSourceTypes(docIds);

  const texts = await Promise.all(
    candidates.map(async (chunkId) => {
      const [docId, pageStr] = chunkId.split(':');
      const pageNumber = parseInt(pageStr, 10);
      const sourceType = sourceTypes.get(docId) ?? 'text';
      try {
        return await getDocumentPageFullText({ sourceType, groupId }, docId, pageNumber);
      } catch {
        return '';
      }
    }),
  );

  const ranked = await rerank(query, texts, topK, { fallbackToSearchOrder: true });

  return ranked.map(r => {
    const chunkId = candidates[r.index];
    const [docId, pageStr] = chunkId.split(':');
    return {
      chunkId,
      documentId: docId,
      pageNumber: parseInt(pageStr, 10),
      text: texts[r.index],
      score: r.score,
    };
  });
}
