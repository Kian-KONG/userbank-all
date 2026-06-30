import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderPdfToPageImages,
  detectDocumentFormat,
  getDocumentBufferPageCount,
  scaleToLongEdge,
  dimensionsToLongEdge,
  RENDER_TARGET_LONG_EDGE,
} from '../../src/modules/knowledge/indexer/document-renderer.js';

const MINIMAL_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF',
);

test('dimensionsToLongEdge scales the longer side to the target', () => {
  assert.deepEqual(dimensionsToLongEdge(16, 9), { width: 1536, height: 864 });
  assert.deepEqual(dimensionsToLongEdge(4, 3), { width: 1536, height: 1152 });
  assert.deepEqual(dimensionsToLongEdge(9, 16), { width: 864, height: 1536 });
  assert.equal(scaleToLongEdge(612, 792), RENDER_TARGET_LONG_EDGE / 792);
});

test('detectDocumentFormat recognizes pdf and pptx', () => {
  assert.equal(detectDocumentFormat('report.pdf'), 'pdf');
  assert.equal(detectDocumentFormat('slides.pptx'), 'pptx');
  assert.equal(detectDocumentFormat('notes.txt'), null);
});

test('renderPdfToPageImages returns one PNG buffer per page', async () => {
  const pages = await renderPdfToPageImages(MINIMAL_PDF);
  assert.equal(pages.length, 1);
  assert.ok(pages[0].length > 1000);
  assert.equal(pages[0].subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});

test('getDocumentBufferPageCount returns page count without rendering', async () => {
  const count = await getDocumentBufferPageCount(MINIMAL_PDF, 'pdf');
  assert.equal(count, 1);
});
