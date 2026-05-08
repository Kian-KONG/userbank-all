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

  const tasks = batches.map(batch => limit(async () => {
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

    return data.data
      .sort((a, b) => a.index - b.index)
      .map(d => d.embedding);
  }));

  const results = await Promise.all(tasks);
  return results.flat();
}
