import { betterAuth } from 'better-auth';
import { organization } from 'better-auth/plugins';
import { env } from '../../config/env.js';
import { pool } from '../../plugins/db.js';

function resolveTrustedOrigins(): string[] {
  const origins = new Set<string>([
    'http://localhost:5173',
    'http://localhost:8080',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
  ]);

  if (env.APP_PUBLIC_URL.trim()) {
    origins.add(env.APP_PUBLIC_URL.trim().replace(/\/$/, ''));
  }

  if (env.CORS_ORIGIN !== '*') {
    for (const origin of env.CORS_ORIGIN.split(',')) {
      const trimmed = origin.trim().replace(/\/$/, '');
      if (trimmed) origins.add(trimmed);
    }
  }

  if (env.BETTER_AUTH_URL.trim()) {
    try {
      origins.add(new URL(env.BETTER_AUTH_URL).origin);
    } catch {
      // ignore invalid BETTER_AUTH_URL; env validation already warns operators
    }
  }

  return [...origins];
}

export const auth = betterAuth({
  database: pool,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  basePath: '/auth',
  trustedOrigins: resolveTrustedOrigins(),
  emailAndPassword: {
    enabled: true,
    disableSignUp: !env.AUTH_SIGNUP_ENABLED,
    minPasswordLength: 8,
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5,
    },
  },
  advanced: {
    database: {
      validateSchema: false,
    },
    defaultCookieAttributes: {
      path: '/',
      sameSite: 'lax',
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
    },
  },
  plugins: [
    organization({
      allowUserToCreateOrganization: false,
      membershipLimit: 500,
    }),
  ],
});
