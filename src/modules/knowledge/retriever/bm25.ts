import { Document } from 'flexsearch';

let _index: Document | null = null;
const _contents = new Map<string, string>();

function getOrCreateIndex(): Document {
  if (!_index) {
    _index = new Document({
      tokenize: 'forward',
      document: {
        id: 'id',
        index: ['content'],
      },
    });
  }
  return _index;
}

export function bm25IndexCount(): number {
  return _contents.size;
}

export function bm25Search(query: string, topK = 20): Array<{ id: string; score: number }> {
  const index = getOrCreateIndex();
  if (!query.trim() || _contents.size === 0) return [];

  const results = index.search(query, { limit: topK, enrich: true });
  if (!results || results.length === 0) return [];

  const scored: Array<{ id: string; score: number }> = [];
  const seen = new Set<string>();
  for (const field of results) {
    for (const r of field.result ?? []) {
      const id = r.id as string;
      if (!seen.has(id)) {
        seen.add(id);
        scored.push({ id, score: 1 });
      }
    }
  }
  return scored.slice(0, topK);
}

export function bm25AddDocuments(chunks: Array<{ id: string; content: string }>): void {
  const index = getOrCreateIndex();
  for (const chunk of chunks) {
    _contents.set(chunk.id, chunk.content);
    index.add(chunk.id, { content: chunk.content });
  }
}

export function bm25RemoveDocument(documentId: string): void {
  const index = getOrCreateIndex();
  const prefix = `${documentId}:`;
  const toRemove: string[] = [];
  for (const id of _contents.keys()) {
    if (id.startsWith(prefix)) {
      toRemove.push(id);
    }
  }
  for (const id of toRemove) {
    index.remove(id);
    _contents.delete(id);
  }
}

export function bm25UpdateChunk(id: string, content: string): void {
  const index = getOrCreateIndex();
  index.remove(id);
  _contents.delete(id);
  _contents.set(id, content);
  index.add(id, { content });
}

export function bm25Clear(): void {
  _index = null;
  _contents.clear();
}
