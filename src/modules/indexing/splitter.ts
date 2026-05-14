export interface Chunk {
  content: string;
  index: number;
}

export interface SplitOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

const SPLITTER_SEP = /([\n\n]|\n|[。. ])/;

export function splitText(text: string, options: SplitOptions = {}): Chunk[] {
  const { chunkSize = 500, chunkOverlap = 50 } = options;

  // Split on separators, keeping them as separate tokens
  const tokens = text.split(SPLITTER_SEP).filter(t => t.length > 0);

  const chunks: Chunk[] = [];
  let currentChunk = '';
  let index = 0;

  for (const token of tokens) {
    if (currentChunk.length + token.length > chunkSize && currentChunk.length > 0) {
      chunks.push({ content: currentChunk.trim(), index });
      index++;
      // Keep overlap: carry the last portion of the previous chunk
      const overlapStart = Math.max(0, currentChunk.length - chunkOverlap);
      currentChunk = currentChunk.slice(overlapStart);
    }
    currentChunk += token;
  }

  if (currentChunk.trim().length > 0) {
    chunks.push({ content: currentChunk.trim(), index });
  }

  return chunks;
}
