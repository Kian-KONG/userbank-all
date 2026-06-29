# RAG Backend

Production-grade Retrieval-Augmented Generation backend built with Node.js, Fastify, BullMQ, and Drizzle ORM.

## Tech Stack

- **Runtime:** Node.js 24, TypeScript, ESM
- **Web:** Fastify + plugins (multipart, cors, rate-limit)
- **Task Queue:** BullMQ + Redis
- **Database:** PostgreSQL via Drizzle ORM
- **Vector Search:** In-process cosine similarity over embeddings loaded from PostgreSQL
- **AI:** External APIs for document parsing, embedding, reranking, and LLM

## Prerequisites

- Node.js 24.x
- PostgreSQL
- Redis (for BullMQ)
- API keys for: Embedding, Reranker, LLM (shared Bosch AIGC key)

## Installation

```bash
npm install
docker compose -f docker-compose.infra.yml up -d
```

## Configuration

Environment files are split by target:

| File | Purpose |
|------|---------|
| `.env` | Local development only (`cp .env.example .env`) |
| `.env.prod` | Production servers (`cp .env.prod.example .env.prod`) |
| `.env.staging` | Staging servers (`cp .env.staging.example .env.staging`) |

Copy the template for your environment and fill in API keys and endpoints.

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

## Single-Host Deployment (Docker Compose)

For ECS-style deployment where all services run on one host (PostgreSQL, Redis, Logto, API, Web):

```bash
npm run deploy:single-host
```

Notes:

- This command uses profile `full` and starts `postgres`, `postgres-logto`, `redis`, `logto`, `app`, `web`, and `nginx` from `docker-compose.prod.yml`.
- When `CF_TUNNEL_TOKEN` is set in `.env.prod`, it also starts profile `tunnel` (Cloudflare Tunnel → `nginx:80`).
- It stops the previous stack (`DEPLOY_CLEAN=1`), rebuilds app/web from source, and recreates containers (`FORCE_RECREATE=1`).
- It also runs `seed/init-logto.sh` (idempotent) by default.
- It blocks until reverse proxy and `/api/health` are reachable, and verifies tunnel → nginx when enabled.
- Prefer `npm run deploy:single-host` over raw `docker compose ... up -d` (the script also loads build overrides and health gates).
- Canonical production host is `https://www.userbank.tech`. Bare `userbank.tech` is 301-redirected at nginx; also add a Cloudflare **Bulk Redirect** (`userbank.tech/*` → `https://www.userbank.tech/$1`).
- Logto runs on dedicated subdomains (recommended): `https://auth.userbank.tech` (Experience/OIDC) and `https://admin.userbank.tech` (Admin Console). See **Cloudflare + subdomain setup** below.
- To skip Logto init for repeat deploys, use:

```bash
SKIP_INIT_LOGTO=1 npm run deploy:single-host
```

### Production Modes

Build from source (same-host repo checkout):

```bash
npm run deploy:single-host
```

Use prebuilt images (recommended for stable production deploys):

```bash
npm run deploy:single-host:image
```

Cloud mode (managed DB/Redis/Logto):

```bash
npm run deploy:cloud
```

Image versions are centralized in `.env.prod` via `*_IMAGE_REF` keys (for example `LOGTO_IMAGE_REF`, `POSTGRES_IMAGE_REF`, `REDIS_IMAGE_REF`, `NGINX_IMAGE_REF`, `NODE_IMAGE_REF`) so deployments stay explicit and reproducible.

For digest locking, replace image tags in `.env.prod` with `@sha256:<digest>` refs from your registry (see comments in `.env.prod.example`).

### Cloudflare + subdomain setup

Traffic path:

```text
Internet → Cloudflare Tunnel → nginx:80
  auth.userbank.tech  → logto:3001
  admin.userbank.tech → logto:3002
  www.userbank.tech   → web:80 + /api → app:3000
```

**Cloudflare DNS** (Proxied CNAME → `<tunnel-id>.cfargotunnel.com`):

| Hostname | Purpose |
|----------|---------|
| `www.userbank.tech` | UserBank SPA + API |
| `auth.userbank.tech` | Logto sign-in / OIDC |
| `admin.userbank.tech` | Logto Admin Console |

**Zero Trust → Tunnels → Public Hostname** (Service URL for all three): `http://nginx:80`

**`.env.prod` values** (then `bash scripts/deploy-single-host.sh`):

```env
LOGTO_PUBLIC_ENDPOINT=https://auth.userbank.tech
LOGTO_ADMIN_ENDPOINT=https://admin.userbank.tech
LOGTO_ISSUER=https://auth.userbank.tech/oidc
LOGTO_ENDPOINT=https://auth.userbank.tech
VITE_LOGTO_ENDPOINT=https://auth.userbank.tech
VITE_LOGTO_REDIRECT=https://www.userbank.tech/callback
VITE_LOGTO_POST_LOGOUT_REDIRECT=https://www.userbank.tech
LOGTO_AUDIENCE=https://www.userbank.tech/api
CORS_ORIGIN=https://www.userbank.tech
```

After changing Logto endpoints or `VITE_LOGTO_ENDPOINT`, recreate `logto` and **rebuild `web`**. Run `bash seed/init-logto.sh` to sync OAuth redirect URIs in the Logto DB.

Disable Cloudflare Access on `auth.*` / `admin.*` unless you add explicit bypass rules (Logto has its own admin login).

**Verify OIDC after deploy** (must not show `logto:3001`):

```bash
curl -s https://auth.userbank.tech/oidc/.well-known/openid-configuration | grep authorization_endpoint
# Expected: "authorization_endpoint":"https://auth.userbank.tech/oidc/auth"
```

First-time Admin setup: open `https://admin.userbank.tech/console/welcome` (not `/` alone).

**Admin Console `/api/*` returns 500:** Logto validates admin tokens by fetching `https://admin.userbank.tech/oidc/...` from inside the container. nginx must expose internal `:443` (self-signed cert in `docker/nginx/certs/`) and register network aliases `auth.userbank.tech` / `admin.userbank.tech` so the logto container reaches nginx, not the host. `logto` sets `NODE_TLS_REJECT_UNAUTHORIZED=0` for that internal hop only.

### Secret Management

The backend supports both plain env vars and `*_FILE` env vars (for mounted secret files).

Example:

```bash
LLM_API_KEY_FILE=/run/secrets/llm_api_key
REDIS_PASSWORD_FILE=/run/secrets/redis_password
```

When `*_FILE` is present, the app reads and uses the file content at startup.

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
│   ├── indexing/            # liteparse → split → embed → store pipeline
│   ├── chat/                # RAG retrieval + LLM streaming
│   └── health/              # Health check
├── app.ts                   # Fastify app setup
└── server.ts                # Entry point
```

## Architecture

1. **Upload:** POST a file → saved to temp dir → liteparse (native PDF parser) parses it → BullMQ job created
2. **Indexing Worker:** liteparse text → recursive chunking → batch embedding → PostgreSQL metadata + embeddings
3. **Chat:** Question embedding → cosine search + BM25 → reranker → LLM streaming via SSE
