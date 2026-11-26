import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSeedBaseIds, scopedSeedId } from '../../src/plugins/db/org-seeding.js';

test('scopedSeedId namespaces seed records per organization', () => {
  assert.equal(scopedSeedId('org-a', 'seed-lei-jun'), 'org-a::seed-lei-jun');
  assert.equal(scopedSeedId('org-b', 'seed-lei-jun'), 'org-b::seed-lei-jun');
  assert.notEqual(
    scopedSeedId('org-a', 'seed-lei-jun'),
    scopedSeedId('org-b', 'seed-lei-jun'),
  );
});

test('parseSeedBaseIds reads persona and product ids from seed json', () => {
  assert.deepEqual(
    parseSeedBaseIds(
      JSON.stringify({ personas: [{ id: 'seed-lei-jun' }, { id: 'seed-lisa' }] }),
      'personas',
    ),
    ['seed-lei-jun', 'seed-lisa'],
  );
  assert.deepEqual(
    parseSeedBaseIds(
      JSON.stringify({ projects: [{ id: 'seed-product-a' }] }),
      'products',
    ),
    ['seed-product-a'],
  );
});

test('parseSeedBaseIds returns empty list for invalid seed json', () => {
  assert.deepEqual(parseSeedBaseIds('not-json', 'personas'), []);
});
