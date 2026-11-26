# AGENTS

This monorepo contains the User Bank API, web application, RAG service, local ingest tool, and Hong Kong edge deployment. The components are independently built and deployed from one Git history.

## Start here

- Read [README.md](README.md) for the component layout, development commands, and branch workflow.
- Read the component-local `AGENTS.md` and `README.md` before changing that component.
- Work on `dev` for feature integration and UAT changes. Preserve the existing production flow for `main`.
- Keep component dependencies, lockfiles, and build systems independent. Do not introduce a root package workspace without a separate migration decision.

## Components

- `apps/api`: Node.js 24 API. Read `apps/api/AGENTS.md`, `apps/api/API.md`, and the environment examples before changing code or configuration.
- `apps/web`: React and Vite frontend. Read `apps/web/README.md` and inspect its package scripts.
- `services/rag`: Python retrieval service. Read `services/rag/README.md` and preserve the embedding and reranking contracts that production data depends on.
- `tools/ingest`: Python and React local ingest tooling. Read `tools/ingest/README.md`.
- `apps/edge-hk`: Hong Kong edge host. Read `apps/edge-hk/README.md` and `.env.example` before changing tunnel, WireGuard, search egress, or cutover behavior.

## Monorepo conventions

- Run commands from the affected component directory.
- Keep API Compose and deployment scripts under `apps/api` during the baseline migration. Cross-component contexts use `../../apps/web` and `../../services/rag`.
- Update the owning component when a contract or environment path changes.
- Do not commit local environment files, credentials, model files, dependency directories, build output, or ingest output.
- Do not rewrite historical planning documents when only current setup paths have changed.

## Verification

Verify the affected component and any cross-component path it changes. For the baseline migration, run the API, web, Python, edge-shell, and Compose checks described in [README.md](README.md).
