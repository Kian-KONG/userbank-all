import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectDocumentFormat,
  isPdfFilename,
} from '../../src/modules/knowledge/indexer/document-format.js';

test('detectDocumentFormat recognizes pdf only', () => {
  assert.equal(detectDocumentFormat('report.pdf'), 'pdf');
  assert.equal(detectDocumentFormat('slides.pptx'), null);
  assert.equal(detectDocumentFormat('notes.txt'), null);
  assert.equal(isPdfFilename('a.PDF', 'application/pdf'), true);
});
