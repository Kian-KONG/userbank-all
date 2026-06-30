export const VISION_DESC_FORMAT_VERSION = 2;

const VISION_DESC_FORMAT_MARKER = `<!-- vision-format:v${VISION_DESC_FORMAT_VERSION} -->`;
const VISION_DESC_FORMAT_MARKER_RE = /^<!-- vision-format:v(\d+) -->$/;

export function formatVisionDescription(description: string): string {
  return `${VISION_DESC_FORMAT_MARKER}\n${description}`;
}

export function stripVisionDescMarker(content: string): string {
  const lines = content.split('\n');
  const firstLine = lines[0]?.trim() ?? '';
  if (VISION_DESC_FORMAT_MARKER_RE.test(firstLine)) {
    return lines.slice(1).join('\n');
  }
  return content;
}

export function isValidCheckpointedDescription(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) {
    return false;
  }

  const lines = trimmed.split('\n');
  const firstLine = lines[0]?.trim() ?? '';
  const markerMatch = VISION_DESC_FORMAT_MARKER_RE.exec(firstLine);
  if (!markerMatch) {
    return false;
  }

  const version = Number(markerMatch[1]);
  if (version !== VISION_DESC_FORMAT_VERSION) {
    return false;
  }

  const body = lines.slice(1).join('\n').trim();
  return body.length >= 20;
}
