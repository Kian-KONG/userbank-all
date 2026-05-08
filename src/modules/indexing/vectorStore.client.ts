import { env } from '../../config/env.js';
import { request } from '../../plugins/httpClient.js';
import { db, documents } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';

export interface ChunkMetadata {
  text: string;
  sourceFile: string;
  chunkIndex: number;
  documentId: string;
}

export interface SearchResult {
  id: string;
  score: number;
  metadata: ChunkMetadata;
}

interface PineconeUpsertRequest {
  vectors: {
    id: string;
    values: number[];
    metadata: Record<string, unknown>;
  }[];
  namespace?: string;
}

interface PineconeQueryRequest {
  vector: number[];
  topK: number;
  includeMetadata: boolean;
  namespace?: string;
}

interface PineconeQueryResponse {
  matches: {
    id: string;
    score: number;
    metadata: Record<string, unknown>;
  }[];
  namespace: string;
}

export async function upsertVectors(
  docId: string,
  chunks: { content: string; index: number; filename: string }[],
  vectors: number[][],
): Promise<void> {
  const pineconeVectors = chunks.map((chunk, i) => ({
    id: `${docId}_${chunk.index}`,
    values: vectors[i],
    metadata: {
      text: chunk.content,
      sourceFile: chunk.filename,
      chunkIndex: chunk.index,
      documentId: docId,
    },
  }));

  await request<PineconeUpsertRequest>(`${env.VECTOR_STORE_API_URL}/vectors/upsert`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.VECTOR_STORE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      vectors: pineconeVectors,
    } satisfies PineconeUpsertRequest),
  });

  await db.update(documents)
    .set({ chunksCount: chunks.length, externalId: docId })
    .where(eq(documents.id, docId))
    .run();
}

export async function search(vector: number[], topK: number = 10): Promise<SearchResult[]> {
  const { data } = await request<PineconeQueryResponse>(`${env.VECTOR_STORE_API_URL}/query`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.VECTOR_STORE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      vector,
      topK,
      includeMetadata: true,
    } satisfies PineconeQueryRequest),
  });

  return data.matches.map(m => ({
    id: m.id,
    score: m.score,
    metadata: m.metadata as unknown as ChunkMetadata,
  }));
}
