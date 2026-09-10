import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeJwtPayload,
  extractOrgIdsFromClaims,
  extractPrimaryOrgIdFromClaims,
} from '../src/features/auth/org-claims.ts';

test('extractPrimaryOrgIdFromClaims reads organizations array', () => {
  assert.equal(
    extractPrimaryOrgIdFromClaims({ organizations: ['org-a', 'org-b'] }),
    'org-a',
  );
});

test('extractPrimaryOrgIdFromClaims reads organization_roles when organizations is missing', () => {
  assert.equal(
    extractPrimaryOrgIdFromClaims({ organization_roles: ['rko7oeoqnt36:member'] }),
    'rko7oeoqnt36',
  );
  assert.deepEqual(
    extractOrgIdsFromClaims({ organization_roles: ['org-a:admin', 'org-b:member'] }),
    ['org-a', 'org-b'],
  );
});

test('extractPrimaryOrgIdFromClaims reads org id from organization token aud', () => {
  assert.equal(
    extractPrimaryOrgIdFromClaims({ aud: 'urn:logto:organization:pqwpdg7esb4c' }),
    'pqwpdg7esb4c',
  );
});

test('extractPrimaryOrgIdFromClaims prefers explicit organization_id', () => {
  assert.equal(
    extractPrimaryOrgIdFromClaims({
      organization_id: 'org-explicit',
      organizations: ['org-listed'],
      organization_roles: ['org-role:member'],
    }),
    'org-explicit',
  );
});

test('extractPrimaryOrgIdFromClaims returns null without org context', () => {
  assert.equal(extractPrimaryOrgIdFromClaims({ sub: 'u1', aud: 'https://www.userbank.tech/api' }), null);
});

test('decodeJwtPayload reads JSON claims from a JWT', () => {
  const payload = btoa(JSON.stringify({ organization_id: 'org-jwt' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  assert.equal(
    extractPrimaryOrgIdFromClaims(decodeJwtPayload(`aaa.${payload}.bbb`)),
    'org-jwt',
  );
  assert.equal(decodeJwtPayload('not-a-jwt'), null);
});
