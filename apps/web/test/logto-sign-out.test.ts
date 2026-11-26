import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLogtoEndSessionUrl } from '../src/features/auth/logto-sign-out.ts';

test('buildLogtoEndSessionUrl adds id_token_hint when present', () => {
  const url = buildLogtoEndSessionUrl({
    endpoint: 'https://auth.userbank.tech/',
    appId: 'userbank-web-prod',
    postLogoutRedirectUri: 'https://www.userbank.tech',
    idToken: 'abc.def.ghi',
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, 'https://auth.userbank.tech/oidc/session/end');
  assert.equal(parsed.searchParams.get('client_id'), 'userbank-web-prod');
  assert.equal(parsed.searchParams.get('post_logout_redirect_uri'), 'https://www.userbank.tech');
  assert.equal(parsed.searchParams.get('id_token_hint'), 'abc.def.ghi');
});

test('buildLogtoEndSessionUrl omits id_token_hint when missing', () => {
  const url = buildLogtoEndSessionUrl({
    endpoint: 'https://auth.userbank.tech',
    appId: 'userbank-web-prod',
    postLogoutRedirectUri: 'https://www.userbank.tech',
  });
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.has('id_token_hint'), false);
});
