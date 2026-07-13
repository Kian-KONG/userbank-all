import {
  countDocumentPages,
  screenshotDocumentPages,
} from '../../indexing/liteparse.client.js';
import {
  MAX_IMAGE_DOCUMENT_PAGES,
  type DocumentSourceFormat,
} from './document-format.js';

export {
  detectDocumentFormat,
  isPdfFilename,
  MAX_IMAGE_DOCUMENT_PAGES,
  type DocumentSourceFormat,
} from './document-format.js';

export type PageRenderCallback = (pageNumber: number, buffer: Buffer) => Promise<void>;

function wrapRenderError(label: string, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err);
  return new Error(`${label}: ${detail}`);
}

function assertPdfFormat(format: DocumentSourceFormat): void {
  if (format !== 'pdf') {
    throw new Error(`Unsupported document format: ${format}. Only PDF is supported.`);
  }
}

export async function renderPdfToPageImages(buffer: Buffer): Promise<Buffer[]> {
  const pages: Buffer[] = [];
  await renderPdfBufferIncremental(buffer, 1, async (_pageNumber, pageBuffer) => {
    pages.push(pageBuffer);
  });
  return pages;
}

export async function renderPdfBufferIncremental(
  buffer: Buffer,
  startPage: number,
  onPage: PageRenderCallback,
): Promise<number> {
  try {
    const totalPages = await countDocumentPages(buffer);
    if (totalPages > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This PDF has ${totalPages} pages.`,
      );
    }

    const firstPage = Math.max(1, startPage);
    if (firstPage > totalPages) {
      return totalPages;
    }

    const pageNumbers = Array.from(
      { length: totalPages - firstPage + 1 },
      (_, i) => firstPage + i,
    );
    const shots = await screenshotDocumentPages(buffer, pageNumbers);
    shots.sort((a, b) => a.pageNum - b.pageNum);
    for (const shot of shots) {
      await onPage(shot.pageNum, shot.imageBuffer);
    }
    return totalPages;
  } catch (err) {
    throw wrapRenderError('Failed to render PDF', err);
  }
}

export async function renderDocumentBufferIncremental(
  buffer: Buffer,
  format: DocumentSourceFormat,
  startPage: number,
  onPage: PageRenderCallback,
): Promise<number> {
  assertPdfFormat(format);
  return renderPdfBufferIncremental(buffer, startPage, onPage);
}

export async function getDocumentBufferPageCount(
  buffer: Buffer,
  format: DocumentSourceFormat,
): Promise<number> {
  assertPdfFormat(format);
  try {
    const totalPages = await countDocumentPages(buffer);
    if (totalPages > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This PDF has ${totalPages} pages.`,
      );
    }
    return totalPages;
  } catch (err) {
    throw wrapRenderError('Failed to read PDF page count', err);
  }
}

export async function renderDocumentFileToPageImages(
  buffer: Buffer,
  format: DocumentSourceFormat,
): Promise<Buffer[]> {
  assertPdfFormat(format);
  return renderPdfToPageImages(buffer);
}
