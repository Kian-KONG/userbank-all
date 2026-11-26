#!/usr/bin/env bash
# Install WireGuard template into /etc/wireguard/wg0.conf
#
# Usage:
#   bash scripts/setup-wg.sh hk
#   bash scripts/setup-wg.sh hz
#   bash scripts/setup-wg.sh ul
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROLE="${1:-${ROLE:-}}"
WG_CONF="${WG_CONF:-/etc/wireguard/wg0.conf}"
FORCE="${FORCE:-0}"

usage() {
  echo "Usage: $0 hk|hz|ul" >&2
  echo "  make setup-wg-hk  # on Hong Kong edge host" >&2
  echo "  make setup-wg-hz  # on Hangzhou ECS (UB + ET same host)" >&2
  echo "  make setup-wg-ul  # on Ulanqab test host" >&2
  exit 1
}

case "$ROLE" in
  hk|HK|hongkong|edge) ROLE=hk; SRC="$ROOT/wireguard/hk.conf.example" ;;
  hz|HZ|hangzhou|mainland|ecs|origin|cn|userbank|ub)
    ROLE=hz
    SRC="$ROOT/wireguard/hz.conf.example"
    ;;
  ul|UL|ulanqab|wulanchabu|wlc)
    ROLE=ul
    SRC="$ROOT/wireguard/ul.conf.example"
    ;;
  *) usage ;;
esac

if [[ ! -f "$SRC" ]]; then
  echo "Missing template: $SRC" >&2
  exit 1
fi

if [[ -f "$WG_CONF" && "$FORCE" != "1" ]]; then
  echo "Already exists: $WG_CONF" >&2
  echo "  Edit it in place, or FORCE=1 $0 $ROLE to overwrite from template." >&2
  sudo head -n 5 "$WG_CONF" 2>/dev/null || head -n 5 "$WG_CONF" || true
  exit 0
fi

echo "Installing WireGuard template ($ROLE)"
echo "  from: $SRC"
echo "  to:   $WG_CONF"

sudo mkdir -p "$(dirname "$WG_CONF")"
sudo cp "$SRC" "$WG_CONF"
sudo chmod 600 "$WG_CONF"

cat <<EOF

Installed. Next:
  1) make gen-keys
  2) sudo nano ${WG_CONF}  # PrivateKey, Peer PublicKey, Endpoint
  3) Open UDP 51820 on HK (spokes dial HK; inbound on UL/HZ optional)
  4) make wg-up
  5) From HK: make check-origin
EOF
