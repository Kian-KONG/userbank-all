/**
 * Persona-document parser (PDF / Office / text) without native binaries.
 *
 * Knowledge indexing lives in userbank-rag. This module only turns an uploaded
 * persona file into markdown for Postgres storage.
 */

import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { env } from '../../config/env.js';

export interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ParsedPage {
  pageNum: number;
  width: number;
  height: number;
  text: string;
  textItems: TextItem[];
}

export interface ParsedDocument {
  markdown: string;
  text: string;
}

export class UnsupportedDocumentError extends Error {
  statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedDocumentError';
  }
}

const TEXT_EXTS = new Set(['.txt', '.md', '.markdown', '.json', '.xml', '.csv', '.log']);
const MARKDOWN_EXTS = new Set(['.md', '.markdown']);
const HTML_EXTS = new Set(['.html', '.htm']);

/** Hard cap on total decompressed bytes from an Office (zip) container. */
const MAX_ZIP_EXTRACTED_BYTES = 200 * 1024 * 1024;

/**
 * Guard against zip bombs: sum the declared uncompressed sizes from the zip
 * central directory before extracting anything, then track actual extracted
 * bytes as a second line of defense.
 */
function assertZipWithinBudget(zip: JSZip): void {
  let declared = 0;
  for (const entry of Object.values(zip.files)) {
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    if (typeof size === 'number' && size > 0) declared += size;
    if (declared > MAX_ZIP_EXTRACTED_BYTES) {
      throw new UnsupportedDocumentError('Document expands beyond the 200MB decompression limit.');
    }
  }
}

async function readZipEntryWithinBudget(file: JSZip.JSZipObject, extractedSoFar: number): Promise<string> {
  const xml = await file.async('string');
  // UTF-16 code units are a lower bound on byte size; good enough as a cap.
  if (extractedSoFar + xml.length > MAX_ZIP_EXTRACTED_BYTES) {
    throw new UnsupportedDocumentError('Document expands beyond the 200MB decompression limit.');
  }
  return xml;
}

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const filename = filePath.split(/[/\\]/).pop() || 'document';
  const ext = extname(filename).toLowerCase();

  if (TEXT_EXTS.has(ext)) {
    const content = (await readFile(filePath)).toString('utf-8');
    if (MARKDOWN_EXTS.has(ext)) {
      return { markdown: content, text: stripMarkdown(content) };
    }
    return {
      markdown: pagesToMarkdown(content, filename),
      text: content,
    };
  }

  if (HTML_EXTS.has(ext)) {
    const html = (await readFile(filePath)).toString('utf-8');
    const text = stripHtml(html);
    return { markdown: pagesToMarkdown(text, filename), text };
  }

  if (ext === '.pdf') {
    return parsePdf(filePath, filename);
  }

  if (ext === '.docx') {
    return parseDocx(filePath);
  }

  if (ext === '.pptx') {
    return parsePptx(filePath, filename);
  }

  if (ext === '.doc' || ext === '.ppt') {
    throw new UnsupportedDocumentError(
      `Legacy ${ext} files are not supported. Upload ${ext === '.doc' ? '.docx' : '.pptx'} instead.`,
    );
  }

  throw new UnsupportedDocumentError(
    `Unsupported file type: ${ext || filename}. Allowed: .pdf, .docx, .pptx, .txt, .md, .html`,
  );
}

async function parsePdf(filePath: string, filename: string): Promise<ParsedDocument> {
  const buffer = await readFile(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  try {
    // Read page-count metadata first; refuse absurd documents before paying
    // the full text-extraction cost.
    if (pdf.numPages > env.MAX_IMAGE_DOCUMENT_PAGES) {
      throw new UnsupportedDocumentError(
        `PDF has ${pdf.numPages} pages; the limit is ${env.MAX_IMAGE_DOCUMENT_PAGES}.`,
      );
    }
    const { text } = await extractText(pdf, { mergePages: false });
    const pageTexts = (Array.isArray(text) ? text : [text]).slice(0, env.MAX_IMAGE_DOCUMENT_PAGES);
    const pages = pageTexts.map((pageText, index) => pageFromText(index + 1, pageText));
    const markdown = buildMarkdownFromPages(pages) || pagesToMarkdown(pageTexts.join('\n\n'), filename);
    return { markdown, text: stripMarkdown(markdown) };
  } finally {
    await pdf.cleanup().catch(() => {});
  }
}

async function parseDocx(filePath: string): Promise<ParsedDocument> {
  const result = await mammoth.convertToHtml({ path: filePath });
  const markdown = htmlToMarkdown(result.value).trim();
  return { markdown, text: stripMarkdown(markdown) };
}

function htmlToMarkdown(html: string): string {
  return html
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, inner: string) => {
      return `${'#'.repeat(Number(level))} ${stripHtml(inner)}\n\n`;
    })
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, inner: string) => `${stripHtml(inner)}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner: string) => `- ${stripHtml(inner)}\n`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function parsePptx(filePath: string, filename: string): Promise<ParsedDocument> {
  const buffer = await readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);
  assertZipWithinBudget(zip);
  const slideNames = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => slideNumber(a) - slideNumber(b));

  const pages: ParsedPage[] = [];
  let extractedBytes = 0;
  for (const name of slideNames.slice(0, env.MAX_IMAGE_DOCUMENT_PAGES)) {
    const file = zip.file(name);
    if (!file) continue;
    const xml = await readZipEntryWithinBudget(file, extractedBytes);
    extractedBytes += xml.length;
    const text = [...xml.matchAll(/<a:t\b[^>]*>([^<]*)<\/a:t>/g)]
      .map((match) => decodeXml(match[1] ?? ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    pages.push(pageFromText(slideNumber(name), text));
  }

  const markdown = buildMarkdownFromPages(pages) || pagesToMarkdown('', filename);
  return { markdown, text: stripMarkdown(markdown) };
}

function slideNumber(name: string): number {
  const match = name.match(/slide(\d+)\.xml$/i);
  return match ? Number(match[1]) : 0;
}

function pageFromText(pageNum: number, text: string): ParsedPage {
  const trimmed = text.trim();
  return {
    pageNum,
    width: 612,
    height: 792,
    text: trimmed,
    textItems: trimmed ? [{ text: trimmed, x: 0, y: 0, width: 0, height: 0 }] : [],
  };
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Stitch a list of parsed pages into a single markdown document. Each page
 * becomes its own block separated by a horizontal rule, so downstream
 * chunkers can preserve page boundaries.
 */
export function buildMarkdownFromPages(pages: ParsedPage[]): string {
  if (pages.length === 0) return '';
  return pages
    .map((page) => page.text?.trim() || '')
    .filter((text) => text.length > 0)
    .join('\n\n---\n\n');
}

/**
 * Wrap a plain-text body in a markdown header naming the source file.
 * Used for the text-extension fast path.
 */
export function pagesToMarkdown(text: string, filename: string): string {
  if (MARKDOWN_EXTS.has(extname(filename).toLowerCase())) {
    return text;
  }
  return `# ${filename}\n\n${text}`;
}

/**
 * Lightweight markdown → plain text. Not a full CommonMark parser; just
 * strips the syntax that interferes with embedding-quality signal
 * (headers, emphasis, links, code, blockquote markers, list bullets).
 */
export function stripMarkdown(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*{1,3}|_{1,3}|`{1,3}|~~)(.*?)\1/g, '$2')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/>\s+/gm, '')
    .replace(/[-*+]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
