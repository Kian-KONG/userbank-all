import { FastifyRequest, FastifyReply } from 'fastify';
import { env } from '../../config/env.js';

export interface LogtoUser {
  sub: string;
  email: string;
  orgId: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: LogtoUser;
  }
}

let cachedJwks: { keys: any[]; expiresAt: number } | null = null;

async function getJwks(): Promise<{ keys: any[] }> {
  const now = Date.now();
  if (cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks;
  }

  let res: Response;
  try {
    res = await fetch(`${env.LOGTO_ENDPOINT}/oidc/jwks`, {
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new Error('LogTo JWKS endpoint unreachable');
  }

  if (!res.ok) {
    throw new Error(`LogTo JWKS fetch failed: ${res.status}`);
  }

  const body = await res.json() as { keys: any[] };
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttl = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) * 1000 : 3600_000;

  cachedJwks = { keys: body.keys, expiresAt: now + ttl };
  return cachedJwks;
}

function base64UrlDecode(str: string): Uint8Array {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Uint8Array.from(Buffer.from(str, 'base64'));
}

function extractOrgId(payload: any): string | null {
  const organizationData = payload.organization_data;
  if (Array.isArray(organizationData)) {
    return organizationData[0]?.id ?? null;
  }
  if (organizationData?.id) {
    return organizationData.id;
  }

  const organizations = payload.organizations;
  if (Array.isArray(organizations)) {
    const first = organizations[0];
    return typeof first === 'string' ? first : (first?.id ?? null);
  }
  if (typeof organizations === 'string') {
    return organizations;
  }

  return organizations?.id ?? null;
}

function claimsToUser(payload: any): LogtoUser {
  if (!payload.sub) {
    throw new Error('Invalid user claims');
  }

  return {
    sub: payload.sub,
    email: payload.email || payload.sub,
    orgId: extractOrgId(payload),
  };
}

async function verifyUserInfoToken(token: string): Promise<LogtoUser> {
  let res: Response;
  try {
    res = await fetch(`${env.LOGTO_ENDPOINT}/oidc/me`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error('LogTo userinfo endpoint unreachable');
  }

  if (!res.ok) {
    throw new Error(`LogTo userinfo failed: ${res.status}`);
  }

  return claimsToUser(await res.json());
}

async function verifyJwtToken(token: string): Promise<LogtoUser> {
  const [headerB64, payloadB64, signatureB64] = token.split('.');
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new Error('Invalid token format');
  }

  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));

  const now = Math.floor(Date.now() / 1000);
  if (payload.nbf && payload.nbf > now) throw new Error('Token not yet valid');
  if (payload.exp && payload.exp < now) throw new Error('Token expired');

  const expectedIssuer = env.LOGTO_ISSUER ?? `${env.LOGTO_ENDPOINT}/oidc`;
  if (payload.iss !== expectedIssuer) {
    throw new Error('Invalid issuer');
  }

  if (env.LOGTO_AUDIENCE && payload.aud) {
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.includes(env.LOGTO_AUDIENCE)) {
      throw new Error('Invalid audience');
    }
  }

  if (env.LOGTO_AUDIENCE && !payload.aud) {
    throw new Error('Invalid audience');
  }

  const jwks = await getJwks();
  const key = jwks.keys.find((k: any) => k.kid === header.kid);
  if (!key) throw new Error('No matching JWK key');

  let cryptoKey: any;
  try {
    const { alg } = key;
    let algo: string;
    let hash: string;
    if (alg.startsWith('ES')) {
      algo = 'ECDSA';
    } else if (alg.startsWith('PS')) {
      algo = 'RSA-PSS';
    } else if (alg === 'EdDSA') {
      algo = 'Ed25519';
    } else {
      algo = 'RSASSA-PKCS1-v1_5';
    }
    if (alg.endsWith('384')) hash = 'SHA-384';
    else if (alg.endsWith('512')) hash = 'SHA-512';
    else hash = 'SHA-256';

    const jwkParams: any = { kty: key.kty };
    if (key.n) { jwkParams.n = key.n; jwkParams.e = key.e; }
    if (key.crv) { jwkParams.crv = key.crv; jwkParams.x = key.x; jwkParams.y = key.y; }

    cryptoKey = await crypto.subtle.importKey('jwk', jwkParams, { name: algo, hash }, false, ['verify']);
  } catch {
    throw new Error('Invalid JWK key format');
  }

  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sig = base64UrlDecode(signatureB64);
  const valid = await crypto.subtle.verify(
    { name: cryptoKey.algorithm.name, hash: cryptoKey.algorithm.hash ?? 'SHA-256' },
    cryptoKey,
    sig,
    data,
  );
  if (!valid) throw new Error('Invalid signature');

  return claimsToUser(payload);
}

async function verifyLogtoToken(token: string): Promise<LogtoUser> {
  return token.split('.').length === 3
    ? verifyJwtToken(token)
    : verifyUserInfoToken(token);
}

export async function logtoMiddleware(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Missing authorization token' });
  }

  try {
    const token = header.slice(7);
    request.user = await verifyLogtoToken(token);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Token verification failed';
    if (msg.includes('unreachable') || msg.includes('fetch failed')) {
      return reply.status(503).send({ error: 'Authentication service unavailable' });
    }
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }
}
