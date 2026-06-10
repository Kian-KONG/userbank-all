import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeedPersonaDocuments,
  getSegmentationFilename,
} from '../../src/modules/persona/persona-document-seed.service.js';

const baseDate = new Date('2026-06-10T12:00:00.000Z');

test('buildSeedPersonaDocuments generates B2C files with segmentation profile last in sort order', () => {
  const docs = buildSeedPersonaDocuments({
    id: 'org-a::seed-b2c-alexander-schmidt',
    name: 'Alexander Schmidt',
    traits: {
      segment: 'B2C',
      category: 'Demanding Achiever',
      location: 'Munich, Bavaria, Germany',
      profession: 'Operations Director, Industrial Automation Technology',
      needs: 'Integrated smart home and energy ecosystem.',
      problems: 'Fragmented product experience.',
    },
  }, baseDate);

  assert.equal(docs.length, 3);
  assert.equal(docs[0].filename, 'Interview Notes 1.doc');
  assert.equal(docs[1].filename, 'Demanding Achiever Context.pdf');
  assert.equal(docs[2].filename, 'Bosch HC Segmentation B2C Profiles.pdf');

  const sorted = [...docs].sort((a, b) => {
    const aIsSegmentation = a.filename.includes('Segmentation');
    const bIsSegmentation = b.filename.includes('Segmentation');
    if (aIsSegmentation && !bIsSegmentation) return 1;
    if (!aIsSegmentation && bIsSegmentation) return -1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  assert.deepEqual(
    sorted.map((doc) => doc.filename),
    [
      'Interview Notes 1.doc',
      'Demanding Achiever Context.pdf',
      'Bosch HC Segmentation B2C Profiles.pdf',
    ],
  );
  assert.equal(docs.every((doc) => doc.source === 'seed'), true);
});

test('buildSeedPersonaDocuments generates B2B files with stakeholder naming', () => {
  const docs = buildSeedPersonaDocuments({
    id: 'org-a::seed-b2b-dealer-john',
    name: 'Dealer John',
    traits: {
      segment: 'B2B',
      category: 'Regional dealer',
      jobTitle: 'Owner and Managing Director',
      strategicPriorities: 'Maintain product margin above 25%.',
      painPoints: 'Price wars from online-only competitors.',
    },
  }, baseDate);

  assert.equal(docs[0].filename, 'Discovery Call Notes.doc');
  assert.equal(docs[1].filename, 'Regional dealer Stakeholder Brief.pdf');
  assert.equal(docs[2].filename, 'B2B Partner Segmentation Profiles.pdf');
  assert.match(docs[0].content, /Dealer John/);
  assert.match(docs[2].content, /B2B Partner Segmentation Profiles/);
});

test('B2B segmentation filename does not include Bosch or HC', () => {
  const filename = getSegmentationFilename('B2B');
  assert.doesNotMatch(filename, /Bosch/i);
  assert.doesNotMatch(filename, /\bHC\b/);
  assert.match(filename, /B2B/i);
});
