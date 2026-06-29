import { pgTable, text, integer } from 'drizzle-orm/pg-core';

export const knowledgeDocuments = pgTable('knowledge_documents', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  sourceType: text('source_type').$type<'text' | 'image'>().notNull(),
  status: text('status').$type<'pending' | 'processing' | 'completed' | 'partial' | 'failed' | 'cancelled'>().notNull().default('pending'),
  pageCount: integer('page_count'),
  size: integer('size').default(0),
  groupId: text('group_id').notNull(),
  userId: text('user_id'),
  errorMsg: text('error_msg'),
  createdAt: text('created_at').notNull(),
});

export const knowledgeChunks = pgTable('knowledge_chunks', {
  id: text('id').primaryKey(),
  documentId: text('document_id').notNull().references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
  pageNumber: integer('page_number').notNull(),
  content: text('content').notNull().default(''),
  embedding: text('embedding').notNull(),
  textOssKey: text('text_oss_key').notNull(),
  imageOssKey: text('image_oss_key'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  uniqueDocPage: { unique: [table.documentId, table.pageNumber] },
}));
