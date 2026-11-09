import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { organization } from 'better-auth/plugins';
import { env } from '../../config/env.js';
import { pool } from '../../plugins/db.js';
import { addUserToSignupOrg } from './bootstrap.js';
import {
  emailMatchesAllowedDomain,
  parseEmailDomainAllowlist,
  parseEmailList,
  parseEmailOrgMap,
} from './email-allowlist.js';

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

function extraAllowedEmails(): string[] {
  return [
    env.AUTH_BOOTSTRAP_EMAIL,
    env.DEV_AUTH_DEFAULT_EMAIL,
    ...parseEmailList(env.AUTH_EMAIL_ALLOWLIST),
    ...Object.keys(parseEmailOrgMap(env.AUTH_EMAIL_ORG_MAP)),
  ];
}

function isAllowedAuthEmail(email: string): boolean {
  return emailMatchesAllowedDomain(
    email,
    parseEmailDomainAllowlist(env.AUTH_EMAIL_DOMAIN_ALLOWLIST),
    extraAllowedEmails(),
  );
}

function readBodyEmail(body: unknown): string {
  if (!body || typeof body !== 'object') {
    return '';
  }
  const email = (body as { email?: unknown }).email;
  return typeof email === 'string' ? email : '';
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
  user: {
    validateUserInfo: async ({ user }) => {
      if (!isAllowedAuthEmail(typeof user.email === 'string' ? user.email : '')) {
        return {
          error: 'EMAIL_DOMAIN_NOT_ALLOWED',
          errorDescription: 'Only Bosch company emails can register.',
        };
      }
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? '';
      if (!path.endsWith('/sign-up/email') && !path.endsWith('/sign-in/email')) {
        return;
      }
      if (!isAllowedAuthEmail(readBodyEmail(ctx.body))) {
        throw new APIError('FORBIDDEN', {
          message: 'Only Bosch company emails can sign in.',
          code: 'EMAIL_DOMAIN_NOT_ALLOWED',
        });
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          try {
            await addUserToSignupOrg(user.id, typeof user.email === 'string' ? user.email : '', 'member');
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`[auth] failed to add user=${user.id} to org: ${message}`);
          }
        },
      },
    },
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
