#!/usr/bin/env node
/**
 * Standalone migration runner for cloud deployments.
 *
 * Run as a pre-deploy job (ECS init-container, Kubernetes job, etc.)
 * to apply database migrations and seed data before the app starts.
 *
 * Usage:
 *   npx tsx src/migrate.ts            # dev
 *   node dist/migrate.js              # production
 *
 * Environment variables (same as the app):
 *   DATABASE_URL     PostgreSQL connection string
 *   DATABASE_SSL     Set to 'true' to enable TLS (e.g. RDS)
 *   LOGTO_SEED_ORG_IDS  Optional: pre-seed organizations
 */
import { Pool } from 'pg';
import { runDbMigrations } from './plugins/db/migrations.js';
import { runDbSeeders } from './plugins/db/seeding.js';
import { seedConfiguredOrganizations } from './plugins/db/org-seeding.js';
import { env } from './config/env.js';

async function migrate(): Promise<void> {
  console.log('[migrate] Connecting to database...');

  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 1,
    ...(env.DATABASE_SSL ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  try {
    console.log('[migrate] Running migrations...');
    await runDbMigrations(pool);
    console.log('[migrate] Migrations complete.');

    console.log('[migrate] Running seeders...');
    await runDbSeeders(pool);
    console.log('[migrate] Seeders complete.');

    if (env.LOGTO_SEED_ORG_IDS) {
      console.log('[migrate] Seeding organizations...');
      await seedConfiguredOrganizations(pool);
      console.log('[migrate] Organizations seeded.');
    }

    console.log('[migrate] All done.');
  } finally {
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('[migrate] Failed:', err);
  process.exit(1);
});
