import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarkdownFromPages,
  pagesToMarkdown,
  stripMarkdown,
} from '../../src/modules/indexing/liteparse.client.js';
import type { ParsedPage } from '../../src/modules/indexing/liteparse.client.js';

function makePage(pageNum: number, items: Array<{ text: string; x: number; y: number; width: number; height: number }>): ParsedPage {
  return {
    pageNum,
    width: 612,
    height: 792,
    text: items.map((i) => i.text).join(' '),
    textItems: items.map((i) => ({
      text: i.text,
      x: i.x,
      y: i.y,
      width: i.width,
      height: i.height,
    })),
  };
}

test('stripMarkdown removes headers, links, and emphasis', () => {
  const md = '# Title\n\nThis is **bold** and _italic_ with [a link](https://x.com) and `code`.';
  const out = stripMarkdown(md);
  assert.ok(!out.includes('#'));
  assert.ok(!out.includes('**'));
  assert.ok(!out.includes('['));
  assert.ok(!out.includes('`'));
  assert.ok(out.includes('Title'));
  assert.ok(out.includes('bold'));
  assert.ok(out.includes('a link'));
});

test('buildMarkdownFromPages renders pages with page break', () => {
  const pages: ParsedPage[] = [
    makePage(1, [{ text: 'Page one content', x: 50, y: 100, width: 200, height: 20 }]),
    makePage(2, [{ text: 'Page two content', x: 50, y: 100, width: 200, height: 20 }]),
  ];
  const md = buildMarkdownFromPages(pages);
  assert.ok(md.includes('Page one content'));
  assert.ok(md.includes('Page two content'));
  // Page separator
  assert.ok(md.includes('---') || md.includes('\n\n'), 'expected page separation');
});

test('buildMarkdownFromPages handles empty pages', () => {
  const md = buildMarkdownFromPages([]);
  assert.equal(md, '');
});

test('pagesToMarkdown wraps the plain text in a heading with the filename', () => {
  const md = pagesToMarkdown('hello world', 'greeting.txt');
  assert.ok(md.includes('# greeting.txt'));
  assert.ok(md.includes('hello world'));
});

test('pagesToMarkdown handles .md extension as-is (no wrapping)', () => {
  const md = pagesToMarkdown('# Already markdown', 'doc.md');
  assert.equal(md, '# Already markdown');
});
