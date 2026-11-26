# User Bank RAG (TypeScript)

Pure TypeScript and Node.js 24 implementation of the User Bank RAG service. It replaces the Python runtime with Fastify, Bosch AIGC model APIs, Qdrant dense plus BM25 retrieval, and DuckDB table processing.

## Runtime dependencies

- Node.js `24.x`
- Qdrant `v1.13.2` or a compatible release
- Bosch AIGC access for `qwen3.7-text-embedding`, `qwen3.7-rerank`, and `gemini-4-argon`

The Docker Compose stack starts both the RAG service and Qdrant. Document text, page image extraction, and calls from the API into this service remain in the surrounding ingest/API workflow.

## Start with Docker Compose

```bash
cp .env.example .env
# Set BOSCH_AIGC_API_KEY and RAG_INTERNAL_SECRET in .env
docker compose up -d --build
curl http://127.0.0.1:8760/health
curl http://127.0.0.1:8760/health/ready
```

`/health` is a liveness endpoint. `/health/ready` probes Qdrant, embedding, and reranking, caches the result for 60 seconds, and returns HTTP 503 if any dependency is unavailable.

For a standalone process:

```bash
npm ci
npm run dev
```

Production commands:

```bash
npm ci
npm run lint
npm test
npm run build
npm start
```

## Configuration

Copy `.env.example` and set the values required for the target environment. The main settings are:

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `8760` |
| `RAG_INTERNAL_SECRET` | Required value of `X-RAG-Secret` on protected routes | empty |
| `BOSCH_AIGC_API_KEY` | Fallback API key for all Bosch AIGC clients | empty |
| `EMBEDDING_API_KEY` | Embedding-specific API key | AIGC fallback |
| `RERANKER_API_KEY` | Rerank-specific API key | AIGC fallback |
| `LLM_API_KEY` | Chat and vision API key | AIGC fallback |
| `EMBEDDING_MODEL` | Embedding model | `qwen3.7-text-embedding` |
| `RERANKER_MODEL` | Reranking model | `qwen3.7-rerank` |
| `LLM_MODEL` | Chat model setting retained by the service contract | `gemini-4-argon` |
| `LLM_SQL_MODEL` | Table SQL generation model | `gemini-4-argon` |
| `VISION_MODEL` | Page image extraction model | `gemini-4-argon` |
| `QDRANT_URL` | Qdrant REST URL | `http://127.0.0.1:6333` |
| `QDRANT_COLLECTION_PREFIX` | Prefix for per-group collections | `knowledge` in code, `knowledge_v2` in Compose |
| `VECTOR_DIMENSION` | Dense vector dimension | `1024` |
| `TABLES_DIR` | Persistent table directory | `./data/tables` |

When `RAG_INTERNAL_SECRET` is set, every route except `/health` and `/health/ready` requires the same value in the `X-RAG-Secret` header. The API environment must set `RAG_SERVICE_URL` to this service and `RAG_INTERNAL_SECRET` to the same secret.

## API

Protected endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/embeddings` | Embed query or document text |
| `POST` | `/api/v1/rerank` | Rerank candidate documents |
| `POST` | `/api/v1/index/chunk` | Embed and index one chunk |
| `POST` | `/api/v1/index/batch` | Embed and index a document batch |
| `DELETE` | `/api/v1/index/:collection/:document_id` | Delete a document from a group collection |
| `POST` | `/api/v1/retrieve` | Retrieve citations for a group |
| `POST` | `/api/v1/search` | Search a named group collection |
| `POST` | `/api/v1/vision/describe-pages` | Extract page content from ordered page images |
| `POST` | `/api/v1/tables/ingest` | Persist table rows as Parquet |
| `POST` | `/api/v1/tables/query` | Generate or execute a read-only DuckDB query |
| `DELETE` | `/api/v1/tables/:group_id/:document_id` | Delete a document table |

Example retrieval request:

```bash
curl -X POST http://127.0.0.1:8760/api/v1/retrieve \
  -H 'Content-Type: application/json' \
  -H "X-RAG-Secret: $RAG_INTERNAL_SECRET" \
  -d '{"query":"EB market priorities","group_id":"eb-global","top_k":5}'
```

The collection name is `${QDRANT_COLLECTION_PREFIX}_${group_id}`. For `group_id=eb-global`, the default Compose prefix creates `knowledge_v2_eb-global`.

## Retrieval model

Each collection must contain two vector fields:

- `dense` uses the configured `qwen3.7-text-embedding` vector with cosine distance.
- `bm25` is a sparse vector with Qdrant IDF scoring.

Document ingestion uses `input_type=document`. Queries use `input_type=query`. Retrieval combines dense and BM25 candidates with reciprocal rank fusion, filters results by the dense score gate, then calls `qwen3.7-rerank`. If reranking fails, lexical-only candidates without dense-score validation are discarded. Existing collections that lack the required hybrid schema are rejected instead of being silently overwritten.

## Vision extraction

`POST /api/v1/vision/describe-pages` accepts an ordered list of page images:

```json
{
  "pages": [
    {
      "page_number": 1,
      "image_base64": "<base64>",
      "image_mime": "image/png"
    }
  ]
}
```

The service sorts pages, sends one multimodal request containing all page images plus explicit page labels, and requires one response section per page. If the batch response is malformed or missing a page, it retries each page in a separate request. This gives a deterministic per-page fallback without placing `mineru` or a local vision model on the server. The request body limit is 64 MiB, and a batch can consume model context and cost in proportion to the number of images. The ingest orchestrator should keep batches bounded, preserve page order, and save raw model responses for audit.

PDF-to-page-image rendering remains outside this service. Until the TypeScript ingest workflow emits page images, the existing ingest entry point must provide those images before replacing MinerU.

## Table processing

Table rows are normalized and written atomically to `TABLE_PARQUET` under `TABLES_DIR/<group_id>/<document_id>/`. The service also recognizes the legacy `crosstab.parquet`. Generic tables use `generic.parquet` and `generic_catalog.json`.

Generated SQL is restricted to `WITH` or `SELECT` queries. File scans, mutating statements, extensions, secrets, and transaction-control statements are rejected. Queries run in a worker thread with a timeout and a maximum row limit. The worker exists so a bad query can be terminated without blocking the HTTP event loop. Mount `TABLES_DIR` on persistent storage in production.

## Linux and Node 24 verification

The development host may run a different Node version. Use the pinned container image for verification:

```bash
docker run --rm \
  -v "$PWD/../..:/workspace" \
  -w /workspace/services/rag-ts \
  node:24-bookworm \
  sh -c 'npm ci && npm run lint && npm test && npm run build'
```

Verify the DuckDB native binding before UAT deployment:

```bash
docker run --rm \
  -v "$PWD:/workspace" \
  -w /workspace \
  node:24-bookworm \
  sh -c 'node -e '\''const {DuckDBInstance}=require("@duckdb/node-api"); const db=await DuckDBInstance.create("/tmp/rag-smoke.duckdb"); const conn=await db.connect(); await conn.run("COPY (SELECT 42 AS answer) TO '\''/tmp/rag-smoke.parquet'\'' (FORMAT PARQUET)"); const reader=await conn.runAndReadAll("SELECT answer FROM '\''/tmp/rag-smoke.parquet'\''"); console.log(reader.getRowsJS())'\'''
```

The expected output is `[[42]]`.

## UAT rollout

Run the TypeScript service beside the existing Python service and preserve the old Qdrant instance and collections. Point the API's `RAG_SERVICE_URL` at the TypeScript service only for the validation environment, and use the same `RAG_INTERNAL_SECRET` on both sides.

Start with a new collection prefix such as `knowledge_v2`. Reindex HC documents into the new collections while the old collections remain online. Compare citation relevance, page coverage, latency, and model error rates before changing production traffic. Keep the Python deployment as the rollback target until UAT and the production cutover both pass. Remove it only after the new prefix has been validated and retained for the rollback window.

### HC re-embedding

1. Inventory every HC group, document, page, and current collection/chunk count.
2. Set `QDRANT_COLLECTION_PREFIX=knowledge_v2` on the TypeScript service.
3. Re-fetch source documents and rerun chunking so the indexed text reflects the current parser.
4. Generate document embeddings with `qwen3.7-text-embedding` and ingest in bounded batches with stable `chunk_id` values for retry idempotency.
5. Ingest table artifacts into the persistent `TABLES_DIR`.
6. Validate dense, BM25, and reranked retrieval against representative HC questions, including exact-number and cross-page cases.
7. Compare document/page counts with the old collections and inspect missing or duplicate chunks.
8. Switch the API to the validated prefix, monitor errors and latency, then retain the previous collections for the agreed rollback window.
