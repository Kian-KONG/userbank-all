import { TokenChunker } from '@chonkiejs/core';

/** Target size per embedding chunk (~512 tokens is a common RAG default). */
export const TEXT_CHUNK_MAX_TOKENS = 512;

/** Overlap between consecutive chunks to preserve cross-boundary context. */
export const TEXT_CHUNK_OVERLAP_TOKENS = 64;

let chunker: TokenChunker | null = null;

async function getChunker(): Promise<TokenChunker> {
  if (!chunker) {
    chunker = await TokenChunker.create({
      tokenizer: 'character',
      chunkSize: TEXT_CHUNK_MAX_TOKENS,
      chunkOverlap: TEXT_CHUNK_OVERLAP_TOKENS,
    });
  }
  return chunker;
}

/**
 * Split plain text into token-bounded chunks,
 * powered by @chonkiejs/core TokenChunker.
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
