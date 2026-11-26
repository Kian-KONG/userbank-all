# AGENTS

This repository is a Node 24 / TypeScript / ESM API for User Bank (auth, persona, LLM chat) with optional remote RAG. Data is stored in PostgreSQL.

## Start Here

- Read [README.md](README.md) for setup, local workflow, and the high-level architecture.
- Read [API.md](API.md) for endpoint contracts and SSE response behavior.
- Read [.env.example](.env.example) (local), [.env.prod.example](.env.prod.example) (production), and [.env.test.example](.env.test.example) (UAT) before changing configuration.
- Check [package.json](package.json) for the authoritative runtime version and scripts.
- Use [docker-compose.infra.yml](docker-compose.infra.yml) for local infra (Postgres + Logto). [docker-compose.yml](docker-compose.yml) also builds `apps/web` from this monorepo.

## Commands

- Install: `npm install`
- Start local infra: `docker compose -f docker-compose.infra.yml up -d`
- Run in dev: `npm run dev`
- Build: `npm run build`
- Typecheck: `npm run lint`

## Architecture Boundaries

- [src/app.ts](src/app.ts): Fastify app wiring and route registration.
- [src/server.ts](src/server.ts): startup checks (DB required; storage/RAG optional) and graceful shutdown.
- [src/config/env.ts](src/config/env.ts): single source of truth for environment parsing and validation.
- [src/plugins/db.ts](src/plugins/db.ts), [src/plugins/httpClient.ts](src/plugins/httpClient.ts): shared infrastructure primitives.
- [src/modules/chat](src/modules/chat), [src/modules/persona](src/modules/persona), [src/modules/knowledge](src/modules/knowledge), [src/modules/product](src/modules/product): HTTP-facing feature modules.
- [src/modules/rag/rag.client.ts](src/modules/rag/rag.client.ts): optional `services/rag` retrieve client (`RAG_SERVICE_URL`).
- [src/modules/skills](src/modules/skills): startup-loaded skill registry extensions.

## Repo Conventions

- Keep TypeScript source in native ESM style. Imports in `.ts` files use `.js` suffixes.
- Keep route files thin. Put non-trivial behavior in services, helpers, or clients.
- Add new environment variables in [src/config/env.ts](src/config/env.ts) and document them in the matching `.env*.example` files.
- Reuse the existing DB and HTTP client plugins instead of introducing parallel clients.
- Knowledge HTTP upload is disabled by default (`KNOWLEDGE_UPLOAD_ENABLED=false`); indexing belongs in `services/rag`.
- If you add a new skill module under [src/modules/skills](src/modules/skills), register it via the side-effect imports in [src/server.ts](src/server.ts).

## Environment Pitfalls

- Node is pinned to 24.x.
- PostgreSQL is required to boot; Redis is not used.
- Embedding + LLM share `BOSCH_AIGC_API_KEY` (optional per-client overrides).
- Empty `RAG_SERVICE_URL` means chat is LLM-only.
- Chat web_search is DeepSeek (direct, CN-hosted), then Tavily, then Exa, then HK DDG (`SEARCH_HTTPS_PROXY=http://10.66.0.1:3128` applies to Tavily/Exa only). Put `DEEPSEEK_API_KEY` / `TAVILY_API_KEY` / `EXA_API_KEY` in `.env.test` (UAT) or `.env.prod` (Hangzhou). Do not set global `HTTP_PROXY`. Do not use Bing.
