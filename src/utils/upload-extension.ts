/**
 * Upload filename extension sanitizing shared by persona-document and product
 * media uploads. The raw `filename.split('.').pop()` segment can contain path
 * separators or `..` (e.g. `a.png/../../evil`), which would escape the temp /
 * media directory when joined into a storage path. Strip everything that is
 * not alphanumeric, then enforce a per-route allowlist.
 */

export class UploadExtensionError extends Error {
  statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'UploadExtensionError';
  }
}

/** Extensions accepted by the persona-document parser (document-parser.ts). */
export const PERSONA_DOCUMENT_EXTENSIONS = [
  'pdf', 'docx', 'pptx', 'txt', 'md', 'markdown',
  'json', 'xml', 'csv', 'log', 'html', 'htm',
] as const;

/** Raster image types accepted for persona avatar uploads (SVG can carry scripts). */
export const PERSONA_AVATAR_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'] as const;

/** Media types served by GET /media/:filename plus common video uploads. */
export const PRODUCT_MEDIA_EXTENSIONS = [
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'mp4', 'webm', 'mov',
] as const;

/** Lowercased alphanumeric-only extension, or '' when nothing safe remains. */
export function sanitizeUploadExtension(filename: string): string {
  const raw = filename.split('.').pop() ?? '';
  return raw.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

export function resolveUploadExtension(
  filename: string,
  allowedExtensions: readonly string[],
): string {
  const ext = sanitizeUploadExtension(filename);
  if (!ext || !allowedExtensions.includes(ext)) {
    throw new UploadExtensionError(
      `Invalid file type. Allowed: ${allowedExtensions.join(', ')}`,
    );
  }
  return ext;
}