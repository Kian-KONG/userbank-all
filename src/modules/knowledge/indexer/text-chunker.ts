import { estimateTokens } from '../../../utils/index.js';

/** Target size per embedding chunk (~512 tokens is a common RAG default). */
export const TEXT_CHUNK_MAX_TOKENS = 512;

/** Overlap between consecutive chunks to preserve cross-boundary context. */
export const TEXT_CHUNK_OVERLAP_TOKENS = 64;

const MAX_CHARS_PER_TOKEN = 3.5;

function maxCharsForTokens(tokens: number): number {
  return Math.ceil(tokens * MAX_CHARS_PER_TOKEN);
}

function splitLongSegment(text: string, maxTokens: number): string[] {
  const maxChars = maxCharsForTokens(maxTokens);
  if (text.length <= maxChars) {
    return text.trim() ? [text.trim()] : [];
  }

  const parts: string[] = [];
  let start = 0;
  while (start < text.length) {
    parts.push(text.slice(start, start + maxChars).trim());
    start += maxChars;
  }
  return parts.filter(Boolean);
}

function splitIntoSegments(text: string): string[] {
  const paragraphs = text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const segments: string[] = [];

  for (const paragraph of paragraphs) {
    if (estimateTokens(paragraph) <= TEXT_CHUNK_MAX_TOKENS) {
      segments.push(paragraph);
      continue;
    }

    const sentences = paragraph
      .split(/(?<=[.!?。！？])\s+|\n+/u)
      .map(s => s.trim())
      .filter(Boolean);

    if (sentences.length <= 1) {
      segments.push(...splitLongSegment(paragraph, TEXT_CHUNK_MAX_TOKENS));
      continue;
    }

    for (const sentence of sentences) {
      if (estimateTokens(sentence) <= TEXT_CHUNK_MAX_TOKENS) {
        segments.push(sentence);
      } else {
        segments.push(...splitLongSegment(sentence, TEXT_CHUNK_MAX_TOKENS));
      }
    }
  }

  return segments;
}

function overlapPrefix(previousChunk: string, overlapTokens: number): string {
  const maxChars = maxCharsForTokens(overlapTokens);
  if (previousChunk.length <= maxChars) {
    return previousChunk;
  }
  return previousChunk.slice(-maxChars).trim();
}

/**
 * Split plain text into token-bounded chunks with paragraph/sentence boundaries
 * preferred over hard character cuts.
 */
export function splitTextIntoTokenChunks(
  text: string,
  maxTokens = TEXT_CHUNK_MAX_TOKENS,
  overlapTokens = TEXT_CHUNK_OVERLAP_TOKENS,
): string[] {
  const normalized = text.trim();
  if (!normalized) {
    return [];
  }
  if (estimateTokens(normalized) <= maxTokens) {
    return [normalized];
  }

  const segments = splitIntoSegments(normalized);
  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) {
      chunks.push(trimmed);
    }
    current = '';
  };

  for (const segment of segments) {
    const candidate = current ? `${current}\n\n${segment}` : segment;
    if (estimateTokens(candidate) <= maxTokens) {
      current = candidate;
      continue;
    }

    if (current) {
      flush();
      const prefix = chunks.length > 0 ? overlapPrefix(chunks[chunks.length - 1], overlapTokens) : '';
      const withPrefix = prefix ? `${prefix}\n\n${segment}` : segment;
      if (estimateTokens(withPrefix) <= maxTokens) {
        current = withPrefix;
        continue;
      }
      current = segment;
      if (estimateTokens(current) > maxTokens) {
        flush();
        for (const part of splitLongSegment(segment, maxTokens)) {
          chunks.push(part);
        }
        current = '';
      }
      continue;
    }

    current = segment;
    if (estimateTokens(current) > maxTokens) {
      flush();
      for (const part of splitLongSegment(segment, maxTokens)) {
        chunks.push(part);
      }
      current = '';
    }
  }

  flush();
  return chunks;
}
