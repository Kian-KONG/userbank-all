import { createRemoteJWKSet, jwtVerify, type JWTVerifyOptions } from 'jose';
import { env } from '../../config/env.js';
import { AuthServiceUnavailableError, InvalidTokenError } from './auth-errors.js';
import { createDevAuthAdapter, isDevIssuedToken } from './dev-auth-adapter.js';
import { extractOrgIdFromPayload, isAcceptableAccessTokenAudience, type LogtoOrgClaims } from './logto-org-claims.js';
import type { LogtoUser } from './logto.js';
import { userFromLogtoClaims } from './user-from-claims.js';

export { AuthServiceUnavailableError, InvalidTokenError } from './auth-errors.js';
export { extractOrgIdFromPayload, isAcceptableAccessTokenAudience } from './logto-org-claims.js';

interface LogtoAuthAdapter {
  verifyToken(token: string): Promise<LogtoUser>;
}

/**
 * Build the issuer URL to verify against the JWT 'iss' claim.
 * In production, LOGTO_ISSUER must match the Logto server's configured ENDPOINT + /oidc,
 * e.g. https://auth.userbank.tech/oidc.
 * The LOGTO_ENDPOINT is used for JWKS fetching (internal Docker or public URL).
 */
function resolveIssuer(): string {
  if (env.LOGTO_ISSUER) return env.LOGTO_ISSUER;
  // Fallback derived from ENDPOINT — works for local dev but must be explicit in production
  const derived = `${env.LOGTO_ENDPOINT}/oidc`;
  if (env.NODE_ENV === 'production') {
    console.warn(
      '[logto-auth] LOGTO_ISSUER not configured; derived from LOGTO_ENDPOINT as',
      derived,
      '— set LOGTO_ISSUER explicitly for production to match the Logto issuer claim'
    );
  }
  return derived;
}

class JwtLogtoAuthAdapter implements LogtoAuthAdapter {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  private getJwks() {
    if (!this.jwks) {
      this.jwks = createRemoteJWKSet(
        new URL(`${env.LOGTO_ENDPOINT}/oidc/jwks`),
        { timeoutDuration: env.LOGTO_JWKS_TIMEOUT_MS }
      );
    }
    return this.jwks;
  }

  async verifyToken(token: string): Promise<LogtoUser> {
    const issuer = resolveIssuer();
    const audience = env.LOGTO_AUDIENCE?.trim();
    const options: JWTVerifyOptions = { issuer };
    if (audience) {
      options.audience = audience;
    }

    try {
      const { payload } = await jwtVerify(token, this.getJwks(), options);
      return userFromLogtoClaims(payload as LogtoOrgClaims);
    } catch (error) {
      if (audience && isAudienceClaimError(error)) {
        try {
          const { payload } = await jwtVerify(token, this.getJwks(), { issuer });
          if (!isAcceptableAccessTokenAudience(payload.aud, audience)) {
            throw new InvalidTokenError('Invalid or expired JWT token');
          }
          return userFromLogtoClaims(payload as LogtoOrgClaims);
        } catch (fallbackError) {
          if (fallbackError instanceof InvalidTokenError) throw fallbackError;
          if (isLikelyNetworkError(fallbackError)) {
            throw new AuthServiceUnavailableError('Logto JWKS endpoint unreachable');
          }
          throw new InvalidTokenError('Invalid or expired JWT token');
        }
      }
      if (isLikelyNetworkError(error)) {
        throw new AuthServiceUnavailableError('Logto JWKS endpoint unreachable');
      }
      if (error instanceof AuthServiceUnavailableError) throw error;
      throw new InvalidTokenError('Invalid or expired JWT token');
    }
  }
}

class UserInfoLogtoAuthAdapter implements LogtoAuthAdapter {
  async verifyToken(token: string): Promise<LogtoUser> {
    let res: Response;
    try {
      res = await fetch(`${env.LOGTO_ENDPOINT}/oidc/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(env.LOGTO_JWKS_TIMEOUT_MS),
      });
    } catch {
      throw new AuthServiceUnavailableError('Logto userinfo endpoint unreachable');
    }

    if (!res.ok) {
      throw new InvalidTokenError(`Logto userinfo failed: ${res.status}`);
    }

    return userFromLogtoClaims(await res.json() as LogtoOrgClaims);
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

class DevAwareAuthAdapter implements LogtoAuthAdapter {
  constructor(
    private readonly logtoAdapter: LogtoAuthAdapter,
  ) {}

  async verifyToken(token: string): Promise<LogtoUser> {
    if (isDevIssuedToken(token)) {
      return createDevAuthAdapter().verifyToken(token);
    }
    return this.logtoAdapter.verifyToken(token);
  }
}

function createLogtoOnlyAuthAdapter(): LogtoAuthAdapter {
  return new HybridLogtoAuthAdapter(
    new JwtLogtoAuthAdapter(),
    new UserInfoLogtoAuthAdapter(),
  );
}

export function createAuthAdapter(): LogtoAuthAdapter {
  const logtoAdapter = createLogtoOnlyAuthAdapter();
  if (!env.DEV_AUTH_ENABLED) {
    return logtoAdapter;
  }
  return new DevAwareAuthAdapter(logtoAdapter);
}

/** @deprecated Use createAuthAdapter */
export function createLogtoAuthAdapter(): LogtoAuthAdapter {
  return createAuthAdapter();
}

function isAudienceClaimError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: unknown; claim?: unknown; message?: unknown };
  if (record.code === 'ERR_JWT_CLAIM_VALIDATION_FAILED' && record.claim === 'aud') {
    return true;
  }
  return typeof record.message === 'string' && /unexpected "aud" claim|"aud" claim/i.test(record.message);
}

function isLikelyNetworkError(error: unknown): boolean {
  // jose wraps network errors — check by code or by traversing cause chain
  const messages: string[] = [];
  let current = error;
  while (current) {
    if (current instanceof Error) {
      messages.push(current.message.toLowerCase());
      current = current.cause;
    } else {
      break;
    }
  }

  const combined = messages.join(' ');
  return (
    combined.includes('fetch failed') ||
    combined.includes('network') ||
    combined.includes('timeout') ||
    combined.includes('timed out') ||
    combined.includes('econn') ||
    combined.includes('enotfound') ||
    combined.includes('eai_again') ||
    combined.includes('econnrefused') ||
    combined.includes('econnreset')
  );
}
