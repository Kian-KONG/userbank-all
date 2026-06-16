import { pgTable, text, integer, doublePrecision, jsonb, boolean, primaryKey, timestamp } from 'drizzle-orm/pg-core';

export const documents = pgTable('documents', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  status: text('status').$type<'pending' | 'processing' | 'completed' | 'failed'>().notNull().default('pending'),
  chunksCount: integer('chunks_count').default(0),
  storagePath: text('storage_path'),
  externalId: text('external_id'),
  errorMessage: text('error_message'),
  size: integer('size').default(0),
  mimeType: text('mime_type'),
  groupId: text('group_id'),
  source: text('source').notNull().default('upload'),
  createdAt: text('created_at').notNull(),
});

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  documentId: text('document_id').notNull().references(() => documents.id),
  type: text('type').notNull(),
  status: text('status').$type<'pending' | 'processing' | 'completed' | 'failed'>().notNull().default('pending'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull(),
});

export const personas = pgTable('personas', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  systemPrompt: text('system_prompt').notNull().default(''),
  description: text('description').default(''),
  model: text('model').default('deepseek-v4-pro'),
  temperature: doublePrecision('temperature').default(0.7),
  avatar: text('avatar'),
  traits: jsonb('traits').$type<{ identity?: string; age?: number; gender?: 'male' | 'female'; location?: string; expertise?: string[]; preferences?: string[]; goals?: string[]; style?: string }>().default({}),
  context: jsonb('context').$type<{ newsQuery?: string; aliases?: string[]; topics?: string[]; locale?: string }>().default({}),
  newsEnabled: boolean('news_enabled').notNull().default(false),
  source: text('source').default('user'),
  groupId: text('group_id'),
  lastNewsFetchAt: text('last_news_fetch_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const personaDocuments = pgTable('persona_documents', {
  id: text('id').primaryKey(),
  personaId: text('persona_id').notNull().references(() => personas.id),
  filename: text('filename').notNull(),
  content: text('content').notNull().default(''),
  structure: text('structure'),
  source: text('source').notNull().default('upload'),
  createdAt: text('created_at').notNull(),
});

export const personaNews = pgTable('persona_news', {
  id: text('id').primaryKey(),
  personaId: text('persona_id').notNull().references(() => personas.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  snippet: text('snippet').default(''),
  source: text('source').notNull().default('exa'),
  provider: text('provider').notNull().default('exa'),
  publishedAt: text('published_at'),
  fetchedAt: text('fetched_at'),
  raw: jsonb('raw'),
  groupId: text('group_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const apiUsageMonthly = pgTable('api_usage_monthly', {
  provider: text('provider').notNull(),
  month: text('month').notNull(),
  count: integer('count').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

export const personaNewsFetches = pgTable('persona_news_fetches', {
  personaId: text('persona_id').notNull().references(() => personas.id, { onDelete: 'cascade' }),
  fetchDate: text('fetch_date').notNull(),
  groupId: text('group_id'),
  status: text('status').notNull().default('skipped'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  title: text('title').default(''),
  personaId: text('persona_id'),
  mode: text('mode').$type<'single' | 'group'>().notNull().default('single'),
  styleId: text('style_id'),
  groupId: text('group_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const conversationPersonas = pgTable('conversation_personas', {
  conversationId: text('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  personaId: text('persona_id').notNull().references(() => personas.id),
  position: integer('position').notNull().default(0),
}, (table) => [
  primaryKey({ columns: [table.conversationId, table.personaId] }),
]);

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  role: text('role').$type<'system' | 'user' | 'assistant'>().notNull(),
  content: text('content').notNull(),
  personaId: text('persona_id'),
  citations: jsonb('citations'),
  createdAt: text('created_at').notNull(),
});

export const memories = pgTable('memories', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  type: text('type').notNull().default('fact'),
  content: text('content').notNull(),
  embedding: text('embedding'),
  createdAt: text('created_at').notNull(),
});

export const replyStyles = pgTable('reply_styles', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  prompt: text('prompt').notNull(),
  isDefault: integer('is_default').default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const personaGenerators = pgTable('persona_generators', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  prompt: text('prompt').notNull(),
  category: text('category').default('general'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const orgs = pgTable('orgs', {
  orgId: text('org_id').primaryKey(),
  status: text('status').$type<'active' | 'trial' | 'expired' | 'suspended'>().notNull().default('active'),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const productProjects = pgTable('product_projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').default(''),
  ideaDescription: text('idea_description').default(''),
  problemStatement: text('problem_statement').default(''),
  valueProposition: text('value_proposition').default(''),
  competitiveLandscape: text('competitive_landscape').default(''),
  salesModel: text('sales_model').default(''),
  technicalFactors: text('technical_factors').default(''),
  targetAudience: text('target_audience').default(''),
  csvData: jsonb('csv_data'),
  csvFilename: text('csv_filename'),
  personaId: text('persona_id'),
  personaIds: jsonb('persona_ids'),
  groupId: text('group_id'),
  source: text('source').default('user'),
  status: text('status').default('draft'),
  evaluation: jsonb('evaluation'),
  evaluations: jsonb('evaluations'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
