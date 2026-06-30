export const MAX_IMAGE_DOCUMENT_PAGES = 100;
export const MAX_DOCUMENT_UPLOAD_BYTES = 100 * 1024 * 1024;

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function isPptxFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    || lower.endsWith('.pptx')
  );
}

export function isLegacyPptFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return file.type === 'application/vnd.ms-powerpoint' || lower.endsWith('.ppt');
}

export function isSupportedImageDocument(file: File): boolean {
  return isPdfFile(file) || isPptxFile(file);
}
