#!/usr/bin/env tsx
/**
 * Mark one or more Logto organizations as trial (or revert them to active).
 *
 * Examples
 *  # mark a single org as trial
 *  npx tsx scripts/set-org-status.ts --trial org_abc123
 *
 *  # mark many orgs as trial
 *  npx tsx scripts/set-org-status.ts --trial org_a,org_b,org_c
 *
 *  # mark trial with an expiration date
 *  npx tsx scripts/set-org-status.ts --trial --ends-at 2026-12-31T23:59:59Z org_abc
 *  npx tsx scripts/set-org-status.ts --trial --ends-at 2026-12-31 org_abc        # end-of-day UTC
 *
 *  # clear a previously-set expiration (keep status as trial but no auto-expiry)
 *  npx tsx scripts/set-org-status.ts --trial --ends-at none org_abc
 *
 *  # revert to active
 *  npx tsx scripts/set-org-status.ts --active org_abc123
 *
 *  # list current statuses
 *  npx tsx scripts/set-org-status.ts --list
 *  npx tsx scripts/set-org-status.ts --list org_abc123
 *
 * The script is idempotent: re-running with the same target status is a no-op.
 * The `orgs` table is auto-created by db migrations on app boot — if this script
 * is run before the app has ever started, run `npm run dev` once first (or run
 * the migration manually) to create the table.
 */

import { readFileSync, existsSync } from 'node:fs';
import { Pool } from 'pg';
import { config as loadDotenv } from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { inArray } from 'drizzle-orm';
import { orgs } from '../src/plugins/db/schema.js';
import { parseStatusScriptArgs } from './set-org-status-args.js';

loadDotenv();

function loadDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv;
  }
  // Lightweight .env fallback so the script can run without the full app.
  for (const candidate of ['.env', '.env.local', '.env.production']) {
    if (!existsSync(candidate)) continue;
    const raw = readFileSync(candidate, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^DATABASE_URL\s*=\s*(.+)\s*$/);
      if (m) return m[1].replace(/^['"]|['"]$/g, '');
    }
  }
  throw new Error('DATABASE_URL is not set');
}

async function main() {
  const mode = parseStatusScriptArgs(process.argv.slice(2));
  const pool = new Pool({ connectionString: loadDatabaseUrl() });
  const db = drizzle(pool);

  try {
    if (mode.kind === 'list') {
      const rows = mode.orgIds && mode.orgIds.length > 0
        ? await db.select().from(orgs).where(inArray(orgs.orgId, mode.orgIds))
        : await db.select().from(orgs);
      if (rows.length === 0) {
        console.log('(no rows in orgs table — every org defaults to status=active)');
      } else {
        console.log(`${rows.length} row(s):`);
        for (const r of rows) {
          const endsAt = r.trialEndsAt ? r.trialEndsAt.toISOString() : '—';
          console.log(`  ${r.orgId}\tstatus=${r.status}\ttrial_ends_at=${endsAt}\tupdatedAt=${r.updatedAt.toISOString()}`);
        }
      }
      return;
    }

    const now = new Date();
    for (const orgId of mode.orgIds) {
      const patch: { status: 'trial' | 'active'; trialEndsAt: Date | null; updatedAt: Date } = {
        status: mode.status,
        trialEndsAt: mode.trialEndsAt,
        updatedAt: now,
      };
      await db
        .insert(orgs)
        .values({ orgId, ...patch })
        .onConflictDoUpdate({
          target: orgs.orgId,
          set: patch,
        });
      const endsAtLabel = mode.trialEndsAt ? mode.trialEndsAt.toISOString() : 'none';
      console.log(`set ${orgId} -> ${mode.status} (trial_ends_at=${endsAtLabel})`);
    }
    console.log(`Done (${mode.orgIds.length} org(s)).`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // A common first-run failure: the orgs table doesn't exist yet.
    if (message.includes('relation "orgs" does not exist')) {
      console.error(
        'The `orgs` table does not exist. Boot the app once (npm run dev) to run migrations, then re-run this script.',
      );
    } else {
      console.error(message);
    }
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
