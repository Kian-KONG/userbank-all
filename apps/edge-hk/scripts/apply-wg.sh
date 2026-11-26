#!/usr/bin/env bash
# Apply WireGuard config from template + EXISTING local keys. Never genkey.
#
# Prerequisites:
#   make hk   or   make hz    # once per host (reuses keys if present)
#
# Usage:
#   make apply-hk PEER_PUBLIC_KEY=<hz.pub> ENDPOINT=<hz-public-ip>
#   make apply-hz PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-public-ip>
#   make apply-ul PEER_PUBLIC_KEY=<hk.pub> ENDPOINT=<hk-public-ip>
#
# Optional:
#   PEER_PUB_FILE=wireguard/generated/peer.pub
#   FORCE=1          overwrite /etc/wireguard/wg0.conf if present
#   SKIP_UP=1        write conf only
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROLE="${1:-${ROLE:-}}"
WG_CONF="${WG_CONF:-/etc/wireguard/wg0.conf}"
FORCE="${FORCE:-0}"
SKIP_UP="${SKIP_UP:-0}"
KEYS_DIR="${KEYS_DIR:-$ROOT/wireguard/generated}"

usage() {
  echo "Usage: $0 hk|hz|ul" >&2
  echo "  PEER_PUBLIC_KEY=<peer.pub> ENDPOINT=<peer-ip> $0 hk|hz|ul" >&2
  echo "  (does NOT generate keys — run make hk / make hz / make ul first)" >&2
  exit 1
}

case "$ROLE" in
  hk|HK|hongkong|edge) ROLE=hk; SRC="$ROOT/wireguard/hk.conf.example" ;;
  hz|HZ|hangzhou|mainland|ecs) ROLE=hz; SRC="$ROOT/wireguard/hz.conf.example" ;;
  ul|UL|ulanqab|wulanchabu|wlc) ROLE=ul; SRC="$ROOT/wireguard/ul.conf.example" ;;
  *) usage ;;
esac

[[ -f "$SRC" ]] || { echo "Missing $SRC" >&2; exit 1; }
command -v wg >/dev/null || {
  echo "Install wireguard: sudo apt update && sudo apt install -y wireguard" >&2
  exit 1
}

KEY_FILE="$KEYS_DIR/${ROLE}.key"
PUB_FILE="$KEYS_DIR/${ROLE}.pub"
if [[ ! -f "$KEY_FILE" ]]; then
  echo "Missing local private key: ${KEY_FILE}" >&2
  echo "Run first (on this host): make ${ROLE}" >&2
  exit 1
fi

PRIV="$(tr -d '\r\n' <"$KEY_FILE")"
LOCAL_PUB="$(tr -d '\r\n' <"$PUB_FILE" 2>/dev/null || printf '%s\n' "$PRIV" | wg pubkey)"
expect="$(printf '%s\n' "$PRIV" | wg pubkey)"
if [[ "$LOCAL_PUB" != "$expect" ]]; then
  LOCAL_PUB="$expect"
  printf '%s\n' "$LOCAL_PUB" >"$PUB_FILE"
fi

PEER_PUBLIC_KEY="${PEER_PUBLIC_KEY:-${PEER_PUB:-}}"
if [[ -z "$PEER_PUBLIC_KEY" && -n "${PEER_PUB_FILE:-}" && -f "${PEER_PUB_FILE}" ]]; then
  PEER_PUBLIC_KEY="$(tr -d '\r\n' <"${PEER_PUB_FILE}")"
fi
if [[ -z "$PEER_PUBLIC_KEY" && -f "$KEYS_DIR/peer.pub" ]]; then
  PEER_PUBLIC_KEY="$(tr -d '\r\n' <"$KEYS_DIR/peer.pub")"
fi

ENDPOINT="${ENDPOINT:-${PEER_ENDPOINT:-}}"

if [[ -z "$PEER_PUBLIC_KEY" && -t 0 ]]; then
  read -r -p "Peer PublicKey: " PEER_PUBLIC_KEY
fi
if [[ -z "$ENDPOINT" && -t 0 ]]; then
  read -r -p "Peer Endpoint (public-ip or public-ip:51820): " ENDPOINT
fi
if [[ -n "$ENDPOINT" && "$ENDPOINT" != *:* ]]; then
  ENDPOINT="${ENDPOINT}:51820"
fi

if [[ -z "$PEER_PUBLIC_KEY" || -z "$ENDPOINT" ]]; then
  echo "Need PEER_PUBLIC_KEY and ENDPOINT (this script never generates keys)." >&2
  echo "  make apply-${ROLE} PEER_PUBLIC_KEY=<peer.pub> ENDPOINT=<peer-ip>" >&2
  exit 1
fi

# Refuse using our own public key as peer (common mistake)
if [[ "$PEER_PUBLIC_KEY" == "$LOCAL_PUB" ]]; then
  echo "ERROR: PEER_PUBLIC_KEY equals THIS host's PublicKey — use the OTHER host's key." >&2
  echo "  this host (${ROLE}): ${LOCAL_PUB}" >&2
  exit 1
fi

if [[ -f "$WG_CONF" && "$FORCE" != "1" ]]; then
  echo "Already exists: $WG_CONF" >&2
  echo "  Re-apply with same keys: FORCE=1 PEER_PUBLIC_KEY=... ENDPOINT=... make apply-${ROLE}" >&2
  echo "  (FORCE only overwrites conf — does not rotate keys)" >&2
  if [[ "$ROLE" == "hk" ]]; then
    echo "  WARNING: apply-hk replaces the whole file (HZ peer only). Re-add UL with make add-peer." >&2
  fi
  sudo wg show 2>/dev/null || true
  exit 0
fi

if [[ "$ROLE" == "hk" && "$FORCE" == "1" ]]; then
  echo "WARNING: apply-hk writes a single-peer conf (HZ). After this, re-run:" >&2
  echo "  make add-peer NAME=ul PEER_PUBLIC_KEY=<ul.pub> ALLOWED_IPS=10.66.0.3/32" >&2
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
cp "$SRC" "$TMP"

sed -e "s|<HK_PRIVATE_KEY>|${PRIV}|g" \
    -e "s|<HZ_PRIVATE_KEY>|${PRIV}|g" \
    -e "s|<UL_PRIVATE_KEY>|${PRIV}|g" \
    -e "s|<MAINLAND_PRIVATE_KEY>|${PRIV}|g" "$TMP" >"${TMP}.1"
mv "${TMP}.1" "$TMP"

sed -e "s|<HZ_PUBLIC_KEY>|${PEER_PUBLIC_KEY}|g" \
    -e "s|<UL_PUBLIC_KEY>|${PEER_PUBLIC_KEY}|g" \
    -e "s|<MAINLAND_PUBLIC_KEY>|${PEER_PUBLIC_KEY}|g" \
    -e "s|<HK_PUBLIC_KEY>|${PEER_PUBLIC_KEY}|g" "$TMP" >"${TMP}.1"
mv "${TMP}.1" "$TMP"

sed -e "s|<HZ_PUBLIC_IP>:51820|${ENDPOINT}|g" \
    -e "s|<MAINLAND_PUBLIC_IP>:51820|${ENDPOINT}|g" \
    -e "s|<HK_PUBLIC_IP>:51820|${ENDPOINT}|g" "$TMP" >"${TMP}.1"
mv "${TMP}.1" "$TMP"

# Persist peer pub for later re-apply
printf '%s\n' "$PEER_PUBLIC_KEY" >"$KEYS_DIR/peer.pub"
chmod 644 "$KEYS_DIR/peer.pub" 2>/dev/null || true
if [[ -n "${ENDPOINT}" ]]; then
  printf '%s\n' "${ENDPOINT}" >"$KEYS_DIR/peer.endpoint"
fi

sudo mkdir -p "$(dirname "$WG_CONF")"
sudo cp "$TMP" "$WG_CONF"
sudo chmod 600 "$WG_CONF"
echo "Wrote $WG_CONF (using ${KEY_FILE}, peer=${PEER_PUBLIC_KEY:0:20}…)"
echo "This host PublicKey (give to peer if needed): ${LOCAL_PUB}"

[[ "$SKIP_UP" == "1" ]] && { echo "SKIP_UP=1"; exit 0; }

if sudo wg show wg0 >/dev/null 2>&1; then
  sudo wg-quick down wg0 || true
fi
sudo wg-quick up wg0
sudo wg show
echo
echo "Done apply-${ROLE}. Both SGs: UDP 51820. Then: make diagnose ROLE=${ROLE}"
