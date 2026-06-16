/**
 * Pure argument-parsing helpers for scripts/set-org-status.ts.
 * Extracted so they can be unit-tested without spinning up Postgres.
 */

export type CliMode =
  | { kind: 'list'; orgIds?: string[] }
  | {
      kind: 'set';
      status: 'trial' | 'active';
      orgIds: string[];
      trialEndsAt: Date | null;
    };

/**
 * Parse a `--ends-at` value.
 *
 *  - "none" / "" → null (clear the field)
 *  - "YYYY-MM-DD" → that date at 23:59:59.000 UTC
 *  - ISO datetime → as-is
 *  - anything else → throws
 */
export function parseEndsAt(raw: string): Date | null {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'none') {
    return null;
  }

  // Plain date: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const iso = `${trimmed}T23:59:59.000Z`;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid --ends-at: ${raw}`);
    }
    return date;
  }

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid --ends-at: ${raw}`);
  }
  return date;
}

function splitOrgs(value: string): string[] {
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

export function parseStatusScriptArgs(argv: string[]): CliMode {
  const positionalOrgIds: string[] = [];
  let status: 'trial' | 'active' | null = null;
  let trialEndsAt: Date | null | undefined = undefined; // undefined = "not passed"

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--trial') {
      status = 'trial';
      continue;
    }
    if (a === '--active') {
      status = 'active';
      continue;
    }
    if (a === '--ends-at') {
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error('--ends-at requires a value (ISO date, YYYY-MM-DD, or "none")');
      }
      trialEndsAt = parseEndsAt(next);
      i += 1;
      continue;
    }
    if (a === '--list') {
      return {
        kind: 'list',
        orgIds: positionalOrgIds.length > 0 ? positionalOrgIds : undefined,
      };
    }
    if (a.startsWith('--')) {
      throw new Error(`Unknown flag: ${a}`);
    }
    positionalOrgIds.push(...splitOrgs(a));
  }

  if (!status) {
    if (positionalOrgIds.length === 0) {
      return { kind: 'list' };
    }
    throw new Error('Specify --trial or --active (or --list to view)');
  }

  if (positionalOrgIds.length === 0) {
    throw new Error('Provide at least one org id (comma-separated or repeat the flag)');
  }

  return {
    kind: 'set',
    status,
    orgIds: positionalOrgIds,
    trialEndsAt: trialEndsAt === undefined ? null : trialEndsAt,
  };
}
