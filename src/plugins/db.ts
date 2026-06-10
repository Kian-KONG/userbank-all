import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import { env } from '../config/env.js';
import { runDbMigrations } from './db/migrations.js';
import { seedConfiguredOrganizations } from './db/org-seeding.js';
import { runDbSeeders } from './db/seeding.js';

const poolConfig: PoolConfig = {
  connectionString: env.DATABASE_URL,
  max: env.DATABASE_POOL_MAX,
};
if (env.DATABASE_SSL) {
  poolConfig.ssl = { rejectUnauthorized: false };
}
export const pool = new Pool(poolConfig);

export const db = drizzle(pool);

export const pingDB = async (): Promise<boolean> => {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
};

export {
  documents,
  tasks,
  personas,
  personaDocuments,
  personaNews,
  apiUsageMonthly,
  personaNewsFetches,
  conversations,
  conversationPersonas,
  messages,
  memories,
  sharedConversations,
  replyStyles,
  personaGenerators,
  productProjects,
} from './db/schema.js';

export async function initDB(): Promise<void> {
  await runDbMigrations(pool);
  await runDbSeeders(pool);
  await seedConfiguredOrganizations(pool);
}

export async function closeDB(): Promise<void> {
  await pool.end();
}
