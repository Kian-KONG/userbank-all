#!/usr/bin/env bash
# Append a [Peer] to an existing wg0.conf and hot-reload (no wg-quick down).
# Use on HK to add UL (or any extra spoke) without replacing the HZ peer.
#
# Usage:
#   make add-peer NAME=ul PEER_PUBLIC_KEY=<ul.pub> ALLOWED_IPS=10.66.0.3/32
#   ENDPOINT is optional (spoke initiates via PersistentKeepalive)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WG_CONF="${WG_CONF:-/etc/wireguard/wg0.conf}"
KEYS_DIR="${KEYS_DIR:-$ROOT/wireguard/generated}"
NAME="${NAME:-}"
PEER_PUBLIC_KEY="${PEER_PUBLIC_KEY:-${PEER_PUB:-}}"
ALLOWED_IPS="${ALLOWED_IPS:-}"
ENDPOINT="${ENDPOINT:-${PEER_ENDPOINT:-}}"
SKIP_UP="${SKIP_UP:-0}"

usage() {
  echo "Usage: NAME=ul PEER_PUBLIC_KEY=<pub> ALLOWED_IPS=10.66.0.3/32 $0" >&2
  echo "  ENDPOINT=<ip:51820>   optional (omit when the spoke dials HK)" >&2
  echo "  (does NOT generate keys — run make ul on the spoke first)" >&2
  exit 1
}

case "$NAME" in
  ul|UL|ulanqab|wulanchabu|wlc) NAME=ul ;;
esac

if [[ -z "$ALLOWED_IPS" && "$NAME" == "ul" ]]; then
  ALLOWED_IPS="10.66.0.3/32"
fi

if [[ -n "$ALLOWED_IPS" && "$ALLOWED_IPS" != */* ]]; then
  ALLOWED_IPS="${ALLOWED_IPS}/32"
fi
if [[ -n "$ENDPOINT" && "$ENDPOINT" != *:* ]]; then
  ENDPOINT="${ENDPOINT}:51820"
fi

if [[ -z "$NAME" || -z "$PEER_PUBLIC_KEY" || -z "$ALLOWED_IPS" ]]; then
  usage
fi

command -v wg >/dev/null || {
  echo "Install wireguard: sudo apt update && sudo apt install -y wireguard" >&2
  exit 1
}

if [[ ! -f "$WG_CONF" ]]; then
  echo "Missing ${WG_CONF} — apply the primary peer first (make apply-hk)." >&2
  exit 1
fi

if sudo grep -Fq "$PEER_PUBLIC_KEY" "$WG_CONF"; then
  echo "Peer PublicKey already in ${WG_CONF} — nothing to add."
  sudo wg show 2>/dev/null || true
  exit 0
fi

if sudo grep -Eq "^[[:space:]]*AllowedIPs[[:space:]]*=[[:space:]]*${ALLOWED_IPS}([[:space:]]|,|$)" "$WG_CONF"; then
  echo "ERROR: AllowedIPs ${ALLOWED_IPS} already present in ${WG_CONF}." >&2
  exit 1
fi

BLOCK="$(
  cat <<EOF

[Peer]
# ${NAME}
PublicKey = ${PEER_PUBLIC_KEY}
AllowedIPs = ${ALLOWED_IPS}
EOF
)"
if [[ -n "$ENDPOINT" ]]; then
  BLOCK="${BLOCK}
Endpoint = ${ENDPOINT}"
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP" "${STRIP:-}"' EXIT
sudo cat "$WG_CONF" >"$TMP"
printf '%s\n' "$BLOCK" >>"$TMP"

sudo cp "$TMP" "$WG_CONF"
sudo chmod 600 "$WG_CONF"

mkdir -p "$KEYS_DIR/peers"
printf '%s\n' "$PEER_PUBLIC_KEY" >"$KEYS_DIR/peers/${NAME}.pub"
printf '%s\n' "$ALLOWED_IPS" >"$KEYS_DIR/peers/${NAME}.allowed-ips"
if [[ -n "$ENDPOINT" ]]; then
  printf '%s\n' "$ENDPOINT" >"$KEYS_DIR/peers/${NAME}.endpoint"
fi

echo "Appended [Peer] ${NAME} (${ALLOWED_IPS}) to ${WG_CONF}"

[[ "$SKIP_UP" == "1" ]] && { echo "SKIP_UP=1"; exit 0; }

if sudo wg show wg0 >/dev/null 2>&1; then
  STRIP="$(mktemp)"
  sudo wg-quick strip wg0 >"$STRIP"
  sudo wg syncconf wg0 "$STRIP"
  echo "Hot-reloaded wg0 (syncconf — existing peers stay up)."
else
  sudo wg-quick up wg0
fi
sudo wg show
echo
echo "Done add-peer ${NAME}. On the spoke: make apply-${NAME} FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-ip>:51820"
echo "Then: make diagnose ROLE=${NAME}   and on HK: ping ${ALLOWED_IPS%/*}"
