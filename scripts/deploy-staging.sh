#!/usr/bin/env bash
set -euo pipefail

# ====================================================================
# deploy-staging.sh — Staging deployment (aligned with single-host pattern)
# ====================================================================
# Self-contained staging stack on the production Docker network.
# Shares postgres, redis, logto from userbank-prod.
#
# Prerequisites (one-time):
#   1. Cloudflare Tunnel → Public Hostname: test.userbank.tech → nginx-stag:80
#   2. Logto Admin Console → Application → add URIs:
#        Redirect:           https://test.userbank.tech/callback
#        Post Sign-out:      https://test.userbank.tech
# ====================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

COMPOSE_FILE="docker-compose.stag.yml"
WEB_SOURCE_DIR="${WEB_SOURCE_DIR:-${PROJECT_DIR}/../userbank-web}"
STAGING_NGINX_PORT="${STAGING_NGINX_PORT:-8081}"

# Reuse single-host knobs
BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-1}"
DEPLOY_CLEAN="${DEPLOY_CLEAN:-1}"
FORCE_RECREATE="${FORCE_RECREATE:-1}"
REBUILD_IMAGES="${REBUILD_IMAGES:-0}"
# When shared prod postgres lacks pgvector/pg_textsearch, rebuild the prod postgres service in-place.
REBUILD_POSTGRES="${REBUILD_POSTGRES:-1}"
PROD_ENV_FILE="${PROD_ENV_FILE:-.env.prod}"

load_env_file() {
  local env_file="$1" line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#"${line%%[![:space:]]*}"}"
    if [[ -z "$line" || "$line" == \#* ]]; then continue; fi
    if [[ ! "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
      echo "Invalid .env line in ${env_file}: $line" >&2
      exit 1
    fi
    key="${line%%=*}"
    value="${line#*=}"
    if [[ "$value" =~ ^\".*\"$ ]]; then value="${value:1:${#value}-2}"; fi
    if [[ "$value" =~ ^\'.*\'$ ]]; then value="${value:1:${#value}-2}"; fi
    export "$key=$value"
  done < "$env_file"
}

wait_http() {
  local url="$1" timeout_seconds="$2" started_at now
  started_at="$(date +%s)"
  while true; do
    if curl -fsS "$url" >/dev/null 2>&1; then return 0; fi
    now="$(date +%s)"
    if (( now - started_at >= timeout_seconds )); then return 1; fi
    sleep 2
  done
}

verify_shared_prod_postgres_extensions() {
  local cid missing
  cid="$(docker ps -qf 'name=userbank-prod-postgres' | head -1)"
  if [[ -z "$cid" ]]; then
    echo "Warning: prod postgres container not found; skipping extension check." >&2
    echo "  Run deploy-single-host.sh on prod first (full profile)." >&2
    return 0
  fi

  missing="$(docker exec "$cid" psql -U postgres -d rag_backend -t -A -c \
    "SELECT string_agg(ext, ',') FROM (
       SELECT unnest(ARRAY['vector','pg_textsearch']) AS ext
       EXCEPT
       SELECT extname FROM pg_extension
     ) AS missing")"

  if [[ -n "${missing// /}" ]]; then
    echo "Shared prod PostgreSQL is missing extensions: ${missing}" >&2
    return 1
  fi

  echo "  shared prod postgres extensions OK (vector, pg_textsearch)"
  return 0
}

ensure_shared_prod_postgres_ready() {
  if verify_shared_prod_postgres_extensions; then
    return 0
  fi

  if [[ "$REBUILD_POSTGRES" != "1" ]]; then
    echo "Set REBUILD_POSTGRES=1 to upgrade shared prod postgres in-place (preserves volume), or run:" >&2
    echo "  bash scripts/upgrade-rag-postgres.sh ${PROD_ENV_FILE}" >&2
    return 1
  fi

  local env_file="$PROD_ENV_FILE"
  if [[ ! -f "$env_file" ]]; then
    if [[ -f .env.staging ]]; then
      echo "Warning: ${PROD_ENV_FILE} not found; using .env.staging for postgres upgrade (DB_PASSWORD must match prod)." >&2
      env_file=".env.staging"
    else
      echo "${PROD_ENV_FILE} is required to upgrade shared prod postgres." >&2
      return 1
    fi
  fi

  echo "Upgrading shared prod PostgreSQL (custom image, volume preserved)..."
  bash scripts/upgrade-rag-postgres.sh "$env_file"

  if ! verify_shared_prod_postgres_extensions; then
    echo "PostgreSQL upgrade finished but extensions are still missing." >&2
    return 1
  fi

  return 0
}

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not installed" >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "docker compose plugin is not available" >&2
  exit 1
fi

if [[ ! -f .env.staging ]]; then
  if [[ -f .env.staging.example ]]; then
    cp .env.staging.example .env.staging
    echo "Created .env.staging from .env.staging.example. Fill required values and re-run." >&2
  else
    echo ".env.staging is missing in ${PROJECT_DIR}" >&2
  fi
  exit 1
fi

load_env_file .env.staging

if [[ "$BUILD_FROM_SOURCE" == "1" && ! -d "$WEB_SOURCE_DIR" ]]; then
  echo "web source directory not found: ${WEB_SOURCE_DIR}" >&2
  echo "Set WEB_SOURCE_DIR or set BUILD_FROM_SOURCE=0 with prebuilt images." >&2
  exit 1
fi

echo "Deploy: staging"
echo "  DEPLOY_CLEAN=$DEPLOY_CLEAN FORCE_RECREATE=$FORCE_RECREATE BUILD_FROM_SOURCE=$BUILD_FROM_SOURCE REBUILD_POSTGRES=$REBUILD_POSTGRES"

if ! ensure_shared_prod_postgres_ready; then
  exit 1
fi

compose_args=(--env-file .env.staging -f "$COMPOSE_FILE")

if [[ "$DEPLOY_CLEAN" == "1" ]]; then
  echo "Stopping previous staging stack..."
  docker compose "${compose_args[@]}" down --remove-orphans 2>/dev/null || true
fi

if [[ "$REBUILD_IMAGES" == "1" && "$BUILD_FROM_SOURCE" == "1" ]]; then
  echo "Removing local staging images for clean rebuild..."
  docker rmi "${APP_STAG_IMAGE_REF:-userbank/api:staging}" "${WEB_STAG_IMAGE_REF:-userbank/web:staging}" 2>/dev/null || true
fi

up_args=(-d)
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  up_args+=(--build)
fi
if [[ "$FORCE_RECREATE" == "1" ]]; then
  up_args+=(--force-recreate)
fi

echo "Starting staging stack..."
docker compose "${compose_args[@]}" up "${up_args[@]}"

echo "Waiting for staging API health gate..."
if ! wait_http "http://127.0.0.1:${STAGING_NGINX_PORT}/api/health" 180; then
  echo "Staging API health check timed out (180s)" >&2
  docker compose "${compose_args[@]}" logs --tail=80 app-stag web-stag nginx-stag
  exit 1
fi

echo "Current service status:"
docker compose "${compose_args[@]}" ps

echo "Done."
echo ""
echo "Staging URL: https://test.userbank.tech"
echo "Teardown:    scripts/teardown-staging.sh"
