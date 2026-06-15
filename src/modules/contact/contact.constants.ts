export const MAX_CONTACT_MESSAGE_LENGTH = 2_000;
export const MAX_CONTACT_PAGE_LENGTH = 500;
export const MAX_TRANSCRIPT_CHARS = 8_000;

export const contactMessageSchema = {
  type: 'string',
  minLength: 1,
  maxLength: MAX_CONTACT_MESSAGE_LENGTH,
} as const;
