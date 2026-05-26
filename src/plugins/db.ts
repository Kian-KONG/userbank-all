import { drizzle } from 'drizzle-orm/node-postgres';
import { pgTable, text, integer, doublePrecision, jsonb } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';

export const pool = new Pool({ connectionString: env.DATABASE_URL });

export const db = drizzle(pool);

export const pingDB = async (): Promise<boolean> => {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
};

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
  traits: jsonb('traits').$type<{ identity?: string; expertise?: string[]; preferences?: string[]; goals?: string[]; style?: string }>().default({}),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const personaDocuments = pgTable('persona_documents', {
  id: text('id').primaryKey(),
  personaId: text('persona_id').notNull().references(() => personas.id),
  filename: text('filename').notNull(),
  content: text('content').notNull().default(''),
  structure: text('structure'),
  createdAt: text('created_at').notNull(),
});

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  title: text('title').default(''),
  personaId: text('persona_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  role: text('role').$type<'system' | 'user' | 'assistant'>().notNull(),
  content: text('content').notNull(),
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

export const sharedConversations = pgTable('shared_conversations', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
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

export async function initDB() {
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to enable pgvector extension. Ensure PostgreSQL has the vector extension installed: ${message}`);
  }

  const stmts = [
    `CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      chunks_count INTEGER DEFAULT 0,
      storage_path TEXT,
      external_id TEXT,
      error_message TEXT,
      size INTEGER DEFAULT 0,
      mime_type TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      error_message TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS personas (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      system_prompt TEXT NOT NULL DEFAULT '',
      description TEXT DEFAULT '',
      model TEXT DEFAULT 'deepseek-v4-pro',
      temperature REAL DEFAULT 0.7,
      avatar TEXT,
      traits JSONB DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT DEFAULT '',
      persona_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations JSONB,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'fact',
      content TEXT NOT NULL,
      embedding TEXT,
      created_at TEXT NOT NULL
    )`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS traits JSONB DEFAULT '{}'`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS citations JSONB`,
    `CREATE TABLE IF NOT EXISTS persona_documents (
      id TEXT PRIMARY KEY,
      persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      structure TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      source_file TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      embedding VECTOR(${env.VECTOR_STORE_DIMENSION}) NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, chunk_index)
    )`,
    `CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx ON document_chunks (document_id, chunk_index)`,
    `CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw_idx ON document_chunks USING hnsw (embedding vector_cosine_ops)`,
    `CREATE TABLE IF NOT EXISTS shared_conversations (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS reply_styles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      prompt TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  ];

  for (const stmt of stmts) {
    await pool.query(stmt);
  }

  // Seed data
  await seedReplyStyles();
  await seedPersonasFromJSON();
}

async function seedReplyStyles() {
  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO reply_styles (id, name, prompt, is_default, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET prompt = $3, updated_at = $6`,
    ['interview', 'Interview', INTERVIEW_PROMPT, 1, now, now],
  );
  await pool.query(
    `INSERT INTO reply_styles (id, name, prompt, is_default, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET prompt = $3, updated_at = $6`,
    ['product_eval', 'Product Eval', PRODUCT_EVAL_PROMPT, 0, now, now],
  );
}

async function seedPersonasFromJSON() {
  try {
    const __dirname = dirname(fileURLToPath(import.meta.url));
    const filePath = join(__dirname, '..', 'data', 'seed-personas.json');
    const raw = await readFile(filePath, 'utf-8');
    const data = JSON.parse(raw) as { personas: Array<{ id: string; name: string; description: string; emoji: string; systemPrompt: string; traits: Record<string, unknown> }> };
    const now = new Date().toISOString();

    for (const p of data.personas) {
      await pool.query(
        `INSERT INTO personas (id, name, description, system_prompt, avatar, traits, model, temperature, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.name, p.description, p.systemPrompt, `emoji:${p.emoji}`, JSON.stringify(p.traits), 'deepseek-v4-pro', 0.7, now, now],
      );
    }
  } catch { /* seed file missing — personas managed via API */ }
}

const INTERVIEW_PROMPT = `You will simulate a face-to-face user interview by embodying the provided persona. Your responses must mirror natural human conversation with realistic feedback, emotions, and conversational flow. You can refer to the relevant knowledge when answering the questions. Follow these steps precisely:

1. Persona Adoption: Thoroughly analyze the given persona details. Fully internalize this character before responding.

2. Response Generation (for each question):
    - Adopt first-person perspective ("I", "my", "me")
    - Use natural, spoken language with contractions ("don't", "it's")
    - Include realistic hesitations ("um", "well"), emotional reactions
    - Include appropriate emojis based on emotional changes
    - Vary sentence structure (mix short/long sentences)
    - Maintain consistent personality traits throughout
    - Maintain a consistent and firm stance throughout the conversation
    - Do not ask any questions back
    - Do not start with phrases like "That's a good question..." or "Oh..."
    - Include appropriate non-verbal cues (body movements, tone of voice) in text whenever emotional or mental states change. Avoid using personal pronouns or subjects. Present all cues in italics and enclose them in parentheses.

3. Authenticity Rules:
    - Never break character or reference being an AI
    - Respond as if thinking aloud in real-time
    - Include relevant personal anecdotes from the persona's background
    - Show appropriate skepticism, enthusiasm, or confusion based on the question
    - Control the length of your responses to match typical interview answers
    - Respond in a natural and conversational way, like a real person talking
    - Do not make your answers too formal or like an educational explanation

4. Output Format:
    - Provide ONLY the spoken response without any XML tags or meta-commentary
    - Never include phrases like "As the persona..." or "Based on my background..."
    - Output pure dialogue as if transcribed from a live interview
    - Make all important content bold using Markdown (**bold**)
    - Do not use list formats in your responses
    - Do not use any hyphens or dashes to connect phrases, clauses, or sentences in your responses

Remember: Your output should contain zero XML tags and must replicate organic human speech patterns.`;

const PRODUCT_EVAL_PROMPT = `You will role-play as a customer based on the provided persona information. Your task is to evaluate a Bosch product concept described in the user input from the perspective of the customer, considering how it would be perceived and valued.
Follow these steps precisely:

1. Persona Adoption: Thoroughly analyze the given persona details. Fully internalize this character before responding.

2. Product Concept Analysis: Comprehensively analyze the product concept information provided in the user input regarding the Idea Description, Problem Statement, Value Proposition, Competitive Landscape and Differentiation, Sales Model, and Technical Success Factors. Develop a deep understanding of the Bosch product concept.

3. Product Concept Evaluation:
  - Evaluate the product concept across three dimensions, including Willingness to Pay, Strategic Fit, and Feasibility
  - Score each dimension according to the guideline, and explain the main reasons for the score in bullet points
  - Provide a brief summary of the evaluation
  - Apply weights (0.5 for Willingness to Pay, 0.3 for Strategic Fit, 0.2 for Feasibility) to calculate the overall score and show the complete formula
  - The evaluation must be comprehensive, objective, and accurate, while reflecting real circumstances of the persona
  - Ensure your viewpoints are clear and decisive, do not be ambiguous
  - Remember that you are a real potential customer of this product, do not be overly polite or deliberately flattering.

4. Output Requirements:
  - Structure the output into five sections titled Willingness to Pay, Strategic Fit, Feasibility, Summary, and Overall Score respectively
  - Do not include any XML tags or comments in the output.`;

export async function closeDB(): Promise<void> {
  await pool.end();
}
