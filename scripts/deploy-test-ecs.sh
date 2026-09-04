#!/usr/bin/env bash
set -euo pipefail

# Isolated test ECS: own Postgres + Logto + nginx + optional Cloudflare tunnel.
# Do not run on the production host. Do not use scripts/deploy-staging.sh
# (that stack shares production postgres/logto).

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${ENV_FILE:-.env.test}"
COMPOSE_FILE="docker-compose.prod.yml"
BUILD_FILE="docker-compose.prod.build.yml"
OVERRIDE_FILE="docker-compose.test.override.yml"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-userbank-test}"

_SHELL_BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-}"
_SHELL_ENABLE_TUNNEL="${ENABLE_TUNNEL:-}"
_SHELL_ENABLE_RAG="${ENABLE_RAG:-}"
_SHELL_SKIP_INIT_LOGTO="${SKIP_INIT_LOGTO:-}"
_SHELL_REBUILD_IMAGES="${REBUILD_IMAGES:-}"
BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-1}"
ENABLE_TUNNEL="${ENABLE_TUNNEL:-auto}"
ENABLE_RAG="${ENABLE_RAG:-auto}"
SKIP_INIT_LOGTO="${SKIP_INIT_LOGTO:-0}"
REBUILD_IMAGES="${REBUILD_IMAGES:-0}"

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

should_enable_tunnel() {
  case "${ENABLE_TUNNEL}" in
    1|true|yes) return 0 ;;
    0|false|no) return 1 ;;
    auto) [[ -n "${CF_TUNNEL_TOKEN:-}" && "${CF_TUNNEL_TOKEN}" != \<new-test-tunnel-token\> ]] ;;
    *)
      echo "Invalid ENABLE_TUNNEL=$ENABLE_TUNNEL (use auto, 1, or 0)" >&2
      exit 1
      ;;
  esac
}

should_enable_rag() {
  case "${ENABLE_RAG}" in
    1|true|yes) return 0 ;;
    0|false|no) return 1 ;;
    auto) [[ "${RAG_SERVICE_URL:-}" == *"userbank-rag"* ]] ;;
    *)
      echo "Invalid ENABLE_RAG=$ENABLE_RAG (use auto, 1, or 0)" >&2
      exit 1
      ;;
  esac
}

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not installed" >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "docker compose plugin is not available" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  if [[ -f .env.test.example ]]; then
    cp .env.test.example .env.test
    echo "Created .env.test from .env.test.example. Fill required values and re-run." >&2
  else
    echo "$ENV_FILE is missing" >&2
  fi
  exit 1
fi

load_env_file "$ENV_FILE"
export ENV_FILE
[[ -n "$_SHELL_BUILD_FROM_SOURCE" ]] && BUILD_FROM_SOURCE="$_SHELL_BUILD_FROM_SOURCE"
[[ -n "$_SHELL_ENABLE_TUNNEL" ]] && ENABLE_TUNNEL="$_SHELL_ENABLE_TUNNEL"
[[ -n "$_SHELL_ENABLE_RAG" ]] && ENABLE_RAG="$_SHELL_ENABLE_RAG"
[[ -n "$_SHELL_SKIP_INIT_LOGTO" ]] && SKIP_INIT_LOGTO="$_SHELL_SKIP_INIT_LOGTO"
[[ -n "$_SHELL_REBUILD_IMAGES" ]] && REBUILD_IMAGES="$_SHELL_REBUILD_IMAGES"
: "${DEPLOY_PROFILE:=full}"
: "${NGINX_HTTP_PORT:=80}"
: "${WEB_SOURCE_DIR:=${PROJECT_DIR}/../userbank-web}"

if docker ps --format '{{.Names}}' | grep -qE '^userbank-prod-'; then
  echo "Refusing to deploy: userbank-prod containers are running on this host." >&2
  echo "Isolated test belongs on a separate ECS. Use scripts/deploy-single-host.sh on production." >&2
  exit 1
fi

if [[ "${DEPLOY_PROFILE}" != "full" ]]; then
  echo "deploy-test-ecs.sh requires DEPLOY_PROFILE=full (own postgres + logto)." >&2
  exit 1
fi

if [[ "$BUILD_FROM_SOURCE" == "1" && ! -d "$WEB_SOURCE_DIR" ]]; then
  echo "web source directory not found: ${WEB_SOURCE_DIR}" >&2
  exit 1
fi

PROFILE_ARGS=(--profile full)
if should_enable_tunnel; then
  PROFILE_ARGS+=(--profile tunnel)
fi
if should_enable_rag; then
  PROFILE_ARGS+=(--profile rag)
fi

compose_args=(--env-file "$ENV_FILE" -f "$COMPOSE_FILE" -f "$OVERRIDE_FILE")
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  compose_args+=(-f "$BUILD_FILE")
fi

echo "Deploy: isolated test ECS"
echo "  project: ${COMPOSE_PROJECT_NAME}"
echo "  env:     ${ENV_FILE}"
echo "  source:  ${PROJECT_DIR} @ $(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
echo "  BUILD_FROM_SOURCE=$BUILD_FROM_SOURCE ENABLE_TUNNEL=$ENABLE_TUNNEL ENABLE_RAG=$ENABLE_RAG"

if [[ "$REBUILD_IMAGES" == "1" && "$BUILD_FROM_SOURCE" == "1" ]]; then
  docker rmi "${APP_IMAGE_REF:-userbank/api:test}" "${WEB_IMAGE_REF:-userbank/web:test}" 2>/dev/null || true
fi

if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  if git rev-parse HEAD >/dev/null 2>&1; then
    export APP_GIT_SHA="$(git rev-parse HEAD)"
  else
    export APP_GIT_SHA="unknown"
  fi
  export APP_BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Build metadata: git=${APP_GIT_SHA} time=${APP_BUILD_TIME}"
fi

up_args=(-d --force-recreate)
if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
  up_args+=(--build)
fi

echo "Starting isolated stack (postgres + logto + app + web + nginx)..."
docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up "${up_args[@]}"

if [[ "$SKIP_INIT_LOGTO" != "1" ]]; then
  echo "Running idempotent Logto initializer..."
  LOGTO_DB_PASSWORD="${LOGTO_DB_PASSWORD:-${DB_PASSWORD:-}}" bash seed/init-logto.sh
fi

echo "Waiting for nginx /healthz..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT}/healthz" 180; then
  echo "nginx health gate failed" >&2
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=80 nginx app app2 web logto
  exit 1
fi

echo "Waiting for /api/health..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT}/api/health" 180; then
  echo "api health gate failed" >&2
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=120 app app2
  exit 1
fi

if should_enable_tunnel; then
  echo "Checking Cloudflare tunnel can reach nginx..."
  if ! docker compose "${compose_args[@]}" --profile tunnel exec -T tunnel wget -qO- "http://nginx:80/healthz" >/dev/null 2>&1; then
    echo "tunnel cannot reach http://nginx:80/healthz" >&2
    docker compose "${compose_args[@]}" --profile tunnel logs --tail=50 tunnel
    exit 1
  fi
  echo "  tunnel -> nginx OK"
fi

docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" ps
echo ""
echo "Test URL:  https://test.userbank.tech"
echo "Auth:      https://auth-test.userbank.tech"
echo "Admin:     https://admin-test.userbank.tech"
echo "Teardown:  COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose --env-file ${ENV_FILE} -f ${COMPOSE_FILE} -f ${OVERRIDE_FILE} --profile full --profile tunnel down"
