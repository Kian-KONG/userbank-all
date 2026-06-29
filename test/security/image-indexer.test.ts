import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkPageNumbers,
  describeImageBatchWithDowngrade,
  isValidCheckpointedDescription,
  parseBatchVisionResponse,
  pendingPagesInBatch,
  VISION_PAGES_PER_REQUEST,
} from '../../src/modules/knowledge/indexer/image-indexer.js';
import { resolveVisionPagesPerRequest, clampVisionPagesPerRequest } from '../../src/modules/knowledge/indexer/vision-config.js';

test('chunkPageNumbers groups pages into batches of five', () => {
  assert.deepEqual(chunkPageNumbers(12), [
    [1, 2, 3, 4, 5],
    [6, 7, 8, 9, 10],
    [11, 12],
  ]);
  assert.deepEqual(chunkPageNumbers(1), [[1]]);
  assert.deepEqual(chunkPageNumbers(5), [[1, 2, 3, 4, 5]]);
});

test('chunkPageNumbers default batch size is five', () => {
  assert.equal(VISION_PAGES_PER_REQUEST, 5);
  assert.deepEqual(chunkPageNumbers(6), [[1, 2, 3, 4, 5], [6]]);
});

test('pendingPagesInBatch skips pages with saved vision output', () => {
  const completed = new Set([1, 2, 3]);
  assert.deepEqual(pendingPagesInBatch([1, 2, 3, 4, 5], completed), [4, 5]);
  assert.deepEqual(pendingPagesInBatch([6, 7, 8], completed), [6, 7, 8]);
});

test('parseBatchVisionResponse maps pages by pageNumber', () => {
  const raw = JSON.stringify({
    pages: [
      { pageNumber: 2, summary: 'page two', visuals: [] },
      { pageNumber: 1, summary: 'page one', visuals: [] },
    ],
  });

  const texts = parseBatchVisionResponse(raw, [1, 2]);
  assert.equal(texts.length, 2);
  assert.match(texts[0], /page one/);
  assert.match(texts[1], /page two/);
});

test('parseBatchVisionResponse accepts fenced JSON', () => {
  const raw = 'Here is the result:\n```json\n{"pages":[{"pageNumber":3,"summary":"ok","visuals":[]}]}\n```';
  const texts = parseBatchVisionResponse(raw, [3]);
  assert.match(texts[0], /"pageNumber":3/);
});

test('parseBatchVisionResponse throws when a page is missing', () => {
  const raw = JSON.stringify({
    pages: [{ pageNumber: 1, summary: 'only one', visuals: [] }],
  });
  assert.throws(
    () => parseBatchVisionResponse(raw, [1, 2]),
    /missing description for page 2/,
  );
});

test('isValidCheckpointedDescription accepts long plain text', () => {
  assert.equal(isValidCheckpointedDescription('x'.repeat(20)), true);
  assert.equal(isValidCheckpointedDescription('too short'), false);
});

test('isValidCheckpointedDescription accepts structured JSON fields', () => {
  assert.equal(
    isValidCheckpointedDescription(JSON.stringify({ summary: 'ok', visuals: [] })),
    true,
  );
  assert.equal(
    isValidCheckpointedDescription(JSON.stringify({ pages: [{ pageNumber: 1 }] })),
    true,
  );
  assert.equal(isValidCheckpointedDescription(JSON.stringify({ foo: 'bar' })), false);
});

test('describeImageBatchWithDowngrade retries per page after multi-page batch failure', async () => {
  const pages = [
    { pageNumber: 1, imageBase64: 'a' },
    { pageNumber: 2, imageBase64: 'b' },
  ];
  const calls: number[][] = [];

  const descriptions = await describeImageBatchWithDowngrade(pages, async (batch) => {
    calls.push(batch.map(page => page.pageNumber));
    if (batch.length > 1) {
      throw new Error('batch failed');
    }
    return [`desc-${batch[0].pageNumber}`];
  });

  assert.deepEqual(calls, [[1, 2], [1], [2]]);
  assert.deepEqual(descriptions, ['desc-1', 'desc-2']);
});

test('describeImageBatchWithDowngrade fails page after single-page retry fails', async () => {
  const pages = [{ pageNumber: 7, imageBase64: 'x' }];

  await assert.rejects(
    () => describeImageBatchWithDowngrade(pages, async () => {
      throw new Error('vision unavailable');
    }),
    /vision unavailable/,
  );
});

test('describeImageBatchWithDowngrade surfaces page error after batch downgrade', async () => {
  const pages = [
    { pageNumber: 1, imageBase64: 'a' },
    { pageNumber: 2, imageBase64: 'b' },
  ];

  await assert.rejects(
    () => describeImageBatchWithDowngrade(pages, async (batch) => {
      if (batch.length > 1) {
        throw new Error('batch failed');
      }
      if (batch[0].pageNumber === 2) {
        throw new Error('page two failed');
      }
      return ['desc-1'];
    }),
    /Vision failed for page 2: page two failed/,
  );
});

test('clampVisionPagesPerRequest clamps to 1-10', () => {
  assert.equal(clampVisionPagesPerRequest(0), 1);
  assert.equal(clampVisionPagesPerRequest(99), 10);
  assert.equal(clampVisionPagesPerRequest(7), 7);
});

test('resolveVisionPagesPerRequest defaults to five for unknown org', () => {
  assert.equal(resolveVisionPagesPerRequest('unknown-org'), 5);
});
