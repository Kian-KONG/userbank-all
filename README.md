# Userbank

`userbank` is the monorepo for the User Bank API, web application, retrieval service, local ingest tool, and Hong Kong edge deployment. Each component keeps its own dependencies, lockfile, tests, and build process.

## Repository layout

| Path | Component | Runtime |
| --- | --- | --- |
| `apps/api` | User Bank API, authentication, persona, chat, knowledge metadata | Node.js 24, TypeScript, Fastify |
| `apps/web` | User Bank browser UI | React, TypeScript, Vite |
| `services/rag` | Embedding, retrieval, reranking, indexing, and vision service backed by Qdrant | Python, FastAPI |
| `tools/ingest` | Local document ingest console | Python, FastAPI, React |
| `apps/edge-hk` | Hong Kong edge host for Cloudflare Tunnel, WireGuard, search egress, and HZ cutover | Docker Compose, Bash |

## Development branch

Use `dev` for feature integration and UAT work. Promotion follows the existing component deployment process, with `main` retained for production-ready code.

Create the shared integration branch from the monorepo baseline:

```bash
git switch -c dev
```

Component-specific feature branches should branch from `dev` and merge back into it.

## Component workflows

### API

```bash
cd apps/api
cp .env.example .env
npm install
docker compose -f docker-compose.infra.yml up -d
npm run dev
```

Checks:

```bash
npm run lint
npm test
npm run build
```

API Compose files remain under `apps/api`. Paths in those files are relative to that directory and reference `../../apps/web` and `../../services/rag` inside this monorepo.

### Web

```bash
cd apps/web
cp .env.example .env
npm install
npm run dev
```

Checks:

```bash
npm run lint
npm test
npm run build
```

### RAG

```bash
cd services/rag
cp .env.example .env
make rag-up
make rag-download-embed
make rag-run
```

Tests:

```bash
make rag-test
```

### Hong Kong edge

```bash
cd apps/edge-hk
make env
# Edit .env, then run on the HK host:
make up
```

No secret tokens are included in the repository. WireGuard setup and cutover commands remain in the [edge-hk runbook](apps/edge-hk/README.md). Local checks:

```bash
find scripts -type f -name '*.sh' -exec bash -n {} \;
docker compose --env-file .env config --quiet
```

### Local ingest

```bash
cd tools/ingest
cp .env.example .env
make install
make serve
```

Optional web UI:

```bash
cd web
npm install
npm run dev
```

Checks:

```bash
make check
```

## Local configuration and generated files

Commit `.env*.example` files. Do not commit `.env`, `.env.prod`, `.env.test`, credentials, model files, ingest output, dependency directories, or build output. The root `.gitignore` protects those paths across all components in addition to each component's existing ignore rules.

## Migration status

The API, web, RAG, local ingest, and Hong Kong edge histories were imported from their original repositories with `git subtree`. The original repositories remain unchanged and can be used as the rollback source until the monorepo deployment has been verified in UAT.

Multimodal PDF parsing, model changes, and HC re-embedding remain follow-up work after this baseline migration.
