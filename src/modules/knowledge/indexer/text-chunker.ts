import { SentenceChunker } from '@chonkiejs/core';

/** Target size per embedding chunk (~512 tokens is a common RAG default). */
export const TEXT_CHUNK_MAX_TOKENS = 512;

/** Overlap between consecutive chunks to preserve cross-boundary context. */
export const TEXT_CHUNK_OVERLAP_TOKENS = 64;

let chunker: SentenceChunker | null = null;

async function getChunker(): Promise<SentenceChunker> {
  if (!chunker) {
    chunker = await SentenceChunker.create({
      tokenizer: 'character',
      chunkSize: TEXT_CHUNK_MAX_TOKENS,
      chunkOverlap: TEXT_CHUNK_OVERLAP_TOKENS,
      minSentencesPerChunk: 1,
      minCharactersPerSentence: 12,
    });
  }
  return chunker;
}

/**
 * Split plain text into token-bounded chunks preserving sentence boundaries,
 * powered by @chonkiejs/core SentenceChunker.
 */
export async function splitTextIntoTokenChunks(
  text: string,
  _maxTokens?: number,
  _overlapTokens?: number,
): Promise<string[]> {
  const normalized = text.trim();
  if (!normalized) {
    return [];
  }

  const c = await getChunker();
  const chunks = await c.chunk(normalized);
  return chunks.map((chunk) => chunk.text).filter(Boolean);
}
