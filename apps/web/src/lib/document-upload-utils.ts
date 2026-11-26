export const MAX_IMAGE_DOCUMENT_PAGES = 255;
export const MAX_DOCUMENT_UPLOAD_BYTES = 100 * 1024 * 1024;

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function isSupportedImageDocument(file: File): boolean {
  return isPdfFile(file);
}
