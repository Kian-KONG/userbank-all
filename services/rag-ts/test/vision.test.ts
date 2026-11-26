import assert from 'node:assert/strict';
import test from 'node:test';

import { VisionService } from '../src/services/vision.js';
import { testConfig } from './helpers.js';

function modelResponse(content: string, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
}

test('vision batches pages in page-number order and preserves MIME types', async () => {
  const originalFetch = globalThis.fetch;
  const bodies: Array<Record<string, unknown>> = [];
  globalThis.fetch = async (_input, init) => {
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return modelResponse('--- Page 1 ---\none\n--- Page 2 ---\ntwo');
  };
  try {
    const service = new VisionService(testConfig());
    const descriptions = await service.describePagesWithDowngrade([
      { page_number: 2, image_base64: 'two', image_mime: 'image/jpeg' },
      { page_number: 1, image_base64: 'one', image_mime: 'image/png' },
    ]);

    assert.deepEqual(descriptions, ['one', 'two']);
    const messages = bodies[0]?.messages as Array<{ content: Array<{ type: string; image_url?: { url: string } }> }>;
    const imageUrls = messages[0]!.content
      .filter((entry) => entry.type === 'image_url')
      .map((entry) => entry.image_url!.url);
    assert.deepEqual(imageUrls, [
      'data:image/png;base64,one',
      'data:image/jpeg;base64,two',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a failed batch falls back to individual pages in page-number order', async () => {
  const originalFetch = globalThis.fetch;
  const imageUrls: string[] = [];
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body)) as {
      messages: Array<{ content: Array<{ type: string; image_url?: { url: string } }> }>;
    };
    const image = body.messages[0]!.content.find((entry) => entry.type === 'image_url')?.image_url?.url;
    imageUrls.push(image ?? '');
    if (calls === 1) return modelResponse('batch failed', 500);
    const page = image?.includes('three') ? 'three' : image?.includes('two') ? 'two' : 'one';
    return modelResponse(page);
  };
  try {
    const service = new VisionService(testConfig());
    const descriptions = await service.describePagesWithDowngrade([
      { page_number: 3, image_base64: 'three' },
      { page_number: 1, image_base64: 'one' },
      { page_number: 2, image_base64: 'two' },
    ]);

    assert.deepEqual(descriptions, ['one', 'two', 'three']);
    assert.equal(calls, 4);
    assert.deepEqual(imageUrls.slice(1), [
      'data:image/png;base64,one',
      'data:image/png;base64,two',
      'data:image/png;base64,three',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
