#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

COMPOSE_FILE="docker-compose.prod.yml"
BUILD_FILE="docker-compose.prod.build.yml"
# Production uses .env.prod; local prod simulation can use ENV_FILE=.env.local
ENV_FILE="${ENV_FILE:-.env.prod}"
DEPLOY_PROFILE="${DEPLOY_PROFILE:-full}"
BUILD_FROM_SOURCE="${BUILD_FROM_SOURCE:-1}"
# Rolling update keeps postgres/logto/nginx up and recreates app2 → app → web.
# Set ROLLING_UPDATE=0 for first-time / disaster full recreate.
ROLLING_UPDATE="${ROLLING_UPDATE:-1}"
# Stop old containers before redeploy (keeps volumes). Default off when rolling.
DEPLOY_CLEAN="${DEPLOY_CLEAN:-}"
# Recreate every service. Default off when rolling.
FORCE_RECREATE="${FORCE_RECREATE:-}"
# Remove local app/web images before build (forces fresh image layers).
REBUILD_IMAGES="${REBUILD_IMAGES:-0}"
# auto = start tunnel when CF_TUNNEL_TOKEN is set; 1 = force; 0 = disable
ENABLE_TUNNEL="${ENABLE_TUNNEL:-auto}"
# Start qdrant + userbank-rag profile (optional). Also auto when RAG_SERVICE_URL points at userbank-rag.
ENABLE_RAG="${ENABLE_RAG:-auto}"

if [[ "$ROLLING_UPDATE" == "1" ]]; then
  : "${DEPLOY_CLEAN:=0}"
  : "${FORCE_RECREATE:=0}"
  : "${SKIP_INIT_LOGTO:=1}"
else
  : "${DEPLOY_CLEAN:=1}"
  : "${FORCE_RECREATE:=1}"
fi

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

should_enable_rag() {
  case "$ENABLE_RAG" in
    1|true|yes) return 0 ;;
    0|false|no) return 1 ;;
    auto)
      [[ "${RAG_SERVICE_URL:-}" == *"userbank-rag"* ]]
      ;;
    *)
      echo "Invalid ENABLE_RAG=$ENABLE_RAG (use auto, 1, or 0)" >&2
      exit 1
      ;;
  esac
}

build_profile_args() {
  PROFILE_ARGS=(--profile "$DEPLOY_PROFILE")
  if should_enable_tunnel; then
    PROFILE_ARGS+=(--profile tunnel)
  fi
  if should_enable_rag; then
    PROFILE_ARGS+=(--profile rag)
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

wait_service_healthy() {
  local service="$1"
  local timeout_seconds="${2:-180}"
  local started_at now status
  started_at="$(date +%s)"

  while true; do
    status="$(docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" ps --format json "$service" 2>/dev/null \
      | head -1 \
      | sed -n 's/.*"Health":"\([^"]*\)".*/\1/p')"
    if [[ -z "$status" ]]; then
      # Fallback when --format json is unavailable: treat running as ok after healthcheck start_period.
      if docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" ps --status running --services 2>/dev/null | grep -qx "$service"; then
        if docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" exec -T "$service" \
          node -e "require('http').get('http://127.0.0.1:3000/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))" \
          >/dev/null 2>&1; then
          return 0
        fi
      fi
    elif [[ "$status" == "healthy" ]]; then
      return 0
    fi

    now="$(date +%s)"
    if (( now - started_at >= timeout_seconds )); then
      return 1
    fi
    sleep 2
  done
}

recreate_service() {
  local service="$1"
  local build_flag=()
  if [[ "$BUILD_FROM_SOURCE" == "1" && ( "$service" == "app" || "$service" == "app2" || "$service" == "web" ) ]]; then
    # app2 reuses the already-built app image; only --build for app/web.
    if [[ "$service" == "app" || "$service" == "web" ]]; then
      build_flag=(--build)
    fi
  fi

  echo "Rolling recreate: $service ..."
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up -d --no-deps --force-recreate "${build_flag[@]}" "$service"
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
  if [[ "$ENV_FILE" == ".env.prod" && -f .env.prod.example ]]; then
    cp .env.prod.example .env.prod
    echo "Created .env.prod from .env.prod.example. Fill required values and re-run." >&2
  else
    echo "$ENV_FILE is missing" >&2
  fi
  exit 1
fi

load_env_file "$ENV_FILE"
# Ensure compose interpolates the same env file for app.env_file
export ENV_FILE
build_profile_args
validate_logto_env

compose_args=(--env-file "$ENV_FILE" -f "$COMPOSE_FILE")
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
if should_enable_rag; then
  profiles_label="$profiles_label,rag"
fi

echo "Deploy env file: $ENV_FILE"
echo "Deploy profiles: $profiles_label"
echo "  ROLLING_UPDATE=$ROLLING_UPDATE DEPLOY_CLEAN=$DEPLOY_CLEAN FORCE_RECREATE=$FORCE_RECREATE REBUILD_IMAGES=$REBUILD_IMAGES ENABLE_RAG=$ENABLE_RAG"

if [[ "$DEPLOY_CLEAN" == "1" ]]; then
  echo "Stopping previous stack (volumes preserved)..."
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" down --remove-orphans || true
fi

if [[ "$REBUILD_IMAGES" == "1" && "$BUILD_FROM_SOURCE" == "1" ]]; then
  echo "Removing local app/web images for a clean rebuild..."
  docker rmi "${APP_IMAGE_REF:-userbank/api:local}" "${WEB_IMAGE_REF:-userbank/web:local}" 2>/dev/null || true
fi

if [[ "$ROLLING_UPDATE" == "1" && "$DEPLOY_CLEAN" != "1" ]]; then
  echo "Rolling update mode (postgres/logto stay up)..."

  # Ensure infra is running without recreating it.
  infra_services=()
  if [[ "$DEPLOY_PROFILE" == "full" ]]; then
    infra_services=(postgres postgres-logto logto)
  fi
  if should_enable_rag; then
    infra_services+=(qdrant userbank-rag)
  fi
  if [[ ${#infra_services[@]} -gt 0 ]]; then
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up -d "${infra_services[@]}"
  fi

  # Build app image once, then roll replicas; build web when recreating web.
  if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
    echo "Building app image..."
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" build app
  else
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" pull app || true
  fi

  recreate_service app2
  if ! wait_service_healthy app2 180; then
    echo "app2 health gate failed" >&2
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=120 app2
    exit 1
  fi
  echo "  app2 healthy"

  recreate_service app
  if ! wait_service_healthy app 180; then
    echo "app health gate failed" >&2
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=120 app
    exit 1
  fi
  echo "  app healthy"

  # Pick up nginx upstream (app + app2) without taking APIs down.
  echo "Reloading nginx with dual API upstream..."
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up -d --force-recreate --no-deps nginx

  if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
    echo "Building web image..."
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" build web
  else
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" pull web || true
  fi
  recreate_service web

  if should_enable_tunnel; then
    docker compose "${compose_args[@]}" --profile tunnel up -d tunnel
  fi
else
  up_args=(-d)
  if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
    up_args+=(--build)
  fi
  if [[ "$FORCE_RECREATE" == "1" ]]; then
    up_args+=(--force-recreate)
  fi

  echo "Starting stack (non-rolling)..."
  if [[ "$BUILD_FROM_SOURCE" == "1" ]]; then
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up "${up_args[@]}"
  else
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" pull
    docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" up "${up_args[@]}"
  fi
fi

if [[ "$DEPLOY_PROFILE" == "full" && "${SKIP_INIT_LOGTO:-0}" != "1" ]]; then
  echo "Running idempotent Logto initializer..."
  LOGTO_DB_PASSWORD="${LOGTO_DB_PASSWORD:-${DB_PASSWORD:-}}" bash seed/init-logto.sh
fi

echo "Waiting for reverse proxy health gate..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/healthz" 180; then
  echo "nginx health gate failed (timeout 180s)" >&2
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=80 nginx app app2 web logto
  exit 1
fi

echo "Waiting for API health gate..."
if ! wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/api/health" 180; then
  echo "api health gate failed (timeout 180s)" >&2
  docker compose "${compose_args[@]}" "${PROFILE_ARGS[@]}" logs --tail=120 app app2
  exit 1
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
