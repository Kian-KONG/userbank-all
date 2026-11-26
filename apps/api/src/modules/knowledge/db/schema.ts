import { pgTable, text, integer, jsonb } from 'drizzle-orm/pg-core';

export const knowledgeDocuments = pgTable('knowledge_documents', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  sourceType: text('source_type').$type<'text' | 'image'>().notNull(),
  status: text('status').$type<'pending' | 'processing' | 'completed' | 'partial' | 'failed' | 'cancelled'>().notNull().default('pending'),
  pageCount: integer('page_count'),
  /** Total pages in source PDF/PPTX; may exceed pageCount when render is partial. */
  expectedPageCount: integer('expected_page_count'),
  size: integer('size').default(0),
  groupId: text('group_id').notNull(),
  userId: text('user_id'),
  contentHash: text('content_hash'),
  errorMsg: text('error_msg'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by'),
  createdAt: text('created_at').notNull(),
});

export const knowledgeChunks = pgTable('knowledge_chunks', {
  id: text('id').primaryKey(),
  documentId: text('document_id').notNull().references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
  /** Sequential chunk index within the document (1-based). PDF image docs align with source page. */
  pageNumber: integer('page_number').notNull(),
  /** Original PDF page when source_type=image; null for text documents. */
  sourcePageNumber: integer('source_page_number'),
  content: text('content').notNull().default(''),
  /** Full searchable text for pg_textsearch BM25 (OSS is still SSOT for LLM context). */
  searchText: text('search_text').notNull().default(''),
  embedding: text('embedding'),
  textOssKey: text('text_oss_key').notNull(),
  imageOssKey: text('image_oss_key'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  uniqueDocPage: { unique: [table.documentId, table.pageNumber] },
}));

export type KnowledgeAuditAction =
  | 'upload'
  | 'upload_skipped'
  | 'delete'
  | 'cancel'
  | 'retry'
  | 'page_update';

export const knowledgeAuditEvents = pgTable('knowledge_audit_events', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull(),
  actorUserId: text('actor_user_id').notNull(),
  documentId: text('document_id'),
  action: text('action').$type<KnowledgeAuditAction>().notNull(),
  filename: text('filename'),
  sourceType: text('source_type'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  createdAt: text('created_at').notNull(),
});
