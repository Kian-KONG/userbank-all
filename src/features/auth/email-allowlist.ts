export const AUTH_EMAIL_DOMAINS = [
  'bosch.com',
  'cn.bosch.com',
  'bosch-hcgroup.com',
] as const;

export type AuthFormError = 'invalidCredentials' | 'emailDomainNotAllowed' | 'userAlreadyExists';

export function isAllowedAuthEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return AUTH_EMAIL_DOMAINS.some((domain) => normalized.endsWith(`@${domain}`));
}

export function mapAuthFormError(error: { code?: string | null; message?: string | null } | null | undefined): AuthFormError {
  const code = (error?.code || '').toUpperCase();
  const message = error?.message || '';
  if (
    code === 'EMAIL_DOMAIN_NOT_ALLOWED' ||
    /bosch company emails/i.test(message) ||
    /domain not allowed/i.test(message)
  ) {
    return 'emailDomainNotAllowed';
  }
  if (code === 'USER_ALREADY_EXISTS' || /already exists/i.test(message)) {
    return 'userAlreadyExists';
  }
  return 'invalidCredentials';
}
