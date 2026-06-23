import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';
import {
  devAuthDefaultEmail,
  devAuthDefaultOrgId,
  devAuthDefaultSub,
} from '@/features/auth/dev-auth-config';
import type { DevAuthSession } from '@/features/auth/dev-auth-session';
import { readDevAuthSession } from '@/features/auth/dev-auth-session';

export interface DevLoginResponse {
  accessToken: string;
  user: {
    sub: string;
    email: string;
    orgId: string | null;
    accessMode: 'fixed' | 'all';
  };
}

export interface DevLoginInput {
  sub?: string;
  email?: string;
  orgId?: string;
}

export async function devLogin(input: DevLoginInput = {}): Promise<DevAuthSession> {
  const cached = readDevAuthSession();
  const res = await fetch(`${getApiBaseUrl()}${API_ENDPOINTS.AUTH_DEV_LOGIN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sub: input.sub?.trim() || cached?.sub || devAuthDefaultSub,
      email: input.email ?? cached?.email ?? devAuthDefaultEmail,
      orgId: input.orgId ?? cached?.organizationId ?? devAuthDefaultOrgId,
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    if (res.status === 404) {
      throw new Error(
        'Dev login endpoint not found. Set DEV_AUTH_ENABLED=true in the API .env and restart `npm run dev`.',
      );
    }
    throw new Error(detail || `Dev login failed (${res.status})`);
  }

  const data = await res.json() as DevLoginResponse;
  if (!data.user.orgId) {
    throw new Error('Dev login response is missing organization id');
  }

  return {
    accessToken: data.accessToken,
    organizationId: data.user.orgId,
    email: data.user.email,
    sub: data.user.sub,
  };
}
