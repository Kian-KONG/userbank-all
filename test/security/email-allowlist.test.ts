import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTH_EMAIL_DOMAINS,
  emailMatchesAllowedDomain,
  isAllowedSignupEmail,
  isAllowlistedEmail,
  parseEmailDomainAllowlist,
  parseEmailList,
  parseEmailOrgMap,
  resolveSignupOrgId,
} from '../../src/modules/auth/email-allowlist.js';

test('parseEmailDomainAllowlist defaults to Bosch company domains', () => {
  assert.deepEqual(parseEmailDomainAllowlist(undefined), [...DEFAULT_AUTH_EMAIL_DOMAINS]);
});

test('parseEmailDomainAllowlist treats * and blank as unrestricted', () => {
  assert.equal(parseEmailDomainAllowlist('*'), null);
  assert.equal(parseEmailDomainAllowlist(''), null);
  assert.equal(parseEmailDomainAllowlist('  '), null);
});

test('parseEmailDomainAllowlist strips @ prefixes and splits on commas', () => {
  assert.deepEqual(
    parseEmailDomainAllowlist(' @bosch.com, @de.bosch.com, CN.bosch.com ,bosch-hcgroup.com '),
    ['bosch.com', 'de.bosch.com', 'cn.bosch.com', 'bosch-hcgroup.com'],
  );
});

test('emailMatchesAllowedDomain accepts Bosch suffixes and rejects lookalikes', () => {
  const domains = [...DEFAULT_AUTH_EMAIL_DOMAINS];
  assert.equal(emailMatchesAllowedDomain('alice@bosch.com', domains), true);
  assert.equal(emailMatchesAllowedDomain('Alice@CN.Bosch.COM', domains), true);
  assert.equal(emailMatchesAllowedDomain('philip.emrich@de.bosch.com', domains), true);
  assert.equal(emailMatchesAllowedDomain('bob@bosch-hcgroup.com', domains), true);
  assert.equal(emailMatchesAllowedDomain('eve@example.com', domains), false);
  assert.equal(emailMatchesAllowedDomain('eve@notbosch.com', domains), false);
  assert.equal(emailMatchesAllowedDomain('eve@foo.bosch.com', domains), false);
  assert.equal(emailMatchesAllowedDomain('not-an-email', domains), false);
});

test('emailMatchesAllowedDomain does not treat @cn.bosch.com as @bosch.com', () => {
  assert.equal(emailMatchesAllowedDomain('alice@cn.bosch.com', ['bosch.com']), false);
  assert.equal(emailMatchesAllowedDomain('alice@cn.bosch.com', ['cn.bosch.com']), true);
});

test('emailMatchesAllowedDomain always allows listed extra emails', () => {
  assert.equal(
    emailMatchesAllowedDomain('dev@localhost', [...DEFAULT_AUTH_EMAIL_DOMAINS], ['dev@localhost']),
    true,
  );
});

test('isAllowlistedEmail ignores Bosch domains and only accepts explicit emails', () => {
  const extras = ['diyana.syafiqah@bosch-hcgroup.com', 'kkn1sgh@bosch.com'];
  assert.equal(isAllowlistedEmail('diyana.syafiqah@bosch-hcgroup.com', extras), true);
  assert.equal(isAllowlistedEmail('KKN1SGH@bosch.com', extras), true);
  assert.equal(isAllowlistedEmail('alice@bosch.com', extras), false);
  assert.equal(isAllowlistedEmail('eve@gmail.com', extras), false);
});

test('emailMatchesAllowedDomain allows any domain when unrestricted', () => {
  assert.equal(emailMatchesAllowedDomain('anyone@example.com', null), true);
});

test('parseEmailOrgMap maps allowlisted emails onto an org', () => {
  const map = parseEmailOrgMap(
    'diyana.syafiqah@bosch-hcgroup.com:fc1mfa903ayh, philip.emrich@de.bosch.com:pqwpdg7esb4c',
  );
  assert.equal(map['diyana.syafiqah@bosch-hcgroup.com'], 'fc1mfa903ayh');
  assert.equal(map['philip.emrich@de.bosch.com'], 'pqwpdg7esb4c');
  assert.equal(resolveSignupOrgId('PHILIP.EMRICH@de.bosch.com', map), 'pqwpdg7esb4c');
  assert.equal(resolveSignupOrgId('other@bosch.com', map, 'default-org'), 'default-org');
  assert.equal(resolveSignupOrgId('other@bosch.com', map), '');
});

test('isAllowedSignupEmail accepts Bosch domains and extras, rejects others', () => {
  const extras = ['dev@localhost'];
  assert.equal(isAllowedSignupEmail('alice@bosch.com', undefined, extras), true);
  assert.equal(isAllowedSignupEmail('philip.emrich@de.bosch.com', undefined, extras), true);
  assert.equal(isAllowedSignupEmail('dev@localhost', undefined, extras), true);
  assert.equal(isAllowedSignupEmail('eve@gmail.com', undefined, extras), false);
});

test('parseEmailList keeps explicit allowlisted addresses', () => {
  assert.deepEqual(
    parseEmailList(' diyana.syafiqah@bosch-hcgroup.com, kkn1sgh@bosch.com '),
    ['diyana.syafiqah@bosch-hcgroup.com', 'kkn1sgh@bosch.com'],
  );
});
