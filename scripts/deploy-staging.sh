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
STAGING_NGINX_PORT="${STAGING_NGINX_PORT:-8081}"

# Shell exports win over .env.staging for deploy knobs (saved before load_env_file).
_SHELL_BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-}"
_SHELL_DEPLOY_CLEAN="${DEPLOY_CLEAN:-}"
_SHELL_FORCE_RECREATE="${FORCE_RECREATE:-}"
_SHELL_REBUILD_IMAGES="${REBUILD_IMAGES:-}"
_SHELL_REBUILD_POSTGRES="${REBUILD_POSTGRES:-}"
_SHELL_PROD_ENV_FILE="${PROD_ENV_FILE:-}"
_SHELL_GIT_PULL="${GIT_PULL:-}"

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

# Defaults apply only when unset in .env.staging; shell exports override the file.
: "${BUILD_FROM_SOURCE:=1}"
: "${DEPLOY_CLEAN:=1}"
: "${FORCE_RECREATE:=1}"
: "${REBUILD_IMAGES:=0}"
: "${REBUILD_POSTGRES:=1}"
: "${PROD_ENV_FILE:=.env.prod}"
: "${GIT_PULL:=0}"
[[ -n "$_SHELL_BUILD_FROM_SOURCE" ]] && BUILD_FROM_SOURCE="$_SHELL_BUILD_FROM_SOURCE"
[[ -n "$_SHELL_DEPLOY_CLEAN" ]] && DEPLOY_CLEAN="$_SHELL_DEPLOY_CLEAN"
[[ -n "$_SHELL_FORCE_RECREATE" ]] && FORCE_RECREATE="$_SHELL_FORCE_RECREATE"
[[ -n "$_SHELL_REBUILD_IMAGES" ]] && REBUILD_IMAGES="$_SHELL_REBUILD_IMAGES"
[[ -n "$_SHELL_REBUILD_POSTGRES" ]] && REBUILD_POSTGRES="$_SHELL_REBUILD_POSTGRES"
[[ -n "$_SHELL_PROD_ENV_FILE" ]] && PROD_ENV_FILE="$_SHELL_PROD_ENV_FILE"
[[ -n "$_SHELL_GIT_PULL" ]] && GIT_PULL="$_SHELL_GIT_PULL"

WEB_SOURCE_DIR="${WEB_SOURCE_DIR:-${PROJECT_DIR}/../userbank-web}"

if [[ "$GIT_PULL" == "1" ]]; then
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "GIT_PULL=1: fetching latest source..."
    git pull --ff-only
  else
    echo "Warning: GIT_PULL=1 but ${PROJECT_DIR} is not a git checkout." >&2
  fi
fi

if [[ "$BUILD_FROM_SOURCE" == "1" && ! -d "$WEB_SOURCE_DIR" ]]; then
  echo "web source directory not found: ${WEB_SOURCE_DIR}" >&2
  echo "Set WEB_SOURCE_DIR or set BUILD_FROM_SOURCE=0 with prebuilt images." >&2
  exit 1
fi

git_head="unknown"
if git rev-parse --short HEAD >/dev/null 2>&1; then
  git_head="$(git rev-parse --short HEAD)"
fi

echo "Deploy: staging"
echo "  source: ${PROJECT_DIR} @ ${git_head}"
echo "  DEPLOY_CLEAN=$DEPLOY_CLEAN FORCE_RECREATE=$FORCE_RECREATE BUILD_FROM_SOURCE=$BUILD_FROM_SOURCE REBUILD_IMAGES=$REBUILD_IMAGES REBUILD_POSTGRES=$REBUILD_POSTGRES"
if [[ "$BUILD_FROM_SOURCE" != "1" ]]; then
  echo "  Warning: BUILD_FROM_SOURCE=0 — app-stag will NOT be rebuilt from this directory." >&2
fi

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

if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  export GIT_SHA="$git_head"
  export BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  build_args=(build app-stag web-stag)
  if [[ "$REBUILD_IMAGES" == "1" ]]; then
    build_args+=(--no-cache)
  fi
  echo "Building staging images from current source (${git_head}, ${BUILD_TIME})..."
  docker compose "${compose_args[@]}" "${build_args[@]}"
fi

up_args=(-d)
if [[ "$FORCE_RECREATE" == "1" ]]; then
  up_args+=(--force-recreate)
fi

echo "Starting staging stack..."
docker compose "${compose_args[@]}" up "${up_args[@]}"

verify_app_stag_migration() {
  local logs
  sleep 3
  logs="$(docker compose "${compose_args[@]}" logs --tail=120 app-stag 2>&1 || true)"
  if echo "$logs" | grep -qE 'vector-only-v[23]|replacing embedding_vector|embedding_vector backfill:|force recreating embedding_vector'; then
    echo "  app-stag migration marker OK (new vector migration code)"
    return 0
  fi
  if echo "$logs" | grep -q 'invalid input syntax for type halfvec'; then
    echo "  app-stag is still running OLD migration code (halfvec error)." >&2
    echo "  Fix: git pull on the server, then rerun with REBUILD_IMAGES=1:" >&2
    echo "    GIT_PULL=1 REBUILD_IMAGES=1 bash scripts/deploy-staging.sh" >&2
    return 1
  fi
  echo "  Warning: could not confirm new migration code in app-stag logs (container may still be starting)." >&2
  return 0
}

if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  verify_app_stag_migration || true
fi

echo "Waiting for staging API health gate..."
if ! wait_http "http://127.0.0.1:${STAGING_NGINX_PORT}/api/health" 180; then
  echo "Staging API health check timed out (180s)" >&2
  echo "Run diagnostics and paste output for support:" >&2
  echo "  bash scripts/staging-diagnostics.sh" >&2
  bash scripts/staging-diagnostics.sh || true
  exit 1
fi

echo "Current service status:"
docker compose "${compose_args[@]}" ps

echo "Done."
echo ""
echo "Staging URL: https://test.userbank.tech"
echo "Teardown:    scripts/teardown-staging.sh"
echo "Diagnostics: bash scripts/staging-diagnostics.sh"
