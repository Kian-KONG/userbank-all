#!/usr/bin/env bash
# Debug / smoke checks for HK ↔ HZ edge path.
#
# Prefer running on HK (can reach 10.66.0.2 over WG).
# Public URL checks work from any machine with internet.
#
# Usage:
#   make verify
#   make verify STAGE=wg|tunnel|public|all
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  # shellcheck source=load-env.sh
  source "$ROOT/scripts/load-env.sh"
  load_env "$ROOT/.env"
fi

STAGE="${STAGE:-all}"
HK_WG_IP="${HK_WG_IP:-10.66.0.1}"
ORIGIN_WG_IP="${ORIGIN_WG_IP:-10.66.0.2}"
USERBANK_ORIGIN_PORT="${USERBANK_ORIGIN_PORT:-80}"
EFFORT_ORIGIN_PORT="${EFFORT_ORIGIN_PORT:-8090}"
UXBRIEF_ORIGIN_PORT="${UXBRIEF_ORIGIN_PORT:-8092}"
USERBANK_HEALTH_PATH="${USERBANK_HEALTH_PATH:-/healthz}"
EFFORT_HEALTH_PATH="${EFFORT_HEALTH_PATH:-/}"
UXBRIEF_HEALTH_PATH="${UXBRIEF_HEALTH_PATH:-/healthz}"
UB_PUBLIC="${UB_PUBLIC_URL:-https://www.userbank.tech/api/health}"
ET_PUBLIC="${ET_PUBLIC_URL:-https://efforttracking.online/}"
UX_PUBLIC="${UXBRIEF_PUBLIC_URL:-https://uxbrief.userbank.tech/healthz}"

ok=0
fail=0

check() {
  local name="$1" cmd="$2"
  echo -n "• ${name}: "
  if eval "$cmd" >/dev/null 2>&1; then
    echo "OK"
    ok=$((ok + 1))
  else
    echo "FAIL"
    fail=$((fail + 1))
  fi
}

echo "== verify (stage=${STAGE}) =="
echo

if [[ "$STAGE" == "wg" || "$STAGE" == "all" ]]; then
  echo "[wg]"
  if command -v wg >/dev/null 2>&1; then
    sudo wg show 2>/dev/null || wg show 2>/dev/null || echo "  (wg show failed — need sudo?)"
  else
    echo "  wireguard tools not installed"
  fi
  check "ping ${ORIGIN_WG_IP}" "ping -c1 -W2 ${ORIGIN_WG_IP}"
  check "UB http://${ORIGIN_WG_IP}:${USERBANK_ORIGIN_PORT}${USERBANK_HEALTH_PATH}" \
    "curl -fsS --connect-timeout 5 --max-time 15 http://${ORIGIN_WG_IP}:${USERBANK_ORIGIN_PORT}${USERBANK_HEALTH_PATH}"
  check "ET http://${ORIGIN_WG_IP}:${EFFORT_ORIGIN_PORT}${EFFORT_HEALTH_PATH}" \
    "curl -fsS --connect-timeout 5 --max-time 15 http://${ORIGIN_WG_IP}:${EFFORT_ORIGIN_PORT}${EFFORT_HEALTH_PATH}"
  check "UX http://${ORIGIN_WG_IP}:${UXBRIEF_ORIGIN_PORT}${UXBRIEF_HEALTH_PATH}" \
    "curl -fsS --connect-timeout 5 --max-time 15 http://${ORIGIN_WG_IP}:${UXBRIEF_ORIGIN_PORT}${UXBRIEF_HEALTH_PATH}"
  check "tinyproxy CONNECT http://${HK_WG_IP}:3128" \
    "bash -c 'echo >/dev/tcp/${HK_WG_IP}/3128'"
  check "DDG HTML http://${HK_WG_IP}:8889" \
    "curl -fsS --connect-timeout 5 --max-time 15 'http://${HK_WG_IP}:8889/health'"
  check "SearXNG JSON http://${HK_WG_IP}:8888" \
    "curl -fsS --connect-timeout 5 --max-time 15 'http://${HK_WG_IP}:8888/search?q=bosch&format=json&engines=bing'"
  echo
fi

if [[ "$STAGE" == "tunnel" || "$STAGE" == "all" ]]; then
  echo "[tunnel containers on this host]"
  if command -v docker >/dev/null 2>&1; then
    # shellcheck source=compose-cmd.sh
    source "$ROOT/scripts/compose-cmd.sh"
    if resolve_compose_cmd; then
      "${COMPOSE_CMD[@]}" ps 2>/dev/null || true
      check "tunnel-userbank running" \
        "${COMPOSE_CMD[*]} ps 2>/dev/null | grep -qi tunnel-userbank"
      check "searxng running" \
        "${COMPOSE_CMD[*]} ps 2>/dev/null | grep -qi searxng"
      if [[ -n "${CF_TUNNEL_TOKEN_EFFORT:-}" && "$CF_TUNNEL_TOKEN_EFFORT" != "<efforttracking-tunnel-token>" ]]; then
        check "tunnel-effort running" \
          "${COMPOSE_CMD[*]} ps 2>/dev/null | grep -qi tunnel-effort"
      fi
    else
      echo "  compose CLI missing — sudo apt install -y docker-compose-v2"
      fail=$((fail + 1))
    fi
  else
    echo "  docker not found"
  fi
  echo "  metrics (if up):"
  curl -fsS --connect-timeout 2 "http://${USERBANK_TUNNEL_METRICS:-127.0.0.1:20241}/metrics" 2>/dev/null | head -n 2 \
    || echo "    userbank metrics: down"
  curl -fsS --connect-timeout 2 "http://${EFFORT_TUNNEL_METRICS:-127.0.0.1:20242}/metrics" 2>/dev/null | head -n 2 \
    || echo "    effort metrics: down (ok if profile effort not started)"
  echo
fi

if [[ "$STAGE" == "public" || "$STAGE" == "all" ]]; then
  echo "[public]"
  check "GET ${UB_PUBLIC}" "curl -fsS --connect-timeout 8 --max-time 20 ${UB_PUBLIC}"
  check "GET ${ET_PUBLIC}" "curl -fsS -o /dev/null --connect-timeout 8 --max-time 20 ${ET_PUBLIC}"
  check "GET ${UX_PUBLIC}" "curl -fsS --connect-timeout 8 --max-time 20 ${UX_PUBLIC}"
  echo
fi

echo "Result: ${ok} ok, ${fail} fail"
[[ "$fail" -eq 0 ]]
