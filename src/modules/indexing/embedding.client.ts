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

    return { batchIndex, vectors: data.data
      .sort((a, b) => a.index - b.index)
      .map(d => d.embedding) };
  }));

  const results = await Promise.allSettled(tasks);
  const sorted = results
    .filter((r): r is PromiseFulfilledResult<{ batchIndex: number; vectors: number[][] }> => r.status === 'fulfilled')
    .sort((a, b) => a.value.batchIndex - b.value.batchIndex);

  if (sorted.length === 0) {
    const errors = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map(r => r.reason?.message ?? String(r.reason));
    throw new Error(`All embedding batches failed: ${errors.join('; ')}`);
  }

  if (sorted.length < batches.length) {
    console.warn(`Embedding: ${batches.length - sorted.length}/${batches.length} batches failed, proceeding with partial results`);
  }

  return sorted.flatMap(r => r.value.vectors);
}
