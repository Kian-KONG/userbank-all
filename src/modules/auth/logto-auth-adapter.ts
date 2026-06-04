import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyOptions } from 'jose';
import { env } from '../../config/env.js';
import type { LogtoUser } from './logto.js';

export class AuthServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthServiceUnavailableError';
  }
}

export class InvalidTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTokenError';
  }
}

interface LogtoAuthAdapter {
  verifyToken(token: string): Promise<LogtoUser>;
}

type LogtoClaims = JWTPayload & {
  email?: string;
  organization_data?: Array<{ id?: string }> | { id?: string };
  organizations?: Array<string | { id?: string }> | string | { id?: string };
};

class JwtLogtoAuthAdapter implements LogtoAuthAdapter {
  private readonly jwks = createRemoteJWKSet(new URL(`${env.LOGTO_ENDPOINT}/oidc/jwks`), {
    timeoutDuration: 10_000,
  });

  async verifyToken(token: string): Promise<LogtoUser> {
    const issuer = env.LOGTO_ISSUER ?? `${env.LOGTO_ENDPOINT}/oidc`;
    const audience = env.LOGTO_AUDIENCE?.trim();
    const options: JWTVerifyOptions = { issuer };
    if (audience) {
      options.audience = audience;
    }

    try {
      const { payload } = await jwtVerify(token, this.jwks, options);
      return claimsToUser(payload as LogtoClaims);
    } catch (error) {
      if (isLikelyNetworkError(error)) {
        throw new AuthServiceUnavailableError('LogTo JWKS endpoint unreachable');
      }
      throw new InvalidTokenError('Invalid JWT token');
    }
  }
}

class UserInfoLogtoAuthAdapter implements LogtoAuthAdapter {
  async verifyToken(token: string): Promise<LogtoUser> {
    let res: Response;
    try {
      res = await fetch(`${env.LOGTO_ENDPOINT}/oidc/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AuthServiceUnavailableError('LogTo userinfo endpoint unreachable');
    }

    if (!res.ok) {
      throw new InvalidTokenError(`LogTo userinfo failed: ${res.status}`);
    }

    return claimsToUser(await res.json() as LogtoClaims);
  }
}

class HybridLogtoAuthAdapter implements LogtoAuthAdapter {
  constructor(
    private readonly jwtAdapter: LogtoAuthAdapter,
    private readonly userInfoAdapter: LogtoAuthAdapter,
  ) {}

  async verifyToken(token: string): Promise<LogtoUser> {
    return token.split('.').length === 3
      ? this.jwtAdapter.verifyToken(token)
      : this.userInfoAdapter.verifyToken(token);
  }
}

export function createLogtoAuthAdapter(): LogtoAuthAdapter {
  return new HybridLogtoAuthAdapter(
    new JwtLogtoAuthAdapter(),
    new UserInfoLogtoAuthAdapter(),
  );
}

function claimsToUser(payload: LogtoClaims): LogtoUser {
  if (!payload.sub) {
    throw new InvalidTokenError('Invalid user claims');
  }

  return {
    sub: payload.sub,
    email: payload.email || payload.sub,
    orgId: extractOrgId(payload),
  };
}

function extractOrgId(payload: LogtoClaims): string | null {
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

function isLikelyNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return message.includes('fetch failed')
    || message.includes('network')
    || message.includes('timeout')
    || message.includes('timed out')
    || message.includes('econn')
    || message.includes('enotfound');
}
