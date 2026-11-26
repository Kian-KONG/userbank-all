import { createHash } from 'node:crypto';
import { QdrantClient } from '@qdrant/js-client-rest';

import type { RagConfig } from '../core/config.js';
import type { QdrantClientPort, SearchResult } from '../core/types.js';
import { isRecord } from '../clients/http.js';
import { textToSparseVector } from './bm25.js';

const DENSE_VECTOR_NAME = 'dense';
const BM25_VECTOR_NAME = 'bm25';
const DNS_NAMESPACE = Buffer.from('6ba7b8109dad11d180b400c04fd430c8', 'hex');

type PointRecord = {
  id: string | number;
  score?: number | null;
  payload?: Record<string, unknown> | null;
};

function uuidV5(name: string, namespace: Buffer): string {
  const hash = createHash('sha1').update(namespace).update(Buffer.from(name, 'utf8')).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function normalizeQdrantUrl(raw: string): string {
  const url = new URL(raw);
  if (url.hostname === 'localhost' || url.hostname === '[::1]' || url.hostname === '::1') {
    url.hostname = '127.0.0.1';
  }
  return url.toString().replace(/\/$/, '');
}

export function qdrantPointId(documentId: string, pageNumber: number, chunkId?: string | null): string {
  return uuidV5(chunkId || `${documentId}:${pageNumber}`, DNS_NAMESPACE);
}

function documentFilter(
  documentId?: string | null,
  documentIds?: string[] | null,
): Record<string, unknown> | undefined {
  if (documentIds?.length) {
    return { must: [{ key: 'document_id', match: { any: documentIds } }] };
  }
  if (documentId) {
    return { must: [{ key: 'document_id', match: { value: documentId } }] };
  }
  return undefined;
}

function resultFromPoint(point: PointRecord): SearchResult {
  const payload = isRecord(point.payload) ? point.payload : {};
  const text = typeof payload.text === 'string'
    ? payload.text
    : typeof payload.content === 'string' ? payload.content : '';
  const metadata = { ...payload };
  for (const key of [
    'chunk_id', 'document_id', 'page_number', 'filename', 'section_id',
    'paragraph_index', 'section_title', 'text', 'content',
  ]) delete metadata[key];
  return {
    chunk_id: typeof payload.chunk_id === 'string' ? payload.chunk_id : String(point.id),
    document_id: typeof payload.document_id === 'string' ? payload.document_id : null,
    page_number: typeof payload.page_number === 'number' ? payload.page_number : null,
    filename: typeof payload.filename === 'string' ? payload.filename : null,
    section_id: typeof payload.section_id === 'string' ? payload.section_id : null,
    paragraph_index: typeof payload.paragraph_index === 'number' ? payload.paragraph_index : null,
    section_title: typeof payload.section_title === 'string' ? payload.section_title : null,
    text,
    score: typeof point.score === 'number' ? point.score : 0,
    metadata,
  };
}

export class QdrantService implements QdrantClientPort {
  private readonly url: string;
  private readonly client: QdrantClient;

  constructor(private readonly config: RagConfig, client?: QdrantClient) {
    this.url = normalizeQdrantUrl(config.qdrantUrl);
    this.client = client ?? new QdrantClient({
      url: this.url,
      timeout: Math.max(1, Math.ceil(config.qdrantTimeoutMs / 1000)),
      checkCompatibility: false,
    });
  }

  private collectionName(groupId: string): string {
    return `${this.config.qdrantCollectionPrefix}_${groupId}`;
  }

  async ping(): Promise<void> {
    await this.client.getCollections();
  }

  private async collectionExists(name: string): Promise<boolean> {
    const response = await this.client.getCollections();
    return response.collections.some((collection) => collection.name === name);
  }

  private async isHybridCollection(name: string): Promise<boolean> {
    const info = await this.client.getCollection(name);
    const vectors = info.config.params.vectors;
    const sparse = info.config.params.sparse_vectors ?? {};
    return isRecord(vectors) && DENSE_VECTOR_NAME in vectors && BM25_VECTOR_NAME in sparse;
  }

  async ensureCollection(groupId: string): Promise<void> {
    const name = this.collectionName(groupId);
    if (await this.collectionExists(name)) {
      if (await this.isHybridCollection(name)) return;
      throw new Error(`Collection ${name} is not a dense+bm25 hybrid collection`);
    }
    await this.client.createCollection(name, {
      vectors: {
        [DENSE_VECTOR_NAME]: { size: this.config.vectorDimension, distance: 'Cosine' },
      },
      sparse_vectors: {
        [BM25_VECTOR_NAME]: { modifier: 'idf' },
      },
    });
  }

  private payload(input: {
    documentId: string;
    pageNumber: number;
    text: string;
    metadata?: Record<string, unknown> | null;
    chunkId?: string | null;
    filename?: string | null;
  }): { chunkId: string; payload: Record<string, unknown> } {
    const chunkId = input.chunkId || `${input.documentId}:${input.pageNumber}`;
    const payload: Record<string, unknown> = {
      chunk_id: chunkId,
      document_id: input.documentId,
      page_number: input.pageNumber,
      text: input.text,
      ...(input.metadata ?? {}),
    };
    if (input.filename !== undefined && input.filename !== null) payload.filename = input.filename;
    return { chunkId, payload };
  }

  private point(input: {
    groupId: string;
    documentId: string;
    pageNumber: number;
    text: string;
    vector: number[];
    metadata?: Record<string, unknown> | null;
    chunkId?: string | null;
    filename?: string | null;
  }) {
    const { chunkId, payload } = this.payload(input);
    return {
      id: qdrantPointId(input.documentId, input.pageNumber, input.chunkId),
      vector: {
        [DENSE_VECTOR_NAME]: input.vector,
        [BM25_VECTOR_NAME]: textToSparseVector(input.text),
      },
      payload,
    };
  }

  async upsertBatch(inputs: Array<{
    groupId: string;
    documentId: string;
    pageNumber: number;
    text: string;
    vector: number[];
    metadata?: Record<string, unknown> | null;
    chunkId?: string | null;
    filename?: string | null;
  }>): Promise<string[]> {
    if (!inputs.length) return [];
    const groupId = inputs[0]!.groupId;
    if (inputs.some((input) => input.groupId !== groupId)) {
      throw new Error('A batch upsert must target one group');
    }
    if (inputs.some((input) => input.vector.length !== this.config.vectorDimension)) {
      throw new Error(`Vector dimension must be ${this.config.vectorDimension}`);
    }
    await this.ensureCollection(groupId);
    const points = inputs.map((input) => this.point(input));
    await this.client.upsert(this.collectionName(groupId), { wait: true, points });
    return points.map((point) => String(point.payload.chunk_id));
  }

  async upsert(input: {
    groupId: string;
    documentId: string;
    pageNumber: number;
    text: string;
    vector: number[];
    metadata?: Record<string, unknown> | null;
    chunkId?: string | null;
    filename?: string | null;
  }): Promise<string> {
    return (await this.upsertBatch([input]))[0]!;
  }

  async search(input: {
    groupId: string;
    vector: number[];
    topK?: number | null;
    documentId?: string | null;
    documentIds?: string[] | null;
  }): Promise<SearchResult[]> {
    const name = this.collectionName(input.groupId);
    if (!(await this.collectionExists(name))) return [];
    if (!(await this.isHybridCollection(name))) return [];
    const response = await this.client.query(name, {
      query: input.vector,
      using: DENSE_VECTOR_NAME,
      limit: input.topK ?? this.config.searchTopK,
      ...(documentFilter(input.documentId, input.documentIds)
        ? { filter: documentFilter(input.documentId, input.documentIds)! }
        : {}),
      with_payload: true,
    });
    return response.points.map((point) => resultFromPoint(point as PointRecord));
  }

  async hybridSearch(input: {
    groupId: string;
    denseVector: number[];
    queryText: string;
    topK?: number | null;
    documentId?: string | null;
    documentIds?: string[] | null;
  }): Promise<SearchResult[]> {
    const name = this.collectionName(input.groupId);
    if (!(await this.collectionExists(name))) return [];
    if (!(await this.isHybridCollection(name))) return [];
    const sparse = textToSparseVector(input.queryText);
    if (!sparse.indices.length) {
      return this.search({
        groupId: input.groupId,
        vector: input.denseVector,
        ...(input.topK !== undefined ? { topK: input.topK } : {}),
        ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
        ...(input.documentIds !== undefined ? { documentIds: input.documentIds } : {}),
      });
    }
    const limit = input.topK ?? this.config.searchTopK;
    const filter = documentFilter(input.documentId, input.documentIds);
    const response = await this.client.query(name, {
      prefetch: [
        {
          query: input.denseVector,
          using: DENSE_VECTOR_NAME,
          limit,
          ...(filter ? { filter } : {}),
        },
        {
          query: sparse,
          using: BM25_VECTOR_NAME,
          limit,
          ...(filter ? { filter } : {}),
        },
      ],
      query: { fusion: 'rrf' },
      limit,
      with_payload: true,
    });
    return response.points.map((point) => resultFromPoint(point as PointRecord));
  }

  async deleteDocument(groupId: string, documentId: string): Promise<number> {
    const name = this.collectionName(groupId);
    if (!(await this.collectionExists(name))) return 0;
    const filter = {
      must: [{ key: 'document_id', match: { value: documentId } }],
    };
    const count = await this.client.count(name, { exact: true, filter });
    if (count.count === 0) return 0;
    const result = await this.client.delete(name, { wait: true, filter });
    return result.status === 'completed' || result.status === 'acknowledged' ? 1 : 0;
  }
}
