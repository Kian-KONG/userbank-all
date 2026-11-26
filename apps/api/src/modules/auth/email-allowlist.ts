export const DEFAULT_AUTH_EMAIL_DOMAINS = [
  'bosch.com',
  'de.bosch.com',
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

export function parseEmailList(raw: string | undefined): string[] {
  if (!raw?.trim()) {
    return [];
  }
  return raw
    .split(',')
    .map((email) => normalizeAuthEmail(email))
    .filter((email) => email.includes('@'));
}

/** `alice@bosch.com:org-id,bob@bosch.com:other-org` */
export function parseEmailOrgMap(raw: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!raw?.trim()) {
    return map;
  }
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    const colon = trimmed.lastIndexOf(':');
    if (colon <= 0) {
      continue;
    }
    const email = normalizeAuthEmail(trimmed.slice(0, colon));
    const orgId = trimmed.slice(colon + 1).trim();
    if (email.includes('@') && orgId) {
      map[email] = orgId;
    }
  }
  return map;
}

export function resolveSignupOrgId(
  email: string,
  emailOrgMap: Record<string, string>,
  fallbackOrgId = '',
): string {
  return emailOrgMap[normalizeAuthEmail(email)] || fallbackOrgId;
}

/** Bosch-domain signup, plus explicit extras (bootstrap / mapped org emails). */
export function isAllowedSignupEmail(
  email: string,
  domainAllowlistRaw: string | undefined,
  extraEmails: readonly string[] = [],
): boolean {
  return emailMatchesAllowedDomain(
    email,
    parseEmailDomainAllowlist(domainAllowlistRaw),
    extraEmails,
  );
}

export function isAllowlistedEmail(email: string, extraEmails: readonly string[]): boolean {
  return emailMatchesAllowedDomain(email, [], extraEmails);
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
