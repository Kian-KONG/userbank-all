import assert from 'node:assert/strict';
import test from 'node:test';
import { readJwtExp, isApiTokenExpiring } from '../src/features/auth/model/token-expiry.ts';
import { TOKEN_EXPIRY_BUFFER_SEC } from '../src/features/auth/model/types.ts';

function b64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function makeToken(payload: Record<string, unknown>): string {
  return `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}.sig`;
}

test('readJwtExp decodes a base64url payload containing - and _ without padding', () => {
  // 0xfb 0xff bytes encode to base64url characters "-" and "_".
  const payload = JSON.stringify({ exp: 1893456000, pad: '\u00fb\u00ff'.repeat(3) });
  const segment = Buffer.from(payload, 'utf8').toString('base64url');
  assert.ok(!segment.includes('='), 'segment must be unpadded');
  const token = `header.${segment}.sig`;
  assert.equal(readJwtExp(token), 1893456000);
});

test('readJwtExp decodes a plain payload', () => {
  assert.equal(readJwtExp(makeToken({ exp: 1700000000 })), 1700000000);
});

test('readJwtExp returns null for malformed tokens', () => {
  assert.equal(readJwtExp('not-a-jwt'), null);
  assert.equal(readJwtExp(''), null);
  assert.equal(readJwtExp('header.!!!.sig'), null);
  assert.equal(readJwtExp(`header.${b64url('not json')}.sig`), null);
  assert.equal(readJwtExp(makeToken({ sub: 'no-exp' })), null);
  assert.equal(readJwtExp(makeToken({ exp: 'soon' })), null);
});

test('isApiTokenExpiring respects the expiry buffer', () => {
  const now = 1_700_000_000;
  const expiring = makeToken({ exp: now + TOKEN_EXPIRY_BUFFER_SEC - 1 });
  const fresh = makeToken({ exp: now + TOKEN_EXPIRY_BUFFER_SEC + 60 });
  assert.equal(isApiTokenExpiring(expiring, now), true);
  assert.equal(isApiTokenExpiring(fresh, now), false);
});

test('isApiTokenExpiring treats missing or unparseable tokens as expiring', () => {
  assert.equal(isApiTokenExpiring(null), true);
  assert.equal(isApiTokenExpiring('garbage'), true);
  assert.equal(isApiTokenExpiring(makeToken({ sub: 'no-exp' })), true);
});