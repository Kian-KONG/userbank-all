import { QdrantClient } from '@qdrant/js-client-rest';
import { env } from '../../config/env.js';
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

const COLLECTION_NAME = 'documents';

function hashToInt(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  return hash >>> 0;
}

let client: QdrantClient | null = null;

function getClient(): QdrantClient {
  if (!client) {
    client = new QdrantClient({
      url: env.VECTOR_STORE_API_URL,
      apiKey: env.VECTOR_STORE_API_KEY,
    });
  }
  return client;
}

export async function ensureCollection(): Promise<void> {
  const qdrant = getClient();
  const collections = await qdrant.getCollections();
  const exists = collections.collections.some(c => c.name === COLLECTION_NAME);
  if (!exists) {
    await qdrant.createCollection(COLLECTION_NAME, {
      vectors: { size: env.VECTOR_STORE_DIMENSION, distance: 'Cosine' },
    });
  }
}

export async function upsertVectors(
  docId: string,
  chunks: { content: string; index: number; filename: string }[],
  vectors: number[][],
): Promise<void> {
  const qdrant = getClient();

  const points = chunks.map((chunk, i) => ({
    id: hashToInt(docId + '_' + chunk.index),
    vector: vectors[i],
    payload: {
      text: chunk.content,
      sourceFile: chunk.filename,
      chunkIndex: chunk.index,
      documentId: docId,
    },
  }));

  await qdrant.upsert(COLLECTION_NAME, {
    wait: true,
    points,
  });

  await db.update(documents)
    .set({ chunksCount: chunks.length, externalId: docId })
    .where(eq(documents.id, docId))
    .run();
}

export async function search(vector: number[], topK: number = 10): Promise<SearchResult[]> {
  const qdrant = getClient();

  const results = await qdrant.search(COLLECTION_NAME, {
    vector,
    limit: topK,
    with_payload: true,
  });

  return results.map(r => ({
    id: String(r.id ?? ''),
    score: r.score ?? 0,
    metadata: parseMetadata(r.payload),
  }));
}

function parseMetadata(payload: unknown): ChunkMetadata {
  const p = (payload ?? {}) as Record<string, unknown>;
  return {
    text: String(p.text ?? ''),
    sourceFile: String(p.sourceFile ?? ''),
    chunkIndex: Number(p.chunkIndex ?? 0),
    documentId: String(p.documentId ?? ''),
  };
}

export async function pingVectorStore(): Promise<void> {
  const qdrant = getClient();
  await qdrant.getCollection(COLLECTION_NAME);
}

// Get all document chunks for native (long-context) RAG mode
export interface DocumentChunk {
  documentId: string;
  filename: string;
  content: string;
  index: number;
}

export async function getDocumentChunks(): Promise<DocumentChunk[]> {
  const qdrant = getClient();
  const all: DocumentChunk[] = [];

  // Scroll through all points in the collection
  let offset: string | number | null = null;
  while (true) {
    const result = await qdrant.scroll(COLLECTION_NAME, {
      limit: 100,
      offset: offset ?? undefined,
      with_payload: true,
      with_vector: false,
    });

    for (const point of result.points) {
      const payload = (point.payload ?? {}) as Record<string, unknown>;
      all.push({
        documentId: String(payload.documentId ?? ''),
        filename: String(payload.sourceFile ?? ''),
        content: String(payload.text ?? ''),
        index: Number(payload.chunkIndex ?? 0),
      });
    }

    if (!result.next_page_offset) break;
    offset = result.next_page_offset as string | number;
  }

  // Sort by document then chunk index
  all.sort((a, b) => a.documentId.localeCompare(b.documentId) || a.index - b.index);

  return all;
}
