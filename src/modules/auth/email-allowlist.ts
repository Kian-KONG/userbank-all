export const DEFAULT_AUTH_EMAIL_DOMAINS = [
  'bosch.com',
  'cn.bosch.com',
  'bosch-hcgroup.com',
] as const;

/**
 * `null` means every domain is allowed (`*` or a blank override).
 */
export function parseEmailDomainAllowlist(raw: string | undefined): string[] | null {
  if (raw === undefined) {
    return [...DEFAULT_AUTH_EMAIL_DOMAINS];
  }

  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '*') {
    return null;
  }

  return trimmed
    .split(',')
    .map((domain) => domain.trim().replace(/^@+/, '').toLowerCase())
    .filter(Boolean);
}

export function normalizeAuthEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailMatchesAllowedDomain(
  email: string,
  domains: string[] | null,
  extraEmails: readonly string[] = [],
): boolean {
  const normalized = normalizeAuthEmail(email);
  if (!normalized.includes('@')) {
    return false;
  }

  if (extraEmails.some((candidate) => normalizeAuthEmail(candidate) === normalized)) {
    return true;
  }

  if (domains === null) {
    return true;
  }

  return domains.some((domain) => normalized.endsWith(`@${domain}`));
}
