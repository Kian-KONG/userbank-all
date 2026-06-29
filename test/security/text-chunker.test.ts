import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateTokens } from '../../src/utils/index.js';
import {
  splitTextIntoTokenChunks,
  TEXT_CHUNK_MAX_TOKENS,
} from '../../src/modules/knowledge/indexer/text-chunker.js';
import { splitByPage } from '../../src/modules/knowledge/indexer/text-indexer.js';
import {
  buildMarkdownFromPages,
  stripMarkdown,
} from '../../src/modules/indexing/liteparse.client.js';
import type { ParsedPage } from '../../src/modules/indexing/liteparse.client.js';

function makePage(pageNum: number, text: string): ParsedPage {
  return {
    pageNum,
    width: 612,
    height: 792,
    text,
    textItems: [{ text, x: 50, y: 100, width: 200, height: 20 }],
  };
}

test('liteparse markdown preserves page boundaries for splitByPage', () => {
  const markdown = buildMarkdownFromPages([
    makePage(1, 'Page one content'),
    makePage(2, 'Page two content'),
  ]);
  const flatText = 'Page one content Page two content';

  assert.equal(splitByPage(markdown).length, 2);
  assert.equal(splitByPage(flatText).length, 1);
});

test('indexText structural path uses markdown pages then token chunks', async () => {
  const markdown = buildMarkdownFromPages([
    makePage(1, 'Intro '.repeat(300)),
    makePage(2, 'Details '.repeat(300)),
  ]);
  const pages = splitByPage(markdown);
  assert.equal(pages.length, 2);

  const pageChunks = await Promise.all(
    pages.map(page => splitTextIntoTokenChunks(stripMarkdown(page))),
  );
  const chunks = pageChunks.flat();
  assert.ok(chunks.length > pages.length);
  for (const chunk of chunks) {
    assert.ok(estimateTokens(chunk) <= TEXT_CHUNK_MAX_TOKENS + 32);
  }
});

test('splitTextIntoTokenChunks keeps short text as one chunk', async () => {
  const text = '这是一段很短的说明文字。';
  assert.deepEqual(await splitTextIntoTokenChunks(text), [text]);
});

test('splitTextIntoTokenChunks splits long text into multiple bounded chunks', async () => {
  const paragraph = '部署步骤说明。'.repeat(400);
  const chunks = await splitTextIntoTokenChunks(paragraph);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(estimateTokens(chunk) <= TEXT_CHUNK_MAX_TOKENS + 32);
  }
});

test('splitTextIntoTokenChunks prefers paragraph boundaries', async () => {
  const text = `${'A'.repeat(1200)}\n\n${'B'.repeat(1200)}`;
  const chunks = await splitTextIntoTokenChunks(text);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.some(c => c.startsWith('AAAA')));
  assert.ok(chunks.some(c => c.includes('BBBB')));
});

test('splitByPage only splits on blank-line horizontal rules', () => {
  const single = '# Title\n\n| col | col |\n| --- | --- |\n| a | b |\n\nBody text.';
  assert.deepEqual(splitByPage(single), [single.trim()]);

  const multi = 'Section one.\n\n---\n\nSection two.';
  assert.deepEqual(splitByPage(multi), ['Section one.', 'Section two.']);
});

test('splitByPage strips yaml front matter before paging', () => {
  const text = '---\ntitle: demo\n---\n\n# Hello\n\n---\n\nWorld';
  assert.deepEqual(splitByPage(text), ['# Hello', 'World']);
});
