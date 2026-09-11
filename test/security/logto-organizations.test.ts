import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLogtoOrganizations } from '../../src/modules/auth/logto-management.js';
import { pickOrgDisplayName } from '../../src/modules/auth/org-display-name.js';

test('parseLogtoOrganizations reads id and name from a Logto array', () => {
  assert.deepEqual(
    parseLogtoOrganizations([
      { id: 'org-a', name: 'Alpha' },
      { id: 'org-b', name: '  Beta  ' },
      { id: '', name: 'skip' },
      { name: 'no-id' },
    ]),
    [
      { id: 'org-a', name: 'Alpha' },
      { id: 'org-b', name: 'Beta' },
    ],
  );
});

test('parseLogtoOrganizations accepts a { data } wrapper', () => {
  assert.deepEqual(
    parseLogtoOrganizations({
      data: [{ id: 'org-a', name: 'Alpha' }],
    }),
    [{ id: 'org-a', name: 'Alpha' }],
  );
});

test('pickOrgDisplayName prefers the seed label over the Logto name', () => {
  assert.equal(
    pickOrgDisplayName({ seedLabel: 'HC APAC', logtoName: 'hc-apac' }),
    'HC APAC',
  );
  assert.equal(
    pickOrgDisplayName({ seedLabel: '  ', logtoName: 'Bosch HC' }),
    'Bosch HC',
  );
  assert.equal(
    pickOrgDisplayName({ seedLabel: null, logtoName: null }),
    null,
  );
});
