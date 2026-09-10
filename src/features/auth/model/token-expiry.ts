import { TOKEN_EXPIRY_BUFFER_SEC } from './types';

export function readJwtExp(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { exp?: number };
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
    return false;
  }
  return exp <= nowSec + TOKEN_EXPIRY_BUFFER_SEC;
}
