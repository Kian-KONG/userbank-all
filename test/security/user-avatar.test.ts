import test from 'node:test';
import assert from 'node:assert/strict';
import {
  USER_AVATAR_EXTENSIONS,
  USER_AVATAR_MAX_BYTES,
  UserAvatarError,
  assertAvatarBufferSize,
  assertSafeUserId,
  buildUserAvatarPublicPath,
  resolveAvatarExtension,
} from '../../src/modules/auth/user-avatar-path.js';

test('assertSafeUserId accepts better-auth ids', () => {
  assert.equal(assertSafeUserId('kK1sgh_abc-123'), 'kK1sgh_abc-123');
});

test('assertSafeUserId rejects path traversal', () => {
  assert.throws(() => assertSafeUserId('../secret'), UserAvatarError);
  assert.throws(() => assertSafeUserId('user/id'), UserAvatarError);
  assert.throws(() => assertSafeUserId(''), UserAvatarError);
});

test('resolveAvatarExtension maps filename and mime type', () => {
  assert.equal(resolveAvatarExtension('photo.PNG'), 'png');
  assert.equal(resolveAvatarExtension('photo.jpeg'), 'jpg');
  assert.equal(resolveAvatarExtension('blob', 'image/webp'), 'webp');
});

test('resolveAvatarExtension rejects unsupported types', () => {
  assert.throws(() => resolveAvatarExtension('notes.pdf'), UserAvatarError);
  assert.throws(() => resolveAvatarExtension('icon.svg', 'image/svg+xml'), UserAvatarError);
  assert.ok(USER_AVATAR_EXTENSIONS.includes('png'));
});

test('buildUserAvatarPublicPath is served through /api', () => {
  const path = buildUserAvatarPublicPath('user1', 'png', 1700000000000);
  assert.equal(path, '/api/data/avatars/user-user1.png?v=1700000000000');
});

test('assertAvatarBufferSize rejects empty and oversized files', () => {
  assert.throws(() => assertAvatarBufferSize(0), UserAvatarError);
  assert.throws(() => assertAvatarBufferSize(USER_AVATAR_MAX_BYTES + 1), UserAvatarError);
  assert.doesNotThrow(() => assertAvatarBufferSize(16));
});
