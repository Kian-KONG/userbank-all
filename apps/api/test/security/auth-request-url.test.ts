import test from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyRequest } from 'fastify';

process.env.BETTER_AUTH_URL = 'https://api.userbank.test';

const { requestUrl, authBaseUrl } = await import('../../src/modules/auth/auth.routes.js');

function makeRequest(url: string, headers: Record<string, string>): FastifyRequest {
  return { url, headers } as unknown as FastifyRequest;
}

test('requestUrl uses the configured base URL, not forwarded headers', () => {
  const request = makeRequest('/auth/sign-in/email?x=1', {
    host: 'internal.local',
    'x-forwarded-host': 'evil.example.com',
    'x-forwarded-proto': 'http',
  });
  assert.equal(requestUrl(request), 'https://api.userbank.test/auth/sign-in/email?x=1');
});

test('requestUrl ignores a spoofed host header entirely', () => {
  const request = makeRequest('/auth/reset-password/token', {
    host: 'evil.example.com',
  });
  assert.equal(requestUrl(request), 'https://api.userbank.test/auth/reset-password/token');
});

test('authBaseUrl strips a trailing slash from the configured URL', () => {
  assert.equal(authBaseUrl(), 'https://api.userbank.test');
});