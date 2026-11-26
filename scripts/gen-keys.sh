#!/usr/bin/env bash
# Generate THIS host's WireGuard keypair + detect public IP (for peer Endpoint).
# Reuses wireguard/generated/<role>.{key,pub} unless FORCE=1.
# Always refreshes public IP (override with PUBLIC_IP=x.x.x.x).
#
# Usage:
#   make hk                 # on Hong Kong host
#   make hz                 # on Hangzhou host
#   make ul                 # on Ulanqab test host
#   FORCE=1 make hk         # rotate keys (must re-apply peer on the other side!)
#   PUBLIC_IP=1.2.3.4 make hk
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROLE="${1:-${ROLE:-}}"
FORCE="${FORCE:-0}"
KEYS_DIR="${KEYS_DIR:-$ROOT/wireguard/generated}"
WG_PORT="${WG_PORT:-51820}"

usage() {
  echo "Usage: $0 hk|hz|ul" >&2
  echo "  FORCE=1 $0 hk              # regenerate keys even if files exist" >&2
  echo "  PUBLIC_IP=x.x.x.x $0 hk    # skip auto-detect" >&2
  exit 1
}

case "$ROLE" in
  hk|HK|hongkong|edge) ROLE=hk ;;
  hz|HZ|hangzhou|mainland|ecs) ROLE=hz ;;
  ul|UL|ulanqab|wulanchabu|wlc) ROLE=ul ;;
  *) usage ;;
esac

command -v wg >/dev/null || {
  echo "Install wireguard: sudo apt update && sudo apt install -y wireguard" >&2
  exit 1
}

mkdir -p "$KEYS_DIR"
chmod 700 "$KEYS_DIR" 2>/dev/null || true
KEY_FILE="$KEYS_DIR/${ROLE}.key"
PUB_FILE="$KEYS_DIR/${ROLE}.pub"
IP_FILE="$KEYS_DIR/${ROLE}.public-ip"
EP_FILE="$KEYS_DIR/${ROLE}.endpoint"
SHARE_FILE="$KEYS_DIR/${ROLE}.share.txt"

detect_public_ip() {
  local ip=""
  if [[ -n "${PUBLIC_IP:-}" ]]; then
    printf '%s' "${PUBLIC_IP}"
    return 0
  fi
  # Prefer IPv4; try several providers
  local url
  for url in \
    "https://api.ipify.org" \
    "https://ifconfig.me/ip" \
    "https://ip.sb" \
    "https://icanhazip.com"; do
    ip="$(curl -4 -fsS --connect-timeout 3 --max-time 5 "$url" 2>/dev/null | tr -d '[:space:]' || true)"
    if [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
      printf '%s' "$ip"
      return 0
    fi
  done
  return 1
}

if [[ -f "$KEY_FILE" && -f "$PUB_FILE" && "$FORCE" != "1" ]]; then
  PRIV="$(tr -d '\r\n' <"$KEY_FILE")"
  PUB="$(tr -d '\r\n' <"$PUB_FILE")"
  expect="$(printf '%s\n' "$PRIV" | wg pubkey)"
  if [[ "$PUB" != "$expect" ]]; then
    echo "WARN: ${PUB_FILE} does not match private key — rewriting pub" >&2
    PUB="$expect"
    printf '%s\n' "$PUB" >"$PUB_FILE"
  fi
  echo "Reusing existing ${ROLE} keys (FORCE=1 to rotate):"
else
  if [[ "$FORCE" == "1" && -f "$KEY_FILE" ]]; then
    echo "FORCE=1 — rotating ${ROLE} keys (other host must update Peer PublicKey!)"
  else
    echo "Generating new ${ROLE} keys..."
  fi
  umask 077
  PRIV="$(wg genkey)"
  PUB="$(printf '%s\n' "$PRIV" | wg pubkey)"
  printf '%s\n' "$PRIV" >"$KEY_FILE"
  printf '%s\n' "$PUB" >"$PUB_FILE"
  chmod 600 "$KEY_FILE" "$PUB_FILE"
fi

echo "Detecting this host public IP..."
PUBLIC_IP_RESOLVED=""
if PUBLIC_IP_RESOLVED="$(detect_public_ip)"; then
  printf '%s\n' "$PUBLIC_IP_RESOLVED" >"$IP_FILE"
  ENDPOINT_SELF="${PUBLIC_IP_RESOLVED}:${WG_PORT}"
  printf '%s\n' "$ENDPOINT_SELF" >"$EP_FILE"
else
  echo "WARN: could not auto-detect public IP — set PUBLIC_IP=x.x.x.x and re-run" >&2
  PUBLIC_IP_RESOLVED=""
  ENDPOINT_SELF=""
  rm -f "$IP_FILE" "$EP_FILE" 2>/dev/null || true
fi

# Share snippet for the other host (safe to paste / scp)
{
  echo "ROLE=${ROLE}"
  echo "PUBLIC_KEY=${PUB}"
  if [[ -n "$ENDPOINT_SELF" ]]; then
    echo "ENDPOINT=${ENDPOINT_SELF}"
    echo "PUBLIC_IP=${PUBLIC_IP_RESOLVED}"
  else
    echo "ENDPOINT="
    echo "PUBLIC_IP="
  fi
} >"$SHARE_FILE"

echo
echo "  role:       ${ROLE}"
echo "  private:    ${KEY_FILE}"
echo "  public:     ${PUB_FILE}"
echo "  PublicKey:  ${PUB}"
if [[ -n "$ENDPOINT_SELF" ]]; then
  echo "  PublicIP:   ${PUBLIC_IP_RESOLVED}"
  echo "  Endpoint:   ${ENDPOINT_SELF}   ← other host uses this as ENDPOINT"
else
  echo "  PublicIP:   (unknown)"
  echo "  Endpoint:   (set PUBLIC_IP=... and re-run make ${ROLE})"
fi
echo "  share file: ${SHARE_FILE}"
echo

# Clipboard: PublicKey + Endpoint block
CLIP="$(printf 'PUBLIC_KEY=%s\nENDPOINT=%s\n' "$PUB" "${ENDPOINT_SELF:-}")"
copied=0
if command -v pbcopy >/dev/null 2>&1; then
  printf '%s' "$CLIP" | pbcopy && copied=1
elif command -v xclip >/dev/null 2>&1; then
  printf '%s' "$CLIP" | xclip -selection clipboard && copied=1
elif command -v xsel >/dev/null 2>&1; then
  printf '%s' "$CLIP" | xsel --clipboard --input && copied=1
elif command -v wl-copy >/dev/null 2>&1; then
  printf '%s' "$CLIP" | wl-copy && copied=1
fi
if [[ "$copied" == "1" ]]; then
  echo "PublicKey + Endpoint copied to clipboard."
else
  echo "Clipboard unavailable — copy from above or: cat ${SHARE_FILE}"
fi

echo
echo "Give the OTHER host these two values:"
echo "  PEER_PUBLIC_KEY=${PUB}"
if [[ -n "$ENDPOINT_SELF" ]]; then
  echo "  ENDPOINT=${ENDPOINT_SELF}"
else
  echo "  ENDPOINT=<this-host-public-ip>:${WG_PORT}"
fi
echo
echo "Next on the OTHER host:"
if [[ "$ROLE" == "hk" ]]; then
  echo "  make hz"
  if [[ -n "$ENDPOINT_SELF" ]]; then
    echo "  make apply-hz FORCE=1 PEER_PUBLIC_KEY=${PUB} ENDPOINT=${ENDPOINT_SELF}"
  else
    echo "  make apply-hz FORCE=1 PEER_PUBLIC_KEY=${PUB} ENDPOINT=<hk-public-ip>:${WG_PORT}"
  fi
  echo "  # extra spoke (UL): make add-peer NAME=ul PEER_PUBLIC_KEY=<ul.pub> ALLOWED_IPS=10.66.0.3/32"
elif [[ "$ROLE" == "ul" ]]; then
  echo "  # on HK — add-peer, do NOT re-run apply-hk (that would wipe HZ):"
  echo "  make add-peer NAME=ul PEER_PUBLIC_KEY=${PUB} ALLOWED_IPS=10.66.0.3/32"
else
  echo "  make hk"
  if [[ -n "$ENDPOINT_SELF" ]]; then
    echo "  make apply-hk FORCE=1 PEER_PUBLIC_KEY=${PUB} ENDPOINT=${ENDPOINT_SELF}"
  else
    echo "  make apply-hk FORCE=1 PEER_PUBLIC_KEY=${PUB} ENDPOINT=<hz-public-ip>:${WG_PORT}"
  fi
fi
echo
if [[ "$ROLE" == "ul" ]]; then
  echo "Then on THIS host (after HK ran add-peer):"
  echo "  make apply-ul FORCE=1 PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-public-ip>:${WG_PORT}"
else
  echo "Then on THIS host (after peer ran make hz|hk):"
  echo "  make apply-${ROLE} FORCE=1 PEER_PUBLIC_KEY=<peer.pub> ENDPOINT=<peer.endpoint>"
fi
