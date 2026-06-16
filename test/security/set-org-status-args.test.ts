import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseEndsAt,
  parseStatusScriptArgs,
  type CliMode,
} from '../../scripts/set-org-status-args.js';

test('parseEndsAt parses ISO datetime', () => {
  const result = parseEndsAt('2026-12-31T23:59:59Z');
  assert.ok(result instanceof Date);
  assert.equal(result.toISOString(), '2026-12-31T23:59:59.000Z');
});

test('parseEndsAt parses plain date YYYY-MM-DD as end-of-day UTC', () => {
  const result = parseEndsAt('2026-12-31');
  assert.ok(result instanceof Date);
  assert.equal(result.toISOString(), '2026-12-31T23:59:59.000Z');
});

test('parseEndsAt returns null for "none"', () => {
  assert.equal(parseEndsAt('none'), null);
});

test('parseEndsAt returns null for empty string', () => {
  assert.equal(parseEndsAt(''), null);
});

test('parseEndsAt throws on invalid format', () => {
  assert.throws(() => parseEndsAt('not-a-date'), /Invalid --ends-at/);
});

test('parseStatusScriptArgs parses --list with no orgs (all)', () => {
  const result = parseStatusScriptArgs([]);
  assert.deepEqual(result, { kind: 'list' });
});

test('parseStatusScriptArgs parses --list with orgs', () => {
  const result = parseStatusScriptArgs(['org_a,org_b', '--list']);
  assert.deepEqual(result, { kind: 'list', orgIds: ['org_a', 'org_b'] });
});

test('parseStatusScriptArgs parses --trial with multiple orgs', () => {
  const result = parseStatusScriptArgs(['--trial', 'org_a,org_b']);
  assert.deepEqual(result, {
    kind: 'set',
    status: 'trial',
    orgIds: ['org_a', 'org_b'],
    trialEndsAt: null,
  });
});

test('parseStatusScriptArgs parses --active', () => {
  const result = parseStatusScriptArgs(['--active', 'org_x']);
  assert.deepEqual(result, {
    kind: 'set',
    status: 'active',
    orgIds: ['org_x'],
    trialEndsAt: null,
  });
});

test('parseStatusScriptArgs parses --trial with --ends-at ISO', () => {
  const result = parseStatusScriptArgs(['--trial', '--ends-at', '2026-12-31T23:59:59Z', 'org_a']);
  assert.equal(result.kind, 'set');
  if (result.kind === 'set') {
    assert.equal(result.status, 'trial');
    assert.deepEqual(result.orgIds, ['org_a']);
    assert.ok(result.trialEndsAt instanceof Date);
    assert.equal(result.trialEndsAt.toISOString(), '2026-12-31T23:59:59.000Z');
  }
});

test('parseStatusScriptArgs parses --ends-at with --active to clear trial end', () => {
  // When activating, --ends-at is still allowed to clear (sets to null explicitly)
  const result = parseStatusScriptArgs(['--active', '--ends-at', 'none', 'org_x']);
  assert.equal(result.kind, 'set');
  if (result.kind === 'set') {
    assert.equal(result.status, 'active');
    assert.equal(result.trialEndsAt, null);
  }
});

test('parseStatusScriptArgs errors when --trial/--active omitted', () => {
  assert.throws(() => parseStatusScriptArgs(['org_x']), /--trial|list|--active/);
});

test('parseStatusScriptArgs errors when no orgs given for --trial/--active', () => {
  assert.throws(() => parseStatusScriptArgs(['--trial']), /org id/);
});

test('parseStatusScriptArgs errors on unknown flag', () => {
  assert.throws(() => parseStatusScriptArgs(['--nope', 'org_x']), /Unknown flag/);
});
