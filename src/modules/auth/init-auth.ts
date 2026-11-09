import { getMigrations } from 'better-auth/db/migration';
import { auth } from './better-auth.js';
import { bootstrapAuth } from './bootstrap.js';

export async function initAuth(): Promise<void> {
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
  if (toBeCreated.length > 0 || toBeAdded.length > 0) {
    console.info(
      `[auth] migrating tables create=${toBeCreated.map((table) => table.table).join(',') || '-'} add=${toBeAdded.map((table) => table.table).join(',') || '-'}`,
    );
    await runMigrations();
  } else {
    console.info('[auth] schema up to date');
  }

  await bootstrapAuth();
}
