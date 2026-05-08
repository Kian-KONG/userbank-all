import { env } from '../../config/env.js';
import { request } from '../../plugins/httpClient.js';

interface RerankerResponse {
  results: {
    index: number;
    relevance_score: number;
  }[];
}

export async function rerank(
  query: string,
  documents: string[],
  topN: number = 4,
): Promise<{ index: number; score: number }[]> {
  const { data } = await request<RerankerResponse>(env.RERANKER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RERANKER_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.RERANKER_MODEL,
      query,
      documents,
      top_n: topN,
      return_documents: false,
      max_chunks_per_doc: 1024,
    }),
  });

  return data.results.map(r => ({
    index: r.index,
    score: r.relevance_score,
  }));
}
