# Knowledge V2 Design Spec

**Date:** 2025-06-22
**Status:** approved, ready for implementation

## Overview

Greenfield redesign of the knowledge base module (`knowledge-v2/`) with dual upload entry points (text / image), hybrid BM25 + brute-force embedding retrieval, and no ANN index. Old `documents/` module preserved but unused; `chat.service.ts` switches to the new retriever.

## Architecture

```
src/modules/knowledge-v2/
├── document.routes.ts      # route layer (thin)
├── document.service.ts     # business orchestration
├── indexer/
│   ├── text-indexer.ts     # liteparse pipeline + PaddleOCR placeholder
│   ├── image-indexer.ts    # qwen3.7-plus vision pipeline
│   └── oss-storage.ts      # unified OSS read/write
├── retriever/
│   ├── bm25.ts             # in-memory BM25 engine (flexsearch/minisearch)
│   ├── brute-force.ts      # brute-force cosine recall
│   ├── hybrid.ts           # merge + rerank
│   └── index.ts            # buildIndex(), retrieve()
├── db/
│   ├── schema.ts           # knowledge_v2_documents, knowledge_v2_chunks
│   └── queries.ts          # CRUD helpers
└── queue/
    └── knowledge.worker.ts # BullMQ worker (text/image branching)

Routes: /knowledge-v2/documents/*
```

## Data Model

```sql
CREATE TABLE knowledge_v2_documents (
  id          TEXT PRIMARY KEY,
  filename    TEXT NOT NULL,
  source_type TEXT NOT NULL,  -- 'text' | 'image'
  status      TEXT NOT NULL DEFAULT 'pending',
  page_count  INTEGER,
  size        INTEGER,
  group_id    TEXT NOT NULL,
  error_msg   TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE knowledge_v2_chunks (
  id            TEXT PRIMARY KEY,              -- '{docId}:{pageNumber}'
  document_id   TEXT NOT NULL REFERENCES knowledge_v2_documents(id) ON DELETE CASCADE,
  page_number   INTEGER NOT NULL,
  content       TEXT NOT NULL DEFAULT '',       -- short summary (~200 chars)
  embedding     VECTOR(1024) NOT NULL,
  text_oss_key  TEXT NOT NULL,                 -- full text in OSS
  image_oss_key TEXT,                           -- PNG key (image entry only)
  created_at    TEXT NOT NULL,
  UNIQUE(document_id, page_number)
);

CREATE INDEX idx_kv2_chunks_doc ON knowledge_v2_chunks(document_id, page_number);
-- NO HNSW index (brute-force, no ANN needed)
```

## OSS Layout

```
{bucket}/knowledge-v2/{groupId}/{documentId}/
├── chunks/page_NNN.txt       # text entry: liteparse output
├── chunks/page_NNN.desc.txt  # image entry: qwen3.7-plus description
└── images/page_NNN.png       # image entry: PNG page
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/knowledge-v2/documents/upload/text` | Text entry upload (raw file) |
| POST | `/knowledge-v2/documents/upload/image` | Image entry upload (N PNGs + metadata) |
| GET | `/knowledge-v2/documents` | List documents (scoped to group_id) |
| GET | `/knowledge-v2/documents/:id` | Document detail + page list |
| GET | `/knowledge-v2/documents/:id/pages/:page` | Single page detail |
| DELETE | `/knowledge-v2/documents/:id` | Delete document + chunks + OSS |
| GET | `/knowledge-v2/documents/status/:taskId` | Poll indexing status |

All protected by logtoMiddleware, scoped to user.groupId.

## Indexing Pipelines

### Text Entry
1. Save uploaded file to tmp
2. Insert doc row, status='pending'
3. Enqueue 'knowledge-index-text' job
4. Worker: liteparse → [PaddleOCR optional] → split by page → embed → store

### Image Entry
1. Frontend uploads N PNGs (pdf.js rendered pages) + filename + pageCount
2. Backend uploads each PNG to OSS → inserts doc row → enqueue 'knowledge-index-image' job
3. Worker: for each page, qwen3.7-plus vision → text description → embed → store

## Retrieval Strategy

Hybrid BM25 + brute-force cosine:

1. **Startup**: Load all chunks into in-memory BM25 index + embedding array
2. **BM25**: flexsearch/minisearch, topK=20 per query
3. **Brute-force cosine**: iterate all embeddings, topK=20
4. **Merge**: deduplicate (keep higher score), load full text from OSS
5. **Rerank**: use existing reranker API, topN=4
6. **Cache**: reuse existing Redis cache layers (embeddings 1h, RAG 5min)
7. **Incremental**: add/remove documents dynamically (no full reload)

## Frontend Changes

1. **KnowledgePageV2** with two tabs: Text Entry / Image Entry
2. **Text entry**: standard file upload (PDF/TXT/MD/DOCX)
3. **Image entry**: pdf.js renders each page to PNG, shows thumbnail preview, uploads all pages with progress bar
4. PDF-only for image entry (v1). PPT/DOCX go to text entry.
5. Unified document list with source_type badge
6. New API client: `knowledge-v2-client.ts`

## Chat Integration

- `chat.service.ts`: swap existing retrieval block with `retriever.retrieve(query, groupId)`
- RAG trigger skill, Redis caching, context-builder remain unchanged
- Native RAG mode continues to work (loads all chunks from new tables)

## Env Vars (new)

| Variable | Default | Purpose |
|----------|---------|---------|
| `PADDLEOCR_API_URL` | (optional) | PaddleOCR Docker service URL |
| `QWEN_VISION_MODEL` | `qwen3.7-plus` | Vision model for image entry |
| `MULTIPART_MAX_SIZE` | 50MB | Max upload size for image entry |

## Migration

No migration needed — greenfield module with new table names (`knowledge_v2_*`). Old `documents` / `document_chunks` tables untouched.

## Implementation Order

1. Backend: db/schema + migrations + oss-storage
2. Backend: text-indexer + worker
3. Backend: image-indexer + worker
4. Backend: retriever (bm25, brute-force, hybrid)
5. Backend: routes + service
6. Backend: chat.service.ts integration
7. Frontend: pdf.js rendering, upload UI, knowledge-v2 client
8. Verification: lint + build both repos
