import { resolveRerankApiKey, type RagConfig } from '../core/config.js';
import { errorMessage } from '../core/errors.js';
import type { EmbeddingClient, InputType } from '../core/types.js';
import { isRecord, parseJson, postJson } from '../clients/http.js';
import { clipToTokenBudget, l2Normalize, prepareText, truncateDimension } from './text.js';

export class EmbeddingError extends Error {
  constructor(readonly statusCode: number, readonly detail: string) {
    super(detail);
    this.name = 'EmbeddingError';
  }
}

interface EmbeddingResponseItem { index: number; embedding: number[] }

export function parseEmbeddingResponse(data: unknown, expectedCount: number, dimension: number): number[][] {
  if (!isRecord(data) || !Array.isArray(data.data)) throw new EmbeddingError(502, 'Unexpected embedding response format');
  const vectors = Array.from<number[] | undefined>({ length: expectedCount });
  for (const item of data.data) {
    if (!isRecord(item) || !Number.isInteger(item.index) || !Array.isArray(item.embedding)) continue;
    const index = item.index as number;
    if (index < 0 || index >= expectedCount) continue;
    const raw = item.embedding.filter((value): value is number => typeof value === 'number');
    if (raw.length !== item.embedding.length) throw new EmbeddingError(502, 'Embedding response contained non-numeric values');
    vectors[index] = truncateDimension(l2Normalize(raw), dimension);
  }
  if (vectors.some((value) => value === undefined)) throw new EmbeddingError(502, 'Embedding response missing vector');
  return vectors as number[][];
}

export async function requestEmbeddings(
  config: RagConfig,
  prepared: string[],
  model?: string | null,
  inputType: InputType = 'document',
): Promise<number[][]> {
  const apiKey = config.embeddingApiKey || resolveRerankApiKey(config);
  if (!config.embeddingApiUrl || !apiKey) throw new EmbeddingError(502, 'Embedding API URL or key is not configured');
  const response = await postJson(
    config.embeddingApiUrl,
    { Authorization: `Bearer ${apiKey}` },
    {
      model: model || config.embeddingModel,
      input: prepared,
      input_type: inputType,
    },
    60_000,
  );
  if (!response.ok) {
    throw new EmbeddingError(502, 'embedding failed');
  }
  return parseEmbeddingResponse(parseJson(response.text), prepared.length, config.vectorDimension);
}

export class EmbeddingService implements EmbeddingClient {
  constructor(private readonly config: RagConfig) {}

  async embed(texts: string[], model?: string | null, inputType: InputType = 'document'): Promise<number[][]> {
    if (!texts.length) return [];
    const vectors: number[][] = [];
    const batchSize = Math.max(1, this.config.embedMaxBatchSize);
    for (let start = 0; start < texts.length; start += batchSize) {
      vectors.push(...(await this.embedBatch(texts.slice(start, start + batchSize), inputType, model)));
    }
    return vectors;
  }

  private async embedBatch(texts: string[], inputType: InputType, model?: string | null): Promise<number[][]> {
    const clipTokens = Math.max(256, Math.min(7680, this.config.embedContextTokens - 256));
    const clipped = texts.map((text, index) => {
      const value = clipToTokenBudget(text, clipTokens);
      if (!value) throw new EmbeddingError(400, `Paragraph ${index} is empty after token clipping (original length ${text.length})`);
      return value;
    });
    const prepared = clipped.map((text) => prepareText(text, inputType, this.config.embedInstruction));
    try {
      return await requestEmbeddings(this.config, prepared, model, inputType);
    } catch (error) {
      if (error instanceof EmbeddingError) throw error;
      void errorMessage(error);
      throw new EmbeddingError(502, 'embedding failed');
    }
  }

  async probe(): Promise<void> {
    const vectors = await this.embed(['health check probe']);
    if (!vectors[0] || vectors[0].length !== this.config.vectorDimension) throw new Error('Embedding probe failed');
  }
}
