import { env } from '../../config/env.js';
import { formatLogtoErrorBody } from './password-policy-message.js';

export class LogtoManagementError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'LogtoManagementError';
  }
}

export interface LogtoOrgUser {
  id: string;
  username?: string | null;
  primaryEmail?: string | null;
  name?: string | null;
}

export interface LogtoOrganization {
  id: string;
  name: string | null;
}

interface TokenCache {
  token: string;
  expiresAt: number;
}

let tokenCache: TokenCache | null = null;

export function isLogtoManagementConfigured(): boolean {
  return Boolean(env.LOGTO_M2M_APP_ID.trim() && env.LOGTO_M2M_APP_SECRET.trim());
}

function oidcBaseUrl(): string {
  return env.LOGTO_ENDPOINT.replace(/\/+$/, '');
}

function managementBaseUrl(): string {
  const configured = env.LOGTO_MANAGEMENT_ENDPOINT.trim();
  return (configured || env.LOGTO_ENDPOINT).replace(/\/+$/, '');
}

function sanitizeLogtoMessage(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return 'Logto request failed';
  return trimmed.length > 180 ? `${trimmed.slice(0, 177)}...` : trimmed;
}

function parseLogtoErrorText(text: string, status: number): string {
  if (!text) return `Logto request failed (${status})`;
  try {
    const formatted = formatLogtoErrorBody(JSON.parse(text) as unknown);
    if (formatted) return formatted;
  } catch {
    // Use raw text below.
  }
  return sanitizeLogtoMessage(text);
}

async function parseErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  return parseLogtoErrorText(text, response.status);
}

async function getAccessToken(): Promise<string> {
  if (!isLogtoManagementConfigured()) {
    throw new LogtoManagementError('Logto Management API is not configured', 503);
  }

  const now = Date.now();
  if (tokenCache && tokenCache.expiresAt > now + 30_000) {
    return tokenCache.token;
  }

  const appId = env.LOGTO_M2M_APP_ID.trim();
  const appSecret = env.LOGTO_M2M_APP_SECRET.trim();
  const credentials = Buffer.from(`${appId}:${appSecret}`).toString('base64');
  const response = await fetch(`${oidcBaseUrl()}/oidc/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      resource: env.LOGTO_MANAGEMENT_RESOURCE,
      scope: 'all',
    }),
    signal: AbortSignal.timeout(env.LOGTO_JWKS_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new LogtoManagementError(await parseErrorMessage(response), response.status >= 500 ? 502 : 503);
  }

  const body = await response.json() as { access_token?: string; expires_in?: number };
  if (!body.access_token) {
    throw new LogtoManagementError('Logto Management API token was empty', 503);
  }

  const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : 3600;
  tokenCache = {
    token: body.access_token,
    expiresAt: now + expiresIn * 1000,
  };
  return body.access_token;
}

async function managementFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(`${managementBaseUrl()}${path}`, {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(env.LOGTO_JWKS_TIMEOUT_MS),
  });
}

export async function verifyUserPassword(userId: string, password: string): Promise<boolean> {
  const response = await managementFetch(`/api/users/${encodeURIComponent(userId)}/password/verify`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  if (response.status === 204 || response.ok) return true;
  if (response.status === 400 || response.status === 401 || response.status === 422) return false;
  throw new LogtoManagementError(await parseErrorMessage(response), response.status >= 500 ? 502 : 400);
}

export async function checkPasswordPolicy(
  password: string,
  userId?: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const response = await managementFetch('/api/sign-in-exp/default/check-password', {
    method: 'POST',
    body: JSON.stringify(userId ? { password, userId } : { password }),
  });
  if (response.ok || response.status === 204) return { ok: true };
  // Logto 1.29 may not expose this route; do not block password updates.
  if (response.status === 404) return { ok: true };
  return { ok: false, message: await parseErrorMessage(response) };
}

export async function updateUserPassword(userId: string, password: string): Promise<void> {
  const response = await managementFetch(`/api/users/${encodeURIComponent(userId)}/password`, {
    method: 'PATCH',
    body: JSON.stringify({ password }),
  });
  if (response.ok || response.status === 204) return;
  throw new LogtoManagementError(await parseErrorMessage(response), response.status >= 500 ? 502 : 400);
}

export async function listOrganizationUsers(orgId: string): Promise<LogtoOrgUser[]> {
  const users: LogtoOrgUser[] = [];
  let page = 1;
  const pageSize = 100;

  while (page <= 20) {
    const response = await managementFetch(
      `/api/organizations/${encodeURIComponent(orgId)}/users?page=${page}&page_size=${pageSize}`,
    );
    if (!response.ok) {
      throw new LogtoManagementError(await parseErrorMessage(response), response.status >= 500 ? 502 : 400);
    }
    const batch = await response.json() as LogtoOrgUser[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const entry of batch) {
      if (entry && typeof entry.id === 'string') {
        users.push({
          id: entry.id,
          username: entry.username ?? null,
          primaryEmail: entry.primaryEmail ?? null,
          name: entry.name ?? null,
        });
      }
    }
    if (batch.length < pageSize) break;
    page += 1;
  }

  return users;
}

export function parseLogtoOrganizations(body: unknown): LogtoOrganization[] {
  const rows = Array.isArray(body)
    ? body
    : body && typeof body === 'object' && Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : [];

  const organizations: LogtoOrganization[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    if (!id) continue;
    const name = typeof record.name === 'string' && record.name.trim()
      ? record.name.trim()
      : null;
    organizations.push({ id, name });
  }
  return organizations;
}

export async function listUserOrganizations(userId: string): Promise<LogtoOrganization[]> {
  const response = await managementFetch(
    `/api/users/${encodeURIComponent(userId)}/organizations`,
  );
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new LogtoManagementError(await parseErrorMessage(response), response.status >= 500 ? 502 : 400);
  }
  return parseLogtoOrganizations(await response.json());
}

export async function getOrganization(orgId: string): Promise<LogtoOrganization | null> {
  const response = await managementFetch(
    `/api/organizations/${encodeURIComponent(orgId)}`,
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new LogtoManagementError(await parseErrorMessage(response), response.status >= 500 ? 502 : 400);
  }
  const parsed = parseLogtoOrganizations([await response.json()]);
  return parsed[0] ?? null;
}

export async function isOrganizationMember(orgId: string, userId: string): Promise<boolean> {
  const orgs = await listUserOrganizations(userId);
  return orgs.some((org) => org.id === orgId);
}

export function resetLogtoManagementTokenCache(): void {
  tokenCache = null;
}
