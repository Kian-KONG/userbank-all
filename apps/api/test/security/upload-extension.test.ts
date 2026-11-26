import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONA_AVATAR_EXTENSIONS,
  PERSONA_DOCUMENT_EXTENSIONS,
  PRODUCT_MEDIA_EXTENSIONS,
  UploadExtensionError,
  resolveUploadExtension,
  sanitizeUploadExtension,
} from '../../src/utils/upload-extension.js';

test('sanitizeUploadExtension strips separators and traversal segments', () => {
  assert.equal(sanitizeUploadExtension('a.png/../../evil'), 'evil');
  assert.equal(sanitizeUploadExtension('a.png/../../evil.sh'), 'sh');
  assert.equal(sanitizeUploadExtension('report..pdf'), 'pdf');
  assert.equal(sanitizeUploadExtension('photo.PNG'), 'png');
  assert.equal(sanitizeUploadExtension('archive.tar.gz'), 'gz');
  assert.equal(sanitizeUploadExtension('noextension'), 'noextension');
  assert.equal(sanitizeUploadExtension('trailing.'), '');
  assert.equal(sanitizeUploadExtension('..'), '');
});

test('resolveUploadExtension keeps normal persona document uploads working', () => {
  assert.equal(resolveUploadExtension('report.PDF', PERSONA_DOCUMENT_EXTENSIONS), 'pdf');
  assert.equal(resolveUploadExtension('notes.md', PERSONA_DOCUMENT_EXTENSIONS), 'md');
  assert.equal(resolveUploadExtension('deck.pptx', PERSONA_DOCUMENT_EXTENSIONS), 'pptx');
  assert.equal(resolveUploadExtension('page.HTML', PERSONA_DOCUMENT_EXTENSIONS), 'html');
});

test('resolveUploadExtension rejects traversal and unsupported persona types', () => {
  assert.throws(
    () => resolveUploadExtension('a.png/../../evil', PERSONA_DOCUMENT_EXTENSIONS),
    UploadExtensionError,
  );
  assert.throws(() => resolveUploadExtension('evil.exe', PERSONA_DOCUMENT_EXTENSIONS), UploadExtensionError);
  assert.throws(() => resolveUploadExtension('legacy.doc', PERSONA_DOCUMENT_EXTENSIONS), UploadExtensionError);
  assert.throws(() => resolveUploadExtension('noextension', PERSONA_DOCUMENT_EXTENSIONS), UploadExtensionError);
  assert.throws(() => resolveUploadExtension('trailing.', PERSONA_DOCUMENT_EXTENSIONS), UploadExtensionError);
});

test('resolveUploadExtension keeps normal media uploads working', () => {
  assert.equal(resolveUploadExtension('photo.PNG', PRODUCT_MEDIA_EXTENSIONS), 'png');
  assert.equal(resolveUploadExtension('photo.jpeg', PRODUCT_MEDIA_EXTENSIONS), 'jpeg');
  assert.equal(resolveUploadExtension('video.mp4', PRODUCT_MEDIA_EXTENSIONS), 'mp4');
  assert.equal(resolveUploadExtension('spec.pdf', PRODUCT_MEDIA_EXTENSIONS), 'pdf');
});

test('resolveUploadExtension rejects traversal and unsupported media types', () => {
  assert.throws(
    () => resolveUploadExtension('a.png/../../evil', PRODUCT_MEDIA_EXTENSIONS),
    UploadExtensionError,
  );
  assert.throws(
    () => resolveUploadExtension('shell.png/../../../etc/cron.d/x', PRODUCT_MEDIA_EXTENSIONS),
    UploadExtensionError,
  );
  assert.throws(() => resolveUploadExtension('script.svg', PRODUCT_MEDIA_EXTENSIONS), UploadExtensionError);
  assert.throws(() => resolveUploadExtension('payload.html', PRODUCT_MEDIA_EXTENSIONS), UploadExtensionError);
  assert.throws(() => resolveUploadExtension('noextension', PRODUCT_MEDIA_EXTENSIONS), UploadExtensionError);
});

test('resolveUploadExtension accepts raster persona avatars but rejects SVG', () => {
  assert.equal(resolveUploadExtension('face.png', PERSONA_AVATAR_EXTENSIONS), 'png');
  assert.equal(resolveUploadExtension('face.JPG', PERSONA_AVATAR_EXTENSIONS), 'jpg');
  assert.equal(resolveUploadExtension('face.webp', PERSONA_AVATAR_EXTENSIONS), 'webp');
  // SVG can embed scripts; uploads must be rejected (seed assets stay allowed).
  assert.throws(() => resolveUploadExtension('evil.svg', PERSONA_AVATAR_EXTENSIONS), UploadExtensionError);
  assert.throws(() => resolveUploadExtension('evil.SVG', PERSONA_AVATAR_EXTENSIONS), UploadExtensionError);
  assert.throws(
    () => resolveUploadExtension('a.png/../../evil.svg', PERSONA_AVATAR_EXTENSIONS),
    UploadExtensionError,
  );
});

test('UploadExtensionError carries a 400 status for route handlers', () => {
  try {
    resolveUploadExtension('evil.exe', PRODUCT_MEDIA_EXTENSIONS);
    assert.fail('expected UploadExtensionError');
  } catch (err) {
    assert.ok(err instanceof UploadExtensionError);
    assert.equal(err.statusCode, 400);
  }
});