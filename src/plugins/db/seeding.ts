import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import {
  INTERVIEW_PROMPT,
  PRODUCT_EVAL_PROMPT,
  B2B_INTERVIEW_PROMPT,
  B2C_INTERVIEW_PROMPT,
  B2B_PROMPT,
  B2C_PROMPT,
} from './seed-prompts.js';

export async function runDbSeeders(pool: Pool): Promise<void> {
  await seedReplyStyles(pool);
  await seedPersonaGenerators(pool);
  await seedPersonasFromJSON(pool);
  await seedProductsFromJSON(pool);
}

async function seedReplyStyles(pool: Pool): Promise<void> {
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

async function seedPersonaGenerators(pool: Pool): Promise<void> {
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

async function seedPersonasFromJSON(pool: Pool): Promise<void> {
  const raw = await readSeedFile([
    join(process.cwd(), 'seed', 'seed-personas.json'),
    join(process.cwd(), 'data', 'seed-personas.json'),
  ]);
  if (!raw) return;

  try {
    const data = JSON.parse(raw) as {
      personas: Array<{
        id: string;
        name: string;
        description: string;
        emoji: string;
        systemPrompt: string;
        traits: Record<string, unknown>;
        context?: Record<string, unknown>;
        newsEnabled?: boolean;
      }>;
    };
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
        [
          p.id,
          p.name,
          p.description,
          p.systemPrompt,
          `emoji:${p.emoji}`,
          JSON.stringify(p.traits),
          JSON.stringify(p.context ?? {}),
          p.newsEnabled ?? false,
          'deepseek-v4-pro',
          0.7,
          now,
          now,
        ],
      );
    }
  } catch {
    // Invalid seed file - personas are managed via API.
  }
}

async function seedProductsFromJSON(pool: Pool): Promise<void> {
  const raw = await readSeedFile([
    join(process.cwd(), 'seed', 'seed-products.json'),
    join(process.cwd(), 'data', 'seed-products.json'),
  ]);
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
  } catch {
    // Invalid seed file - products are managed via API.
  }
}

async function readSeedFile(candidates: string[]): Promise<string | null> {
  for (const filePath of candidates) {
    try {
      return await readFile(filePath, 'utf-8');
    } catch {
      // Try next candidate path.
    }
  }
  return null;
}
