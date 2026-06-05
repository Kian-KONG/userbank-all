import test from 'node:test';
import assert from 'node:assert/strict';
import { scopedSeedId } from '../../src/plugins/db/org-seeding.js';

test('scopedSeedId namespaces seed records per organization', () => {
  assert.equal(scopedSeedId('org-a', 'seed-lei-jun'), 'org-a::seed-lei-jun');
  assert.equal(scopedSeedId('org-b', 'seed-lei-jun'), 'org-b::seed-lei-jun');
  assert.notEqual(
    scopedSeedId('org-a', 'seed-lei-jun'),
    scopedSeedId('org-b', 'seed-lei-jun'),
  );
});
