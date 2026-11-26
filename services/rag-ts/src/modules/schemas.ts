import { z } from 'zod';

export const embedSchema = z.object({
  texts: z.array(z.string()),
  model: z.string().nullable().optional(),
  input_type: z.enum(['query', 'document']).default('document'),
});

export const indexChunkSchema = z.object({
  document_id: z.string(),
  group_id: z.string(),
  page_number: z.number().int(),
  text: z.string(),
  chunk_id: z.string().nullable().optional(),
  vector: z.array(z.number()).nullable().optional(),
  filename: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const batchChunkSchema = z.object({
  chunk_id: z.string(),
  page_number: z.number().int(),
  text: z.string(),
  vector: z.array(z.number()).nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const batchIndexSchema = z.object({
  group_id: z.string(),
  document_id: z.string(),
  filename: z.string().nullable().optional(),
  chunks: z.array(batchChunkSchema),
});

export const rerankSchema = z.object({
  query: z.string(),
  documents: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])),
  model: z.string().nullable().optional(),
  top_n: z.number().int().min(1).nullable().optional(),
});

export const retrieveSchema = z.object({
  query: z.string(),
  group_id: z.string(),
  filters: z.object({
    document_id: z.string().nullable().optional(),
    document_ids: z.array(z.string()).nullable().optional(),
  }).nullable().optional(),
  top_k: z.number().int().nullable().optional(),
  rerank_enabled: z.boolean().nullable().optional(),
  hybrid_enabled: z.boolean().nullable().optional().default(true),
}).superRefine((value, ctx) => {
  if (value.filters?.document_id && value.filters.document_ids) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Use document_id or document_ids, not both' });
  }
});

export const searchSchema = z.object({
  query: z.string(),
  collection: z.string(),
  filters: z.record(z.string(), z.unknown()).nullable().optional(),
  top_k: z.number().int().nullable().optional(),
  rerank_enabled: z.boolean().nullable().optional(),
  hybrid_enabled: z.boolean().nullable().optional().default(true),
});

export const visionSchema = z.object({
  pages: z.array(z.object({
    page_number: z.number().int().min(1),
    image_base64: z.string().min(1),
    image_mime: z.string().min(1).optional(),
  })).min(1),
});

const tableExtraSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).default([]),
  catalog: z.array(z.record(z.string(), z.unknown())).default([]),
  table_kind: z.string().nullable().optional(),
  schema_text: z.string().nullable().optional(),
});

export const tableIngestSchema = z.object({
  group_id: z.string(),
  document_id: z.string(),
  filename: z.string().nullable().optional(),
  rows: z.array(z.record(z.string(), z.unknown())).default([]),
  catalog: z.array(z.record(z.string(), z.unknown())).default([]),
  table_kind: z.string().nullable().optional(),
  schema_text: z.string().nullable().optional(),
  extra_tables: z.array(tableExtraSchema).default([]),
});

export const tableQuerySchema = z.object({
  group_id: z.string(),
  query: z.string(),
  document_id: z.string().nullable().optional(),
  document_ids: z.array(z.string()).nullable().optional(),
  questions: z.array(z.string()).default([]),
  sql: z.string().nullable().optional(),
  limit: z.number().int().nullable().optional(),
  table_kind: z.string().nullable().optional(),
});

export type EmbedRequest = z.infer<typeof embedSchema>;
export type IndexChunkRequest = z.infer<typeof indexChunkSchema>;
export type BatchIndexRequest = z.infer<typeof batchIndexSchema>;
export type RerankRequest = z.infer<typeof rerankSchema>;
export type RetrieveRequest = z.infer<typeof retrieveSchema>;
export type SearchRequest = z.infer<typeof searchSchema>;
export type VisionRequest = z.infer<typeof visionSchema>;
export type TableIngestRequest = z.infer<typeof tableIngestSchema>;
export type TableQueryRequest = z.infer<typeof tableQuerySchema>;
