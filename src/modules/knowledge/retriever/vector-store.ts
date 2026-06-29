import { env } from '../../../config/env.js';
import * as memoryStore from './brute-force.js';
import * as qdrantStore from './qdrant-vector.js';

const store = env.VECTOR_STORE === 'memory' ? memoryStore : qdrantStore;

export type VectorPointInput = qdrantStore.VectorPointInput;

export async function cosineIndexCount(): Promise<number> {
  if (env.VECTOR_STORE === 'memory') {
    return memoryStore.cosineIndexCount();
  }
  return qdrantStore.cosineIndexCount();
}

export async function cosineSearch(
  queryVector: number[],
  topK: number,
  groupId: string,
): Promise<Array<{ id: string; score: number }>> {
  if (env.VECTOR_STORE === 'memory') {
    return memoryStore.cosineSearch(queryVector, topK);
  }
  return qdrantStore.cosineSearch(queryVector, topK, groupId);
}

export async function cosineAddVectors(
  groupId: string,
  chunks: Array<{ id: string; embedding: number[]; documentId?: string; pageNumber?: number; content?: string }>,
): Promise<void> {
  if (env.VECTOR_STORE === 'memory') {
    memoryStore.cosineAddVectors(chunks.map(({ id, embedding }) => ({ id, embedding })));
    return;
  }
  await qdrantStore.cosineAddVectors(groupId, chunks);
}

export async function cosineUpdateVector(
  groupId: string,
  id: string,
  embedding: number[],
  metadata?: { documentId?: string; pageNumber?: number; content?: string },
): Promise<void> {
  if (env.VECTOR_STORE === 'memory') {
    memoryStore.cosineUpdateVector(id, embedding);
    return;
  }
  await qdrantStore.cosineUpdateVector(groupId, id, embedding, metadata);
}

export async function cosineRemoveDocument(documentId: string): Promise<void> {
  if (env.VECTOR_STORE === 'memory') {
    memoryStore.cosineRemoveDocument(documentId);
    return;
  }
  await qdrantStore.cosineRemoveDocument(documentId);
}

export async function cosineClear(): Promise<void> {
  if (env.VECTOR_STORE === 'memory') {
    memoryStore.cosineClear();
    return;
  }
  await qdrantStore.cosineClear();
}

/** Used by migration script and startup checks. */
export const qdrantVectorStore = qdrantStore;
export const memoryVectorStore = memoryStore;
