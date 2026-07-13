/**
 * Document parser backed by `@llamaindex/liteparse` (run-llama/liteparse).
 *
 * OCR is intentionally disabled — we'll plug in an HTTP OCR server once the
 * parser's OCR API spec is finalized. The native binary is bundled in the npm
 * package, so there is no separate Docker / external service to run.
 *
 * Public surface:
 *
 *   parseDocument(filePath: string) -> Promise<{ markdown: string; text: string }>
 *   countDocumentPages(input) / screenshotDocumentPages(input, pages?)
 *
 * Plain-text / markdown inputs short-circuit to a fast path so we don't pay
 * the native-binary startup cost for trivial content.
 */

import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import {
  LiteParse,
  type LiteParseInput,
  type ParsedPage,
  type ScreenshotResult,
  type TextItem,
} from '@llamaindex/liteparse';
import { env } from '../../config/env.js';

export type { ParsedPage, TextItem, ScreenshotResult };

export interface ParsedDocument {
  markdown: string;
  text: string;
}

const TEXT_EXTS = new Set(['.txt', '.md', '.markdown', '.json', '.xml', '.csv', '.log']);
const MARKDOWN_EXTS = new Set(['.md', '.markdown']);

let cachedParser: LiteParse | null = null;

/**
 * The native binary is expensive to load; we parse one parser instance per
 * process. Tests that need to swap the parser can override the cache.
 */
function getParser(): LiteParse {
  if (!cachedParser) {
    cachedParser = new LiteParse({
      // OCR deliberately off until the OCR server is wired in.
      ocrEnabled: false,
      quiet: true,
      maxPages: env.MAX_IMAGE_DOCUMENT_PAGES,
      // ~letter page long-edge ~1536px at this DPI (matches prior pdfjs target).
      dpi: 150,
    });
  }
  return cachedParser;
}

/** Test seam — lets unit tests substitute a fake parser. */
export function setLiteParseParser(parser: LiteParse | null): void {
  cachedParser = parser;
}

export async function parseDocument(filePath: string): Promise<ParsedDocument> {
  const filename = filePath.split('/').pop() || 'document';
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

  const result = await getParser().parse(filePath);
  const markdown = buildMarkdownFromPages(result.pages);
  return { markdown, text: result.text || stripMarkdown(markdown) };
}

/** Page count via liteparse parse (no rasterization). */
export async function countDocumentPages(input: LiteParseInput): Promise<number> {
  const result = await getParser().parse(input);
  return result.pages.length;
}

/** Rasterize PDF pages to PNG via liteparse.screenshot. */
export async function screenshotDocumentPages(
  input: LiteParseInput,
  pageNumbers?: number[],
): Promise<ScreenshotResult[]> {
  return getParser().screenshot(input, pageNumbers);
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
