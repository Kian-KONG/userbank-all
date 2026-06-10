import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeedKnowledgeDocuments,
  isSeedKnowledgeDocumentId,
} from '../../src/modules/documents/knowledge-document-seed.service.js';
import { getSegmentationFilename } from '../../src/modules/persona/persona-document-seed.service.js';

test('buildSeedKnowledgeDocuments creates B2C segmentation file for consumer orgs', () => {
  const docs = buildSeedKnowledgeDocuments('local-dev', ['B2C']);

  assert.equal(docs.length, 1);
  assert.equal(docs[0].filename, 'Bosch HC Segmentation B2C Profiles.pdf');
  assert.equal(docs[0].id, 'local-dev::seed-knowledge::b2c-segmentation');
  assert.equal(docs[0].status, 'completed');
  assert.match(docs[0].content, /Bosch HC Segmentation B2C Profiles/);
});

test('buildSeedKnowledgeDocuments creates both segmentation files for mixed orgs', () => {
  const docs = buildSeedKnowledgeDocuments('local-dev', ['B2C', 'B2B', 'B2C']);

  assert.equal(docs.length, 2);
  assert.deepEqual(
    docs.map((doc) => doc.filename),
    [
      'Bosch HC Segmentation B2C Profiles.pdf',
      'B2B Partner Segmentation Profiles.pdf',
    ],
  );
  assert.equal(docs[0].status, 'completed');
  assert.equal(docs[1].status, 'processing');
});

test('seed knowledge document ids are deterministic per org and segment', () => {
  const docs = buildSeedKnowledgeDocuments('local-dev', ['B2C', 'B2B']);
  assert.equal(docs[0].id, 'local-dev::seed-knowledge::b2c-segmentation');
  assert.equal(docs[1].id, 'local-dev::seed-knowledge::b2b-segmentation');
  assert.equal(isSeedKnowledgeDocumentId(docs[0].id), true);
});

test('segmentation filenames are unique across segments', () => {
  assert.notEqual(
    getSegmentationFilename('B2C'),
    getSegmentationFilename('B2B'),
  );
});
