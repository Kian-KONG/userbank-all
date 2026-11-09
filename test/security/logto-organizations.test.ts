import assert from 'node:assert/strict';
import test from 'node:test';
import { pickOrgDisplayName } from '../../src/modules/auth/org-display-name.js';

test('pickOrgDisplayName prefers the seed label over the stored org name', () => {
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
