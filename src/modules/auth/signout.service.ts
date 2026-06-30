import { env } from '../../config/env.js';
import { isDevIssuedToken } from './dev-auth-adapter.js';

export class SignoutError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'SignoutError';
  }
}

async function revokeLogtoToken(token: string): Promise<void> {
  const clientId = env.LOGTO_APP_ID.trim();
  const clientSecret = env.LOGTO_APP_SECRET.trim();
  if (!clientId) {
    throw new SignoutError('LOGTO_APP_ID is required for token revocation', 500);
  }

  const url = `${env.LOGTO_ENDPOINT}/oidc/revocation`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  const bodyParams = new URLSearchParams({ token });

  if (clientSecret) {
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    headers.Authorization = `Basic ${credentials}`;
  } else {
    // Public clients (SPA) have no secret — RFC 7009 allows client_id in the body.
    bodyParams.set('client_id', clientId);
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: bodyParams.toString(),
    signal: AbortSignal.timeout(env.LOGTO_JWKS_TIMEOUT_MS),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new SignoutError(
      `Logto revocation failed: ${res.status} ${body}`,
      res.status >= 500 ? 502 : 400,
    );
  }
}

export async function signout(token: string): Promise<void> {
  if (isDevIssuedToken(token)) {
    return;
  }
  await revokeLogtoToken(token);
}