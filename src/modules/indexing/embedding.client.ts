import { env } from '../../config/env.js';
import { request } from '../../plugins/httpClient.js';
import pLimit from 'p-limit';

const limit = pLimit(5);
const BATCH_SIZE = 20;

interface EmbeddingData {
  embedding: number[];
  index: number;
}

interface EmbeddingResponse {
  data: EmbeddingData[];
  model: string;
  usage?: { total_tokens: number };
}

export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    batches.push(texts.slice(i, i + BATCH_SIZE));
  }

  const tasks = batches.map((batch, batchIndex) => limit(async () => {
    const { data } = await request<EmbeddingResponse>(env.EMBEDDING_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.EMBEDDING_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.EMBEDDING_MODEL,
        input: batch,
      }),
      retries: 1,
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

    return { batchIndex, vectors: sorted.map(d => d.embedding) };
  }));

  const results = await Promise.allSettled(tasks);
  const failures = results
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map(r => r.reason?.message ?? String(r.reason));

  if (failures.length > 0) {
    throw new Error(`Embedding failed for ${failures.length}/${batches.length} batches: ${failures.join('; ')}`);
  }

  const sorted = results
    .filter((r): r is PromiseFulfilledResult<{ batchIndex: number; vectors: number[][] }> => r.status === 'fulfilled')
    .sort((a, b) => a.value.batchIndex - b.value.batchIndex);

  return sorted.flatMap(r => r.value.vectors);
}
