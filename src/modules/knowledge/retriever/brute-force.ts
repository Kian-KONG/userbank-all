const _vectors = new Map<string, number[]>();

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function cosineIndexCount(): number {
  return _vectors.size;
}

export function cosineSearch(
  queryVector: number[],
  topK = 20,
): Array<{ id: string; score: number }> {
  if (_vectors.size === 0) return [];

  const results: Array<{ id: string; score: number }> = [];
  for (const [id, vec] of _vectors) {
    const score = cosineSimilarity(queryVector, vec);
    results.push({ id, score });
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK);
}

export function cosineAddVectors(chunks: Array<{ id: string; embedding: number[] }>): void {
  for (const chunk of chunks) {
    _vectors.set(chunk.id, chunk.embedding);
  }
}

export function cosineRemoveDocument(documentId: string): void {
  const prefix = `${documentId}:`;
  for (const id of _vectors.keys()) {
    if (id.startsWith(prefix)) {
      _vectors.delete(id);
    }
  }
}

export function cosineUpdateVector(id: string, embedding: number[]): void {
  _vectors.set(id, embedding);
}

export function cosineClear(): void {
  _vectors.clear();
}
