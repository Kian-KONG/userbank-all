import { parseDocument, stripMarkdown } from '../../indexing/liteparse.client.js';
import { embed } from '../../indexing/embedding.client.js';
import { uploadChunkText } from './oss-storage.js';
import { splitTextIntoTokenChunks } from './text-chunker.js';
import { env } from '../../../config/env.js';
import { requestResilient } from '../../../plugins/upstream-request.js';

export interface IndexedChunk {
  pageNumber: number;
  content: string;
  embedding: number[];
  textOssKey: string;
  imageOssKey?: string;
}

async function paddleOCR(filePath: string): Promise<string> {
  if (!env.PADDLEOCR_API_URL) return '';
  try {
    const { data } = await requestResilient<{ text: string }>({
      urls: [env.PADDLEOCR_API_URL],
      method: 'POST',
      body: JSON.stringify({ filePath }),
      retriesPerUrl: 1,
      timeout: 60_000,
    });
    return data.text ?? '';
  } catch {
    console.warn('PaddleOCR unavailable, continuing without OCR');
    return '';
  }
}

/** Strip YAML front matter so its `---` delimiters are not treated as page breaks. */
function stripYamlFrontMatter(text: string): string {
  if (!text.startsWith('---')) return text;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return text;
  const after = text.indexOf('\n', end + 4);
  return after === -1 ? '' : text.slice(after + 1);
}

/**
 * Split on page boundaries. Matches liteparse's `buildMarkdownFromPages` separator
 * (`\n\n---\n\n`) so markdown horizontal rules or table rows with `---` are not
 * mistaken for page breaks.
 */
export function splitByPage(text: string): string[] {
  const body = stripYamlFrontMatter(text).trim();
  if (!body) return [];
  if (!body.includes('\n\n---\n\n')) {
    return [body];
  }
  return body.split(/\n\n---\n\n/).map(p => p.trim()).filter(p => p.length > 0);
}

function prepareEmbedTexts(pages: string[]): string[] {
  const texts: string[] = [];
  for (const page of pages) {
    const plain = stripMarkdown(page);
    const chunks = splitTextIntoTokenChunks(plain);
    texts.push(...chunks.filter(chunk => chunk.trim().length > 0));
  }
  return texts;
}

export async function indexText(
  documentId: string,
  filePath: string,
  groupId: string,
): Promise<IndexedChunk[]> {
  const parsed = await parseDocument(filePath);
  // Prefer markdown for structural paging — LiteParse joins physical pages with
  // `\n\n---\n\n` in markdown; parsed.text is often a flat string without breaks.
  let structuralText = parsed.markdown.trim() ? parsed.markdown : parsed.text;

  const ocrText = await paddleOCR(filePath);
  if (ocrText) {
    structuralText = `${structuralText}\n\n---\n\n${ocrText}`;
  }

  const texts = prepareEmbedTexts(splitByPage(structuralText));
  if (texts.length === 0) {
    throw new Error('Document has no embeddable text after parsing');
  }

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during text indexing');
  }

  return await storeChunks(documentId, groupId, texts, vectors);
}

export async function indexMarkdown(
  documentId: string,
  markdown: string,
  groupId: string,
): Promise<IndexedChunk[]> {
  const texts = prepareEmbedTexts(splitByPage(markdown));
  if (texts.length === 0) {
    throw new Error('Document has no embeddable text after parsing');
  }

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during markdown indexing');
  }

  return await storeChunks(documentId, groupId, texts, vectors);
}

async function storeChunks(
  documentId: string,
  groupId: string,
  pages: string[],
  vectors: number[][],
): Promise<IndexedChunk[]> {
  const chunks: IndexedChunk[] = [];
  for (let i = 0; i < pages.length; i++) {
    const pageNumber = i + 1;
    const key = await uploadChunkText(groupId, documentId, pageNumber, pages[i]);
    chunks.push({
      pageNumber,
      content: pages[i].slice(0, 200),
      embedding: vectors[i],
      textOssKey: key,
    });
  }
  return chunks;
}
