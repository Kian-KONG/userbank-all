import test from 'node:test';
import assert from 'node:assert/strict';
import { extractOrgIdFromPayload, isAcceptableAccessTokenAudience } from '../../src/modules/auth/logto-org-claims.js';

test('extractOrgIdFromPayload reads organization_id claim', () => {
  assert.equal(
    extractOrgIdFromPayload({ sub: 'u1', organization_id: 'org-a' }),
    'org-a',
  );
});

test('extractOrgIdFromPayload reads organizations claim', () => {
  assert.equal(
    extractOrgIdFromPayload({ sub: 'u1', organizations: ['org-b', 'org-c'] }),
    'org-b',
  );
});

test('extractOrgIdFromPayload reads org id from Logto organization token aud', () => {
  assert.equal(
    extractOrgIdFromPayload({
      sub: 'u1',
      aud: 'urn:logto:organization:rko7oeoqnt36',
      scope: 'read:member',
    }),
    'rko7oeoqnt36',
  );
});

test('extractOrgIdFromPayload prefers explicit organization_id over aud', () => {
  assert.equal(
    extractOrgIdFromPayload({
      sub: 'u1',
      organization_id: 'org-explicit',
      aud: 'urn:logto:organization:org-aud',
    }),
    'org-explicit',
  );
});

test('extractOrgIdFromPayload returns null when no org context exists', () => {
  assert.equal(
    extractOrgIdFromPayload({ sub: 'u1', aud: 'https://api.example.com' }),
    null,
  );
});

test('extractOrgIdFromPayload reads organization_roles when organizations is missing', () => {
  assert.equal(
    extractOrgIdFromPayload({ sub: 'u1', organization_roles: ['rko7oeoqnt36:member'] }),
    'rko7oeoqnt36',
  );
});

test('isAcceptableAccessTokenAudience accepts API resource and org URN, not SPA client id', () => {
  const api = 'https://www.userbank.tech/api';
  assert.equal(isAcceptableAccessTokenAudience(api, api), true);
  assert.equal(isAcceptableAccessTokenAudience(['urn:logto:organization:org-a', api], api), true);
  assert.equal(isAcceptableAccessTokenAudience('urn:logto:organization:org-a', api), true);
  assert.equal(isAcceptableAccessTokenAudience('userbank-web-prod', api), false);
  assert.equal(isAcceptableAccessTokenAudience('https://other.example/api', api), false);
});
