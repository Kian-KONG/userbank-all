import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import PptxRenderer from 'pptx-browser';

// Vite bundles the worker as a blob URL so pdf.js never needs to fetch /assets/*.mjs at runtime.
// Legacy build polyfills Map/WeakMap helpers (e.g. getOrInsertComputed) missing in current browsers.
pdfjsLib.GlobalWorkerOptions.workerPort = new PdfWorker();

export const MAX_IMAGE_DOCUMENT_PAGES = 100;

/** Target canvas width for PDF pages — matches PPTX slide width for consistent vision indexing. */
export const PDF_RENDER_TARGET_WIDTH = 1536;

export interface RenderedPage {
  pageNumber: number;
  blob: Blob;
  dataUrl: string;
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function isPptxFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    || file.type === 'application/vnd.ms-powerpoint'
    || lower.endsWith('.pptx')
    || lower.endsWith('.ppt')
  );
}

export function isLegacyPptFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return file.type === 'application/vnd.ms-powerpoint' || lower.endsWith('.ppt');
}

function wrapRenderError(label: string, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err);
  return new Error(`${label}: ${detail}`);
}

async function canvasToRenderedPage(canvas: HTMLCanvasElement, pageNumber: number): Promise<RenderedPage> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to create page image'));
    }, 'image/png');
  });
  return { pageNumber, blob, dataUrl: canvas.toDataURL('image/png') };
}

export async function renderPdfPages(file: File): Promise<RenderedPage[]> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    if (pdf.numPages > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This PDF has ${pdf.numPages} pages.`,
      );
    }

    const pages: RenderedPage[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = PDF_RENDER_TARGET_WIDTH / baseViewport.width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      pages.push(await canvasToRenderedPage(canvas, i));
    }
    return pages;
  } catch (err) {
    throw wrapRenderError('Failed to render PDF', err);
  }
}

export async function renderPptxPages(file: File): Promise<RenderedPage[]> {
  const renderer = new PptxRenderer();
  try {
    await renderer.load(await file.arrayBuffer());
    if (renderer.slideCount > MAX_IMAGE_DOCUMENT_PAGES) {
      throw new Error(
        `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed. This presentation has ${renderer.slideCount} slides.`,
      );
    }

    const pages: RenderedPage[] = [];
    for (let i = 0; i < renderer.slideCount; i++) {
      const canvas = document.createElement('canvas');
      await renderer.renderSlide(i, canvas, 1280);
      pages.push(await canvasToRenderedPage(canvas, i + 1));
    }
    return pages;
  } catch (err) {
    throw wrapRenderError('Failed to render PowerPoint', err);
  } finally {
    renderer.destroy();
  }
}

export async function renderImageDocumentPages(file: File): Promise<RenderedPage[]> {
  if (isPdfFile(file)) {
    return renderPdfPages(file);
  }
  if (isPptxFile(file)) {
    return renderPptxPages(file);
  }
  throw new Error('Unsupported document type. Use PDF or .pptx.');
}
