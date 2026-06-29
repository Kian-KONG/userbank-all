# AGENTS

This repository is a Node 24 / TypeScript / ESM RAG backend built with Fastify, BullMQ, and PostgreSQL.

## Start Here

- Read [README.md](README.md) for setup, local workflow, and the high-level architecture.
- Read [API.md](API.md) for endpoint contracts and SSE response behavior.
- Read [.env.example](.env.example) (local dev), [.env.prod.example](.env.prod.example) (production), and [.env.staging.example](.env.staging.example) (staging) before changing configuration or startup behavior.
- Check [package.json](package.json) for the authoritative runtime version and scripts.
- Use [docker-compose.infra.yml](docker-compose.infra.yml) for local infra. Avoid assuming [docker-compose.yml](docker-compose.yml) is self-contained; it also references a sibling web app.

## Commands

- Install: `npm install`
- Start local infra: `docker compose -f docker-compose.infra.yml up -d`
- Run in dev: `npm run dev`
- Build: `npm run build`
- Typecheck: `npm run lint`

There is no test script in [package.json](package.json). For validation, prefer `npm run lint` and `npm run build` for touched backend changes.

## Architecture Boundaries

- [src/app.ts](src/app.ts): Fastify app wiring and route registration.
- [src/server.ts](src/server.ts): startup checks, worker startup, skill registration side effects, and graceful shutdown.
- [src/config/env.ts](src/config/env.ts): single source of truth for environment parsing and validation.
- [src/plugins/db.ts](src/plugins/db.ts), [src/plugins/queue.ts](src/plugins/queue.ts), [src/plugins/httpClient.ts](src/plugins/httpClient.ts): shared infrastructure primitives.
- [src/modules/documents](src/modules/documents), [src/modules/chat](src/modules/chat), [src/modules/persona](src/modules/persona), [src/modules/product](src/modules/product): HTTP-facing feature modules.
- [src/modules/indexing](src/modules/indexing): liteparse (PDF) parse, chunking, embedding, and vector storage pipeline.
- [src/modules/skills](src/modules/skills): startup-loaded skill registry extensions.

## Repo Conventions

- Keep TypeScript source in native ESM style. Imports in `.ts` files use `.js` suffixes.
- Keep route files thin. Put non-trivial behavior in services, helpers, or clients.
- Add new environment variables in [src/config/env.ts](src/config/env.ts) and document them in [.env.example](.env.example), [.env.prod.example](.env.prod.example), and [.env.staging.example](.env.staging.example) as appropriate.
- Reuse the existing plugins for DB, Redis/BullMQ, and HTTP calls instead of introducing parallel clients.
- Preserve the current startup model: the server fails fast when required infrastructure or env vars are missing.
- Keep indexing flow changes inside the queue/worker pipeline rather than doing heavy work directly in request handlers.
- If you add a new skill module under [src/modules/skills](src/modules/skills), register it via the side-effect imports in [src/server.ts](src/server.ts).

## Environment Pitfalls

- Node is pinned to 24.x.
- PostgreSQL stores relational data, knowledge chunk metadata, and embedding JSON; cosine search runs in-process from a startup-loaded index.
- `VECTOR_STORE_DIMENSION` must match the embedding model output dimension.
- Local startup effectively requires PostgreSQL, Redis, and MinIO because [src/server.ts](src/server.ts) checks all three before listening.
- Embedding, reranker, and LLM API keys are required by [src/config/env.ts](src/config/env.ts) (single Bosch AIGC key via `BOSCH_AIGC_API_KEY`).

## Good Reference Files

- [src/config/env.ts](src/config/env.ts)
- [src/plugins/db.ts](src/plugins/db.ts)
- [src/modules/documents/document.routes.ts](src/modules/documents/document.routes.ts)
- [src/modules/chat/chat.service.ts](src/modules/chat/chat.service.ts)
- [src/modules/indexing/indexing.worker.ts](src/modules/indexing/indexing.worker.ts)