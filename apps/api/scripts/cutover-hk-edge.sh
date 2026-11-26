#!/usr/bin/env bash
# Pure edge cutover: stop colocated Cloudflare Tunnel on this ECS.
# Does NOT rebuild app/web. After this, traffic should enter via HK userbank-edge-hk.
#
# Usage (on mainland ECS, in userbank-api checkout):
#   bash scripts/cutover-hk-edge.sh
#   DRY_RUN=1 bash scripts/cutover-hk-edge.sh
#
# Then on HK: clone userbank-edge-hk → WireGuard → ./scripts/up.sh
# And in Cloudflare Zero Trust, point Public Hostnames at WG origin URLs.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${ENV_FILE:-.env.prod}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
DRY_RUN="${DRY_RUN:-0}"
ORIGIN_WG_IP="${ORIGIN_WG_IP:-10.66.0.2}"

set_env_kv() {
  local file="$1" key="$2" val="$3"
  if [[ ! -f "$file" ]]; then
    echo "Missing ${file}" >&2
    exit 1
  fi
  if grep -q "^${key}=" "$file"; then
    awk -v k="$key" -v v="$val" '
      BEGIN { FS="="; OFS="=" }
      index($0, k "=") == 1 { print k "=" v; next }
      { print }
    ' "$file" > "${file}.tmp" && mv "${file}.tmp" "$file"
  else
    printf '\n%s=%s\n' "$key" "$val" >> "$file"
  fi
}

echo "== UserBank → HK edge cutover =="
echo "  project:  ${PROJECT_DIR}"
echo "  env:      ${ENV_FILE}"
echo "  compose:  ${COMPOSE_FILE}"
echo "  dry_run:  ${DRY_RUN}"
echo

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing ${ENV_FILE}. Copy from .env.prod.example or set ENV_FILE=..." >&2
  exit 1
fi

if [[ "$DRY_RUN" == "1" ]]; then
  echo "[dry-run] would set ENABLE_TUNNEL=0 in ${ENV_FILE}"
  echo "[dry-run] would: docker compose -f ${COMPOSE_FILE} --env-file ${ENV_FILE} --profile tunnel stop tunnel"
  echo "[dry-run] would: docker compose ... rm -f tunnel (if present)"
else
  echo "Setting ENABLE_TUNNEL=0 in ${ENV_FILE} (keeps CF_TUNNEL_TOKEN for reference / HK reuse)"
  set_env_kv "$ENV_FILE" "ENABLE_TUNNEL" "0"

  if ! command -v docker >/dev/null 2>&1; then
    echo "docker not found; env updated but tunnel container not stopped" >&2
    exit 1
  fi

  echo "Stopping colocated tunnel profile..."
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" --profile tunnel stop tunnel 2>/dev/null \
    || docker compose -f "$COMPOSE_FILE" --profile tunnel stop tunnel 2>/dev/null \
    || true
  docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" --profile tunnel rm -f tunnel 2>/dev/null \
    || docker compose -f "$COMPOSE_FILE" --profile tunnel rm -f tunnel 2>/dev/null \
    || true

  # Fallback if service name differs / orphaned container
  if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -qE 'tunnel|cloudflared'; then
    echo "Remaining tunnel-related containers:"
    docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' | grep -iE 'tunnel|cloudflared|NAMES' || true
  fi
fi

cat <<EOF

Done on this host (app stack left running).

Manual Cloudflare Zero Trust steps:
  1) Networks → Tunnels → (same token as before)
  2) Public Hostname Service URLs (same ECS WG peer):
       www.userbank.tech   → http://${ORIGIN_WG_IP}:80
       auth.userbank.tech  → http://${ORIGIN_WG_IP}:80
       admin.userbank.tech → http://${ORIGIN_WG_IP}:80
  3) Keep efforttracking.online on :8090 (EffortTracking cutover script)

Hong Kong edge:
  git clone …/userbank-edge-hk && cd userbank-edge-hk
  cp .env.example .env
  # CF_TUNNEL_TOKEN_USERBANK=<this app's token>  (Effort uses CF_TUNNEL_TOKEN_EFFORT)
  # ORIGIN_WG_IP=${ORIGIN_WG_IP}
  # WireGuard up both sides, then:
  ./scripts/check-origin.sh && ./scripts/up.sh

Verify:
  curl -fsS https://www.userbank.tech/api/health
  curl -fsS https://auth.userbank.tech/oidc/.well-known/openid-configuration | head -c 200

Rollback (this host):
  Set ENABLE_TUNNEL=auto (or 1) in ${ENV_FILE}
  docker compose -f ${COMPOSE_FILE} --env-file ${ENV_FILE} --profile tunnel up -d tunnel
  Dashboard Service URL back to http://nginx:80
EOF
