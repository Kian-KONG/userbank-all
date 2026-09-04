interface PasswordIssue {
  code?: unknown;
  interpolation?: unknown;
}

function interpolationValue(interpolation: unknown, key: string, fallback: number): number {
  if (!interpolation || typeof interpolation !== 'object') return fallback;
  const value = (interpolation as Record<string, unknown>)[key];
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function describePasswordIssue(issue: PasswordIssue): string | null {
  const code = typeof issue.code === 'string' ? issue.code : '';
  const interpolation = issue.interpolation;
  switch (code) {
    case 'password_rejected.too_short':
      return `Use at least ${interpolationValue(interpolation, 'min', 8)} characters.`;
    case 'password_rejected.too_long':
      return `Use at most ${interpolationValue(interpolation, 'max', 256)} characters.`;
    case 'password_rejected.character_types':
      return `Use at least ${interpolationValue(interpolation, 'min', 2)} of these: uppercase letters, lowercase letters, digits, and symbols.`;
    case 'password_rejected.unsupported_characters':
      return 'The password contains unsupported characters.';
    case 'password_rejected.pwned':
      return 'This password is too common or has appeared in a data breach. Choose a longer, less common password.';
    case 'password_rejected.restricted.repetition':
      return 'Avoid repeating the same character (for example aaaa or 1111).';
    case 'password_rejected.restricted.sequence':
      return 'Avoid sequential characters (for example abc or 1234).';
    case 'password_rejected.restricted.user_info':
      return 'Do not include your name, username, or email.';
    case 'password_rejected.restricted.words':
      return 'Avoid using restricted words from the product context.';
    default:
      return code ? `The password does not meet the requirement (${code}).` : null;
  }
}

export function formatLogtoPasswordIssues(issues: unknown): string | null {
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const parts: string[] = [];
  for (const issue of issues) {
    if (!issue || typeof issue !== 'object') continue;
    const described = describePasswordIssue(issue as PasswordIssue);
    if (described) parts.push(described);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

export function formatLogtoErrorBody(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const body = parsed as Record<string, unknown>;
  const fromIssues = formatLogtoPasswordIssues(body.issues);
  if (fromIssues) return fromIssues;

  const data = body.data && typeof body.data === 'object'
    ? body.data as Record<string, unknown>
    : null;
  const nestedIssues = data ? formatLogtoPasswordIssues(data.issues) : null;
  if (nestedIssues) return nestedIssues;

  const details = typeof body.details === 'string' && body.details.trim()
    ? body.details.trim()
    : typeof data?.message === 'string' && data.message.trim()
      ? data.message.trim()
      : '';

  if (typeof body.message === 'string' && body.message.trim()) {
    if (body.message.includes('{{details}}')) {
      return details || 'The password does not meet the security requirements.';
    }
    return body.message.trim();
  }

  if (typeof body.error === 'string' && body.error.trim()) return body.error.trim();
  if (typeof body.error_description === 'string' && body.error_description.trim()) {
    return body.error_description.trim();
  }
  return details || null;
}
