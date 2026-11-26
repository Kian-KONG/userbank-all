import { resolveRerankApiKey, type RagConfig } from '../core/config.js';
import { errorMessage } from '../core/errors.js';
import type { RerankResult, RerankerClient } from '../core/types.js';
import { isRecord, parseJson, postJson } from '../clients/http.js';

export class RerankerError extends Error {
  constructor(readonly statusCode: number, readonly detail: string) {
    super(detail);
    this.name = 'RerankerError';
  }
}

function documentText(document: string | Record<string, unknown>): string {
  if (typeof document === 'string') return document;
  for (const key of ['text', 'content', 'document']) {
    if (typeof document[key] === 'string') return document[key];
  }
  throw new Error('Unsupported document entry for rerank');
}

export function parseRerankScores(data: unknown, documentCount: number): RerankResult[] {
  if (!isRecord(data)) throw new RerankerError(502, 'rerank failed');
  let results = data.results;
  if (results === undefined && isRecord(data.output)) results = data.output.results;
  if (!Array.isArray(results)) throw new RerankerError(502, 'rerank failed');
  const byIndex = new Map<number, number>();
  for (const item of results) {
    if (!isRecord(item)) continue;
    const index = item.index;
    const score = item.relevance_score ?? item.score;
    if (!Number.isInteger(index) || typeof index !== 'number') continue;
    if (index < 0 || index >= documentCount) continue;
    if (typeof score !== 'number' || !Number.isFinite(score)) continue;
    byIndex.set(index, score);
  }
  return [...byIndex].map(([index, relevance_score]) => ({ index, relevance_score }));
}

export async function rerankViaApi(
  config: RagConfig,
  query: string,
  documents: string[],
  model?: string | null,
  topN?: number | null,
): Promise<RerankResult[]> {
  const apiKey = resolveRerankApiKey(config);
  if (!config.rerankerApiUrl || !apiKey) throw new RerankerError(502, 'Rerank API URL or key is not configured');
  const limit = topN === undefined || topN === null || topN <= 0 ? documents.length : Math.min(topN, documents.length);
  const response = await postJson(
    config.rerankerApiUrl,
    { Authorization: `Bearer ${apiKey}` },
    { model: model || config.rerankerModel, query, documents, top_n: limit },
    60_000,
  );
  if (!response.ok) {
    throw new RerankerError(502, 'rerank failed');
  }
  return parseRerankScores(parseJson(response.text), documents.length);
}

export class RerankerService implements RerankerClient {
  constructor(private readonly config: RagConfig) {}

  async rerank(
    query: string,
    documents: Array<string | Record<string, unknown>>,
    model?: string | null,
    topN?: number | null,
  ): Promise<RerankResult[]> {
    const texts = documents.map(documentText);
    if (!texts.length) return [];
    try {
      const results = await rerankViaApi(this.config, query, texts, model, topN);
      results.sort((a, b) => b.relevance_score - a.relevance_score);
      return topN !== undefined && topN !== null && topN > 0 ? results.slice(0, topN) : results;
    } catch (error) {
      if (error instanceof RerankerError) throw error;
      void errorMessage(error);
      throw new RerankerError(502, 'rerank failed');
    }
  }

  async probe(): Promise<void> {
    const results = await this.rerank('health check', ['document one', 'document two'], undefined, 2);
    if (!results.length) throw new Error('Rerank probe returned no results');
  }
}
