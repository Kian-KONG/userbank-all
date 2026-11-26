import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import {
  buildMarkdownFromPages,
  pagesToMarkdown,
  parseDocument,
  stripHtml,
  stripMarkdown,
} from '../../src/modules/indexing/document-parser.js';
import type { ParsedPage } from '../../src/modules/indexing/document-parser.js';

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

test('stripHtml drops tags and script blocks', () => {
  const out = stripHtml('<html><script>alert(1)</script><p>Hello <b>world</b></p></html>');
  assert.equal(out, 'Hello world');
});

test('parseDocument extracts pptx slide text', async () => {
  const zip = new JSZip();
  zip.file('ppt/slides/slide1.xml', '<p><a:t>Hello</a:t><a:t> deck</a:t></p>');
  const dir = await mkdtemp(join(tmpdir(), 'pptx-'));
  const filePath = join(dir, 'talk.pptx');
  await writeFile(filePath, await zip.generateAsync({ type: 'nodebuffer' }));
  const parsed = await parseDocument(filePath);
  assert.match(parsed.text, /Hello/);
  assert.match(parsed.text, /deck/);
});

test('parseDocument rejects legacy .doc', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'doc-'));
  const filePath = join(dir, 'old.doc');
  await writeFile(filePath, 'legacy');
  await assert.rejects(() => parseDocument(filePath), /not supported/);
});

test('parseDocument rejects pptx zip bombs before extracting slide text', async () => {
  const zip = new JSZip();
  // Highly compressible payload: tiny on disk, >200MB once decompressed.
  const bomb = 'A'.repeat(64 * 1024 * 1024);
  zip.file('ppt/slides/slide1.xml', `<a:t>${bomb}</a:t>`);
  zip.file('ppt/slides/slide2.xml', `<a:t>${bomb}</a:t>`);
  zip.file('ppt/slides/slide3.xml', `<a:t>${bomb}</a:t>`);
  zip.file('ppt/slides/slide4.xml', `<a:t>${bomb}</a:t>`);
  const dir = await mkdtemp(join(tmpdir(), 'pptx-bomb-'));
  const filePath = join(dir, 'bomb.pptx');
  await writeFile(filePath, await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  }));
  await assert.rejects(() => parseDocument(filePath), /decompression limit/);
});
