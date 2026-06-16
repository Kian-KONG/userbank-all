import { and, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { db, orgs } from './db.js';
import { env } from '../config/env.js';
import {
  computeEffectiveStatus,
  type OrgLifecycleStatus,
} from '../modules/auth/org-lifecycle.js';

interface OrgRow {
  orgId: string;
  status: string | null;
  trialEndsAt: Date | null;
}

function parseOverrideOrgIds(raw: string): Set<string> {
  return new Set(
    raw.split(',').map((id) => id.trim()).filter(Boolean),
  );
}

function getTrialOverrideIds(): Set<string> {
  const raw = process.env.ORG_TRIAL_OVERRIDE_ORG_IDS ?? env.ORG_TRIAL_OVERRIDE_ORG_IDS;
  return parseOverrideOrgIds(raw);
}

async function loadOrgRow(orgId: string): Promise<OrgRow | null> {
  const rows = await db
    .select({
      orgId: orgs.orgId,
      status: orgs.status,
      trialEndsAt: orgs.trialEndsAt,
    })
    .from(orgs)
    .where(eq(orgs.orgId, orgId))
    .limit(1);
  return rows[0] ?? null;
}

async function loadOrgRows(orgIds: string[]): Promise<Map<string, OrgRow>> {
  const result = new Map<string, OrgRow>();
  if (orgIds.length === 0) {
    return result;
  }
  const rows = await db
    .select({
      orgId: orgs.orgId,
      status: orgs.status,
      trialEndsAt: orgs.trialEndsAt,
    })
    .from(orgs)
    .where(inArray(orgs.orgId, orgIds));
  for (const row of rows) {
    result.set(row.orgId, row);
  }
  return result;
}

/**
 * Resolve a single org's effective lifecycle status.
 * Resolution order (highest priority first):
 *  1. Emergency env override (ORG_TRIAL_OVERRIDE_ORG_IDS) — for instant rollback
 *  2. DB `orgs.status` + `orgs.trial_ends_at` — durable source of truth, with
 *     runtime expiration computed so the system is correct even before the
 *     background scanner runs.
 *  3. Default 'active' for unknown orgs.
 */
export async function resolveOrgStatus(orgId: string): Promise<OrgLifecycleStatus> {
  const trimmed = orgId.trim();
  if (!trimmed) {
    return 'active';
  }

  if (getTrialOverrideIds().has(trimmed)) {
    return 'trial';
  }

  try {
    const row = await loadOrgRow(trimmed);
    if (row) {
      return computeEffectiveStatus({
        dbStatus: row.status,
        trialEndsAt: row.trialEndsAt,
      });
    }
  } catch {
    // DB unavailable — fall through to default 'active'.
  }

  return 'active';
}

/**
 * Bulk-load effective statuses in a single round-trip.
 * Falls back to env override, then 'active' for missing orgs.
 */
export async function resolveOrgStatusBatch(
  orgIds: string[],
): Promise<Map<string, OrgLifecycleStatus>> {
  const result = new Map<string, OrgLifecycleStatus>();
  const unique = Array.from(new Set(orgIds.map((id) => id.trim()).filter(Boolean)));
  if (unique.length === 0) {
    return result;
  }

  const override = getTrialOverrideIds();
  let rows: Map<string, OrgRow> = new Map();
  try {
    rows = await loadOrgRows(unique);
  } catch {
    // Ignore — fall back to env override or 'active'.
  }

  for (const id of unique) {
    if (override.has(id)) {
      result.set(id, 'trial');
      continue;
    }
    const row = rows.get(id);
    if (row) {
      result.set(
        id,
        computeEffectiveStatus({ dbStatus: row.status, trialEndsAt: row.trialEndsAt }),
      );
    } else {
      result.set(id, 'active');
    }
  }

  return result;
}

export interface ResolvedOrgRow {
  orgId: string;
  dbStatus: OrgLifecycleStatus;
  effectiveStatus: OrgLifecycleStatus;
  trialEndsAt: Date | null;
}

/**
 * Full row projection — used by /me so the client can show accurate
 * trial state (e.g. "试用中 · 还剩 12 天") even before the background
 * scanner has promoted the DB row to 'expired'.
 */
export async function resolveOrgContext(orgId: string): Promise<ResolvedOrgRow | null> {
  const trimmed = orgId.trim();
  if (!trimmed) {
    return null;
  }
  if (getTrialOverrideIds().has(trimmed)) {
    return {
      orgId: trimmed,
      dbStatus: 'active',
      effectiveStatus: 'trial',
      trialEndsAt: null,
    };
  }
  try {
    const row = await loadOrgRow(trimmed);
    if (!row) {
      return null;
    }
    const dbStatus = (row.status as OrgLifecycleStatus) ?? 'active';
    const effectiveStatus = computeEffectiveStatus({
      dbStatus,
      trialEndsAt: row.trialEndsAt,
    });
    return {
      orgId: trimmed,
      dbStatus,
      effectiveStatus,
      trialEndsAt: row.trialEndsAt,
    };
  } catch {
    return null;
  }
}

/**
 * Upsert an org's status. Used by the batch admin script and (optionally) by an
 * internal API. Safe to call concurrently; updates `updated_at` on every write.
 */
export async function upsertOrgStatus(
  orgId: string,
  status: OrgLifecycleStatus,
  trialEndsAt?: Date | null,
): Promise<void> {
  const trimmed = orgId.trim();
  if (!trimmed) {
    return;
  }

  await db
    .insert(orgs)
    .values({
      orgId: trimmed,
      status,
      trialEndsAt: trialEndsAt ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: orgs.orgId,
      set: {
        status,
        trialEndsAt: trialEndsAt ?? null,
        updatedAt: new Date(),
      },
    });
}

/**
 * Promote any `trial` orgs whose `trial_ends_at` has passed to `expired`.
 * Returns the number of rows affected. The runtime resolver computes the same
 * logic on the fly, so this is a periodic write-back to keep the DB in sync
 * (avoids surprises in ad-hoc SQL inspection).
 */
export async function markExpiredTrials(now: Date = new Date()): Promise<number> {
  const result = await db
    .update(orgs)
    .set({ status: 'expired', updatedAt: now })
    .where(
      and(
        eq(orgs.status, 'trial'),
        isNotNull(orgs.trialEndsAt),
        lt(orgs.trialEndsAt, now),
      ),
    );
  return Number(result.rowCount ?? 0);
}

/**
 * Build the SQL expression used by the CLI script — kept here so both code
 * paths produce identical output.
 */
export const EXPIRED_TRIALS_FILTER_SQL = sql`status = 'trial' AND trial_ends_at IS NOT NULL AND trial_ends_at < NOW()`;
