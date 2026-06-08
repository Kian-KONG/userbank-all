import { decodeJwt, jwtVerify, SignJWT } from 'jose';
import { env } from '../../config/env.js';
import type { LogtoOrgClaims } from './logto-org-claims.js';
import { InvalidTokenError } from './auth-errors.js';
import { userFromLogtoClaims } from './user-from-claims.js';
import type { LogtoUser } from './logto.js';

export const DEV_AUTH_ISSUER = 'userbank-dev-auth';

interface DevAuthAdapter {
  verifyToken(token: string): Promise<LogtoUser>;
  issueToken(input: DevLoginInput): Promise<string>;
}

export interface DevLoginInput {
  sub: string;
  email: string;
  orgId: string;
}

function getDevSecretKey(): Uint8Array {
  return new TextEncoder().encode(env.DEV_AUTH_SECRET);
}

class JwtDevAuthAdapter implements DevAuthAdapter {
  async verifyToken(token: string): Promise<LogtoUser> {
    try {
      const { payload } = await jwtVerify(token, getDevSecretKey(), {
        issuer: DEV_AUTH_ISSUER,
      });
      return userFromLogtoClaims(payload as LogtoOrgClaims);
    } catch {
      throw new InvalidTokenError('Invalid or expired dev token');
    }
  }

  async issueToken(input: DevLoginInput): Promise<string> {
    return new SignJWT({
      email: input.email,
      organization_id: input.orgId,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(input.sub)
      .setIssuer(DEV_AUTH_ISSUER)
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(getDevSecretKey());
  }
}

let devAuthAdapter: DevAuthAdapter | null = null;

export function createDevAuthAdapter(): DevAuthAdapter {
  if (!devAuthAdapter) {
    devAuthAdapter = new JwtDevAuthAdapter();
  }
  return devAuthAdapter;
}

export function isDevIssuedToken(token: string): boolean {
  if (token.split('.').length !== 3) {
    return false;
  }

  try {
    const payload = decodeJwt(token);
    return payload.iss === DEV_AUTH_ISSUER;
  } catch {
    return false;
  }
}
