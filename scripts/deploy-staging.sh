#!/usr/bin/env bash
set -euo pipefail

# ====================================================================
# deploy-staging.sh — One-command staging deployment
# ====================================================================
# Shares production infra (PG, Redis, Logto). Only deploys the API
# container (app-stag) and builds the staging frontend SPA which is
# served by the production nginx container under test.userbank.tech.
#
# Prerequisites (one-time manual setup):
#   1. Cloudflare Tunnel → add Public Hostname: test.userbank.tech → nginx:80
#   2. Logto Admin Console → Application → add redirect URIs:
#        https://test.userbank.tech/callback
#        https://test.userbank.tech
# ====================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="${WEB_SOURCE_DIR:-${PROJECT_DIR}/../userbank-web}"
STAGING_DIST="${PROJECT_DIR}/web-dist-staging"
STAGING_COMPOSE="${PROJECT_DIR}/docker-compose.stag.yml"
PROD_COMPOSE="${PROJECT_DIR}/docker-compose.prod.yml"
STAGING_NGINX_CONF="${PROJECT_DIR}/docker/nginx/staging-spa.conf"

load_env_file() {
  local env_file="$1"
  local line key value

  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#"${line%%[![:space:]]*}"}"
    if [[ -z "$line" || "$line" == \#* ]]; then
      continue
    fi
    if [[ ! "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
      echo "Invalid .env line in ${env_file}: $line" >&2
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

cd "$PROJECT_DIR"

if [[ ! -f .env ]]; then
  echo ".env is missing in ${PROJECT_DIR}" >&2
  exit 1
fi

load_env_file .env

if [[ -f .env.staging ]]; then
  load_env_file .env.staging
fi

# ─── Build staging frontend SPA ──────────────────────────────────────

echo "=== Building staging frontend from ${WEB_DIR} ==="

if [[ ! -d "$WEB_DIR" ]]; then
  echo "web source directory not found: ${WEB_DIR}" >&2
  echo "Set WEB_SOURCE_DIR or clone userbank-web next to userbank-api." >&2
  exit 1
fi

cd "$WEB_DIR"

rm -rf node_modules
npm install

export VITE_API_BASE_URL=/api
export VITE_LOGTO_ENDPOINT=/logto
export VITE_LOGTO_APP_ID="${LOGTO_APP_ID:-logto-app-id}"
export VITE_LOGTO_REDIRECT="${VITE_LOGTO_REDIRECT:-https://test.userbank.tech/callback}"
export VITE_LOGTO_POST_LOGOUT_REDIRECT="${VITE_LOGTO_POST_LOGOUT_REDIRECT:-https://test.userbank.tech}"
export VITE_LOGTO_RESOURCE="${LOGTO_AUDIENCE:-https://www.userbank.tech/api}"

npx vite build

echo "=== Copying staging SPA to ${STAGING_DIST} ==="

rm -rf "$STAGING_DIST"
cp -r dist "$STAGING_DIST"

# ─── Build staging API image ─────────────────────────────────────────

cd "$PROJECT_DIR"

echo "=== Building staging API image ==="

docker build -t "${APP_IMAGE_REF:-userbank/api:staging}" .

# ─── Deploy staging containers ───────────────────────────────────────

echo "=== Deploying staging containers ==="

docker compose -p userbank-stag -f "$STAGING_COMPOSE" down --remove-orphans 2>/dev/null || true
docker compose -p userbank-stag -f "$STAGING_COMPOSE" up -d --force-recreate

# ─── Update production nginx to serve staging SPA ────────────────────

echo "=== Copying staging nginx config into production nginx ==="

docker compose -p userbank-prod -f "$PROD_COMPOSE" cp \
  "$STAGING_NGINX_CONF" nginx:/etc/nginx/conf.d/staging-spa.conf 2>/dev/null || \
  docker cp "$STAGING_NGINX_CONF" "$(docker compose -p userbank-prod -f "$PROD_COMPOSE" ps -q nginx):/etc/nginx/conf.d/staging-spa.conf"

echo "=== Copying staging SPA files into production nginx ==="

docker compose -p userbank-prod -f "$PROD_COMPOSE" exec -T nginx mkdir -p /usr/share/nginx/html/staging 2>/dev/null || true
docker compose -p userbank-prod -f "$PROD_COMPOSE" cp \
  "$STAGING_DIST/." nginx:/usr/share/nginx/html/staging/ 2>/dev/null || {
  # Fallback: tar copy for older docker compose versions
  tar -C "$STAGING_DIST" -czf - . | \
    docker compose -p userbank-prod -f "$PROD_COMPOSE" exec -T nginx tar -C /usr/share/nginx/html/staging -xzf -
}

echo "=== Reloading production nginx ==="

docker compose -p userbank-prod -f "$PROD_COMPOSE" exec -T nginx nginx -t
docker compose -p userbank-prod -f "$PROD_COMPOSE" exec -T nginx nginx -s reload

# ─── Wait for staging health ─────────────────────────────────────────

echo "=== Waiting for staging API health ==="

wait_http() {
  local url="$1" timeout="$2" started now
  started=$(date +%s)
  while true; do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    now=$(date +%s)
    if (( now - started >= timeout )); then
      return 1
    fi
    sleep 2
  done
}

if wait_http "http://127.0.0.1:${NGINX_HTTP_PORT:-80}/api/health" 120; then
  echo "=== Staging API health OK ==="
else
  echo "=== Staging API health check timed out ===" >&2
  docker compose -p userbank-stag -f "$STAGING_COMPOSE" logs --tail=50 app-stag
fi

echo "=== Done ==="
echo ""
echo "Staging URL: https://test.userbank.tech"
echo ""
echo "To tear down staging:"
echo "  docker compose -p userbank-stag -f docker-compose.stag.yml down"
echo "  docker compose -p userbank-prod -f docker-compose.prod.yml exec nginx rm /etc/nginx/conf.d/staging-spa.conf"
echo "  docker compose -p userbank-prod -f docker-compose.prod.yml exec nginx nginx -s reload"
