/** DeepSeek v4-pro context window: 1,048,576 tokens. Reserve ~32K for response + overhead. */
export const CONTEXT_LIMIT = 1_016_000;

/** Conservative estimate: ~3.5 chars per token for mixed EN/ZH text */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/** Cosine similarity between two equal-length vectors */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
