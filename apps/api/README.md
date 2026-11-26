# RAG Backend

Fastify + PostgreSQL API for User Bank: auth, persona, and LLM chat streaming. Optional remote RAG via `RAG_SERVICE_URL` (`services/rag`). Data lives in local Postgres — no Redis/BullMQ required.

## Tech Stack

- **Runtime:** Node.js 24, TypeScript, ESM
- **Web:** Fastify + plugins (multipart, cors, rate-limit)
- **Database:** PostgreSQL via Drizzle ORM
- **AI:** Bosch AIGC for embedding + LLM; optional `services/rag` for retrieve

## Prerequisites

- Node.js 24.x
- PostgreSQL
- Bosch AIGC API key (`BOSCH_AIGC_API_KEY`)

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
| `.env.test` | UAT ECS (`cp .env.test.example .env.test`) |

Copy the template for your environment and fill in API keys and endpoints.

Key slim-mode knobs:

```bash
KNOWLEDGE_UPLOAD_ENABLED=false   # HTTP upload off; SSH → userbank-rag
RAG_SERVICE_URL=                 # empty = LLM-only chat
POSTGRES_IMAGE_REF=postgres:17.5-alpine
```

If you are upgrading from an older deployment with legacy rows missing `group_id`, you can set `LEGACY_DEFAULT_GROUP_ID` once to run a controlled startup backfill.

For mirror/source configuration in different regions (cn/aliyun/global), see [docs/SOURCE-MIRRORS.md](docs/SOURCE-MIRRORS.md).

Optional RAG sidecar (Qdrant + `services/rag`): see [docs/rag-local-setup.md](docs/rag-local-setup.md).

## Development

```bash
npm run dev
```

Server starts at `http://localhost:3000`.

## Testing

```bash
npm run test
```

## Build & Production

```bash
npm run build
npm start
```

## Single-Host Deployment (Docker Compose)

For ECS-style deployment where all services run on one host (PostgreSQL, Logto, API, Web):

```bash
npm run deploy:single-host
```

Notes:

- Default deploy is a **rolling update** (`ROLLING_UPDATE=1`): recreates `app2` → `app` → nginx → `web` while postgres/logto stay up. No new secrets required in `.env.prod`.
- Escape hatch (full downtime recreate): `ROLLING_UPDATE=0 DEPLOY_CLEAN=1 bash scripts/deploy-single-host.sh`
- Profile `full` starts `postgres`, `postgres-logto`, `logto`, `app`, `app2`, `web`, and `nginx` from `docker-compose.prod.yml` (plain Postgres, no Redis).
- **Production edge (recommended):** run Cloudflare Tunnel on the Hong Kong host via the separate `userbank-edge-hk` repository (WireGuard → this host's `nginx:80`). Set `ENABLE_TUNNEL=0` in `.env.prod`.
- Pure cutover (no app rebuild): `bash scripts/cutover-hk-edge.sh` or `npm run cutover:hk-edge` — stops colocated tunnel and prints CF / HK checklist.
- Legacy same-host tunnel: when `ENABLE_TUNNEL=auto` and `CF_TUNNEL_TOKEN` is set, profile `tunnel` starts on this host (`Cloudflare Tunnel → nginx:80`). Prefer HK edge instead if mainland→CF is unstable.
- It stops the previous stack (`DEPLOY_CLEAN=1`), rebuilds app/web from source, and recreates containers (`FORCE_RECREATE=1`).
- It also runs `seed/init-logto.sh` (idempotent) by default.
- It blocks until reverse proxy and `/api/health` are reachable, and verifies tunnel → nginx when the local tunnel profile is enabled.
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

Cloud mode (managed DB/Logto):

```bash
npm run deploy:cloud
```

Image versions are centralized in `.env.prod` via `*_IMAGE_REF` keys (for example `LOGTO_IMAGE_REF`, `POSTGRES_IMAGE_REF`, `NGINX_IMAGE_REF`, `NODE_IMAGE_REF`) so deployments stay explicit and reproducible.

For digest locking, replace image tags in `.env.prod` with `@sha256:<digest>` refs from your registry (see comments in `.env.prod.example`).

### Cloudflare + subdomain setup

Traffic path (recommended — HK edge):

```text
Internet → Cloudflare → cloudflared (HK, userbank-edge-hk)
  → WireGuard → mainland nginx:80
    auth.userbank.tech  → logto:3001
    admin.userbank.tech → logto:3002
    www.userbank.tech   → web:80 + /api → app:3000
```

See `../userbank-edge-hk/README.md` for WireGuard templates and `./scripts/up.sh`.

Bosch LLM, OSS, and SMTP stay on Hangzhou public egress. Chat **web_search** uses DeepSeek Search (CN-hosted, direct), then Tavily, then Exa (both via HK CONNECT `10.66.0.1:3128`), then DDG HTML:

```bash
DEEPSEEK_API_KEY=...
TAVILY_API_KEY=...
EXA_API_KEY=...
SEARCH_HTTPS_PROXY=http://10.66.0.1:3128
DDG_HTML_URL=http://10.66.0.1:8889
AGENT_TOOLS_ENABLED=true
```

Put keys in `.env.test` (UAT) or `.env.prod` (Hangzhou). Do not commit them.

Check from the API container:

```bash
curl -s https://ifconfig.me
curl -sS 'http://10.66.0.1:8889/search?q=skynomad+%E5%B0%8F%E7%B1%B3%E6%BE%8E%E7%A8%8B&format=json' | head
```

Legacy same-host path:

```text
Internet → Cloudflare Tunnel (this host) → nginx:80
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
BOSCH_AIGC_API_KEY_FILE=/run/secrets/bosch_aigc_api_key
```

When `*_FILE` is present, the app reads and uses the file content at startup.

## API Endpoints

### GET /health
Health check. Database is required; storage and RAG are optional.

### POST /chat
Send a question and receive a streaming SSE response (persona + optional remote RAG + LLM).

### Knowledge
List/read/soft-delete remain available. HTTP upload/index is disabled by default (`KNOWLEDGE_UPLOAD_ENABLED=false`); use SSH → userbank-rag.

## Project Structure

```
src/
├── config/
│   └── env.ts              # Zod-validated environment variables
├── plugins/
│   ├── db.ts                # Drizzle ORM setup & schema
│   └── httpClient.ts        # Unified fetch wrapper with retry/timeout
├── modules/
│   ├── knowledge/           # Document list/read/soft-delete
│   ├── chat/                # Persona context + LLM streaming
│   ├── rag/                 # Optional services/rag client
│   └── health/              # Health check
├── app.ts                   # Fastify app setup
└── server.ts                # Entry point
```

## Architecture

1. **Chat:** Load persona/memory from Postgres → optional `ragRetrieve` if `RAG_SERVICE_URL` is set → LLM streaming via SSE
2. **Knowledge:** Metadata in Postgres; HTTP upload disabled on this rollback branch
3. **Deploy:** Plain `postgres:17.5-alpine` + Logto + app + web + nginx (no Redis)

## Local vector import (userbank-local → api → rag)

```bash
# compose profile
docker compose --profile rag up -d qdrant rag

# env
RAG_SERVICE_URL=http://127.0.0.1:8760
SURVEY_IMPORT_SECRET=dev-secret
EMBEDDING_MODEL=qwen3-embedding:0.6b

# endpoint
POST /knowledge/import-vectors?groupId=<org>
Header: x-survey-import-secret: <SURVEY_IMPORT_SECRET>
```

Python `userbank-rag` (llama-cpp + GGUF) lives at `services/rag` in this monorepo; build context is `../../services/rag`.
