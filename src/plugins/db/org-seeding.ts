import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { env } from '../../config/env.js';
import {
  loadSeedManifest,
  resolveSeedFileCandidates,
  resolveSeedPackForOrg,
  type SeedResource,
} from './seed-manifest.js';

const SEED_ID_SEPARATOR = '::';

export function scopedSeedId(orgId: string, baseId: string): string {
  return `${orgId}${SEED_ID_SEPARATOR}${baseId}`;
}

export function parseConfiguredSeedOrgIds(): string[] {
  return env.LOGTO_SEED_ORG_IDS
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export async function ensureOrgSeeded(pool: Pool, orgId: string): Promise<void> {
  const orgIdTrimmed = orgId.trim();
  if (!orgIdTrimmed) {
    return;
  }

  const manifest = await loadSeedManifest();
  const pack = resolveSeedPackForOrg(orgIdTrimmed, manifest);
  console.info(`[org-seed] Seeding org=${orgIdTrimmed} pack=${pack}`);

  await cleanupLegacyGlobalSeedRows(pool);
  await seedPersonasForOrg(pool, orgIdTrimmed);
  await seedProductsForOrg(pool, orgIdTrimmed);
}

export async function seedConfiguredOrganizations(pool: Pool): Promise<void> {
  for (const orgId of parseConfiguredSeedOrgIds()) {
    await ensureOrgSeeded(pool, orgId);
  }
}

async function cleanupLegacyGlobalSeedRows(pool: Pool): Promise<void> {
  await pool.query(`DELETE FROM product_projects WHERE source = 'seed' AND group_id IS NULL`);
  await pool.query(`DELETE FROM personas WHERE source = 'seed' AND group_id IS NULL`);
}

async function seedPersonasForOrg(pool: Pool, orgId: string): Promise<void> {
  const raw = await readSeedResource(orgId, 'personas');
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

    for (const persona of data.personas) {
      await pool.query(
        `INSERT INTO personas (id, name, description, system_prompt, avatar, traits, context, news_enabled, model, temperature, source, group_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'seed', $11, $12, $13)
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
           group_id = EXCLUDED.group_id,
           updated_at = EXCLUDED.updated_at`,
        [
          scopedSeedId(orgId, persona.id),
          persona.name,
          persona.description,
          persona.systemPrompt,
          `emoji:${persona.emoji}`,
          JSON.stringify(persona.traits),
          JSON.stringify(persona.context ?? {}),
          persona.newsEnabled ?? false,
          'deepseek-v4-pro',
          0.7,
          orgId,
          now,
          now,
        ],
      );
    }
  } catch {
    // Invalid seed file - personas are managed via API.
  }
}

async function seedProductsForOrg(pool: Pool, orgId: string): Promise<void> {
  const raw = await readSeedResource(orgId, 'products');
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

    for (const project of data.projects) {
      const personaId = project.personaId
        ? scopedSeedId(orgId, project.personaId)
        : null;

      await pool.query(
        `INSERT INTO product_projects (
          id, name, description, idea_description, problem_statement, value_proposition,
          competitive_landscape, sales_model, technical_factors, target_audience,
          persona_id, group_id, source, status, created_at, updated_at
        )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'seed', $13, $14, $15)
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
           group_id = EXCLUDED.group_id,
           source = 'seed',
           status = EXCLUDED.status,
           updated_at = EXCLUDED.updated_at`,
        [
          scopedSeedId(orgId, project.id),
          project.name,
          project.description ?? '',
          project.ideaDescription ?? '',
          project.problemStatement ?? '',
          project.valueProposition ?? '',
          project.competitiveLandscape ?? '',
          project.salesModel ?? '',
          project.technicalFactors ?? '',
          project.targetAudience ?? '',
          personaId,
          orgId,
          project.status ?? 'draft',
          now,
          now,
        ],
      );
    }
  } catch {
    // Invalid seed file - products are managed via API.
  }
}

async function readSeedResource(orgId: string, resource: SeedResource): Promise<string | null> {
  const candidates = await resolveSeedFileCandidates(orgId, resource);
  for (const filePath of candidates) {
    try {
      return await readFile(filePath, 'utf-8');
    } catch {
      // Try next candidate path.
    }
  }
  return null;
}
