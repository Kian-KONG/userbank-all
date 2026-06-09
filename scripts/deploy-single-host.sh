#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

COMPOSE_FILE="docker-compose.prod.yml"
BUILD_FILE="docker-compose.prod.build.yml"
DEPLOY_PROFILE="${DEPLOY_PROFILE:-full}"
BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-1}"

load_env_file() {
  local env_file="$1"
  local line key value

  while IFS= read -r line || [[ -n "$line" ]]; do
    # trim leading spaces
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

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not installed" >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "docker compose plugin is not available" >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  if [[ -f .env.example ]]; then
    cp .env.example .env
    echo "Created .env from .env.example. Fill required values and re-run." >&2
  else
    echo ".env is missing" >&2
  fi
  exit 1
fi

load_env_file .env

compose_args=(-f "$COMPOSE_FILE")
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  if [[ "$DEPLOY_PROFILE" == "cloud" && -z "${VITE_LOGTO_ENDPOINT:-}" ]]; then
    export VITE_LOGTO_ENDPOINT="https://userbank.tech"
  fi

  if [[ "$DEPLOY_PROFILE" == "full" && -z "${VITE_LOGTO_ENDPOINT:-}" ]]; then
    export VITE_LOGTO_ENDPOINT="/logto"
  fi

  if [[ ! -d "${WEB_SOURCE_DIR:-../userbank-web}" ]]; then
    echo "web source directory not found: ${WEB_SOURCE_DIR:-../userbank-web}" >&2
    echo "Set WEB_SOURCE_DIR or use BUILD_FROM_SOURCE=0 with prebuilt WEB_IMAGE_REF." >&2
    exit 1
  fi
  compose_args+=(-f "$BUILD_FILE")
fi

echo "Starting stack with profile '$DEPLOY_PROFILE'..."
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  docker compose "${compose_args[@]}" --profile "$DEPLOY_PROFILE" up -d --build
else
  docker compose "${compose_args[@]}" --profile "$DEPLOY_PROFILE" pull
  docker compose "${compose_args[@]}" --profile "$DEPLOY_PROFILE" up -d
fi

if [[ "$DEPLOY_PROFILE" == "full" && "${SKIP_INIT_LOGTO:-0}" != "1" ]]; then
  echo "Running idempotent Logto initializer..."
  LOGTO_DB_PASSWORD="${LOGTO_DB_PASSWORD:-${DB_PASSWORD:-}}" bash seed/init-logto.sh
fi

echo "Waiting for reverse proxy health gate..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/healthz" 180; then
  echo "nginx health gate failed (timeout 180s)" >&2
  docker compose "${compose_args[@]}" --profile "$DEPLOY_PROFILE" logs --tail=80 nginx app web
  exit 1
fi

echo "Waiting for API health gate..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/api/health" 180; then
  echo "api health gate failed (timeout 180s)" >&2
  docker compose "${compose_args[@]}" --profile "$DEPLOY_PROFILE" logs --tail=120 app
  exit 1
fi

echo "Current service status:"
docker compose "${compose_args[@]}" --profile "$DEPLOY_PROFILE" ps

echo "Done."
