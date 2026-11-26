#!/usr/bin/env bash
# Resolve docker compose CLI (plugin or standalone). Source this file.
#
# Sets: COMPOSE_CMD as array, e.g. (docker compose) or (docker-compose)
# Usage:  source "$ROOT/scripts/compose-cmd.sh"
#         "${COMPOSE_CMD[@]}" up -d tunnel-userbank

resolve_compose_cmd() {
  COMPOSE_CMD=()
  if docker compose version >/dev/null 2>&1; then
    COMPOSE_CMD=(docker compose)
    return 0
  fi
  if command -v docker-compose >/dev/null 2>&1; then
    if docker-compose version >/dev/null 2>&1; then
      COMPOSE_CMD=(docker-compose)
      return 0
    fi
  fi
  echo "No working Compose CLI found." >&2
  echo "  Install one of:" >&2
  echo "    sudo apt update && sudo apt install -y docker-compose-v2" >&2
  echo "    # or: sudo apt install -y docker-compose" >&2
  echo "  Check: docker compose version   OR   docker-compose version" >&2
  return 1
}

compose() {
  resolve_compose_cmd || return 1
  "${COMPOSE_CMD[@]}" "$@"
}
