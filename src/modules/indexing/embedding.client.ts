import { env } from '../../config/env.js';
import { requestResilient, upstreamUrlCandidates } from '../../plugins/upstream-request.js';
import pLimit from 'p-limit';

const limit = pLimit(5);
const BATCH_SIZE = 20;
const BATCH_RETRY_ROUNDS = 2;
const RETRIES_PER_URL = 2;

interface EmbeddingData {
  embedding: number[];
  index: number;
}

interface EmbeddingResponse {
  data: EmbeddingData[];
  model: string;
  usage?: { total_tokens: number };
}

export interface EmbedOptions {
  /** When true, return null instead of throwing if all retries fail (chat degradation). */
  softFail?: boolean;
}

function embeddingUrls(): string[] {
  const fallback = process.env.EMBEDDING_API_URL_FALLBACK;
  return upstreamUrlCandidates(env.EMBEDDING_API_URL, fallback);
}

async function embedBatch(batch: string[], batchIndex: number): Promise<number[][]> {
  const { data } = await requestResilient<EmbeddingResponse>({
    urls: embeddingUrls(),
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.EMBEDDING_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.EMBEDDING_MODEL,
      input: batch,
      dimensions: env.VECTOR_STORE_DIMENSION,
    }),
    retriesPerUrl: RETRIES_PER_URL,
    timeout: 45_000,
  });

  const sorted = [...data.data].sort((a, b) => a.index - b.index);

  if (sorted.length !== batch.length) {
    throw new Error(`Embedding batch ${batchIndex} returned ${sorted.length}/${batch.length} vectors`);
  }

  for (const [itemIndex, item] of sorted.entries()) {
    if (item.index !== itemIndex) {
      throw new Error(`Embedding batch ${batchIndex} returned unexpected index ${item.index} at position ${itemIndex}`);
    }
  }

  return sorted.map(d => d.embedding);
}

export function embed(texts: string[], options: { softFail: true }): Promise<number[][] | null>;
export function embed(texts: string[], options?: { softFail?: false }): Promise<number[][]>;
export async function embed(
  texts: string[],
  options?: EmbedOptions,
): Promise<number[][] | null> {
  if (texts.length === 0) {
    return [];
  }

  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    batches.push(texts.slice(i, i + BATCH_SIZE));
  }

  const batchResults = new Map<number, number[][]>();
  const batchErrors = new Map<number, string>();
  let pending = batches.map((batch, batchIndex) => ({ batch, batchIndex }));

  for (let round = 0; round <= BATCH_RETRY_ROUNDS && pending.length > 0; round++) {
    const tasks = pending.map(({ batch, batchIndex }) =>
      limit(async () => {
        const vectors = await embedBatch(batch, batchIndex);
        return { batchIndex, vectors };
      }),
    );

    const results = await Promise.allSettled(tasks);
    const nextPending: typeof pending = [];

    for (let i = 0; i < results.length; i++) {
      const item = pending[i];
      const result = results[i];
      if (result.status === 'fulfilled') {
        batchResults.set(result.value.batchIndex, result.value.vectors);
      } else {
        const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
        batchErrors.set(item.batchIndex, reason);
        nextPending.push(item);
      }
    }

    pending = nextPending;
    if (pending.length > 0 && round < BATCH_RETRY_ROUNDS) {
      await new Promise(r => setTimeout(r, 500 * (round + 1)));
    }
  }

  if (pending.length > 0) {
    const detail = pending
      .map(({ batchIndex }) => `batch ${batchIndex}: ${batchErrors.get(batchIndex) ?? 'unknown error'}`)
      .join('; ');
    const message = `Embedding failed for ${pending.length}/${batches.length} batches after retries (${detail})`;
    if (options?.softFail) {
      console.warn(message);
      return null;
    }
    throw new Error(message);
  }

  return batches.flatMap((_, batchIndex) => batchResults.get(batchIndex)!);
}
