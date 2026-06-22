import { parseDocument, stripMarkdown } from '../../indexing/liteparse.client.js';
import { embed } from '../../indexing/embedding.client.js';
import { uploadChunkText } from './oss-storage.js';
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

function splitByPage(text: string): string[] {
  const pages = text.split(/\n*---\n*/);
  return pages.filter(p => p.trim().length > 0);
}

export async function indexText(
  documentId: string,
  filePath: string,
  groupId: string,
): Promise<IndexedChunk[]> {
  const parsed = await parseDocument(filePath);
  let text = parsed.text;

  const ocrText = await paddleOCR(filePath);
  if (ocrText) {
    text = text + '\n\n' + ocrText;
  }

  const pages = splitByPage(text);
  const texts = pages.map(p => stripMarkdown(p));

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during text indexing');
  }

  return await storeChunks(documentId, groupId, pages, vectors);
}

export async function indexMarkdown(
  documentId: string,
  markdown: string,
  groupId: string,
): Promise<IndexedChunk[]> {
  const pages = splitByPage(markdown);
  const texts = pages.map(p => stripMarkdown(p));

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during markdown indexing');
  }

  return await storeChunks(documentId, groupId, pages, vectors);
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
