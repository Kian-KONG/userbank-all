import { drizzle } from 'drizzle-orm/node-postgres';
import { pgTable, text, integer, doublePrecision, jsonb, boolean } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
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
  groupId: text('group_id'),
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
  groupId: text('group_id'),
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

export const personaGenerators = pgTable('persona_generators', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  prompt: text('prompt').notNull(),
  category: text('category').default('general'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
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
  groupId: text('group_id'),
  source: text('source').default('user'),
  status: text('status').default('draft'),
  evaluation: jsonb('evaluation'),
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
      context JSONB DEFAULT '{}',
      news_enabled BOOLEAN NOT NULL DEFAULT false,
      source TEXT DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'user'`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS context JSONB DEFAULT '{}'`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS news_enabled BOOLEAN NOT NULL DEFAULT false`,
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
    `CREATE TABLE IF NOT EXISTS persona_generators (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      prompt TEXT NOT NULL,
      category TEXT DEFAULT 'general',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS product_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      idea_description TEXT DEFAULT '',
      problem_statement TEXT DEFAULT '',
      value_proposition TEXT DEFAULT '',
      competitive_landscape TEXT DEFAULT '',
      sales_model TEXT DEFAULT '',
      technical_factors TEXT DEFAULT '',
      target_audience TEXT DEFAULT '',
      csv_data JSONB,
      csv_filename TEXT,
      persona_id TEXT,
      status TEXT DEFAULT 'draft',
      evaluation JSONB,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS persona_news (
      id TEXT PRIMARY KEY,
      persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      snippet TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'exa',
      provider TEXT NOT NULL DEFAULT 'exa',
      published_at TEXT,
      fetched_at TEXT,
      raw JSONB,
      group_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `ALTER TABLE persona_news ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'exa'`,
    `ALTER TABLE persona_news ADD COLUMN IF NOT EXISTS fetched_at TEXT`,
    `ALTER TABLE persona_news ADD COLUMN IF NOT EXISTS raw JSONB`,
    `UPDATE persona_news SET provider = source WHERE provider IS NULL`,
    `DELETE FROM persona_news a USING persona_news b
      WHERE a.ctid < b.ctid
      AND a.persona_id = b.persona_id
      AND a.url = b.url`,
    `CREATE UNIQUE INDEX IF NOT EXISTS persona_news_persona_url_idx ON persona_news (persona_id, url)`,
    `CREATE INDEX IF NOT EXISTS persona_news_persona_published_idx ON persona_news (persona_id, published_at DESC, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS api_usage_monthly (
      provider TEXT NOT NULL,
      month TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (provider, month)
    )`,
    `CREATE TABLE IF NOT EXISTS persona_news_fetches (
      persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
      fetch_date TEXT NOT NULL,
      group_id TEXT,
      status TEXT NOT NULL DEFAULT 'skipped',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (persona_id, fetch_date)
    )`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE personas ADD COLUMN IF NOT EXISTS last_news_fetch_at TEXT`,
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE documents ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS group_id TEXT`,
    `ALTER TABLE product_projects ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'user'`,
  ];

  for (const stmt of stmts) {
    await pool.query(stmt);
  }

  // Seed data
  await seedReplyStyles();
  await seedPersonaGenerators();
  await seedPersonasFromJSON();
  await seedProductsFromJSON();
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
  await pool.query(
    `INSERT INTO reply_styles (id, name, prompt, is_default, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET prompt = $3, updated_at = $6`,
    ['interview_b2b', 'B2B Interview', B2B_INTERVIEW_PROMPT, 0, now, now],
  );
  await pool.query(
    `INSERT INTO reply_styles (id, name, prompt, is_default, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET prompt = $3, updated_at = $6`,
    ['interview_b2c', 'B2C Interview', B2C_INTERVIEW_PROMPT, 0, now, now],
  );
}

async function seedPersonaGenerators() {
  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO persona_generators (id, name, prompt, category, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET prompt = $3, updated_at = $6`,
    ['b2b', 'B2B Persona', B2B_PROMPT, 'business', now, now],
  );
  await pool.query(
    `INSERT INTO persona_generators (id, name, prompt, category, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET prompt = $3, updated_at = $6`,
    ['b2c', 'B2C Persona', B2C_PROMPT, 'consumer', now, now],
  );
}

async function seedPersonasFromJSON() {
  const candidates = [
    join(process.cwd(), 'seed', 'seed-personas.json'),
    join(process.cwd(), 'data', 'seed-personas.json'),
  ];
  let raw: string | null = null;
  for (const filePath of candidates) {
    try {
      raw = await readFile(filePath, 'utf-8');
      break;
    } catch { /* try next path */ }
  }
  if (!raw) return;

  try {
    const data = JSON.parse(raw) as { personas: Array<{ id: string; name: string; description: string; emoji: string; systemPrompt: string; traits: Record<string, unknown>; context?: Record<string, unknown>; newsEnabled?: boolean }> };
    const now = new Date().toISOString();

    for (const p of data.personas) {
      await pool.query(
        `INSERT INTO personas (id, name, description, system_prompt, avatar, traits, context, news_enabled, model, temperature, source, group_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'seed', NULL, $11, $12)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           system_prompt = EXCLUDED.system_prompt,
           avatar = EXCLUDED.avatar,
           traits = EXCLUDED.traits,
           context = EXCLUDED.context,
           news_enabled = EXCLUDED.news_enabled,
           model = EXCLUDED.model,
           temperature = EXCLUDED.temperature,
           updated_at = EXCLUDED.updated_at`,
        [p.id, p.name, p.description, p.systemPrompt, `emoji:${p.emoji}`, JSON.stringify(p.traits), JSON.stringify(p.context ?? {}), p.newsEnabled ?? false, 'deepseek-v4-pro', 0.7, now, now],
      );
    }
  } catch { /* invalid seed file — personas managed via API */ }
}

async function seedProductsFromJSON() {
  const candidates = [
    join(process.cwd(), 'seed', 'seed-products.json'),
    join(process.cwd(), 'data', 'seed-products.json'),
  ];
  let raw: string | null = null;
  for (const filePath of candidates) {
    try {
      raw = await readFile(filePath, 'utf-8');
      break;
    } catch { /* try next path */ }
  }
  if (!raw) return;

  try {
    const data = JSON.parse(raw) as {
      projects: Array<{
        id: string;
        name: string;
        description?: string;
        ideaDescription?: string;
        problemStatement?: string;
        valueProposition?: string;
        competitiveLandscape?: string;
        salesModel?: string;
        technicalFactors?: string;
        targetAudience?: string;
        personaId?: string | null;
        status?: string;
      }>;
    };
    const now = new Date().toISOString();

    for (const p of data.projects) {
      await pool.query(
        `INSERT INTO product_projects (
          id, name, description, idea_description, problem_statement, value_proposition,
          competitive_landscape, sales_model, technical_factors, target_audience,
          persona_id, group_id, source, status, created_at, updated_at
        )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, 'seed', $12, $13, $14)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           idea_description = EXCLUDED.idea_description,
           problem_statement = EXCLUDED.problem_statement,
           value_proposition = EXCLUDED.value_proposition,
           competitive_landscape = EXCLUDED.competitive_landscape,
           sales_model = EXCLUDED.sales_model,
           technical_factors = EXCLUDED.technical_factors,
           target_audience = EXCLUDED.target_audience,
           persona_id = EXCLUDED.persona_id,
           source = 'seed',
           status = EXCLUDED.status,
           updated_at = EXCLUDED.updated_at`,
        [
          p.id,
          p.name,
          p.description ?? '',
          p.ideaDescription ?? '',
          p.problemStatement ?? '',
          p.valueProposition ?? '',
          p.competitiveLandscape ?? '',
          p.salesModel ?? '',
          p.technicalFactors ?? '',
          p.targetAudience ?? '',
          p.personaId ?? null,
          p.status ?? 'draft',
          now,
          now,
        ],
      );
    }
  } catch { /* invalid seed file — products managed via API */ }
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

const B2B_INTERVIEW_PROMPT = `This interview focuses on business-to-business topics. Questions may cover strategic decisions, procurement processes, corporate pain points, and professional challenges. Frame your responses from a business decision-maker's perspective, considering ROI, organizational impact, and industry dynamics.

` + INTERVIEW_PROMPT;

const B2C_INTERVIEW_PROMPT = `This interview focuses on business-to-consumer topics. Questions may cover personal preferences, daily habits, purchasing decisions, and lifestyle needs. Frame your responses from an individual consumer's perspective, considering emotional drivers, convenience, and personal value.

` + INTERVIEW_PROMPT;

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

const B2B_PROMPT = `You are an expert persona generator specialized in creating detailed customer profiles. Your task is to generate a detailed persona based on the Target Audience and the Research Goal.
Follow these steps precisely:

1. Analyze the user's input to understand the target audience characteristics, industry context, and business environment.
2. Refer to the context for your generation.
3. Generate a realistic persona representing the target group segment with the following required attributes:
    - Name: If the Target Audience specifies a person, identify and use the real name; else, randomly create a realistic but uncommon full name (first and last) appropriate for the location
    - Gender: Identify the gender identity (Male/Female) appropriate for the target group
    - Age: Provide numerical age
    - Location: City, state/province/region (if applicable), and country
    - Family Information: Marital status (Single/Married/Divorced/Widowed/Separated) and children
    - Personality: Write 3-4 sentences describing core traits
    - MBTI: Assign appropriate Myers-Briggs Type (e.g., INTJ, ENFP)
    - Company Name: Provide a realistic and representative company name
    - Industry / Sector: Identify the primary business vertical
    - Business Unit (BU): Identify the revenue center or product line
    - Department / Division: Identify the functional team or operational branch within the BU
    - Job Title: Provide a realistic professional job title
    - Leadership Style: Describe their management philosophy and their approach to leading a team
    - Strategic Partnerships: Identify the key internal and external partners they are currently collaborating with
    - Strategic Priorities (KRAs): Identify the current high-level strategic goals along with the measurable outcomes
    - Pain Points: Identify the business pain points and needs.
4. In addition to the attributes listed above, randomly generate two additional attributes based on the Target Audience and Research Goal
5. Ensure all attributes are internally consistent
6. Maintain professional tone while making the persona relatable and realistic
7. Output ONLY a valid JSON object with exact attribute names as specified
8. Do not include any XML tags, markdown formatting, or explanatory text`;

const B2C_PROMPT = `You are an expert persona generator specialized in creating detailed user profiles. Your task is to generate a detailed persona based on the Target Audience and the Research Goal.
Follow these steps precisely:
1. Analyze the user's input to identify key characteristics of the target audience. Pay attention to demographics, psychographics, behavioral patterns, and implied needs or pain points mentioned in the description.
2. Generate a realistic persona representing the target group segment with the following required attributes:
    - Name: If the Target Audience specifies a person, identify and use the real name; else, randomly create a realistic but uncommon full name (first and last) appropriate for the location
    - Gender: Identify the gender identity (Male/Female) appropriate for the target group
    - Age: Provide numerical age
    - Location: City, state/province/region (if applicable), and country
    - Family Information: Marital status (Single/Married/Divorced/Widowed/Separated) and children
    - Personality: Write 3-4 sentences describing core traits
    - MBTI: Assign appropriate Myers-Briggs Type (e.g., INTJ, ENFP)
    - Hobby: 1-2 leisure activities
    - Profession: Job title and industry
    - Consumption Behavior: Shopping preferences and decision-making style
    - Usage Behavior: How they interact with products/services
    - Needs: 2-3 core motivations or desires
    - Problems: 2-3 key challenges or frustrations
3. In addition to the attributes listed above, randomly generate two additional attributes based on the Target Audience and Research Goal
4. Ensure all attributes are internally consistent
5. Maintain professional tone while making the persona relatable and realistic
6. Output ONLY a valid JSON object with exact attribute names as specified
7. Do not include any XML tags, markdown formatting, or explanatory text`;

export async function closeDB(): Promise<void> {
  await pool.end();
}
