# RAG Backend

Production-grade Retrieval-Augmented Generation backend built with Node.js, Fastify, BullMQ, and Drizzle ORM.

## Tech Stack

- **Runtime:** Node.js 24, TypeScript, ESM
- **Web:** Fastify + plugins (multipart, cors, rate-limit)
- **Task Queue:** BullMQ + Redis
- **Database:** PostgreSQL via Drizzle ORM
- **Vector Search:** pgvector on PostgreSQL
- **AI:** External APIs for document parsing, embedding, reranking, and LLM

## Prerequisites

- Node.js 24.x
- PostgreSQL
- Redis (for BullMQ)
- API keys for: MinerU, Embedding, Reranker, LLM

## Installation

```bash
npm install
docker compose -f docker-compose.infra.yml up -d
```

## Configuration

Copy the environment template and fill in your values:

```bash
cp .env.example .env
```

Edit `.env` with your API keys and endpoints.

If you are upgrading from an older deployment with legacy rows missing `group_id`, you can set `LEGACY_DEFAULT_GROUP_ID` once to run a controlled startup backfill.

For mirror/source configuration in different regions (cn/aliyun/global), see [docs/SOURCE-MIRRORS.md](docs/SOURCE-MIRRORS.md).

## Development

```bash
npm run dev
```

Server starts at `http://localhost:3000`.

## Testing

```bash
npm run test
```

Includes security regression tests for tenant isolation policies and cache key scoping.

## Build & Production

```bash
npm run build
npm start
```

## API Endpoints

### POST /documents/upload
Upload a document for indexing. Returns a `taskId`.

### GET /documents/status/:taskId
Check indexing progress.

### POST /chat
Send a question and receive a streaming SSE response.

```
POST /chat
Content-Type: application/json

{"question": "What is this document about?"}
```

Response is a Server-Sent Events stream with `data: {"chunk": "..."}`.

### GET /health
Health check endpoint. Returns Redis, database, and vector store status.

## Project Structure

```
src/
├── config/
│   └── env.ts              # Zod-validated environment variables
├── plugins/
│   ├── queue.ts             # BullMQ queue & Redis connection
│   ├── db.ts                # Drizzle ORM setup & schema
│   └── httpClient.ts        # Unified fetch wrapper with retry/timeout
├── modules/
│   ├── documents/           # Upload & status routes
│   ├── indexing/            # MinerU → split → embed → store pipeline
│   ├── chat/                # RAG retrieval + LLM streaming
│   └── health/              # Health check
├── app.ts                   # Fastify app setup
└── server.ts                # Entry point
```

## Architecture

1. **Upload:** POST a file → saved to temp dir → MinerU API parses it → BullMQ job created
2. **Indexing Worker:** MinerU text → recursive chunking (500 chars, 50 overlap) → batch embedding (p-limit 5) → upsert to pgvector
3. **Chat:** Question embedding → pgvector search (top-10) → reranker (top-4) → LLM streaming via SSE
