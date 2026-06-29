import { createHash } from 'node:crypto';
import { env } from '../../../config/env.js';
import { ensureKnowledgeCollection, getQdrantClient } from '../../../plugins/qdrant.js';

export interface VectorPointInput {
  id: string;
  embedding: number[];
  groupId: string;
  documentId?: string;
  pageNumber?: number;
  content?: string;
}

function chunkPointId(chunkId: string): string {
  const hash = createHash('sha256').update(chunkId).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

function parseChunkRef(point: VectorPointInput): { documentId: string; pageNumber: number } {
  if (point.documentId != null && point.pageNumber != null) {
    return { documentId: point.documentId, pageNumber: point.pageNumber };
  }
  const [documentId, pageStr] = point.id.split(':');
  return { documentId, pageNumber: parseInt(pageStr, 10) };
}

function toQdrantPoint(point: VectorPointInput) {
  const { documentId, pageNumber } = parseChunkRef(point);
  return {
    id: chunkPointId(point.id),
    vector: point.embedding,
    payload: {
      chunk_id: point.id,
      document_id: documentId,
      page_number: pageNumber,
      group_id: point.groupId,
      content: point.content?.slice(0, 200) ?? '',
    },
  };
}

async function upsertPoints(points: VectorPointInput[]): Promise<void> {
  if (points.length === 0) return;
  await ensureKnowledgeCollection();
  await getQdrantClient().upsert(env.QDRANT_COLLECTION, {
    wait: true,
    points: points.map(toQdrantPoint),
  });
}

export async function cosineIndexCount(): Promise<number> {
  await ensureKnowledgeCollection();
  const info = await getQdrantClient().getCollection(env.QDRANT_COLLECTION);
  return info.points_count ?? 0;
}

export async function cosineSearch(
  queryVector: number[],
  topK: number,
  groupId: string,
): Promise<Array<{ id: string; score: number }>> {
  await ensureKnowledgeCollection();
  const results = await getQdrantClient().search(env.QDRANT_COLLECTION, {
    vector: queryVector,
    limit: topK,
    with_payload: true,
    filter: {
      must: [{ key: 'group_id', match: { value: groupId } }],
    },
  });

  return results
    .map((result) => {
      const payload = result.payload as { chunk_id?: string } | undefined;
      const chunkId = payload?.chunk_id;
      if (!chunkId) return null;
      return { id: chunkId, score: result.score };
    })
    .filter((result): result is { id: string; score: number } => result !== null);
}

export async function cosineAddVectors(
  groupId: string,
  chunks: Array<{ id: string; embedding: number[]; documentId?: string; pageNumber?: number; content?: string }>,
): Promise<void> {
  await upsertPoints(chunks.map((chunk) => ({ ...chunk, groupId })));
}

export async function cosineUpdateVector(
  groupId: string,
  id: string,
  embedding: number[],
  metadata?: { documentId?: string; pageNumber?: number; content?: string },
): Promise<void> {
  await upsertPoints([{ id, embedding, groupId, ...metadata }]);
}

export async function cosineRemoveDocument(documentId: string): Promise<void> {
  await ensureKnowledgeCollection();
  await getQdrantClient().delete(env.QDRANT_COLLECTION, {
    wait: true,
    filter: {
      must: [{ key: 'document_id', match: { value: documentId } }],
    },
  });
}

export async function cosineClear(): Promise<void> {
  await ensureKnowledgeCollection();
  await getQdrantClient().delete(env.QDRANT_COLLECTION, {
    wait: true,
    filter: {},
  });
}
