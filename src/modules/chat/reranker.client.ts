import { env } from '../../config/env.js';
import { requestResilient, upstreamUrlCandidates } from '../../plugins/upstream-request.js';

interface RerankerResponse {
  results: {
    index: number;
    relevance_score: number;
  }[];
}

export interface RerankOptions {
  /** Keep vector-search order when reranker is down (chat degradation). */
  fallbackToSearchOrder?: boolean;
}

function rerankerUrls(): string[] {
  const fallback = process.env.RERANKER_API_URL_FALLBACK;
  return upstreamUrlCandidates(env.RERANKER_API_URL, fallback);
}

function searchOrderFallback(documents: string[]): { index: number; score: number }[] {
  return documents.map((_, index) => ({
    index,
    score: Math.max(0.5, 1 - index * 0.05),
  }));
}

export async function rerank(
  query: string,
  documents: string[],
  topN: number = 4,
  options?: RerankOptions,
): Promise<{ index: number; score: number }[]> {
  if (documents.length === 0) {
    return [];
  }

  try {
    const { data } = await requestResilient<RerankerResponse>({
      urls: rerankerUrls(),
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RERANKER_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.RERANKER_MODEL,
        query,
        documents,
        top_n: topN,
        return_documents: false,
        max_chunks_per_doc: 1024,
      }),
      retriesPerUrl: 2,
      timeout: 45_000,
    });

    return data.results.map(r => ({
      index: r.index,
      score: r.relevance_score,
    }));
  } catch (err) {
    if (options?.fallbackToSearchOrder) {
      console.warn('Reranker unavailable, using vector search order:', err);
      return searchOrderFallback(documents).slice(0, topN);
    }
    throw err;
  }
}
