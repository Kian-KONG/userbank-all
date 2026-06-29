import { readFile } from 'node:fs/promises';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import PptxRenderer from 'pptx-browser';

export const MAX_IMAGE_DOCUMENT_PAGES = 100;
export const PDF_RENDER_TARGET_WIDTH = 1536;
export const PPTX_RENDER_WIDTH = 1280;

export type DocumentSourceFormat = 'pdf' | 'pptx';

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

    const pages: Buffer[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = PDF_RENDER_TARGET_WIDTH / baseViewport.width;
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      await page.render({
        canvasContext: ctx,
        viewport,
        canvas: canvas as unknown as HTMLCanvasElement,
      }).promise;
      pages.push(canvas.toBuffer('image/png'));
    }
    return pages;
  } catch (err) {
    throw wrapRenderError('Failed to render PDF', err);
  }
}

export async function renderPptxToPageImages(buffer: Buffer): Promise<Buffer[]> {
  const renderer = new PptxRenderer();
  try {
    await renderer.load(new Uint8Array(buffer));
    if (renderer.slideCount > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This presentation has ${renderer.slideCount} slides.`,
      );
    }

    const pages: Buffer[] = [];
    for (let i = 0; i < renderer.slideCount; i++) {
      const canvas = createCanvas(PPTX_RENDER_WIDTH, Math.round(PPTX_RENDER_WIDTH * 9 / 16));
      await renderer.renderSlide(i, canvas as unknown as HTMLCanvasElement, PPTX_RENDER_WIDTH);
      pages.push(canvas.toBuffer('image/png'));
    }
    return pages;
  } catch (err) {
    throw wrapRenderError('Failed to render PowerPoint', err);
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
