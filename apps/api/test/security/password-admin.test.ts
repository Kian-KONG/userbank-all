import test from 'node:test';
import assert from 'node:assert/strict';
import { hasPasswordAdminAccess, resetSeedManifestCache } from '../../src/plugins/db/seed-manifest.js';

const originalAdminIds = process.env.LOGTO_PASSWORD_ADMIN_USER_IDS;

test.after(() => {
  process.env.LOGTO_PASSWORD_ADMIN_USER_IDS = originalAdminIds;
  resetSeedManifestCache();
});

test('hasPasswordAdminAccess uses passwordAdmins from manifest and env', () => {
  process.env.LOGTO_PASSWORD_ADMIN_USER_IDS = '';
  resetSeedManifestCache();
  assert.equal(
    hasPasswordAdminAccess('admin-user', 'fixed', { passwordAdmins: ['admin-user'] }),
    true,
  );
  assert.equal(
    hasPasswordAdminAccess('other-user', 'fixed', { passwordAdmins: ['admin-user'] }),
    false,
  );
  assert.equal(hasPasswordAdminAccess('anyone', 'all', { passwordAdmins: [] }), true);
});

test('hasPasswordAdminAccess honors env overrides', () => {
  process.env.LOGTO_PASSWORD_ADMIN_USER_IDS = 'env-admin';
  resetSeedManifestCache();
  assert.equal(hasPasswordAdminAccess('env-admin', 'fixed', { passwordAdmins: [] }), true);
  assert.equal(hasPasswordAdminAccess('other-user', 'fixed', { passwordAdmins: [] }), false);
});
