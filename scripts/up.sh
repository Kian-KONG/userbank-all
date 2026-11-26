#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Missing .env — cp .env.example .env and fill tokens / ORIGIN_WG_IP" >&2
  exit 1
fi

# shellcheck source=load-env.sh
source "$ROOT/scripts/load-env.sh"
load_env "$ROOT/.env"

# shellcheck source=compose-cmd.sh
source "$ROOT/scripts/compose-cmd.sh"
resolve_compose_cmd || exit 1
echo "Using: ${COMPOSE_CMD[*]}"

# Backward compatible: single CF_TUNNEL_TOKEN → UserBank
if [[ -z "${CF_TUNNEL_TOKEN_USERBANK:-}" || "$CF_TUNNEL_TOKEN_USERBANK" == "<userbank-tunnel-token>" ]]; then
  if [[ -n "${CF_TUNNEL_TOKEN:-}" && "$CF_TUNNEL_TOKEN" != "<your-cloudflare-tunnel-token>" ]]; then
    CF_TUNNEL_TOKEN_USERBANK="$CF_TUNNEL_TOKEN"
    export CF_TUNNEL_TOKEN_USERBANK
  fi
fi

if [[ -z "${CF_TUNNEL_TOKEN_USERBANK:-}" || "$CF_TUNNEL_TOKEN_USERBANK" == "<userbank-tunnel-token>" ]]; then
  echo "CF_TUNNEL_TOKEN_USERBANK is not set in .env" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required" >&2
  exit 1
fi

echo "Checking origin over WireGuard..."
bash "$ROOT/scripts/check-origin.sh"

# Export for compose variable interpolation
export CF_TUNNEL_TOKEN_USERBANK
export CF_TUNNEL_TOKEN_EFFORT="${CF_TUNNEL_TOKEN_EFFORT:-}"
export CLOUDFLARED_IMAGE_REF="${CLOUDFLARED_IMAGE_REF:-cloudflare/cloudflared:2026.7.3}"
export SEARXNG_IMAGE_REF="${SEARXNG_IMAGE_REF:-docker.io/searxng/searxng:latest}"
export SEARXNG_BASE_URL="${SEARXNG_BASE_URL:-http://10.66.0.1:8888/}"
export SEARXNG_SECRET="${SEARXNG_SECRET:-change-me-on-hk}"
export USERBANK_TUNNEL_METRICS="${USERBANK_TUNNEL_METRICS:-127.0.0.1:20241}"
export EFFORT_TUNNEL_METRICS="${EFFORT_TUNNEL_METRICS:-127.0.0.1:20242}"

SERVICES=(searxng tunnel-userbank)
START_EFFORT=0
if [[ -n "${CF_TUNNEL_TOKEN_EFFORT:-}" && "$CF_TUNNEL_TOKEN_EFFORT" != "<efforttracking-tunnel-token>" ]]; then
  START_EFFORT=1
  SERVICES+=(tunnel-effort)
fi

# If stack already exists, down first so image/env changes take effect
existing="$("${COMPOSE_CMD[@]}" ps -q 2>/dev/null || true)"
if [[ -z "$existing" ]]; then
  # older compose: ps without -q, or containers by name
  if "${COMPOSE_CMD[@]}" ps 2>/dev/null | grep -qiE 'tunnel-userbank|tunnel-effort|searxng'; then
    existing=1
  elif docker ps -a --format '{{.Names}}' 2>/dev/null | grep -qiE 'userbank-edge-hk.*(tunnel-userbank|tunnel-effort|searxng)|tunnel-userbank|tunnel-effort|searxng'; then
    existing=1
  fi
fi
if [[ -n "$existing" ]]; then
  echo "Existing edge containers found — running compose down first..."
  "${COMPOSE_CMD[@]}" down || true
else
  echo "No existing edge containers — skip down"
fi

echo "Starting SearXNG + cloudflared (UserBank tunnel$([ "$START_EFFORT" = 1 ] && echo ' + Effort tunnel'))..."
"${COMPOSE_CMD[@]}" pull searxng tunnel-userbank $([ "$START_EFFORT" = 1 ] && echo tunnel-effort) 2>/dev/null || true
"${COMPOSE_CMD[@]}" up -d "${SERVICES[@]}"

wait_svc() {
  local svc="$1"
  for _ in $(seq 1 30); do
    # older compose may lack --status; fall back to ps + grep
    if "${COMPOSE_CMD[@]}" ps --status running --services 2>/dev/null | grep -qx "$svc"; then
      echo "  ${svc}: running"
      return 0
    fi
    if "${COMPOSE_CMD[@]}" ps 2>/dev/null | grep -E "^${svc}[[:space:]]|${svc}.*Up" >/dev/null; then
      echo "  ${svc}: running"
      return 0
    fi
    # container name often project-service-N
    if docker ps --format '{{.Names}}' 2>/dev/null | grep -qiE "tunnel-userbank|tunnel-effort|${svc}"; then
      if docker ps --format '{{.Names}} {{.Status}}' 2>/dev/null | grep -i "$svc" | grep -qi up; then
        echo "  ${svc}: running"
        return 0
      fi
    fi
    sleep 1
  done
  echo "  ${svc}: FAILED to become running" >&2
  "${COMPOSE_CMD[@]}" logs --tail=80 "$svc" 2>/dev/null || true
  return 1
}

fail=0
wait_svc searxng || fail=1
wait_svc tunnel-userbank || fail=1
if [[ "$START_EFFORT" == "1" ]]; then
  wait_svc tunnel-effort || fail=1
fi

"${COMPOSE_CMD[@]}" ps || true
echo
ORIGIN_WG_IP="${ORIGIN_WG_IP:-10.66.0.2}"
echo "SearXNG JSON API:  http://10.66.0.1:8888 (set SEARXNG_URL on Hangzhou / Ulanqab API)"
echo "  curl -sS 'http://10.66.0.1:8888/search?q=bosch&format=json&engines=bing'"
echo "Next: Zero Trust Public Hostnames (same HZ ECS, different ports):"
echo "  UserBank tunnel → www/auth/admin.userbank.tech → http://${ORIGIN_WG_IP}:${USERBANK_ORIGIN_PORT:-80}"
if [[ "$START_EFFORT" == "1" ]]; then
  echo "  Effort tunnel  → efforttracking.online       → http://${ORIGIN_WG_IP}:${EFFORT_ORIGIN_PORT:-8090}"
else
  echo "  (Effort tunnel skipped — set CF_TUNNEL_TOKEN_EFFORT to enable)"
fi

exit "$fail"
