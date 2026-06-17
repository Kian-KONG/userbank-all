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
  const clientId = env.LOGTO_APP_ID;
  const clientSecret = env.LOGTO_APP_SECRET;
  if (!clientId || !clientSecret) {
    throw new SignoutError(
      'LOGTO_APP_ID and LOGTO_APP_SECRET are required for token revocation',
      500,
    );
  }

  const url = `${env.LOGTO_ENDPOINT}/oidc/revocation`;
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${credentials}`,
    },
    body: `token=${encodeURIComponent(token)}`,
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