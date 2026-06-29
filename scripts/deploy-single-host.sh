#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

COMPOSE_FILE="docker-compose.prod.yml"
BUILD_FILE="docker-compose.prod.build.yml"
DEPLOY_PROFILE="${DEPLOY_PROFILE:-full}"
BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-1}"
# Stop old containers before redeploy (keeps volumes).
DEPLOY_CLEAN="${DEPLOY_CLEAN:-1}"
# Recreate containers even when image tag is unchanged.
FORCE_RECREATE="${FORCE_RECREATE:-1}"
# Remove local app/web images before build (forces fresh image layers).
REBUILD_IMAGES="${REBUILD_IMAGES:-0}"
# Rebuild RAG PostgreSQL image (pgvector + pg_textsearch) on full-profile deploy.
REBUILD_POSTGRES="${REBUILD_POSTGRES:-1}"
# auto = start tunnel when CF_TUNNEL_TOKEN is set; 1 = force; 0 = disable
ENABLE_TUNNEL="${ENABLE_TUNNEL:-auto}"

load_env_file() {
  local env_file="$1"
  local line key value

  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#"${line%%[![:space:]]*}"}"

    if [[ -z "$line" || "$line" == \#* ]]; then
      continue
    fi

    if [[ ! "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
      echo "Invalid .env line: $line" >&2
      exit 1
    fi

    key="${line%%=*}"
    value="${line#*=}"

    if [[ "$value" =~ ^\".*\"$ ]]; then
      value="${value:1:${#value}-2}"
    elif [[ "$value" =~ ^\'.*\'$ ]]; then
      value="${value:1:${#value}-2}"
    fi

    export "$key=$value"
  done < "$env_file"
}

should_enable_tunnel() {
  case "$ENABLE_TUNNEL" in
    1|true|yes) return 0 ;;
    0|false|no) return 1 ;;
    auto)
      [[ -n "${CF_TUNNEL_TOKEN:-}" ]]
      ;;
    *)
      echo "Invalid ENABLE_TUNNEL=$ENABLE_TUNNEL (use auto, 1, or 0)" >&2
      exit 1
      ;;
  esac
}

build_profile_args() {
  PROFILE_ARGS=(--profile "$DEPLOY_PROFILE")
  if should_enable_tunnel; then
    PROFILE_ARGS+=(--profile tunnel)
  fi
}

validate_logto_env() {
  if [[ "$DEPLOY_PROFILE" != "full" ]]; then
    return 0
  fi

  local public_endpoint="${LOGTO_PUBLIC_ENDPOINT:-${LOGTO_ENDPOINT:-}}"
  local admin_endpoint="${LOGTO_ADMIN_ENDPOINT:-}"
  local issuer="${LOGTO_ISSUER:-}"

  if [[ -z "$public_endpoint" || "$public_endpoint" == http://localhost/* ]]; then
    echo "LOGTO_PUBLIC_ENDPOINT (or LOGTO_ENDPOINT) must be your public https URL, e.g. https://auth.userbank.tech" >&2
    exit 1
  fi

  if [[ -z "$admin_endpoint" || "$admin_endpoint" == http://localhost/* ]]; then
    echo "LOGTO_ADMIN_ENDPOINT must be your public https URL, e.g. https://admin.userbank.tech" >&2
    exit 1
  fi

  if [[ -z "$issuer" || "$issuer" == http://localhost/* ]]; then
    echo "LOGTO_ISSUER must be your public issuer, e.g. https://auth.userbank.tech/oidc" >&2
    exit 1
  fi

  if [[ "$issuer" != "${public_endpoint%/}/oidc" ]]; then
    echo "Warning: LOGTO_ISSUER should be \${LOGTO_PUBLIC_ENDPOINT}/oidc (got issuer=$issuer, endpoint=$public_endpoint)." >&2
  fi
}

wait_http() {
  local url="$1"
  local timeout_seconds="$2"
  local started_at now
  started_at="$(date +%s)"

  while true; do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi

    now="$(date +%s)"
    if (( now - started_at >= timeout_seconds )); then
      return 1
    fi

    sleep 2
  done
}

verify_rag_postgres_extensions() {
  local missing
  missing="$(docker compose "${compose_args[@]}" --profile full exec -T postgres \
    psql -U postgres -d rag_backend -t -A -c \
    "SELECT string_agg(ext, ',') FROM (
       SELECT unnest(ARRAY['vector','pg_textsearch']) AS ext
       EXCEPT
       SELECT extname FROM pg_extension
     ) AS missing")"

  if [[ -n "${missing// /}" ]]; then
    echo "RAG PostgreSQL is missing extensions: ${missing}" >&2
    echo "Ensure postgres uses userbank-postgres:17-pgvector-pgtextsearch and re-run deploy." >&2
    return 1
  fi

  echo "  postgres extensions OK (vector, pg_textsearch)"
  return 0
}

build_rag_postgres_if_needed() {
  if [[ "$DEPLOY_PROFILE" != "full" ]]; then
    return 0
  fi

  if [[ "$REBUILD_POSTGRES" != "1" ]]; then
    echo "Skipping PostgreSQL image build (REBUILD_POSTGRES=$REBUILD_POSTGRES)"
    return 0
  fi

  echo "Building RAG PostgreSQL image (pgvector + pg_textsearch)..."
  docker compose "${compose_args[@]}" --profile full build postgres
}

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not installed" >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "docker compose plugin is not available" >&2
  exit 1
fi

if [[ ! -f .env.prod ]]; then
  if [[ -f .env.prod.example ]]; then
    cp .env.prod.example .env.prod
    echo "Created .env.prod from .env.prod.example. Fill required values and re-run." >&2
  else
    echo ".env.prod is missing" >&2
  fi
  exit 1
fi

load_env_file .env.prod
build_profile_args
validate_logto_env

compose_args=(--env-file .env.prod -f "$COMPOSE_FILE")
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  if [[ -z "${VITE_LOGTO_ENDPOINT:-}" ]]; then
    if [[ -n "${LOGTO_PUBLIC_ENDPOINT:-${LOGTO_ENDPOINT:-}}" ]]; then
      export VITE_LOGTO_ENDPOINT="${LOGTO_PUBLIC_ENDPOINT:-${LOGTO_ENDPOINT:-}}"
    elif [[ "$DEPLOY_PROFILE" == "cloud" ]]; then
      export VITE_LOGTO_ENDPOINT="https://auth.userbank.tech"
    else
      export VITE_LOGTO_ENDPOINT="/logto"
    fi
  fi

  if [[ ! -d "${WEB_SOURCE_DIR:-../userbank-web}" ]]; then
    echo "web source directory not found: ${WEB_SOURCE_DIR:-../userbank-web}" >&2
    echo "Set WEB_SOURCE_DIR or use BUILD_FROM_SOURCE=0 with prebuilt WEB_IMAGE_REF." >&2
    exit 1
  fi
  compose_args+=(-f "$BUILD_FILE")
fi

profiles_label="$DEPLOY_PROFILE"
if should_enable_tunnel; then
  profiles_label="$profiles_label,tunnel"
fi

echo "Deploy profiles: $profiles_label"
echo "  DEPLOY_CLEAN=$DEPLOY_CLEAN FORCE_RECREATE=$FORCE_RECREATE REBUILD_IMAGES=$REBUILD_IMAGES REBUILD_POSTGRES=$REBUILD_POSTGRES"

if [[ "$DEPLOY_CLEAN" == "1" ]]; then
  echo "Stopping previous stack (volumes preserved)..."
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" down --remove-orphans || true
fi

if [[ "$REBUILD_IMAGES" == "1" && "$BUILD_FROM_SOURCE" == "1" ]]; then
  echo "Removing local app/web images for a clean rebuild..."
  docker rmi "${APP_IMAGE_REF:-userbank/api:local}" "${WEB_IMAGE_REF:-userbank/web:local}" 2>/dev/null || true
fi

build_rag_postgres_if_needed

up_args=(-d)
if [[ "$BUILD_FROM_SOURCE" == "1" || ( "$DEPLOY_PROFILE" == "full" && "$REBUILD_POSTGRES" == "1" ) ]]; then
  up_args+=(--build)
fi
if [[ "$FORCE_RECREATE" == "1" ]]; then
  up_args+=(--force-recreate)
fi

echo "Starting stack..."
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up "${up_args[@]}"
else
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" pull
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up "${up_args[@]}"
fi

if [[ "$DEPLOY_PROFILE" == "full" && "${SKIP_INIT_LOGTO:-0}" != "1" ]]; then
  echo "Running idempotent Logto initializer..."
  LOGTO_DB_PASSWORD="${LOGTO_DB_PASSWORD:-${DB_PASSWORD:-}}" bash seed/init-logto.sh
fi

echo "Waiting for reverse proxy health gate..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/healthz" 180; then
  echo "nginx health gate failed (timeout 180s)" >&2
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=80 nginx app web logto
  exit 1
fi

echo "Waiting for API health gate..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/api/health" 180; then
  echo "api health gate failed (timeout 180s)" >&2
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=120 app
  exit 1
fi

if [[ "$DEPLOY_PROFILE" == "full" ]]; then
  echo "Verifying RAG PostgreSQL extensions..."
  if ! verify_rag_postgres_extensions; then
    docker compose "${compose_args[@]}" --profile full logs --tail=80 postgres app
    exit 1
  fi
fi

if should_enable_tunnel; then
  echo "Waiting for Cloudflare tunnel container..."
  tunnel_ready=false
  for _ in $(seq 1 30); do
    if docker compose "${compose_args[@]}" --profile tunnel ps --status running --services 2>/dev/null | grep -qx tunnel; then
      tunnel_ready=true
      break
    fi
    sleep 2
  done

  echo "Checking Cloudflare tunnel can reach nginx..."
  if [[ "$tunnel_ready" == true ]]; then
    if ! docker compose "${compose_args[@]}" --profile tunnel exec -T tunnel wget -qO- "http://nginx:80/healthz" >/dev/null 2>&1; then
      echo "tunnel container is running but cannot reach http://nginx:80/healthz" >&2
      echo "If Cloudflare Dashboard uses http://nginx:80, public traffic will 502." >&2
      docker compose "${compose_args[@]}" --profile tunnel logs --tail=50 tunnel
      exit 1
    fi
    echo "  tunnel -> nginx OK"
  else
    echo "tunnel profile enabled but tunnel container is not running" >&2
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" ps
    exit 1
  fi
fi

echo "Current service status:"
docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" ps

echo "Done."
