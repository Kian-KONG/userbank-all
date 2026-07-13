import { env } from '../../../config/env.js';

export const MAX_IMAGE_DOCUMENT_PAGES = env.MAX_IMAGE_DOCUMENT_PAGES;

export type DocumentSourceFormat = 'pdf';

export function isPdfFilename(filename: string, mimeType?: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'pdf' || mimeType === 'application/pdf';
}

export function detectDocumentFormat(
  filename: string,
  mimeType?: string,
): DocumentSourceFormat | null {
  if (isPdfFilename(filename, mimeType)) return 'pdf';
  return null;
}
