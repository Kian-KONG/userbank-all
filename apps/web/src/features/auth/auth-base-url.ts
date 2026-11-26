import { getApiBaseUrl } from '@/constants';

/** Better Auth client requires an absolute URL; VITE_API_BASE_URL is often "/api". */
export function resolveAuthBaseUrl(apiBase = getApiBaseUrl()): string {
  const trimmed = (apiBase || '/api').replace(/\/$/, '') || '/api';
  const path = /^https?:\/\//i.test(trimmed)
    ? `${trimmed}/auth`
    : `${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}/auth`;
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}
