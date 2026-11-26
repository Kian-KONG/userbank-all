#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# shellcheck source=compose-cmd.sh
source "$ROOT/scripts/compose-cmd.sh"
resolve_compose_cmd || exit 1

"${COMPOSE_CMD[@]}" down
echo "edge stopped (searxng + UserBank + Effort tunnels)"
