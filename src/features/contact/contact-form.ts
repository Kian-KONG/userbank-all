import { getErrorMessage, normalizeError } from '@/lib/errors';

export const CONTACT_MESSAGE_TEXTAREA_CLASS =
  'w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export interface ContactFormErrorMessages {
  default: string;
  notConfigured: string;
}

export function getContactFormError(
  error: unknown,
  messages: ContactFormErrorMessages,
): string {
  const appError = normalizeError(error, messages.default);
  if (appError.message === 'EMAIL_NOT_CONFIGURED') {
    return messages.notConfigured;
  }
  return getErrorMessage(error, messages.default);
}
