export type AuthFormError =
  | 'invalidCredentials'
  | 'emailDomainNotAllowed'
  | 'userAlreadyExists'
  | 'resetEmailFailed'
  | 'resetInvalidToken'
  | 'resetMismatch';

export function mapAuthFormError(error: { code?: string | null; message?: string | null } | null | undefined): AuthFormError {
  const code = (error?.code || '').toUpperCase();
  const message = error?.message || '';
  if (
    code === 'EMAIL_DOMAIN_NOT_ALLOWED' ||
    /not allowed to register/i.test(message) ||
    /bosch company emails/i.test(message) ||
    /domain not allowed/i.test(message)
  ) {
    return 'emailDomainNotAllowed';
  }
  if (code === 'USER_ALREADY_EXISTS' || /already exists/i.test(message)) {
    return 'userAlreadyExists';
  }
  if (
    code === 'EMAIL_NOT_CONFIGURED' ||
    /EMAIL_NOT_CONFIGURED/i.test(message) ||
    /SMTP is not configured/i.test(message)
  ) {
    return 'resetEmailFailed';
  }
  if (code === 'INVALID_TOKEN' || /invalid token/i.test(message) || /expired/i.test(message)) {
    return 'resetInvalidToken';
  }
  return 'invalidCredentials';
}
