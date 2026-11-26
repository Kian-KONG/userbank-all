#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Missing .env — cp .env.example .env" >&2
  exit 1
fi

# shellcheck source=load-env.sh
source "$ROOT/scripts/load-env.sh"
load_env "$ROOT/.env"

ORIGIN_WG_IP="${ORIGIN_WG_IP:-${USERBANK_WG_IP:-10.66.0.2}}"

if ! command -v curl >/dev/null 2>&1; then
  echo "curl is required" >&2
  exit 1
fi

# Same HZ ECS — UserBank :80 + EffortTracking :8090 + ux-brief :8092 (defaults)
CHECKS="${ORIGIN_CHECKS:-userbank|${USERBANK_ORIGIN_PORT:-80}|${USERBANK_HEALTH_PATH:-/healthz},effort|${EFFORT_ORIGIN_PORT:-8090}|${EFFORT_HEALTH_PATH:-/},uxbrief|${UXBRIEF_ORIGIN_PORT:-8092}|${UXBRIEF_HEALTH_PATH:-/healthz}}"

failed=0
IFS=',' read -r -a items <<< "$CHECKS"
for item in "${items[@]}"; do
  item="${item#"${item%%[![:space:]]*}"}"
  [[ -z "$item" ]] && continue

  # Prefer name|host|port|path; also accept name|port|path (uses ORIGIN_WG_IP)
  IFS='|' read -r a b c d <<< "$item"
  if [[ -n "${d:-}" ]]; then
    name="$a"; host="$b"; port="$c"; path="$d"
  elif [[ -n "${c:-}" ]]; then
    name="$a"; host="$ORIGIN_WG_IP"; port="$b"; path="$c"
  else
    echo "Bad ORIGIN_CHECKS entry: $item (want name|port|path or name|host|port|path)" >&2
    failed=1
    continue
  fi

  path="${path:-/}"
  [[ "$path" == /* ]] || path="/${path}"
  url="http://${host}:${port}${path}"
  echo "GET ${url}  (${name})"
  if curl -fsS --connect-timeout 5 --max-time 15 "$url" >/dev/null; then
    echo "  OK ${name}"
  else
    echo "  FAIL ${name}" >&2
    failed=1
  fi
done

if [[ "$failed" -ne 0 ]]; then
  echo "Origin health check FAILED" >&2
  echo "Check: sudo wg show ; HZ ${ORIGIN_WG_IP} ports :80 (UserBank) and :8090 (Effort)" >&2
  exit 1
fi

echo "All origin checks OK (HZ origin over WireGuard)"
