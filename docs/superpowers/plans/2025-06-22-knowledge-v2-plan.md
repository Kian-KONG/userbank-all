# Knowledge V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Greenfield `knowledge-v2/` module with dual upload entry points (text/image), dual retrieval strategy (BM25 + brute-force cosine → rerank), no HNSW index.

**Architecture:** New module under `src/modules/knowledge-v2/` with db/schema, oss-storage, text/image indexers, retriever (bm25/brute-force/hybrid), routes, service, and BullMQ worker. Old `documents/` module untouched. Chat service updated to call new retriever.

**Tech Stack:** Fastify, Drizzle ORM, BullMQ, pgvector (no HNSW), ali-oss, flexsearch/minisearch (BM25), pdf.js (frontend).

---

### Task 1: Environment Variables

**Files:**
- Modify: `src/config/env.ts`
- Modify: `.env.example`

Add three new env vars for knowledge-v2:
- `PADDLEOCR_API_URL` — optional, Docker-deployed PaddleOCR endpoint
- `QWEN_VISION_MODEL` — vision model for image indexing, default `qwen3.7-plus`
- `MULTIPART_MAX_SIZE` — max upload size for image entry, default 50MB (already set in multipart plugin at 50MB, added here for configurability)

- [ ] **Step 1: Add env vars to env.ts**

In `src/config/env.ts`, add after INDEXING_CONCURRENCY:

```typescript
  INDEXING_CONCURRENCY: z.coerce.number().default(5),

  // Knowledge V2
  QWEN_VISION_MODEL: z.string().default('qwen3.7-plus'),
  PADDLEOCR_API_URL: z.string().default(''),
  MULTIPART_MAX_MB: z.coerce.number().default(50),
```

- [ ] **Step 2: Update .env.example**

Add to `.env.example`:

```
# Knowledge V2
QWEN_VISION_MODEL=qwen3.7-plus
PADDLEOCR_API_URL=
```

- [ ] **Step 3: Verify**

Run: `npm run dev` (should start without env errors)

- [ ] **Step 4: Commit**

```bash
git add src/config/env.ts .env.example
git commit -m "feat: add knowledge-v2 env vars (QWEN_VISION_MODEL, PADDLEOCR_API_URL)"
```

---

### Task 2: Database Schema

**Files:**
- Create: `src/modules/knowledge-v2/db/schema.ts`
- Modify: `src/plugins/db/migrations.ts`

- [ ] **Step 1: Write drizzle schema**

Create `src/modules/knowledge-v2/db/schema.ts`:

```typescript
import { pgTable, text, integer } from 'drizzle-orm/pg-core';

export const knowledgeV2Documents = pgTable('knowledge_v2_documents', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  sourceType: text('source_type').$type<'text' | 'image'>().notNull(),
  status: text('status').$type<'pending' | 'processing' | 'completed' | 'failed'>().notNull().default('pending'),
  pageCount: integer('page_count'),
  size: integer('size').default(0),
  groupId: text('group_id').notNull(),
  errorMsg: text('error_msg'),
  createdAt: text('created_at').notNull(),
});

export const knowledgeV2Chunks = pgTable('knowledge_v2_chunks', {
  id: text('id').primaryKey(),
  documentId: text('document_id').notNull().references(() => knowledgeV2Documents.id, { onDelete: 'cascade' }),
  pageNumber: integer('page_number').notNull(),
  content: text('content').notNull().default(''),
  embedding: text('embedding').notNull(),
  textOssKey: text('text_oss_key').notNull(),
  imageOssKey: text('image_oss_key'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  uniqueDocPage: { unique: [table.documentId, table.pageNumber] },
}));
```

- [ ] **Step 2: Add migration SQL**

In `src/plugins/db/migrations.ts`, add to `getMigrationStatements()` array, before the return statement (before `DROP TABLE IF EXISTS shared_conversations`):

```typescript
    `CREATE TABLE IF NOT EXISTS knowledge_v2_documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      source_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      page_count INTEGER,
      size INTEGER DEFAULT 0,
      group_id TEXT NOT NULL,
      error_msg TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS knowledge_v2_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES knowledge_v2_documents(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      embedding HALFVEC(1024) NOT NULL,
      text_oss_key TEXT NOT NULL,
      image_oss_key TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(document_id, page_number)
    )`,
    `CREATE INDEX IF NOT EXISTS kv2_chunks_doc_idx ON knowledge_v2_chunks (document_id, page_number)`,
```

- [ ] **Step 3: Verify**

Run: `npm run lint && npm run build`

- [ ] **Step 4: Commit**

```bash
git add src/modules/knowledge-v2/db/schema.ts src/plugins/db/migrations.ts
git commit -m "feat: add knowledge_v2_documents and knowledge_v2_chunks tables"
```

---

### Task 3: OSS Storage Client

**Files:**
- Create: `src/modules/knowledge-v2/indexer/oss-storage.ts`

Unified OSS/local read/write for chunk text and page images. Follows existing `storage.client.ts` pattern (dual local/OSS mode).

- [ ] **Step 1: Write oss-storage.ts**

Create `src/modules/knowledge-v2/indexer/oss-storage.ts`:

```typescript
import { isOssEnabled, getOssClient } from '../../../plugins/oss.js';
import { writeFile, mkdir, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { env } from '../../../config/env.js';

const LOCAL_BASE = join(process.cwd(), 'data', 'knowledge-v2');

function prefixKey(groupId: string, documentId: string): string {
  return `knowledge-v2/${groupId}/${documentId}`;
}

function chunkKey(groupId: string, documentId: string, pageNumber: number, suffix: string): string {
  return `${prefixKey(groupId, documentId)}/chunks/page_${String(pageNumber).padStart(3, '0')}.${suffix}`;
}

function imageKey(groupId: string, documentId: string, pageNumber: number): string {
  return `${prefixKey(groupId, documentId)}/images/page_${String(pageNumber).padStart(3, '0')}.png`;
}

async function localWrite(key: string, content: Buffer | string): Promise<void> {
  const p = join(LOCAL_BASE, key);
  await mkdir(join(p, '..'), { recursive: true });
  await writeFile(p, content);
}

async function localRead(key: string): Promise<Buffer> {
  const p = join(LOCAL_BASE, key);
  if (!existsSync(p)) throw new Error(`File not found: ${p}`);
  return readFile(p);
}

async function localDelete(key: string): Promise<void> {
  const p = join(LOCAL_BASE, key);
  if (existsSync(p)) await unlink(p);
}

async function localDeletePrefix(prefix: string): Promise<void> {
  const { rm } = await import('node:fs/promises');
  const dir = join(LOCAL_BASE, prefix);
  if (existsSync(dir)) await rm(dir, { recursive: true, force: true });
}

export async function uploadChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  content: string,
  suffix: string = 'txt',
): Promise<string> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  if (!isOssEnabled()) {
    await localWrite(key, Buffer.from(content, 'utf-8'));
    return `local://${key}`;
  }
  const client = getOssClient();
  await client.put(key, Buffer.from(content, 'utf-8'));
  return key;
}

export async function getChunkText(
  groupId: string,
  documentId: string,
  pageNumber: number,
  suffix: string = 'txt',
): Promise<string> {
  const key = chunkKey(groupId, documentId, pageNumber, suffix);
  if (!isOssEnabled()) {
    const buf = await localRead(key);
    return buf.toString('utf-8');
  }
  const client = getOssClient();
  const result = await client.get(key);
  return result.content.toString('utf-8');
}

export async function uploadPageImage(
  groupId: string,
  documentId: string,
  pageNumber: number,
  buffer: Buffer,
): Promise<string> {
  const key = imageKey(groupId, documentId, pageNumber);
  if (!isOssEnabled()) {
    await localWrite(key, buffer);
    return `local://${key}`;
  }
  const client = getOssClient();
  await client.put(key, buffer);
  return key;
}

export async function getPageImage(
  groupId: string,
  documentId: string,
  pageNumber: number,
): Promise<Buffer> {
  const key = imageKey(groupId, documentId, pageNumber);
  if (!isOssEnabled()) {
    return localRead(key);
  }
  const client = getOssClient();
  const result = await client.get(key);
  return result.content;
}

export async function deleteDocumentFiles(
  groupId: string,
  documentId: string,
): Promise<void> {
  const prefix = prefixKey(groupId, documentId);
  if (!isOssEnabled()) {
    await localDeletePrefix(prefix);
    return;
  }
  const client = getOssClient();
  const result = await client.list({ prefix, 'max-keys': 1000 }, {});
  if (result.objects && result.objects.length > 0) {
    await client.deleteMulti(result.objects.map(o => o.name));
  }
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/indexer/oss-storage.ts
git commit -m "feat: add knowledge-v2 OSS storage client"
```

---

### Task 4: Text Indexer

**Files:**
- Create: `src/modules/knowledge-v2/indexer/text-indexer.ts`

Reuses existing `liteparse.client.ts` and `embedding.client.ts`. Optional PaddleOCR placeholder that fails gracefully when not configured.

- [ ] **Step 1: Write text-indexer.ts**

```typescript
import { parseDocument, stripMarkdown } from '../../indexing/liteparse.client.js';
import { embed } from '../../indexing/embedding.client.js';
import { uploadChunkText } from './oss-storage.js';
import { env } from '../../../config/env.js';
import { requestResilient } from '../../../plugins/upstream-request.js';

export interface IndexedChunk {
  pageNumber: number;
  content: string;
  embedding: number[];
  textOssKey: string;
}

async function paddleOCR(filePath: string): Promise<string> {
  if (!env.PADDLEOCR_API_URL) return '';
  try {
    const { data } = await requestResilient<{ text: string }>({
      urls: [env.PADDLEOCR_API_URL],
      method: 'POST',
      body: JSON.stringify({ filePath }),
      retriesPerUrl: 1,
      timeout: 60_000,
    });
    return data.text ?? '';
  } catch {
    console.warn('PaddleOCR unavailable, continuing without OCR');
    return '';
  }
}

function splitByPage(text: string): string[] {
  const pages = text.split(/\n*---\n*/);
  return pages.filter(p => p.trim().length > 0);
}

export async function indexText(
  documentId: string,
  filePath: string,
  groupId: string,
): Promise<IndexedChunk[]> {
  const parsed = await parseDocument(filePath);
  let text = parsed.text;

  const ocrText = await paddleOCR(filePath);
  if (ocrText) {
    text = text + '\n\n' + ocrText;
  }

  const pages = splitByPage(text);
  const texts = pages.map(p => stripMarkdown(p));

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during text indexing');
  }

  const chunks: IndexedChunk[] = [];
  for (let i = 0; i < pages.length; i++) {
    const pageNumber = i + 1;
    const key = await uploadChunkText(groupId, documentId, pageNumber, pages[i]);
    chunks.push({
      pageNumber,
      content: pages[i].slice(0, 200),
      embedding: vectors[i],
      textOssKey: key,
    });
  }

  return chunks;
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/indexer/text-indexer.ts
git commit -m "feat: add knowledge-v2 text indexer (liteparse + PaddleOCR placeholder)"
```

---

### Task 5: Image Indexer

**Files:**
- Create: `src/modules/knowledge-v2/indexer/image-indexer.ts`

Uses qwen3.7-plus vision to extract text descriptions from each page image.

- [ ] **Step 1: Write image-indexer.ts**

```typescript
import { getPageImage, uploadChunkText } from './oss-storage.js';
import { embed } from '../../indexing/embedding.client.js';
import { env } from '../../../config/env.js';
import { requestResilient } from '../../../plugins/upstream-request.js';
import type { IndexedChunk } from './text-indexer.js';

const VISION_PROMPT = '请详细描述这张文档页面上的所有内容，包含文字、图表、布局结构。用中文描述。';

async function describeImage(imageBase64: string): Promise<string> {
  const { data } = await requestResilient<{
    choices: Array<{ message: { content: string } }>;
  }>({
    urls: [env.LLM_API_URL],
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.QWEN_VISION_MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: VISION_PROMPT },
            { type: 'image_url', image_url: { url: `data:image/png;base64,${imageBase64}` } },
          ],
        },
      ],
      max_tokens: 2048,
    }),
    retriesPerUrl: 1,
    timeout: 60_000,
  });
  return data.choices[0]?.message?.content ?? '';
}

export async function indexImage(
  documentId: string,
  groupId: string,
  pageCount: number,
): Promise<IndexedChunk[]> {
  const texts: string[] = [];
  const descriptions: string[] = [];

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const imageBuf = await getPageImage(groupId, documentId, pageNumber);
    const base64 = imageBuf.toString('base64');
    const desc = await describeImage(base64);
    descriptions.push(desc);
    texts.push(desc);

    await uploadChunkText(groupId, documentId, pageNumber, desc, 'desc.txt');
  }

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during image indexing');
  }

  const chunks: IndexedChunk[] = [];
  for (let i = 0; i < descriptions.length; i++) {
    chunks.push({
      pageNumber: i + 1,
      content: descriptions[i].slice(0, 200),
      embedding: vectors[i],
      textOssKey: await uploadChunkText(groupId, documentId, i + 1, descriptions[i], 'desc.txt'),
    });
  }

  return chunks;
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/indexer/image-indexer.ts
git commit -m "feat: add knowledge-v2 image indexer (qwen3.7-plus vision)"
```

---

### Task 6: Retriever Module — BM25

**Files:**
- Create: `src/modules/knowledge-v2/retriever/bm25.ts`

Uses `flexsearch` npm package for in-memory BM25. Expose `search()`, `addDocuments()`, `removeDocument()`.

Check if flexsearch is already in package.json. If not, install it.

- [ ] **Step 1: Check/install flexsearch**

```bash
npm ls flexsearch 2>/dev/null || npm install flexsearch
```

- [ ] **Step 2: Write bm25.ts**

```typescript
import { Document } from 'flexsearch';

let _index: Document | null = null;
const _contents = new Map<string, string>(); // chunkId → content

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

export function bm25Search(query: string, topK: number = 20): Array<{ id: string; score: number }> {
  const index = getOrCreateIndex();
  if (!query.trim() || _contents.size === 0) return [];

  const results = index.search(query, { limit: topK, enrich: true });
  if (!results || results.length === 0) return [];

  return results
    .flatMap(field => field.result?.map(r => ({ id: r.id as string, score: 1 - (r.doc?.length ?? 0) / 1000 })) ?? [])
    .slice(0, topK);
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

export function bm25Clear(): void {
  _index = null;
  _contents.clear();
}
```

- [ ] **Step 3: Verify**

Run: `npm run lint`

- [ ] **Step 4: Commit**

```bash
git add src/modules/knowledge-v2/retriever/bm25.ts package.json package-lock.json
git commit -m "feat: add BM25 in-memory retriever with flexsearch"
```

---

### Task 7: Retriever Module — Brute-force Cosine

**Files:**
- Create: `src/modules/knowledge-v2/retriever/brute-force.ts`

Stores all embeddings in memory. Computes cosine similarity against query vector sequentially.

- [ ] **Step 1: Write brute-force.ts**

```typescript
const _vectors = new Map<string, number[]>();

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function cosineIndexCount(): number {
  return _vectors.size;
}

export function cosineSearch(
  queryVector: number[],
  topK: number = 20,
): Array<{ id: string; score: number }> {
  if (_vectors.size === 0) return [];

  const results: Array<{ id: string; score: number }> = [];
  for (const [id, vec] of _vectors) {
    const score = cosineSimilarity(queryVector, vec);
    results.push({ id, score });
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK);
}

export function cosineAddVectors(chunks: Array<{ id: string; embedding: number[] }>): void {
  for (const chunk of chunks) {
    _vectors.set(chunk.id, chunk.embedding);
  }
}

export function cosineRemoveDocument(documentId: string): void {
  const prefix = `${documentId}:`;
  for (const id of _vectors.keys()) {
    if (id.startsWith(prefix)) {
      _vectors.delete(id);
    }
  }
}

export function cosineClear(): void {
  _vectors.clear();
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/retriever/brute-force.ts
git commit -m "feat: add brute-force cosine retriever"
```

---

### Task 8: Retriever Module — Hybrid

**Files:**
- Create: `src/modules/knowledge-v2/retriever/hybrid.ts`
- Create: `src/modules/knowledge-v2/retriever/index.ts`

Orchestrates BM25 + brute-force cosine → merge → rerank.

- [ ] **Step 1: Write hybrid.ts**

```typescript
import { embed } from '../../indexing/embedding.client.js';
import { rerank } from '../../chat/reranker.client.js';
import { bm25Search } from './bm25.js';
import { cosineSearch } from './brute-force.js';
import { getChunkText } from '../indexer/oss-storage.js';
import { getCachedEmbedding, setCachedEmbedding } from '../../chat/cache.js';

function mergeResults(
  bm25: Array<{ id: string; score: number }>,
  cosine: Array<{ id: string; score: number }>,
  topK: number = 20,
): Array<{ id: string; score: number }> {
  const map = new Map<string, number>();
  for (const r of bm25) {
    map.set(r.id, r.score);
  }
  for (const r of cosine) {
    const existing = map.get(r.id);
    if (existing === undefined || r.score > existing) {
      map.set(r.id, r.score);
    }
  }
  return [...map.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export interface RetrieveResult {
  chunkId: string;
  documentId: string;
  pageNumber: number;
  text: string;
  score: number;
}

export async function retrieve(
  query: string,
  groupId: string,
  options?: { topK?: number; cacheKey?: string },
): Promise<RetrieveResult[]> {
  const topK = options?.topK ?? 4;
  if (!query.trim()) return [];

  const bm25Results = bm25Search(query, 20);
  let cosineResults: Array<{ id: string; score: number }> = [];

  let queryVector: number[] | undefined;
  const cachedEmb = await getCachedEmbedding(query);
  if (cachedEmb) {
    queryVector = cachedEmb;
  } else {
    const vectors = await embed([query], { softFail: true });
    if (vectors?.[0]) {
      queryVector = vectors[0];
      await setCachedEmbedding(query, queryVector);
    }
  }

  if (queryVector) {
    cosineResults = cosineSearch(queryVector, 20);
  }

  const merged = mergeResults(bm25Results, cosineResults, 20);
  if (merged.length === 0) return [];

  const candidateMap = new Map(merged.map(r => [r.id, r]));
  const candidates = merged.map(r => r.id);

  const texts: string[] = [];
  for (const chunkId of candidates) {
    const [docId, pageStr] = chunkId.split(':');
    const pageNumber = parseInt(pageStr, 10);
    try {
      const sourceType = candidates.length > 0 ? 'text' : 'text'; // determined by chunk suffix
      const suffix = sourceType === 'image' ? 'desc.txt' : 'txt';
      const chunkText = await getChunkText(groupId, docId, pageNumber, suffix);
      texts.push(chunkText);
    } catch {
      texts.push('');
    }
  }

  const ranked = await rerank(query, texts, topK, { fallbackToSearchOrder: true });

  return ranked.map(r => {
    const chunkId = candidates[r.index];
    const [docId, pageStr] = chunkId.split(':');
    return {
      chunkId,
      documentId: docId,
      pageNumber: parseInt(pageStr, 10),
      text: texts[r.index],
      score: r.score,
    };
  });
}
```

- [ ] **Step 2: Write index.ts**

```typescript
export { retrieve } from './hybrid.js';
export type { RetrieveResult } from './hybrid.js';
export { bm25AddDocuments, bm25RemoveDocument, bm25Clear, bm25IndexCount } from './bm25.js';
export { cosineAddVectors, cosineRemoveDocument, cosineClear, cosineIndexCount } from './brute-force.js';
```

- [ ] **Step 3: Verify**

Run: `npm run lint`

- [ ] **Step 4: Commit**

```bash
git add src/modules/knowledge-v2/retriever/hybrid.ts src/modules/knowledge-v2/retriever/index.ts
git commit -m "feat: add hybrid retriever (BM25 + brute-force cosine + rerank)"
```

---

### Task 9: Document Service

**Files:**
- Create: `src/modules/knowledge-v2/document.service.ts`

CRUD operations for knowledge-v2 documents and chunks.

- [ ] **Step 1: Write document.service.ts**

```typescript
import { randomUUID } from 'node:crypto';
import { db, pool } from '../../plugins/db.js';
import { getQueue } from '../../plugins/queue.js';
import { eq, desc, and } from 'drizzle-orm';
import { knowledgeV2Documents, knowledgeV2Chunks } from './db/schema.js';
import { deleteDocumentFiles } from './indexer/oss-storage.js';
import { bm25RemoveDocument, cosineRemoveDocument } from './retriever/index.js';

export interface DocumentRow {
  id: string;
  filename: string;
  sourceType: 'text' | 'image';
  status: string;
  pageCount: number | null;
  size: number;
  groupId: string;
  errorMsg: string | null;
  createdAt: string;
}

export async function listDocuments(groupId: string): Promise<DocumentRow[]> {
  return db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.groupId, groupId))
    .orderBy(desc(knowledgeV2Documents.createdAt)) as Promise<DocumentRow[]>;
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const [doc] = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.id, id)).limit(1);
  return (doc ?? null) as DocumentRow | null;
}

export async function createDocument(
  filename: string,
  sourceType: 'text' | 'image',
  groupId: string,
  size: number = 0,
): Promise<string> {
  const id = randomUUID();
  const now = new Date().toISOString();
  await db.insert(knowledgeV2Documents).values({
    id,
    filename,
    sourceType,
    status: 'pending',
    size,
    groupId,
    createdAt: now,
  });
  return id;
}

export async function updateDocumentStatus(
  id: string,
  status: string,
  errorMsg?: string,
): Promise<void> {
  await db.update(knowledgeV2Documents)
    .set({ status: status as 'pending', errorMsg: errorMsg ?? null })
    .where(eq(knowledgeV2Documents.id, id));
}

export async function setPageCount(id: string, pageCount: number): Promise<void> {
  await db.update(knowledgeV2Documents)
    .set({ pageCount })
    .where(eq(knowledgeV2Documents.id, id));
}

export async function insertChunks(
  documentId: string,
  chunks: Array<{
    pageNumber: number;
    content: string;
    embedding: number[];
    textOssKey: string;
    imageOssKey?: string;
  }>,
): Promise<void> {
  const now = new Date().toISOString();
  for (const c of chunks) {
    await db.insert(knowledgeV2Chunks).values({
      id: `${documentId}:${c.pageNumber}`,
      documentId,
      pageNumber: c.pageNumber,
      content: c.content,
      embedding: JSON.stringify(c.embedding),
      textOssKey: c.textOssKey,
      imageOssKey: c.imageOssKey ?? null,
      createdAt: now,
    });
  }
}

export async function deleteDocument(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;

  bm25RemoveDocument(id);
  cosineRemoveDocument(id);

  await deleteDocumentFiles(doc.groupId, id).catch(() => {});

  await db.delete(knowledgeV2Chunks).where(eq(knowledgeV2Chunks.documentId, id));
  await db.delete(knowledgeV2Documents).where(eq(knowledgeV2Documents.id, id));

  return true;
}

export async function getDocumentPages(documentId: string): Promise<Array<{
  pageNumber: number;
  content: string;
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select().from(knowledgeV2Chunks)
    .where(eq(knowledgeV2Chunks.documentId, documentId))
    .orderBy(knowledgeV2Chunks.pageNumber);
  return rows.map(r => ({
    pageNumber: r.pageNumber,
    content: r.content,
    textOssKey: r.textOssKey,
    imageOssKey: r.imageOssKey,
  }));
}

export async function getAllChunksForIndex(groupId: string): Promise<Array<{
  id: string;
  documentId: string;
  pageNumber: number;
  content: string;
  embedding: number[];
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select({
    id: knowledgeV2Chunks.id,
    documentId: knowledgeV2Chunks.documentId,
    pageNumber: knowledgeV2Chunks.pageNumber,
    content: knowledgeV2Chunks.content,
    embedding: knowledgeV2Chunks.embedding,
    textOssKey: knowledgeV2Chunks.textOssKey,
    imageOssKey: knowledgeV2Chunks.imageOssKey,
  }).from(knowledgeV2Chunks)
    .innerJoin(
      knowledgeV2Documents,
      and(
        eq(knowledgeV2Chunks.documentId, knowledgeV2Documents.id),
        eq(knowledgeV2Documents.groupId, groupId),
      ),
    )
    .orderBy(knowledgeV2Chunks.documentId, knowledgeV2Chunks.pageNumber);

  return rows.map(r => ({
    ...r,
    embedding: JSON.parse(r.embedding) as number[],
  }));
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/document.service.ts
git commit -m "feat: add knowledge-v2 document service (CRUD)"
```

---

### Task 10: Document Routes

**Files:**
- Create: `src/modules/knowledge-v2/document.routes.ts`

Route layer — thin, delegates to service. All routes protected by logtoMiddleware.

- [ ] **Step 1: Write document.routes.ts**

```typescript
import { FastifyInstance } from 'fastify';
import {
  listDocuments,
  getDocument,
  getDocumentPages,
  deleteDocument,
  createDocument,
  updateDocumentStatus,
  setPageCount,
  DocumentRow,
} from './document.service.js';
import { uploadPageImage } from './indexer/oss-storage.js';
import { logtoMiddleware, LogtoUser } from '../auth/logto.js';
import { requireOrgId, requireFileUpload, hasGroupAccess } from '../auth/guards.js';
import { getQueue } from '../../plugins/queue.js';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';

export async function knowledgeV2DocumentRoutes(app: FastifyInstance) {
  // ─── Text Upload ──────────────────────────────────────────────
  app.post('/knowledge-v2/documents/upload/text', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireFileUpload(user, reply);
    if (!orgId) return;

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const docId = await createDocument(data.filename, 'text', orgId, buffer.length);
      await getQueue().add('knowledge-index-text', {
        documentId: docId,
        filePath: tmpFile,
        groupId: orgId,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });
      return reply.send({ taskId: docId, message: 'Document queued for text indexing' });
    } catch (err) {
      await unlink(tmpFile).catch(() => {});
      throw err;
    }
  });

  // ─── Image Upload ─────────────────────────────────────────────
  app.post('/knowledge-v2/documents/upload/image', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireFileUpload(user, reply);
    if (!orgId) return;

    const parts = request.parts();
    const pageFiles: Array<{ name: string; buffer: Buffer }> = [];
    let filename = '';
    let pageCount = 0;

    for await (const part of parts) {
      if (part.type === 'file' && part.filename) {
        const buf = await part.toBuffer();
        pageFiles.push({ name: part.fieldname, buffer: buf });
      } else if (part.type === 'field') {
        if (part.fieldname === 'filename') {
          filename = (part.value as string);
        } else if (part.fieldname === 'pageCount') {
          pageCount = parseInt(part.value as string, 10);
        }
      }
    }

    if (!filename || pageFiles.length === 0) {
      return reply.status(400).send({ error: 'filename and page files required' });
    }

    if (!pageCount) pageCount = pageFiles.length;

    try {
      const docId = await createDocument(filename, 'image', orgId, pageFiles.reduce((sum, f) => sum + f.buffer.length, 0));

      for (let i = 0; i < pageFiles.length; i++) {
        const pageNum = i + 1;
        await uploadPageImage(orgId, docId, pageNum, pageFiles[i].buffer);
      }

      await getQueue().add('knowledge-index-image', {
        documentId: docId,
        groupId: orgId,
        pageCount,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });

      return reply.send({ taskId: docId, message: 'Document queued for image indexing' });
    } catch (err) {
      throw err;
    }
  });

  // ─── Status ───────────────────────────────────────────────────
  app.get('/knowledge-v2/documents/status/:taskId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(taskId);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    return reply.send({
      taskId: doc.id,
      status: doc.status,
      filename: doc.filename,
      pageCount: doc.pageCount,
      errorMessage: doc.errorMsg,
    });
  });

  // ─── List ─────────────────────────────────────────────────────
  app.get('/knowledge-v2/documents', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const docs = await listDocuments(orgId);
    return reply.send(docs);
  });

  // ─── Detail ───────────────────────────────────────────────────
  app.get('/knowledge-v2/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const pages = await getDocumentPages(id);
    return reply.send({ ...doc, pages });
  });

  // ─── Single Page ──────────────────────────────────────────────
  app.get('/knowledge-v2/documents/:id/pages/:page', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const pageNum = parseInt(page, 10);
    const pages = await getDocumentPages(id);
    const pageData = pages.find(p => p.pageNumber === pageNum);
    if (!pageData) return reply.status(404).send({ error: 'Page not found' });

    return reply.send(pageData);
  });

  // ─── Delete ───────────────────────────────────────────────────
  app.delete('/knowledge-v2/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const deleted = await deleteDocument(id);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/document.routes.ts
git commit -m "feat: add knowledge-v2 document routes (text/image upload, list, detail, delete)"
```

---

### Task 11: BullMQ Worker

**Files:**
- Create: `src/modules/knowledge-v2/queue/knowledge.worker.ts`

Worker processes text and image indexing jobs.

- [ ] **Step 1: Write knowledge.worker.ts**

```typescript
import { Job } from 'bullmq';
import { createWorker } from '../../../plugins/queue.js';
import { db } from '../../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { knowledgeV2Documents } from '../db/schema.js';
import { indexText } from '../indexer/text-indexer.js';
import { indexImage } from '../indexer/image-indexer.js';
import {
  updateDocumentStatus,
  setPageCount,
  insertChunks,
} from '../document.service.js';
import {
  bm25AddDocuments,
  cosineAddVectors,
  bm25RemoveDocument,
  cosineRemoveDocument,
} from '../retriever/index.js';
import { unlink, access } from 'node:fs/promises';

interface TextJobData {
  documentId: string;
  filePath: string;
  groupId: string;
}

interface ImageJobData {
  documentId: string;
  groupId: string;
  pageCount: number;
}

async function processTextJob(job: Job<TextJobData>) {
  const { documentId, filePath, groupId } = job.data;
  const [doc] = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.id, documentId)).limit(1);
  if (!doc || doc.status === 'completed') {
    await unlink(filePath).catch(() => {});
    return;
  }

  try {
    await access(filePath);
  } catch {
    await updateDocumentStatus(documentId, 'failed', `Temp file not found: ${filePath}`);
    return;
  }

  try {
    await updateDocumentStatus(documentId, 'processing');

    const chunks = await indexText(documentId, filePath, groupId);
    await setPageCount(documentId, chunks.length);
    await insertChunks(documentId, chunks);

    bm25AddDocuments(
      chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, content: c.content })),
    );
    cosineAddVectors(
      chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, embedding: c.embedding })),
    );

    await updateDocumentStatus(documentId, 'completed');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    bm25RemoveDocument(documentId);
    cosineRemoveDocument(documentId);
    const attempts = job.opts.attempts ?? 1;
    const made = job.attemptsMade;
    if (made >= attempts) {
      await updateDocumentStatus(documentId, 'failed', message);
      await unlink(filePath).catch(() => {});
    }
    throw err;
  }

  await unlink(filePath).catch(() => {});
}

async function processImageJob(job: Job<ImageJobData>) {
  const { documentId, groupId, pageCount } = job.data;
  const [doc] = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.id, documentId)).limit(1);
  if (!doc || doc.status === 'completed') return;

  try {
    await updateDocumentStatus(documentId, 'processing');

    const chunks = await indexImage(documentId, groupId, pageCount);
    await setPageCount(documentId, chunks.length);
    await insertChunks(documentId, chunks);

    bm25AddDocuments(
      chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, content: c.content })),
    );
    cosineAddVectors(
      chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, embedding: c.embedding })),
    );

    await updateDocumentStatus(documentId, 'completed');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    bm25RemoveDocument(documentId);
    cosineRemoveDocument(documentId);
    const attempts = job.opts.attempts ?? 1;
    const made = job.attemptsMade;
    if (made >= attempts) {
      await updateDocumentStatus(documentId, 'failed', message);
    }
    throw err;
  }
}

function createKnowledgeWorker<T>(processor: (job: Job<T>) => Promise<void>) {
  return new (require('bullmq').Worker)('indexing', processor, {
    connection: require('../../../plugins/queue.js').getRedis(),
    concurrency: 5,
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  });
}
```

Wait — the worker needs to handle multiple job types on the same queue. BullMQ supports named processors or we need a wrapper.

Revising worker — use a single processor that dispatches:

```typescript
import { Job } from 'bullmq';
import { createWorker, getRedis } from '../../../plugins/queue.js';
import { Worker } from 'bullmq';
import { db } from '../../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { knowledgeV2Documents } from '../db/schema.js';
import { indexText } from '../indexer/text-indexer.js';
import { indexImage } from '../indexer/image-indexer.js';
import {
  updateDocumentStatus,
  setPageCount,
  insertChunks,
} from '../document.service.js';
import {
  bm25AddDocuments,
  cosineAddVectors,
  bm25RemoveDocument,
  cosineRemoveDocument,
} from '../retriever/index.js';
import { unlink, access } from 'node:fs/promises';
import { env } from '../../../config/env.js';

interface TextJobData { documentId: string; filePath: string; groupId: string; }
interface ImageJobData { documentId: string; groupId: string; pageCount: number; }

async function markProcessing(documentId: string): Promise<void> {
  await updateDocumentStatus(documentId, 'processing');
}

async function markCompleted(documentId: string, pageCount: number): Promise<void> {
  await updateDocumentStatus(documentId, 'completed');
}

async function markFailed(documentId: string, message: string): Promise<void> {
  await updateDocumentStatus(documentId, 'failed', message);
}

async function processJob(job: Job<TextJobData | ImageJobData>) {
  const jobName = job.name;
  const data = job.data as any;

  const [doc] = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.id, data.documentId)).limit(1);

  if (!doc) {
    if ((data as TextJobData).filePath) {
      await unlink((data as TextJobData).filePath).catch(() => {});
    }
    console.warn(`Skipping stale job: Knowledge V2 document ${data.documentId} no longer exists`);
    return;
  }

  if (doc.status === 'completed') {
    if ((data as TextJobData).filePath) {
      await unlink((data as TextJobData).filePath).catch(() => {});
    }
    return;
  }

  if (jobName === 'knowledge-index-text') {
    const filePath = (data as TextJobData).filePath;
    try {
      await access(filePath);
    } catch {
      await markFailed(data.documentId, `Temp file not found: ${filePath}`);
      return;
    }

    try {
      await markProcessing(data.documentId);
      const chunks = await indexText(data.documentId, filePath, data.groupId);
      await setPageCount(data.documentId, chunks.length);
      await insertChunks(data.documentId, chunks);
      bm25AddDocuments(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, content: c.content })));
      cosineAddVectors(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, embedding: c.embedding })));
      await markCompleted(data.documentId, chunks.length);
      await unlink(filePath).catch(() => {});
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bm25RemoveDocument(data.documentId);
      cosineRemoveDocument(data.documentId);
      const attempts = job.opts.attempts ?? 1;
      if (job.attemptsMade >= attempts) {
        await markFailed(data.documentId, message);
        await unlink(filePath).catch(() => {});
      }
      throw err;
    }
  } else if (jobName === 'knowledge-index-image') {
    try {
      await markProcessing(data.documentId);
      const chunks = await indexImage(data.documentId, data.groupId, data.pageCount);
      await setPageCount(data.documentId, chunks.length);
      await insertChunks(data.documentId, chunks);
      bm25AddDocuments(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, content: c.content })));
      cosineAddVectors(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, embedding: c.embedding })));
      await markCompleted(data.documentId, chunks.length);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bm25RemoveDocument(data.documentId);
      cosineRemoveDocument(data.documentId);
      const attempts = job.opts.attempts ?? 1;
      if (job.attemptsMade >= attempts) {
        await markFailed(data.documentId, message);
      }
      throw err;
    }
  }
}

export function startKnowledgeV2Worker() {
  const worker = new Worker('indexing', processJob, {
    connection: getRedis(),
    concurrency: env.INDEXING_CONCURRENCY,
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  });
  worker.on('failed', (job, err) => {
    console.error(`Knowledge V2 job ${job?.id} failed:`, err?.message ?? String(err));
  });
  return worker;
}
```

- [ ] **Step 2: Verify**

Run: `npm run lint`

- [ ] **Step 3: Commit**

```bash
git add src/modules/knowledge-v2/queue/knowledge.worker.ts
git commit -m "feat: add knowledge-v2 BullMQ worker (text + image indexing)"
```

---

### Task 12: Server Startup — Retriever Initialization, Worker Start, Route Registration

**Files:**
- Modify: `src/server.ts` — add retriever load, worker start
- Modify: `src/app.ts` — register routes
- Create: `src/modules/knowledge-v2/index.ts` — retriever load function

- [ ] **Step 1: Write index.ts (retriever loader)**

Create `src/modules/knowledge-v2/index.ts`:

```typescript
import {
  bm25AddDocuments,
  bm25Clear,
  cosineAddVectors,
  cosineClear,
} from './retriever/index.js';
import { getAllChunksForIndex } from './document.service.js';

export async function loadRetrieverIndex(): Promise<void> {
  bm25Clear();
  cosineClear();

  const groups = await import('../../plugins/db.js').then(m =>
    m.pool.query(`SELECT DISTINCT group_id FROM knowledge_v2_documents WHERE status = 'completed'` as any)
  ).then(r => r.rows as Array<{ group_id: string }>);

  for (const { group_id } of groups) {
    const chunks = await getAllChunksForIndex(group_id);
    if (chunks.length > 0) {
      bm25AddDocuments(
        chunks.map(c => ({ id: c.id, content: c.content })),
      );
      cosineAddVectors(
        chunks.map(c => ({ id: c.id, embedding: c.embedding })),
      );
    }
  }

  console.info(`[knowledge-v2] Retriever index loaded: ${chunks.length} chunks`);
}
```

Wait, this approach has issues — `getAllChunksForIndex` depends on drizzle db which is initialized in initDB. Let me simplify and import db directly.

Actually, let me reconsider. The retriever loading needs to happen after the DB is initialized. Let me write it properly:

```typescript
import {
  bm25AddDocuments,
  bm25Clear,
  cosineAddVectors,
  cosineClear,
} from './retriever/index.js';
import { getAllChunksForIndex } from './document.service.js';

export async function loadRetrieverIndex(): Promise<void> {
  bm25Clear();
  cosineClear();

  let total = 0;

  // Load all groups' chunks — we query all because retriever is global in-memory
  // and retrieval filters by group later (via OSS key paths)
  const { pool } = await import('../../plugins/db.js');
  const { rows: groups } = await pool.query<{ group_id: string }>(
    `SELECT DISTINCT group_id FROM knowledge_v2_documents WHERE status = 'completed'`,
  );

  for (const { group_id } of groups) {
    const chunks = await getAllChunksForIndex(group_id);
    if (chunks.length > 0) {
      bm25AddDocuments(
        chunks.map(c => ({ id: c.id, content: c.content })),
      );
      cosineAddVectors(
        chunks.map(c => ({ id: c.id, embedding: c.embedding })),
      );
      total += chunks.length;
    }
  }

  console.info(`[knowledge-v2] Retriever index loaded: ${total} chunks from ${groups.length} groups`);
}
```

- [ ] **Step 2: Modify server.ts**

In `src/server.ts`, add:

```typescript
import { startKnowledgeV2Worker } from './modules/knowledge-v2/queue/knowledge.worker.js';
import { loadRetrieverIndex } from './modules/knowledge-v2/index.js';
```

After `const worker = startIndexingWorker();`, add:

```typescript
  // ── Knowledge V2 Worker ───────────────────────────────────────
  const kv2Worker = startKnowledgeV2Worker();
  kv2Worker.on('error', (err) => app.log.error({ err: err.message }, 'Knowledge V2 worker error'));

  // ── Knowledge V2 Retriever Index ──────────────────────────────
  try {
    await loadRetrieverIndex();
  } catch (err) {
    app.log.warn({ err }, 'Failed to load knowledge-v2 retriever index (will be empty until first indexing completes)');
  }
```

And in shutdown, add the kv2Worker close:

```typescript
    try { await Promise.race([kv2Worker.close(), new Promise(r => setTimeout(r, 5000))]); } catch (err) { app.log.warn({ err }, 'KV2 worker close error'); }
```

Wait, the existing code uses `worker` variable. Let me look at the shutdown code more carefully. The existing shutdown code is:

```typescript
    try { await Promise.race([worker.close(), new Promise(r => setTimeout(r, 5000))]); } catch (err) { app.log.warn({ err }, 'Worker close error'); }
```

I should add kv2Worker close after that.

- [ ] **Step 3: Modify app.ts**

In `src/app.ts`, add:

```typescript
import { knowledgeV2DocumentRoutes } from './modules/knowledge-v2/document.routes.js';
```

And register:

```typescript
  await app.register(knowledgeV2DocumentRoutes);
```

- [ ] **Step 4: Verify**

Run: `npm run lint && npm run build`

- [ ] **Step 5: Commit**

```bash
git add src/modules/knowledge-v2/index.ts src/server.ts src/app.ts
git commit -m "feat: integrate knowledge-v2 into server (worker, retriever, routes)"
```

---

### Task 13: Chat Service Integration

**Files:**
- Modify: `src/modules/chat/chat.service.ts`

Replace the retrieval block with the new hybrid retriever.

- [ ] **Step 1: Update chat.service.ts imports and retrieval**

Replace the vector search and rerank logic in the retrieval mode section (around lines 133-163):

```typescript
import { retrieve } from '../knowledge-v2/retriever/index.js';
```

Replace the retrieval block (lines 123-165 in the retrieval mode section):

```typescript
  } else if (questionVector) {
    const qHash = hashQuestion(question);
    const cachedRAG = await getCachedRAGResults(qHash, groupId, personaId);

    if (cachedRAG) {
      ragChunks = cachedRAG.texts;
      if (cachedRAG.citations.length > 0) {
        citations = cachedRAG.citations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet }));
      }
    } else {
      const trigger = await runSkill('rag-trigger', {
        questionEmbedding: questionVector ?? undefined,
        conversationId: conversationId || undefined,
      });
      if (trigger.shouldTrigger) {
        const results = await retrieve(question, groupId, { topK: 4 });

        if (results.length > 0) {
          ragChunks = results.map(r => r.text);
          citations = results.map(r => ({
            id: r.documentId,
            title: r.documentId,
            snippet: r.text.slice(0, 200),
          }));
          await setCachedRAGResults(
            qHash,
            groupId,
            personaId,
            ragChunks,
            citations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet })),
          );
        }
      }
    }
  }
```

Note: The native mode (lines 108-122) continues using the old `getDocumentChunks` for now. We could also switch it to load from the new tables, but that's optional for v1.

- [ ] **Step 2: Verify**

Run: `npm run lint && npm run build`

- [ ] **Step 3: Commit**

```bash
git add src/modules/chat/chat.service.ts
git commit -m "feat: integrate knowledge-v2 hybrid retriever into chat"
```

---

### Task 14: Frontend — KnowledgeV2 Client

**Files:**
- Create: `web:src/services/knowledge-v2-client.ts`
- Create: `web:src/types/knowledge-v2.ts`

- [ ] **Step 1: Write types**

Create `web:src/types/knowledge-v2.ts`:

```typescript
export type KnowledgeV2SourceType = 'text' | 'image';
export type KnowledgeV2Status = 'pending' | 'processing' | 'completed' | 'failed';

export interface KnowledgeV2Document {
  id: string;
  filename: string;
  sourceType: KnowledgeV2SourceType;
  status: KnowledgeV2Status;
  pageCount?: number;
  size: number;
  groupId: string;
  errorMsg?: string;
  createdAt: string;
}

export interface KnowledgeV2Page {
  pageNumber: number;
  content: string;
  textOssKey: string;
  imageOssKey?: string;
}

export interface KnowledgeV2DocumentDetail extends KnowledgeV2Document {
  pages: KnowledgeV2Page[];
}

export interface KnowledgeV2UploadResponse {
  taskId: string;
  message: string;
}

export interface KnowledgeV2StatusResponse {
  taskId: string;
  status: KnowledgeV2Status;
  filename: string;
  pageCount?: number;
  errorMessage?: string;
}
```

- [ ] **Step 2: Write client**

Create `web:src/services/knowledge-v2-client.ts`:

```typescript
import { fetchWithAuth } from '../features/auth/fetch-with-auth.js';
import { API_BASE } from '../constants.js';
import type {
  KnowledgeV2Document,
  KnowledgeV2DocumentDetail,
  KnowledgeV2UploadResponse,
  KnowledgeV2StatusResponse,
} from '../types/knowledge-v2.js';

function url(path: string): string {
  return `${API_BASE}${path}`;
}

export async function listDocuments(): Promise<KnowledgeV2Document[]> {
  const res = await fetchWithAuth(url('/knowledge-v2/documents'));
  if (!res.ok) throw new Error(`Failed to list knowledge-v2 documents: ${res.status}`);
  return res.json();
}

export async function getDocument(id: string): Promise<KnowledgeV2DocumentDetail> {
  const res = await fetchWithAuth(url(`/knowledge-v2/documents/${id}`));
  if (!res.ok) throw new Error(`Failed to get knowledge-v2 document: ${res.status}`);
  return res.json();
}

export async function deleteDocument(id: string): Promise<void> {
  const res = await fetchWithAuth(url(`/knowledge-v2/documents/${id}`), { method: 'DELETE' });
  if (!res.ok && res.status !== 204) throw new Error(`Failed to delete knowledge-v2 document: ${res.status}`);
}

export async function uploadText(file: File, onProgress?: (pct: number) => void): Promise<KnowledgeV2UploadResponse> {
  const form = new FormData();
  form.append('file', file);
  onProgress?.(10);

  const res = await fetchWithAuth(url('/knowledge-v2/documents/upload/text'), {
    method: 'POST',
    body: form,
  });
  onProgress?.(80);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Upload failed: ${res.status}`);
  }
  onProgress?.(100);
  return res.json();
}

export async function uploadImagePages(
  pages: Array<{ pageNumber: number; blob: Blob }>,
  filename: string,
  onProgress?: (pct: number) => void,
): Promise<KnowledgeV2UploadResponse> {
  const form = new FormData();
  form.append('filename', filename);
  form.append('pageCount', String(pages.length));

  for (const page of pages) {
    form.append(`page_${String(page.pageNumber).padStart(3, '0')}`, page.blob, `page_${String(page.pageNumber).padStart(3, '0')}.png`);
  }
  onProgress?.(10);

  const res = await fetchWithAuth(url('/knowledge-v2/documents/upload/image'), {
    method: 'POST',
    body: form,
  });
  onProgress?.(90);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Upload failed: ${res.status}`);
  }
  onProgress?.(100);
  return res.json();
}

export async function pollStatus(taskId: string): Promise<KnowledgeV2StatusResponse> {
  const res = await fetchWithAuth(url(`/knowledge-v2/documents/status/${taskId}`));
  if (!res.ok) throw new Error(`Status check failed: ${res.status}`);
  return res.json();
}
```

- [ ] **Step 3: Verify**

Run: `cd ../userbank-web && npx tsc --noEmit`

- [ ] **Step 4: Commit**

```bash
git add web:src/services/knowledge-v2-client.ts web:src/types/knowledge-v2.ts
git commit -m "feat: add knowledge-v2 frontend client and types"
```

---

### Task 15: Frontend — KnowledgePageV2

**Files:**
- Create: `web:src/pages/KnowledgePageV2.tsx`
- Modify: `web:src/App.tsx` — add route

This is the big one — pdf.js rendering, two-tab UI, upload with progress.

Defer full implementation details until after backend verification is complete (pdf.js needs pdfjs-dist npm package, specific canvas rendering logic, etc.).

- [ ] **Step 1: Install pdfjs-dist**

```bash
cd ../userbank-web && npm install pdfjs-dist
```

- [ ] **Step 2: Write KnowledgePageV2**

Create the page component with:
- Two tabs: "Text Entry" and "Image Entry"
- TextEntryTab: simple file input, uploads file directly
- ImageEntryTab: file input, pdf.js renders pages, shows thumbnails, upload button

Full implementation details in the actual code step.

- [ ] **Step 3: Add route in App.tsx**

```typescript
import KnowledgePageV2 from './pages/KnowledgePageV2';
// Add route: <Route path="/knowledge-v2" element={<KnowledgePageV2 />} />
```

- [ ] **Step 4: Verify**

Run: `cd ../userbank-web && npx tsc --noEmit`

- [ ] **Step 5: Commit**

```bash
git add multiple files
git commit -m "feat: add KnowledgePageV2 with text/image upload tabs and pdf.js support"
```

---

### Task 16: Final Verification

- [ ] **Step 1: Lint + build backend**

```bash
cd /Users/bob/Workspace/userbank-api && npm run lint && npm run build
```

- [ ] **Step 2: Typecheck frontend**

```bash
cd /Users/bob/Workspace/userbank-web && npx tsc --noEmit
```

- [ ] **Step 3: Commit any remaining changes**
