import { pgTable, text, integer } from 'drizzle-orm/pg-core';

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
