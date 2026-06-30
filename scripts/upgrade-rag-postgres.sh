#!/usr/bin/env bash
set -euo pipefail

# Upgrade userbank-prod PostgreSQL to the custom image (pgvector + pg_textsearch).
# Reuses the existing postgres_data volume — no dump/restore when only the image changes.

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${1:-.env.prod}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "env file not found: $ENV_FILE" >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "docker compose plugin is not available" >&2
  exit 1
fi

compose_args=(--env-file "$ENV_FILE" -f "$COMPOSE_FILE" --profile full)

echo "Building RAG PostgreSQL image (pgvector + pg_textsearch)..."
docker compose "${compose_args[@]}" build postgres

echo "Recreating postgres container (postgres_data volume preserved)..."
docker compose "${compose_args[@]}" up -d postgres --force-recreate

echo "Waiting for postgres to accept connections..."
ready=false
for _ in $(seq 1 30); do
  if docker compose "${compose_args[@]}" exec -T postgres pg_isready -U postgres -d rag_backend >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 2
done

if [[ "$ready" != true ]]; then
  echo "postgres did not become ready in time" >&2
  docker compose "${compose_args[@]}" logs --tail=80 postgres
  exit 1
fi

echo "Ensuring extensions in rag_backend..."
docker compose "${compose_args[@]}" exec -T postgres \
  psql -U postgres -d rag_backend -v ON_ERROR_STOP=1 -c "ALTER SYSTEM SET shared_preload_libraries = 'pg_textsearch';"
docker compose "${compose_args[@]}" restart postgres

ready=false
for _ in $(seq 1 30); do
  if docker compose "${compose_args[@]}" exec -T postgres pg_isready -U postgres -d rag_backend >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 2
done

if [[ "$ready" != true ]]; then
  echo "postgres did not become ready after preload restart" >&2
  docker compose "${compose_args[@]}" logs --tail=80 postgres
  exit 1
fi

docker compose "${compose_args[@]}" exec -T postgres \
  psql -U postgres -d rag_backend -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS vector;"
docker compose "${compose_args[@]}" exec -T postgres \
  psql -U postgres -d rag_backend -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS pg_textsearch;"

echo "RAG PostgreSQL upgrade complete (data volume preserved)."
