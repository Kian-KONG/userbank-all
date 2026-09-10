import type { UserProfile } from './types';

export function profileFromClaims(claims: unknown): UserProfile {
  const record = (claims && typeof claims === 'object' ? claims : {}) as Record<string, unknown>;
  const readString = (value: unknown): string | null =>
    typeof value === 'string' && value.length > 0 ? value : null;

  return {
    sub: readString(record.sub),
    name: readString(record.name),
    username: readString(record.username),
    email: readString(record.email),
    picture: readString(record.picture),
  };
}
