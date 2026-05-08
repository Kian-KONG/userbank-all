export interface Chunk {
  content: string;
  index: number;
}

export interface SplitOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

const SEPARATORS = ['\n\n', '\n', '。', '.', ' '];

export function splitText(text: string, options: SplitOptions = {}): Chunk[] {
  const { chunkSize = 500, chunkOverlap = 50 } = options;
  const chunks: Chunk[] = [];
  let index = 0;

  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);

    if (end < text.length) {
      let bestSep = -1;
      let bestSepIdx = -1;

      for (const sep of SEPARATORS) {
        const idx = text.lastIndexOf(sep, end);
        if (idx > bestSepIdx && idx > start) {
          bestSep = sep.length;
          bestSepIdx = idx;
        }
      }

      if (bestSepIdx !== -1) {
        end = bestSepIdx + bestSep;
      }
    }

    const content = text.slice(start, end).trim();
    if (content) {
      chunks.push({ content, index });
      index++;
    }

    start = end - chunkOverlap;
    if (start >= text.length) break;
    if (start < 0) start = 0;
  }

  return chunks;
}
