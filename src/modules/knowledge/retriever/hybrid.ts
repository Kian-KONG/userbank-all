import { env } from '../../../config/env.js';
import { rerank } from '../../chat/reranker.client.js';
import { bm25Search, cosineSearch } from './index.js';
import { getDocumentPageFullText } from '../indexer/oss-storage.js';
import {
  filterAccessibleChunkIds,
  getDocumentFilenames,
  getDocumentSourceTypes,
} from '../document.service.js';

const RRF_K = 60;

function mergeResultsRRF(
  bm25: Array<{ id: string; score: number }>,
  cosine: Array<{ id: string; score: number }>,
  topK = 20,
): Array<{ id: string; score: number }> {
  const scores = new Map<string, number>();
  for (const [rank, result] of bm25.entries()) {
    scores.set(result.id, (scores.get(result.id) ?? 0) + 1 / (RRF_K + rank + 1));
  }
  for (const [rank, result] of cosine.entries()) {
    scores.set(result.id, (scores.get(result.id) ?? 0) + 1 / (RRF_K + rank + 1));
  }
  return [...scores.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export interface RetrieveResult {
  chunkId: string;
  documentId: string;
  pageNumber: number;
  filename: string;
  text: string;
  score: number;
}

export async function retrieve(
  query: string,
  groupId: string,
  options?: { topK?: number; userSub?: string; queryVector?: number[] },
): Promise<RetrieveResult[]> {
  const topK = options?.topK ?? 4;
  const userSub = options?.userSub;
  if (!query.trim()) return [];

  const bm25Results = await bm25Search(groupId, query, 20);

  let cosineResults: Array<{ id: string; score: number }> = [];
  if (options?.queryVector) {
    cosineResults = await cosineSearch(options.queryVector, 20, groupId);
    cosineResults = cosineResults.filter(r => r.score >= env.RAG_SEARCH_THRESHOLD);
  }

  const merged = mergeResultsRRF(bm25Results, cosineResults, 20);
  if (merged.length === 0) return [];

  let candidates = merged.map(r => r.id);
  if (userSub) {
    candidates = await filterAccessibleChunkIds(candidates, groupId, userSub);
  }
  if (candidates.length === 0) return [];

  const docIds = [...new Set(candidates.map(id => id.split(':')[0]))];
  const [sourceTypes, filenames] = await Promise.all([
    getDocumentSourceTypes(docIds),
    getDocumentFilenames(docIds),
  ]);

  const entries = await Promise.all(
    candidates.map(async (chunkId) => {
      const [docId, pageStr] = chunkId.split(':');
      const pageNumber = parseInt(pageStr, 10);
      const sourceType = sourceTypes.get(docId) ?? 'text';
      try {
        const text = await getDocumentPageFullText({ sourceType, groupId }, docId, pageNumber);
        return { chunkId, documentId: docId, pageNumber, filename: filenames.get(docId) ?? docId, text };
      } catch {
        return { chunkId, documentId: docId, pageNumber, filename: filenames.get(docId) ?? docId, text: '' };
      }
    }),
  );

  const nonEmpty = entries.filter(entry => entry.text.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  const ranked = await rerank(
    query,
    nonEmpty.map(entry => entry.text),
    topK,
    { fallbackToSearchOrder: true },
  );

  const filtered = ranked.filter(r => r.score >= env.RAG_RERANK_THRESHOLD);
  const finalRanked = filtered.length > 0 ? filtered : ranked.slice(0, Math.min(topK, ranked.length));

  return finalRanked.map(r => {
    const entry = nonEmpty[r.index];
    return {
      chunkId: entry.chunkId,
      documentId: entry.documentId,
      pageNumber: entry.pageNumber,
      filename: entry.filename,
      text: entry.text,
      score: r.score,
    };
  });
}
