export type InputType = 'query' | 'document';

export interface EmbeddingClient {
  embed(texts: string[], model?: string, inputType?: InputType): Promise<number[][]>;
  probe(): Promise<void>;
}

export interface RerankResult {
  index: number;
  relevance_score: number;
}

export interface RerankerClient {
  rerank(query: string, documents: Array<string | Record<string, unknown>>, model?: string, topN?: number): Promise<RerankResult[]>;
  probe(): Promise<void>;
}

export interface VisionPage {
  page_number: number;
  image_base64: string;
  image_mime?: string | undefined;
}

export interface VisionClient {
  describePagesWithDowngrade(pages: VisionPage[]): Promise<string[]>;
}

export interface SearchResult {
  chunk_id: string;
  document_id?: string | null;
  page_number?: number | null;
  filename?: string | null;
  section_id?: string | null;
  paragraph_index?: number | null;
  section_title?: string | null;
  text: string;
  score: number;
  dense_score?: number | null;
  score_kind?: string;
  reranked?: boolean;
  metadata: Record<string, unknown>;
}

export interface QdrantClientPort {
  ping(): Promise<void>;
  upsertBatch(inputs: Array<{
    groupId: string;
    documentId: string;
    pageNumber: number;
    text: string;
    vector: number[];
    metadata?: Record<string, unknown> | null;
    chunkId?: string | null;
    filename?: string | null;
  }>): Promise<string[]>;
  upsert(input: {
    groupId: string;
    documentId: string;
    pageNumber: number;
    text: string;
    vector: number[];
    metadata?: Record<string, unknown> | null;
    chunkId?: string | null;
    filename?: string | null;
  }): Promise<string>;
  search(input: {
    groupId: string;
    vector: number[];
    topK?: number | null;
    documentId?: string | null;
    documentIds?: string[] | null;
  }): Promise<SearchResult[]>;
  hybridSearch(input: {
    groupId: string;
    denseVector: number[];
    queryText: string;
    topK?: number | null;
    documentId?: string | null;
    documentIds?: string[] | null;
  }): Promise<SearchResult[]>;
  deleteDocument(groupId: string, documentId: string): Promise<number>;
}

export interface TableIngestResult {
  row_count: number;
  catalog_count: number;
  extra_row_count: number;
}

export interface TableQueryResult {
  sql: string;
  columns: string[];
  rows: unknown[][];
  row_count: number;
  repaired: boolean;
  error: string | null;
}

export interface TablesClient {
  ingest(input: {
    groupId: string;
    documentId: string;
    rows: Array<Record<string, unknown>>;
    catalog?: Array<Record<string, unknown>>;
    filename?: string | null;
    tableKind?: string | null;
    schemaText?: string | null;
    extraTables?: Array<{
      rows?: Array<Record<string, unknown>>;
      catalog?: Array<Record<string, unknown>>;
      table_kind?: string | null;
      schema_text?: string | null;
    }>;
  }): Promise<TableIngestResult>;
  query(input: {
    groupId: string;
    question: string;
    documentId?: string | null;
    documentIds?: string[] | null;
    questions?: string[];
    sql?: string | null;
    limit?: number | null;
    tableKind?: string | null;
  }): Promise<TableQueryResult>;
  delete(groupId: string, documentId: string): Promise<number>;
}

export interface AppDependencies {
  embedding: EmbeddingClient;
  reranker: RerankerClient;
  vision: VisionClient;
  qdrant: QdrantClientPort;
  tables: TablesClient;
}

export interface BuildAppOptions {
  config: import('./config.js').RagConfig;
  deps: AppDependencies;
  readyProbeTtlMs?: number;
  clock?: () => number;
}
