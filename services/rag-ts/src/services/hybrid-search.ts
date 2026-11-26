import type { RagConfig } from '../core/config.js';
import type {
  EmbeddingClient,
  QdrantClientPort,
  RerankerClient,
  SearchResult,
} from '../core/types.js';

export const HYBRID_CANDIDATE_K = 20;

interface HybridSearchOptions {
  query: string;
  groupId: string;
  config: RagConfig;
  qdrant: QdrantClientPort;
  embedding: EmbeddingClient;
  reranker: RerankerClient;
  documentId?: string | null;
  documentIds?: string[] | null;
  topK?: number | null;
  rerankEnabled?: boolean | null;
  hybridEnabled?: boolean | null;
}

function applyDenseThreshold(results: SearchResult[], threshold: number): SearchResult[] {
  if (threshold <= 0) return results;
  return results.filter((row) => row.dense_score == null || row.dense_score >= threshold);
}

function dropUnvalidatedLexical(results: SearchResult[]): SearchResult[] {
  return results.filter((row) => row.dense_score != null);
}

function applyRerankThreshold(results: SearchResult[], threshold: number): SearchResult[] {
  return results.filter((row) => {
    if (row.reranked === true) {
      return threshold <= 0 || (row.score ?? 0) >= threshold;
    }
    return row.dense_score != null;
  });
}

function compareRerankedResults(left: SearchResult, right: SearchResult): number {
  if (left.reranked !== right.reranked) return left.reranked ? -1 : 1;
  if (left.reranked) return right.score - left.score;
  return (right.dense_score ?? -Infinity) - (left.dense_score ?? -Infinity);
}

function settledResults(result: PromiseSettledResult<SearchResult[]> | undefined): SearchResult[] | null {
  return result?.status === 'fulfilled' ? result.value : null;
}

export async function hybridSearch(options: HybridSearchOptions): Promise<SearchResult[]> {
  const vectors = await options.embedding.embed([options.query], undefined, 'query');
  const vector = vectors[0];
  if (!vector) throw new Error('Embedding failed');

  const finalTopK = options.topK || options.config.searchTopK;
  const resultCap = Math.min(finalTopK, options.config.searchRerankTopK);
  const documentId = options.documentIds?.length ? null : options.documentId;
  const filterArguments = {
    ...(documentId !== undefined ? { documentId } : {}),
    ...(options.documentIds !== undefined ? { documentIds: options.documentIds } : {}),
  };

  const searches = [
    options.qdrant.search({
      groupId: options.groupId,
      vector,
      topK: HYBRID_CANDIDATE_K,
      ...filterArguments,
    }),
  ] as Promise<SearchResult[]>[];
  if (options.hybridEnabled !== false) {
    searches.push(options.qdrant.hybridSearch({
      groupId: options.groupId,
      denseVector: vector,
      queryText: options.query,
      topK: HYBRID_CANDIDATE_K,
      ...filterArguments,
    }));
  }
  const settled = await Promise.allSettled(searches);
  const denseResults = settledResults(settled[0]);
  if (!denseResults) {
    const denseFailure = settled[0];
    if (denseFailure?.status === 'rejected') throw denseFailure.reason;
    throw new Error('Dense search failed');
  }

  let results: SearchResult[];
  if (options.hybridEnabled === false) {
    results = denseResults.map((row) => ({
      ...row,
      dense_score: row.score,
      score_kind: 'cosine',
      reranked: false,
    }));
  } else {
    const denseScores = new Map(
      denseResults.map((row) => [row.chunk_id, row.score] as const),
    );
    const fusedResults = settledResults(settled[1]);
    results = (fusedResults ?? denseResults).map((row) => ({
      ...row,
      dense_score: row.dense_score ?? denseScores.get(row.chunk_id) ?? (fusedResults ? null : row.score),
      score_kind: fusedResults ? 'rrf' : 'cosine',
      reranked: false,
    }));
  }

  results = applyDenseThreshold(results, options.config.searchScoreThreshold);
  const shouldRerank =
    options.rerankEnabled ?? options.config.searchRerankEnabled;
  const rerankThreshold = options.config.searchRerankScoreThreshold || 0;

  if (shouldRerank && results.length) {
    try {
      const reranked = await options.reranker.rerank(
        options.query,
        results.map((row) => ({ text: row.text })),
      );
      if (reranked.length) {
        for (const item of reranked) {
          const row = results[item.index];
          if (!row) continue;
          row.score = item.relevance_score;
          row.score_kind = 'rerank';
          row.reranked = true;
        }
        for (const row of results) {
          if (row.reranked || row.dense_score == null) continue;
          row.score = row.dense_score;
          row.score_kind = 'cosine';
        }
        results = applyRerankThreshold(results, rerankThreshold);
        results.sort(compareRerankedResults);
      } else {
        results = dropUnvalidatedLexical(results);
      }
    } catch {
      results = dropUnvalidatedLexical(results);
    }
  } else {
    results = dropUnvalidatedLexical(results);
  }

  return results.slice(0, resultCap);
}
