export const CHUNK_CONTENT_PREVIEW_LENGTH = 200;

export function chunkContentPreview(content: string): string {
  return content.slice(0, CHUNK_CONTENT_PREVIEW_LENGTH);
}
