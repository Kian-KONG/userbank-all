#!/usr/bin/env bash
# Paste-friendly staging diagnostics — run on the deploy server when debugging.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.stag.yml}"
ENV_FILE="${ENV_FILE:-.env.staging}"
STAGING_NGINX_PORT="${STAGING_NGINX_PORT:-8081}"

redact_url() {
  sed -E 's#(postgresql://[^:]+:)[^@]+@#\1***@#; s#(redis://:)[^@]+@#\1***@#'
}

section() {
  echo ""
  echo "========== $1 =========="
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing ${ENV_FILE} in ${PROJECT_DIR}" >&2
  exit 1
fi

compose_args=(--env-file "$ENV_FILE" -f "$COMPOSE_FILE")

section "HOST"
echo "time:     $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "hostname: $(hostname 2>/dev/null || echo unknown)"
echo "project:  ${PROJECT_DIR}"

section "GIT"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "branch:   $(git branch --show-current 2>/dev/null || echo unknown)"
  echo "commit:   $(git rev-parse HEAD 2>/dev/null || echo unknown)"
  echo "short:    $(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
  echo "status:   $(git status -sb 2>/dev/null | head -1 || echo unknown)"
else
  echo "not a git checkout"
fi

section "DEPLOY KNOBS (.env.staging)"
grep -E '^(BUILD_FROM_SOURCE|REBUILD_IMAGES|REBUILD_POSTGRES|GIT_PULL|APP_STAG_IMAGE_REF|WEB_STAG_IMAGE_REF|VECTOR_STORE_DIMENSION)=' "$ENV_FILE" 2>/dev/null || true

section "DOCKER COMPOSE PS"
docker compose "${compose_args[@]}" ps 2>&1 || true

section "APP-STAG IMAGE"
app_cid="$(docker compose "${compose_args[@]}" ps -q app-stag 2>/dev/null | head -1 || true)"
if [[ -n "$app_cid" ]]; then
  docker inspect "$app_cid" --format 'container_id: {{.Id}}
image:          {{.Config.Image}}
image_id:       {{.Image}}
created:        {{.Created}}
status:         {{.State.Status}}
restarts:       {{.RestartCount}}
exit_code:      {{.State.ExitCode}}
error:          {{.State.Error}}' 2>/dev/null || true
  echo "APP_GIT_SHA (env): $(docker inspect "$app_cid" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^APP_GIT_SHA=' || echo 'not set')"
else
  echo "app-stag container not running"
fi

img_ref="$(grep -E '^APP_STAG_IMAGE_REF=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true)"
img_ref="${img_ref:-userbank/api:staging}"
echo "local image:"
docker image inspect "$img_ref" --format '  id={{.Id}} created={{.Created}}' 2>/dev/null || echo "  image ${img_ref} not found locally"

section "POSTGRES (shared prod)"
pg_cid="$(docker ps -qf 'name=userbank-prod-postgres' | head -1 || true)"
if [[ -n "$pg_cid" ]]; then
  docker inspect "$pg_cid" --format 'container: {{.Name}}
image:     {{.Config.Image}}
status:    {{.State.Status}}' 2>/dev/null || true
  echo "extensions:"
  docker exec "$pg_cid" psql -U postgres -d rag_backend -c \
    "SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector','pg_textsearch') ORDER BY extname;" 2>&1 || true
  echo "embedding column:"
  docker exec "$pg_cid" psql -U postgres -d rag_backend -c \
    "SELECT t.typname AS type
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_type t ON t.oid = a.atttypid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'knowledge_chunks'
       AND a.attname = 'embedding' AND NOT a.attisdropped;" 2>&1 || true
  echo "embedding_vector column:"
  docker exec "$pg_cid" psql -U postgres -d rag_backend -c \
    "SELECT t.typname AS type, a.attnotnull AS not_null
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_type t ON t.oid = a.atttypid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'knowledge_chunks'
       AND a.attname = 'embedding_vector' AND NOT a.attisdropped;" 2>&1 || true
  echo "knowledge_chunks counts:"
  docker exec "$pg_cid" psql -U postgres -d rag_backend -c \
    "SELECT COUNT(*) AS total,
            COUNT(*) FILTER (WHERE embedding IS NOT NULL AND embedding <> '') AS with_embedding_json,
            COUNT(*) FILTER (WHERE embedding_vector IS NOT NULL) AS with_embedding_vector
     FROM knowledge_chunks;" 2>&1 || true
else
  echo "userbank-prod-postgres container not found"
fi

section "DATABASE_URL (redacted)"
db_url="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- || true)"
if [[ -n "$db_url" ]]; then
  echo "$(printf '%s' "$db_url" | redact_url)"
else
  echo "DATABASE_URL not set in ${ENV_FILE}"
fi

section "HEALTH PROBE"
curl -fsS -o /dev/null -w "nginx /api/health: HTTP %{http_code}\n" "http://127.0.0.1:${STAGING_NGINX_PORT}/api/health" 2>&1 || echo "nginx /api/health: unreachable"

section "APP-STAG LOGS (last 80 lines)"
docker compose "${compose_args[@]}" logs --tail=80 app-stag 2>&1 || true

section "MIGRATION MARKERS"
logs="$(docker compose "${compose_args[@]}" logs --tail=200 app-stag 2>&1 || true)"
if echo "$logs" | grep -qE 'vector-only-v[234]'; then
  echo "OK: vector-only migration code detected"
elif echo "$logs" | grep -qE 'replacing embedding_vector|embedding_vector backfill:'; then
  echo "OK: post-396a150 vector migration markers detected"
elif echo "$logs" | grep -q 'invalid input syntax for type halfvec'; then
  echo "FAIL: legacy halfvec migration still running — rebuild app-stag after git pull (REBUILD_IMAGES=1)"
else
  echo "UNKNOWN: no migration markers in recent logs (container may still be booting)"
fi

echo ""
echo "========== END DIAGNOSTICS =========="
