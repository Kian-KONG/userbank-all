/**
 * Org lifecycle status.
 *
 *  active    — full feature set, normal tenant
 *  trial     — sandbox / 临时组织. Features default to open; specific features can be
 *              disabled per-org via the existing `orgFeatures` manifest mechanism.
 *              Status is exposed to the client so the UI can show a "试用中" badge.
 *  expired   — trial whose `trial_ends_at` has passed. Treated as read-only:
 *              knowledge library can still be read, but uploads are blocked.
 *              Background worker promotes DB rows to this state; runtime resolver
 *              also computes it from `trial_ends_at` so the system stays correct
 *              even if the worker hasn't run yet.
 *  suspended — reserved for future use (e.g. churned / frozen orgs).
 *
 * New statuses can be added without a migration — the column is TEXT and we normalize
 * unknown values to 'active' in the resolver. Add new variants here as the type evolves.
 */
export type OrgLifecycleStatus = 'active' | 'trial' | 'expired' | 'suspended';

export const ORG_STATUS_VALUES: readonly OrgLifecycleStatus[] = [
  'active',
  'trial',
  'expired',
  'suspended',
] as const;

export function isOrgLifecycleStatus(value: string): value is OrgLifecycleStatus {
  return (ORG_STATUS_VALUES as readonly string[]).includes(value);
}

export interface EffectiveStatusInput {
  /** Raw status from the database (orgs.status). */
  dbStatus: string | null | undefined;
  /** Optional trial end date — string (ISO) or Date. */
  trialEndsAt: Date | string | null | undefined;
  /** Reference "now" for deterministic tests. Defaults to `new Date()`. */
  now?: Date;
}

/**
 * Pure function: combine the persisted status with the trial end date to produce
 * the effective status the rest of the system should treat the org as having.
 *
 *  - `trial` + past `trialEndsAt` → `expired`
 *  - `trial` + future or null `trialEndsAt` → `trial`
 *  - any other status → returns the input unchanged
 *
 * Exported for unit testing; production code should call `resolveOrgStatus`
 * (which loads the row from DB and applies this function).
 */
export function computeEffectiveStatus(input: EffectiveStatusInput): OrgLifecycleStatus {
  const now = input.now ?? new Date();
  const status = normalizeDbStatus(input.dbStatus);

  if (status !== 'trial') {
    return status;
  }

  const endsAt = toDate(input.trialEndsAt);
  if (!endsAt) {
    return 'trial';
  }

  return endsAt.getTime() <= now.getTime() ? 'expired' : 'trial';
}

function normalizeDbStatus(value: string | null | undefined): OrgLifecycleStatus {
  if (value === 'trial' || value === 'expired' || value === 'suspended') {
    return value;
  }
  return 'active';
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
