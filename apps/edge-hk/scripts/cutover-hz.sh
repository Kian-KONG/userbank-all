#!/usr/bin/env bash
# Run ON Hangzhou (HZ) after HK edge is healthy and CF Public Hostnames
# already point at http://10.66.0.2:80 / :8090.
#
# Stops colocated cloudflared on this host for UserBank + EffortTracking.
# Does NOT rebuild or restart app/nginx stacks.
#
# Usage (from the monorepo apps/edge-hk directory on HZ):
#   make cutover-hz
#   DRY_RUN=1 make cutover-hz
#   USERBANK_DIR=/path/to/userbank/apps/api EFFORT_DIR=/path/to/EffortTracking make cutover-hz
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  # shellcheck source=load-env.sh
  source "$ROOT/scripts/load-env.sh"
  load_env "$ROOT/.env"
fi

DRY_RUN="${DRY_RUN:-0}"
ORIGIN_WG_IP="${ORIGIN_WG_IP:-10.66.0.2}"
USERBANK_DIR="${USERBANK_DIR:-${USERBANK_API_DIR:-$ROOT/../api}}"
EFFORT_DIR="${EFFORT_DIR:-${EFFORTTRACKING_DIR:-$ROOT/../../../EffortTracking}}"
USERBANK_ENV="${USERBANK_ENV:-.env.prod}"
USERBANK_COMPOSE="${USERBANK_COMPOSE:-docker-compose.prod.yml}"
EFFORT_ENV="${EFFORT_ENV:-.env}"

set_env_kv() {
  local file="$1" key="$2" val="$3"
  if [[ ! -f "$file" ]]; then
    echo "Missing ${file}" >&2
    return 1
  fi
  if grep -q "^${key}=" "$file"; then
    awk -v k="$key" -v v="$val" '
      BEGIN { FS="="; OFS="=" }
      index($0, k "=") == 1 { print k "=" v; next }
      { print }
    ' "$file" > "${file}.tmp" && mv "${file}.tmp" "$file"
  else
    printf '\n%s=%s\n' "$key" "$val" >> "$file"
  fi
}

resolve_dir() {
  local d="$1"
  if [[ "$d" != /* ]]; then
    d="$ROOT/$d"
  fi
  cd "$d" >/dev/null 2>&1 && pwd || true
}

echo "== HZ cutover (stop local tunnels only) =="
echo "  edge-hk:     ${ROOT}"
echo "  userbank:    ${USERBANK_DIR}"
echo "  effort:      ${EFFORT_DIR}"
echo "  dry_run:     ${DRY_RUN}"
echo

UB_ABS="$(resolve_dir "$USERBANK_DIR")"
ET_ABS="$(resolve_dir "$EFFORT_DIR")"

cutover_userbank() {
  local dir="$1"
  if [[ -z "$dir" || ! -d "$dir" ]]; then
    echo "SKIP UserBank: directory not found (${USERBANK_DIR})" >&2
    echo "  Set USERBANK_DIR=/abs/path/to/userbank/apps/api" >&2
    return 1
  fi
  local envf="${dir}/${USERBANK_ENV}"
  local compose="${dir}/${USERBANK_COMPOSE}"
  echo "-- UserBank @ ${dir}"
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [dry-run] ENABLE_TUNNEL=0 in ${envf}"
    echo "  [dry-run] docker compose -f ${USERBANK_COMPOSE} --profile tunnel stop/rm tunnel"
    return 0
  fi
  if [[ ! -f "$envf" ]]; then
    echo "  Missing ${envf}" >&2
    return 1
  fi
  set_env_kv "$envf" "ENABLE_TUNNEL" "0"
  echo "  set ENABLE_TUNNEL=0"
  if command -v docker >/dev/null 2>&1; then
    (
      cd "$dir"
      docker compose -f "$USERBANK_COMPOSE" --env-file "$USERBANK_ENV" --profile tunnel stop tunnel 2>/dev/null \
        || docker compose -f "$USERBANK_COMPOSE" --profile tunnel stop tunnel 2>/dev/null \
        || true
      docker compose -f "$USERBANK_COMPOSE" --env-file "$USERBANK_ENV" --profile tunnel rm -f tunnel 2>/dev/null \
        || docker compose -f "$USERBANK_COMPOSE" --profile tunnel rm -f tunnel 2>/dev/null \
        || true
    )
    echo "  tunnel profile stopped (if it was running)"
  else
    echo "  WARN: docker not found; env updated only" >&2
  fi
}

cutover_effort() {
  local dir="$1"
  if [[ -z "$dir" || ! -d "$dir" ]]; then
    echo "SKIP EffortTracking: directory not found (${EFFORT_DIR})" >&2
    echo "  Set EFFORT_DIR=/abs/path/to/EffortTracking" >&2
    return 1
  fi
  local envf="${dir}/${EFFORT_ENV}"
  echo "-- EffortTracking @ ${dir}"
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [dry-run] ENABLE_TUNNEL=0 in ${envf}"
    echo "  [dry-run] docker compose --profile tunnel stop/rm tunnel"
    return 0
  fi
  if [[ ! -f "$envf" ]]; then
    echo "  Missing ${envf}" >&2
    return 1
  fi
  set_env_kv "$envf" "ENABLE_TUNNEL" "0"
  echo "  set ENABLE_TUNNEL=0"
  if command -v docker >/dev/null 2>&1; then
    (
      cd "$dir"
      docker compose --profile tunnel stop tunnel 2>/dev/null || true
      docker compose --profile tunnel rm -f tunnel 2>/dev/null || true
      if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -qx effort-tracking-tunnel; then
        docker stop effort-tracking-tunnel 2>/dev/null || true
        docker rm -f effort-tracking-tunnel 2>/dev/null || true
      fi
    )
    echo "  tunnel stopped (if it was running)"
  else
    echo "  WARN: docker not found; env updated only" >&2
  fi
}

fail=0
cutover_userbank "$UB_ABS" || fail=1
cutover_effort "$ET_ABS" || fail=1

if command -v docker >/dev/null 2>&1; then
  echo
  echo "Remaining tunnel-related containers on this host:"
  docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' 2>/dev/null \
    | grep -iE 'tunnel|cloudflared|NAMES' || echo "  (none matched)"
fi

cat <<EOF

Done. App stacks left running on HZ.

If CF Dashboard not updated yet:
  UserBank  → http://${ORIGIN_WG_IP}:80
  Effort    → http://${ORIGIN_WG_IP}:8090

Rollback (HZ): set ENABLE_TUNNEL=auto (or 1) in each app env and
  docker compose --profile tunnel up -d tunnel
  Dashboard Service URL → http://nginx:80 / http://frontend:80

Verify from laptop:
  curl -fsS https://www.userbank.tech/api/health
  curl -fsS -o /dev/null -w "%{http_code}\\n" https://efforttracking.online/
EOF

exit "$fail"
