import type { FastifyInstance } from 'fastify';

import { buildApp } from '../src/app.js';
import { loadConfig, type RagConfig } from '../src/core/config.js';
import type {
  AppDependencies,
  EmbeddingClient,
  QdrantClientPort,
  RerankerClient,
  SearchResult,
  TablesClient,
  VisionClient,
} from '../src/core/types.js';

export const SECRET = 'test-rag-secret';

export function testConfig(env: Record<string, string> = {}): RagConfig {
  return loadConfig({
    RAG_INTERNAL_SECRET: SECRET,
    EMBEDDING_API_KEY: 'test-embedding-key',
    RERANKER_API_KEY: 'test-rerank-key',
    LLM_API_KEY: 'test-llm-key',
    VECTOR_DIMENSION: '3',
    ...env,
  });
}

export function searchHit(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    chunk_id: 'chunk-1',
    document_id: 'doc-1',
    page_number: 1,
    filename: 'document.pdf',
    section_id: null,
    paragraph_index: null,
    section_title: null,
    text: 'A relevant passage',
    score: 0.8,
    dense_score: 0.8,
    score_kind: 'cosine',
    reranked: false,
    metadata: {},
    ...overrides,
  };
}

export function makeDeps(overrides: {
  embedding?: Partial<EmbeddingClient>;
  reranker?: Partial<RerankerClient>;
  vision?: Partial<VisionClient>;
  qdrant?: Partial<QdrantClientPort>;
  tables?: Partial<TablesClient>;
} = {}): AppDependencies {
  const embedding: EmbeddingClient = {
    embed: async (texts) => texts.map(() => [0.1, 0.2, 0.3]),
    probe: async () => undefined,
    ...overrides.embedding,
  };
  const reranker: RerankerClient = {
    rerank: async (_query, documents) => documents.map((_document, index) => ({
      index,
      relevance_score: 0.9 - index * 0.1,
    })),
    probe: async () => undefined,
    ...overrides.reranker,
  };
  const vision: VisionClient = {
    describePagesWithDowngrade: async (pages) => pages.map((page) => `page ${page.page_number}`),
    ...overrides.vision,
  };
  const qdrant: QdrantClientPort = {
    ping: async () => undefined,
    upsertBatch: async (inputs) => inputs.map((input) => input.chunkId ?? `${input.documentId}:${input.pageNumber}`),
    upsert: async (input) => input.chunkId ?? `${input.documentId}:${input.pageNumber}`,
    search: async () => [searchHit()],
    hybridSearch: async () => [searchHit({ score: 0.5, score_kind: 'rrf' })],
    deleteDocument: async () => 1,
    ...overrides.qdrant,
  };
  const tables: TablesClient = {
    ingest: async (input) => ({
      row_count: input.rows.length,
      catalog_count: input.catalog?.length ?? 0,
      extra_row_count: input.extraTables?.reduce((sum, table) => sum + (table.rows?.length ?? 0), 0) ?? 0,
    }),
    query: async () => ({ sql: 'SELECT 1 AS n', columns: ['n'], rows: [[1]], row_count: 1, repaired: false, error: null }),
    delete: async () => 1,
    ...overrides.tables,
  };
  return { embedding, reranker, vision, qdrant, tables };
}

export async function makeApp(
  options: {
    config?: RagConfig;
    deps?: AppDependencies;
    readyProbeTtlMs?: number;
    clock?: () => number;
  } = {},
): Promise<FastifyInstance> {
  return buildApp({
    config: options.config ?? testConfig(),
    deps: options.deps ?? makeDeps(),
    ...(options.readyProbeTtlMs !== undefined ? { readyProbeTtlMs: options.readyProbeTtlMs } : {}),
    ...(options.clock !== undefined ? { clock: options.clock } : {}),
  });
}
