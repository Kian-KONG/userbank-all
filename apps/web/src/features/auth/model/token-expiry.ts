import { TOKEN_EXPIRY_BUFFER_SEC } from './types';

function base64UrlToBase64(segment: string): string {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (base64.length % 4)) % 4;
  return base64 + '='.repeat(padding);
}

export function readJwtExp(token: string): number | null {
  try {
    const segment = token.split('.')[1] ?? '';
    if (!segment) return null;
    const payload = JSON.parse(atob(base64UrlToBase64(segment))) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

export function isApiTokenExpiring(token: string | null, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!token) {
    return true;
  }
  const exp = readJwtExp(token);
  if (exp === null) {
    // Unparseable token: treat as expiring so callers refresh instead of
    // sending a possibly stale token forever.
    return true;
  }
  return exp <= nowSec + TOKEN_EXPIRY_BUFFER_SEC;
}