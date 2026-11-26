#!/usr/bin/env bash
# Diagnose HK ↔ HZ / UL WireGuard (default: concise checklist).
#
# Usage:
#   make diagnose              # auto role, concise
#   make diagnose ROLE=hk
#   make diagnose ROLE=hz
#   make diagnose ROLE=ul
#   make diagnose VERBOSE=1    # full dump
#   bash scripts/diagnose.sh hz --verbose
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  # shellcheck source=load-env.sh
  source "$ROOT/scripts/load-env.sh"
  load_env "$ROOT/.env" || true
fi

ORIGIN_WG_IP="${ORIGIN_WG_IP:-10.66.0.2}"
HK_WG_IP="${HK_WG_IP:-10.66.0.1}"
UL_WG_IP="${UL_WG_IP:-10.66.0.3}"
USERBANK_ORIGIN_PORT="${USERBANK_ORIGIN_PORT:-80}"
EFFORT_ORIGIN_PORT="${EFFORT_ORIGIN_PORT:-8090}"
USERBANK_HEALTH_PATH="${USERBANK_HEALTH_PATH:-/healthz}"
EFFORT_HEALTH_PATH="${EFFORT_HEALTH_PATH:-/}"
WG_CONF="${WG_CONF:-/etc/wireguard/wg0.conf}"

ROLE="${ROLE:-auto}"
VERBOSE="${VERBOSE:-0}"

ARGS=()
for a in "$@"; do
  case "$a" in
    -v|--verbose|verbose) VERBOSE=1 ;;
    hk|HK|hz|HZ|ul|UL|auto|hongkong|hangzhou|mainland|ulanqab) ROLE="$a" ;;
    *) ARGS+=("$a") ;;
  esac
done
# positional ROLE still wins if passed as $1 without flag style
if [[ ${#ARGS[@]} -gt 0 ]]; then
  ROLE="${ARGS[0]}"
fi

ok=0
fail=0

pass() { printf '  %-28s OK\n' "$1"; ok=$((ok + 1)); }
bad()  { printf '  %-28s FAIL  %s\n' "$1" "${2:-}"; fail=$((fail + 1)); }
info() { printf '  %-28s %s\n' "$1" "$2"; }

redact_conf() {
  if [[ -f "$WG_CONF" ]]; then
    sudo sed -E 's/^(PrivateKey\s*=\s*).*/\1<redacted>/' "$WG_CONF" 2>/dev/null \
      || sed -E 's/^(PrivateKey\s*=\s*).*/\1<redacted>/' "$WG_CONF"
  fi
}

conf_get() {
  # last matching key in conf (Interface/Peer sections share names carefully)
  local key="$1"
  sudo grep -E "^[[:space:]]*${key}[[:space:]]*=" "$WG_CONF" 2>/dev/null | tail -1 | sed -E "s/^[^=]+=[[:space:]]*//" || true
}

conf_get_all() {
  local key="$1"
  sudo grep -E "^[[:space:]]*${key}[[:space:]]*=" "$WG_CONF" 2>/dev/null | sed -E "s/^[^=]+=[[:space:]]*//" || true
}

detect_role() {
  local addr
  addr="$(ip -4 -o addr show wg0 2>/dev/null | awk '{print $4}' | head -1 || true)"
  case "$addr" in
    ${HK_WG_IP}/*|${HK_WG_IP}) echo hk ;;
    ${ORIGIN_WG_IP}/*|${ORIGIN_WG_IP}) echo hz ;;
    ${UL_WG_IP}/*|${UL_WG_IP}) echo ul ;;
    *)
      if [[ -f "$WG_CONF" ]] && grep -q "Address = ${HK_WG_IP}" "$WG_CONF" 2>/dev/null; then
        echo hk
      elif [[ -f "$WG_CONF" ]] && grep -q "Address = ${ORIGIN_WG_IP}" "$WG_CONF" 2>/dev/null; then
        echo hz
      elif [[ -f "$WG_CONF" ]] && grep -q "Address = ${UL_WG_IP}" "$WG_CONF" 2>/dev/null; then
        echo ul
      else
        echo unknown
      fi
      ;;
  esac
}

case "$ROLE" in
  auto) ROLE="$(detect_role)" ;;
esac
case "$ROLE" in
  hk|HK|hongkong|edge) ROLE=hk ;;
  hz|HZ|hangzhou|mainland|ecs) ROLE=hz ;;
  ul|UL|ulanqab|wulanchabu|wlc) ROLE=ul ;;
  unknown)
    echo "Cannot detect role (no wg0). Use: make diagnose ROLE=hk|hz|ul" >&2
    exit 2
    ;;
  *)
    echo "Usage: $0 [hk|hz|ul|auto] [--verbose]" >&2
    exit 2
    ;;
esac

if [[ "$ROLE" == "hk" ]]; then
  expect_addr="$HK_WG_IP"
  expect_allowed="$ORIGIN_WG_IP"
  peer_ping="$ORIGIN_WG_IP"
elif [[ "$ROLE" == "ul" ]]; then
  expect_addr="$UL_WG_IP"
  expect_allowed="$HK_WG_IP"
  peer_ping="$HK_WG_IP"
else
  expect_addr="$ORIGIN_WG_IP"
  expect_allowed="$HK_WG_IP"
  peer_ping="$HK_WG_IP"
fi

echo "== diagnose ROLE=${ROLE} compact${VERBOSE:+ verbose} =="

# --- checklist ---
echo
echo "[WireGuard checklist]"

if ! command -v wg >/dev/null 2>&1; then
  bad "wireguard-tools" "sudo apt install -y wireguard"
  echo
  exit 1
fi

if ! ip link show wg0 >/dev/null 2>&1; then
  bad "wg0 up" "sudo wg-quick up wg0"
else
  pass "wg0 up"
fi

if [[ ! -f "$WG_CONF" ]]; then
  bad "conf exists" "missing ${WG_CONF}"
else
  pass "conf ${WG_CONF}"
fi

actual_addr="$(ip -4 -o addr show wg0 2>/dev/null | awk '{print $4}' | head -1 | cut -d/ -f1 || true)"
info "Address (live)" "${actual_addr:-none}"
if [[ "$actual_addr" == "$expect_addr" ]]; then
  pass "Address == ${expect_addr}"
else
  bad "Address == ${expect_addr}" "live=${actual_addr:-none}"
fi

local_pub="$(sudo wg show wg0 public-key 2>/dev/null || true)"
info "This host PublicKey" "${local_pub:-none}"

peer_pub="$(sudo wg show wg0 peers 2>/dev/null | head -1 || true)"
info "Peer PublicKey" "${peer_pub:-none}"
if [[ -z "$peer_pub" ]]; then
  bad "Peer PublicKey set" "edit ${WG_CONF} [Peer] PublicKey"
else
  pass "Peer PublicKey set"
fi

endpoint_live="$(sudo wg show wg0 endpoints 2>/dev/null | awk 'NR==1{print $2}' || true)"
endpoint_conf="$(conf_get Endpoint)"
info "Endpoint (live)" "${endpoint_live:-(none)}"
info "Endpoint (conf)" "${endpoint_conf:-(none)}"
if [[ -n "$endpoint_live" && "$endpoint_live" != "(none)" ]] || [[ -n "$endpoint_conf" ]]; then
  pass "Endpoint set"
else
  bad "Endpoint set" "need peer public-ip:51820"
fi

allowed_conf="$(conf_get_all AllowedIPs | tr '\n' ' ')"
allowed_live="$(sudo wg show wg0 allowed-ips 2>/dev/null | awk '{$1=""; sub(/^ /,""); print}' | tr '\n' ' ' || true)"
info "AllowedIPs (conf)" "${allowed_conf:-(none)}"
if echo "${allowed_conf} ${allowed_live}" | grep -q "$expect_allowed"; then
  pass "AllowedIPs has ${expect_allowed}"
else
  bad "AllowedIPs has ${expect_allowed}/32" "conf=${allowed_conf:-none}"
fi
if [[ "$ROLE" == "hk" ]]; then
  if echo "${allowed_conf} ${allowed_live}" | grep -q "$UL_WG_IP"; then
    pass "AllowedIPs has ${UL_WG_IP} (UL)"
  else
    info "UL peer" "not configured (optional)"
  fi
fi

now="$(date +%s)"
hs_any=0
while read -r _pub hs; do
  [[ -z "${hs:-}" ]] && continue
  hs_any=1
  if [[ "$hs" != "0" ]]; then
    age=$((now - hs))
    info "handshake ${_pub:0:8}…" "${age}s ago"
    if [[ "$age" -le 180 ]]; then
      pass "handshake ${_pub:0:8}… fresh"
    elif [[ "$age" -le 1800 ]]; then
      bad "handshake ${_pub:0:8}… fresh" "${age}s ago — check UDP 51820 / keys / Endpoint"
    else
      bad "handshake ${_pub:0:8}… fresh" "${age}s ago (stale) — keys/Endpoint/SG"
    fi
  else
    bad "handshake ${_pub:0:8}…" "none — Peer PublicKey/Endpoint wrong, UDP 51820 blocked, or peer wg down"
  fi
done < <(sudo wg show wg0 latest-handshakes 2>/dev/null || true)
if [[ "$hs_any" -eq 0 ]]; then
  bad "handshake" "none — Peer PublicKey/Endpoint wrong, UDP 51820 blocked, or peer wg down"
fi

echo
echo "[Connectivity]"
if ping -c2 -W2 "$peer_ping" >/dev/null 2>&1; then
  pass "ping ${peer_ping}"
else
  bad "ping ${peer_ping}" "fix WG before HTTP"
fi

if [[ "$ROLE" == "hk" ]]; then
  if ping -c2 -W2 "$UL_WG_IP" >/dev/null 2>&1; then
    pass "ping ${UL_WG_IP} (UL)"
  else
    info "ping ${UL_WG_IP} (UL)" "skip/fail — optional test spoke"
  fi
  if curl -fsS -m5 "http://${ORIGIN_WG_IP}:${USERBANK_ORIGIN_PORT}${USERBANK_HEALTH_PATH}" >/dev/null 2>&1; then
    pass "HTTP UB :${USERBANK_ORIGIN_PORT}"
  else
    bad "HTTP UB :${USERBANK_ORIGIN_PORT}" "WG first; then on HZ: make diagnose ROLE=hz"
  fi
  if curl -fsS -m5 "http://${ORIGIN_WG_IP}:${EFFORT_ORIGIN_PORT}${EFFORT_HEALTH_PATH}" >/dev/null 2>&1; then
    pass "HTTP ET :${EFFORT_ORIGIN_PORT}"
  else
    bad "HTTP ET :${EFFORT_ORIGIN_PORT}" "WG first; then HZ listeners/firewall"
  fi
  if ss -lnt 2>/dev/null | grep -q "10.66.0.1:8888" || ss -lnt 2>/dev/null | grep -q "${HK_WG_IP}:8888"; then
    pass "searxng ${HK_WG_IP}:8888"
  else
    bad "searxng ${HK_WG_IP}:8888" "make up — SearXNG binds wg0 after WireGuard"
  fi
  if curl -fsS -m8 "http://${HK_WG_IP}:8888/search?q=bosch&format=json&engines=bing" >/dev/null 2>&1; then
    pass "SearXNG JSON search"
  else
    bad "SearXNG JSON search" "container / bind / HK egress to Bing"
  fi
elif [[ "$ROLE" == "hz" ]]; then
  if curl -fsS -m3 "http://127.0.0.1:${USERBANK_ORIGIN_PORT}${USERBANK_HEALTH_PATH}" >/dev/null 2>&1; then
    pass "local UB :${USERBANK_ORIGIN_PORT}"
  else
    bad "local UB :${USERBANK_ORIGIN_PORT}" "nginx/stack down?"
  fi
  if curl -fsS -m3 "http://127.0.0.1:${EFFORT_ORIGIN_PORT}${EFFORT_HEALTH_PATH}" >/dev/null 2>&1; then
    pass "local ET :${EFFORT_ORIGIN_PORT}"
  else
    bad "local ET :${EFFORT_ORIGIN_PORT}" "frontend down? FRONTEND_PORT"
  fi
  if curl -fsS -m8 "http://${HK_WG_IP}:8888/search?q=bosch&format=json&engines=bing" >/dev/null 2>&1; then
    pass "SearXNG via HK"
  else
    bad "SearXNG via HK" "from HZ: curl http://${HK_WG_IP}:8888/search?q=bosch&format=json"
  fi
else
  info "origin HTTP" "skipped on UL (test spoke — no prod apps)"
fi

echo
echo "Result: ${ok} ok, ${fail} fail"
if [[ "$fail" -gt 0 ]]; then
  echo
  echo "Fix order:"
  echo "  1) Both SGs: UDP 51820 from peer public IP"
  echo "  2) Peer PublicKey = other host's PublicKey (wg show)"
  echo "  3) Endpoint = other host's public IP:51820"
  echo "  4) Address HK=${HK_WG_IP} / HZ=${ORIGIN_WG_IP} / UL=${UL_WG_IP}; AllowedIPs = peer /32"
  echo "  5) sudo wg-quick down wg0; sudo wg-quick up wg0"
  if [[ "$VERBOSE" != "1" ]]; then
    echo "  (re-run with VERBOSE=1 for full dump)"
  fi
fi

# --- verbose dump ---
if [[ "$VERBOSE" == "1" ]]; then
  echo
  echo "======== verbose ========"
  echo "--- wg show ---"
  sudo wg show || true
  echo
  echo "--- ${WG_CONF} (redacted) ---"
  redact_conf || true
  echo
  echo "--- ip addr wg0 ---"
  ip -4 addr show wg0 2>/dev/null || true
  echo
  echo "--- routes 10.66/wg0 ---"
  ip -4 route | grep -E '10\.66\.0\.|wg0' || true
  echo
  echo "--- public IP ---"
  curl -4 -fsS -m5 ifconfig.me 2>/dev/null || curl -4 -fsS -m5 ip.sb 2>/dev/null || echo "?"
  echo
  if [[ "$ROLE" == "hz" ]]; then
    echo "--- listeners ---"
    ss -lntp 2>/dev/null | grep -E ":${USERBANK_ORIGIN_PORT}\s|:${EFFORT_ORIGIN_PORT}\s" || true
    echo
    echo "--- ufw ---"
    sudo ufw status 2>/dev/null || echo "(no ufw)"
    echo
    echo "--- curl loopback / wg-ip ---"
    curl -fsS -m5 -o /dev/null -w "loopback UB %{http_code}\n" "http://127.0.0.1:${USERBANK_ORIGIN_PORT}${USERBANK_HEALTH_PATH}" || echo "loopback UB fail"
    curl -fsS -m5 -o /dev/null -w "loopback ET %{http_code}\n" "http://127.0.0.1:${EFFORT_ORIGIN_PORT}${EFFORT_HEALTH_PATH}" || echo "loopback ET fail"
    curl -fsS -m5 -o /dev/null -w "wg-ip UB %{http_code}\n" "http://${ORIGIN_WG_IP}:${USERBANK_ORIGIN_PORT}${USERBANK_HEALTH_PATH}" || echo "wg-ip UB fail"
    curl -fsS -m5 -o /dev/null -w "wg-ip ET %{http_code}\n" "http://${ORIGIN_WG_IP}:${EFFORT_ORIGIN_PORT}${EFFORT_HEALTH_PATH}" || echo "wg-ip ET fail"
  else
    echo "--- docker ---"
    command -v docker >/dev/null && docker compose ps 2>/dev/null || echo "(no docker)"
  fi
fi

[[ "$fail" -eq 0 ]]
