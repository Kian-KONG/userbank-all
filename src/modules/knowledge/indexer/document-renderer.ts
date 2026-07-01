import { readFile } from 'node:fs/promises';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import PptxRenderer from 'pptx-browser';
import { env } from '../../../config/env.js';

export const MAX_IMAGE_DOCUMENT_PAGES = env.MAX_IMAGE_DOCUMENT_PAGES;
/** Render page images with the long edge scaled to this many pixels. */
export const RENDER_TARGET_LONG_EDGE = 1536;

export function scaleToLongEdge(
  width: number,
  height: number,
  longEdge = RENDER_TARGET_LONG_EDGE,
): number {
  return longEdge / Math.max(width, height);
}

/** Pixel dimensions with max(width, height) === longEdge, preserving aspect ratio. */
export function dimensionsToLongEdge(
  width: number,
  height: number,
  longEdge = RENDER_TARGET_LONG_EDGE,
): { width: number; height: number } {
  const scale = scaleToLongEdge(width, height, longEdge);
  return {
    width: Math.ceil(width * scale),
    height: Math.ceil(height * scale),
  };
}

export type DocumentSourceFormat = 'pdf' | 'pptx';
export type PageRenderCallback = (pageNumber: number, buffer: Buffer) => Promise<void>;

export function isPdfFilename(filename: string, mimeType?: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'pdf' || mimeType === 'application/pdf';
}

export function isPptxFilename(filename: string, mimeType?: string): boolean {
  const lower = filename.toLowerCase();
  return (
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    || lower.endsWith('.pptx')
  );
}

export function isLegacyPptFilename(filename: string, mimeType?: string): boolean {
  const lower = filename.toLowerCase();
  return mimeType === 'application/vnd.ms-powerpoint' || lower.endsWith('.ppt');
}

export function detectDocumentFormat(
  filename: string,
  mimeType?: string,
): DocumentSourceFormat | null {
  if (isPdfFilename(filename, mimeType)) return 'pdf';
  if (isPptxFilename(filename, mimeType)) return 'pptx';
  return null;
}

function wrapRenderError(label: string, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err);
  return new Error(`${label}: ${detail}`);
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
    const pdf = await pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
    } as Parameters<typeof pdfjsLib.getDocument>[0]).promise;

    if (pdf.numPages > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This PDF has ${pdf.numPages} pages.`,
      );
    }

    const firstPage = Math.max(1, startPage);
    for (let i = firstPage; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = scaleToLongEdge(baseViewport.width, baseViewport.height);
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      await page.render({
        canvasContext: ctx,
        viewport,
        canvas: canvas as unknown as HTMLCanvasElement,
      }).promise;
      await onPage(i, canvas.toBuffer('image/png'));
    }
    return pdf.numPages;
  } catch (err) {
    throw wrapRenderError('Failed to render PDF', err);
  }
}

export async function renderPptxToPageImages(buffer: Buffer): Promise<Buffer[]> {
  const pages: Buffer[] = [];
  await renderPptxBufferIncremental(buffer, 1, async (_pageNumber, pageBuffer) => {
    pages.push(pageBuffer);
  });
  return pages;
}

export async function renderPptxBufferIncremental(
  buffer: Buffer,
  startPage: number,
  onPage: PageRenderCallback,
): Promise<number> {
  const renderer = new PptxRenderer();
  try {
    await renderer.load(new Uint8Array(buffer));
    if (renderer.slideCount > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This presentation has ${renderer.slideCount} slides.`,
      );
    }

    const firstSlide = Math.max(1, startPage);
    const { cx, cy } = (renderer as unknown as { slideSize: { cx: number; cy: number } }).slideSize;
    const { width: slideWidth, height: slideHeight } = dimensionsToLongEdge(cx, cy);
    for (let i = firstSlide - 1; i < renderer.slideCount; i++) {
      const canvas = createCanvas(slideWidth, slideHeight);
      await renderer.renderSlide(i, canvas as unknown as HTMLCanvasElement, slideWidth);
      await onPage(i + 1, canvas.toBuffer('image/png'));
    }
    return renderer.slideCount;
  } catch (err) {
    throw wrapRenderError('Failed to render PowerPoint', err);
  } finally {
    renderer.destroy();
  }
}

export async function renderDocumentBufferIncremental(
  buffer: Buffer,
  format: DocumentSourceFormat,
  startPage: number,
  onPage: PageRenderCallback,
): Promise<number> {
  if (format === 'pdf') {
    return renderPdfBufferIncremental(buffer, startPage, onPage);
  }
  return renderPptxBufferIncremental(buffer, startPage, onPage);
}

export async function getDocumentBufferPageCount(
  buffer: Buffer,
  format: DocumentSourceFormat,
): Promise<number> {
  if (format === 'pdf') {
    try {
      const pdf = await pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        useWorkerFetch: false,
      } as Parameters<typeof pdfjsLib.getDocument>[0]).promise;
      if (pdf.numPages > MAX_IMAGE_DOCUMENT_PAGES) {
        throw new Error(
          `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This PDF has ${pdf.numPages} pages.`,
        );
      }
      return pdf.numPages;
    } catch (err) {
      throw wrapRenderError('Failed to read PDF page count', err);
    }
  }

  const renderer = new PptxRenderer();
  try {
    await renderer.load(new Uint8Array(buffer));
    if (renderer.slideCount > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This presentation has ${renderer.slideCount} slides.`,
      );
    }
    return renderer.slideCount;
  } catch (err) {
    throw wrapRenderError('Failed to read PowerPoint slide count', err);
  } finally {
    renderer.destroy();
  }
}

export async function renderDocumentFileToPageImages(
  filePath: string,
  format: DocumentSourceFormat,
): Promise<Buffer[]> {
  const buffer = await readFile(filePath);
  if (format === 'pdf') {
    return renderPdfToPageImages(buffer);
  }
  return renderPptxToPageImages(buffer);
}
