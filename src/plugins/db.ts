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

export function vectorTypeName(): string {
  return env.VECTOR_STORE_HALFVEC ? 'HALFVEC' : 'VECTOR';
}

export function vectorCast(): string {
  return env.VECTOR_STORE_HALFVEC ? '::halfvec' : '::vector';
}

export function vectorCosineOps(): string {
  return env.VECTOR_STORE_HALFVEC ? 'halfvec_cosine_ops' : 'vector_cosine_ops';
}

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
