#!/usr/bin/env bash
# Deprecated one-shot: ensure keys exist (never rotate) then apply peer conf.
# Prefer: make hk|hz|ul   then   make apply-hk|apply-hz|apply-ul
# UL on HK: make add-peer (do not apply-hk again).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROLE="${1:-}"

echo "NOTE: prefer 'make ${ROLE}' then 'make apply-${ROLE} PEER_PUBLIC_KEY=… ENDPOINT=…'." >&2
echo "      Keys are reused if present; this wrapper never rotates them." >&2

FORCE=0 bash "$ROOT/scripts/gen-keys.sh" "$ROLE"
FORCE="${FORCE:-0}" PEER_PUBLIC_KEY="${PEER_PUBLIC_KEY:-}" ENDPOINT="${ENDPOINT:-}" \
  PEER_PUB_FILE="${PEER_PUB_FILE:-}" SKIP_UP="${SKIP_UP:-0}" \
  bash "$ROOT/scripts/apply-wg.sh" "$ROLE"
