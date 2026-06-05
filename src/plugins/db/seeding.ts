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

