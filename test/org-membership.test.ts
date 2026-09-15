import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyFetchedOrgList,
  extractOrgMemberships,
  extractPrimaryOrgIdFromClaims,
  mergeOrganizationOptions,
  namedOrganizations,
  organizationDisplayName,
  pickOrganizationId,
} from '../src/features/auth/org-membership.ts';

test('extractOrgMemberships reads Logto organization_data names and ids', () => {
  const memberships = extractOrgMemberships({
    sub: 'user-1',
    organizations: ['org-b', 'org-a'],
    organization_data: [
      { id: 'org-a', name: 'Alpha' },
      { id: 'org-b', name: 'Beta' },
    ],
  });
  assert.deepEqual(memberships, [
    { id: 'org-a', name: 'Alpha' },
    { id: 'org-b', name: 'Beta' },
  ]);
});

test('extractOrgMemberships fills ids from organization_roles when organizations is omitted', () => {
  const memberships = extractOrgMemberships({
    organization_roles: ['org-a:admin', 'org-b:member'],
  });
  assert.deepEqual(memberships, [
    { id: 'org-a', name: null },
    { id: 'org-b', name: null },
  ]);
});

test('extractPrimaryOrgIdFromClaims prefers organization_id then first membership then aud', () => {
  assert.equal(
    extractPrimaryOrgIdFromClaims({
      organization_id: 'org-direct',
      organizations: ['org-a'],
    }),
    'org-direct',
  );
  assert.equal(
    extractPrimaryOrgIdFromClaims({
      organizations: ['org-a', 'org-b'],
    }),
    'org-a',
  );
  assert.equal(
    extractPrimaryOrgIdFromClaims({
      aud: 'urn:logto:organization:org-from-aud',
    }),
    'org-from-aud',
  );
});

test('pickOrganizationId uses preferred org when the user belongs to it', () => {
  assert.equal(
    pickOrganizationId({
      preferredOrgId: 'org-b',
      primaryOrgId: 'org-a',
      membershipIds: ['org-a', 'org-b'],
      organizationBinding: 'token',
      envOrganizationId: undefined,
    }),
    'org-b',
  );
});

test('pickOrganizationId ignores a preferred org the user no longer belongs to', () => {
  assert.equal(
    pickOrganizationId({
      preferredOrgId: 'org-gone',
      primaryOrgId: 'org-a',
      membershipIds: ['org-a', 'org-b'],
      organizationBinding: 'token',
      envOrganizationId: undefined,
    }),
    'org-a',
  );
});

test('pickOrganizationId falls back to the first membership', () => {
  assert.equal(
    pickOrganizationId({
      preferredOrgId: null,
      primaryOrgId: null,
      membershipIds: ['org-a', 'org-b'],
      organizationBinding: 'token',
      envOrganizationId: undefined,
    }),
    'org-a',
  );
});

test('pickOrganizationId pins the env org and rejects membership outside that BU', () => {
  assert.equal(
    pickOrganizationId({
      preferredOrgId: 'org-b',
      primaryOrgId: 'org-b',
      membershipIds: ['org-a', 'org-b'],
      organizationBinding: 'env',
      envOrganizationId: 'org-env',
    }),
    null,
  );
  assert.equal(
    pickOrganizationId({
      preferredOrgId: 'org-b',
      primaryOrgId: 'org-b',
      membershipIds: ['org-env', 'org-b'],
      organizationBinding: 'env',
      envOrganizationId: 'org-env',
    }),
    'org-env',
  );
});

test('mergeOrganizationOptions overlays API names onto claim ids', () => {
  const merged = mergeOrganizationOptions(
    [{ id: 'org-a', name: null }, { id: 'org-b', name: null }],
    [{ id: 'org-a', name: 'Alpha' }, { id: 'org-b', name: 'Beta' }],
    'org-a',
    'Alpha from /me',
  );
  assert.deepEqual(merged, [
    { id: 'org-a', name: 'Alpha from /me' },
    { id: 'org-b', name: 'Beta' },
  ]);
});

test('organizationDisplayName never returns a raw org id', () => {
  assert.equal(organizationDisplayName('HC APAC', 'zaofo1ku2q5w'), 'HC APAC');
  assert.equal(organizationDisplayName('zaofo1ku2q5w', 'zaofo1ku2q5w'), null);
  assert.equal(organizationDisplayName(null, 'zaofo1ku2q5w'), null);
  assert.equal(organizationDisplayName('  '), null);
});

test('namedOrganizations keeps display names and drops ids', () => {
  assert.deepEqual(
    namedOrganizations([
      { id: 'org-a', name: 'Alpha' },
      { id: 'org-b', name: null },
      { id: 'org-c', name: 'org-c' },
    ]),
    [{ id: 'org-a', name: 'Alpha' }],
  );
});

test('applyFetchedOrgList adds Logto orgs and drops ones that left', () => {
  assert.deepEqual(
    applyFetchedOrgList(
      [{ id: 'org-old', name: 'Old' }, { id: 'org-gone', name: 'Gone' }],
      [{ id: 'org-old', name: 'Old' }, { id: 'org-new', name: 'BMC UXR-CN' }],
    ),
    [
      { id: 'org-old', name: 'Old' },
      { id: 'org-new', name: 'BMC UXR-CN' },
    ],
  );
});

test('applyFetchedOrgList keeps the cache when Management API returns nothing', () => {
  const current = [{ id: 'org-old', name: 'Old' }];
  assert.deepEqual(applyFetchedOrgList(current, []), current);
});

test('a preferred org from the live Logto list is selectable even if the ID token omitted it', () => {
  const fromToken = extractOrgMemberships({ organizations: ['org-old'] });
  const live = applyFetchedOrgList(fromToken, [
    { id: 'org-old', name: 'Old' },
    { id: 'org-new', name: 'BMC UXR-CN' },
  ]);
  assert.equal(
    pickOrganizationId({
      preferredOrgId: 'org-new',
      primaryOrgId: 'org-old',
      membershipIds: live.map((item) => item.id),
      organizationBinding: 'token',
      envOrganizationId: undefined,
    }),
    'org-new',
  );
});
