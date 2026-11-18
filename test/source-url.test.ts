import assert from 'node:assert/strict';
import test from 'node:test';
import { safeHttpUrl } from '../src/lib/safe-url.ts';

test('safeHttpUrl allows http and https links', () => {
  assert.equal(safeHttpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeHttpUrl('http://example.com'), 'http://example.com');
});

test('safeHttpUrl rejects dangerous or malformed urls', () => {
  assert.equal(safeHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHttpUrl('file:///etc/passwd'), null);
  assert.equal(safeHttpUrl('vbscript:msgbox(1)'), null);
  assert.equal(safeHttpUrl('not a url'), null);
  assert.equal(safeHttpUrl(''), null);
  assert.equal(safeHttpUrl(undefined), null);
});