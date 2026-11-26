#!/usr/bin/env bash
# ==============================================================================
# refresh-tunnel.sh — 强制拉取官方 cloudflared 并重建 UserBank tunnel
# ==============================================================================
# 用法（ECS 上，userbank-api 根目录）:
#   bash scripts/refresh-tunnel.sh
#   ENV_FILE=.env bash scripts/refresh-tunnel.sh
#
# 解决：rolling deploy 的 `pull || true` / 国内 mirror 返回陈旧 latest
# 导致容器看似 recreate 了，实际还是旧 connector → CF Error 1033。
# ==============================================================================
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${ENV_FILE:-.env.prod}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
# Prefer explicit tag over latest — registry mirrors often ship a stale "latest".
DEFAULT_IMAGE="docker.io/cloudflare/cloudflared:2026.7.3"
MIN_VERSION_REGEX="${MIN_VERSION_REGEX:-2026\.(7|8|9)\.}"

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '\n==> %s\n' "$*"; }

[[ -f "$ENV_FILE" ]] || die "missing $ENV_FILE"

# Load only what we need (do not export whole file into the shell blindly for secrets logs)
env_get() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r' || true
}

TOKEN="$(env_get CF_TUNNEL_TOKEN)"
IMAGE="$(env_get CLOUDFLARED_IMAGE_REF)"
IMAGE="${IMAGE:-$DEFAULT_IMAGE}"

# If .env still pins a CN mirror or ancient tag, force official pin.
if echo "$IMAGE" | grep -qE 'daocloud|docker\.m\.'; then
  echo "WARN: CLOUDFLARED_IMAGE_REF uses CN mirror ($IMAGE) — overriding to $DEFAULT_IMAGE"
  IMAGE="$DEFAULT_IMAGE"
fi
if echo "$IMAGE" | grep -qE 'cloudflared:(2026\.5\.|2026\.6\.|2026\.3\.|2025\.)'; then
  echo "WARN: CLOUDFLARED_IMAGE_REF is too old ($IMAGE) — overriding to $DEFAULT_IMAGE"
  IMAGE="$DEFAULT_IMAGE"
fi
# latest via mirror is unreliable; rewrite to explicit tag
if echo "$IMAGE" | grep -qE 'cloudflared:latest$'; then
  echo "WARN: tag latest is often stale on registry mirrors — using $DEFAULT_IMAGE"
  IMAGE="$DEFAULT_IMAGE"
fi

[[ -n "$TOKEN" && "$TOKEN" != "<your-cloudflare-tunnel-token>" ]] \
  || die "CF_TUNNEL_TOKEN missing in $ENV_FILE"

log "Env: $ENV_FILE"
echo "  image: $IMAGE"
echo "  token: set (len=${#TOKEN})"

need_cmd() { command -v "$1" >/dev/null 2>&1 || die "missing $1"; }
need_cmd docker
docker compose version >/dev/null 2>&1 || die "docker compose plugin required"

export CLOUDFLARED_IMAGE_REF="$IMAGE"
export CF_TUNNEL_TOKEN="$TOKEN"

# If pin-tunnel-edge.sh already generated an edge IP override, keep applying it.
EDGE_FILE="docker-compose.edge.yml"
COMPOSE_FILE_ARGS=(-f "$COMPOSE_FILE")
if [[ -f "$EDGE_FILE" ]]; then
  echo "Using edge override: $EDGE_FILE"
  COMPOSE_FILE_ARGS+=(-f "$EDGE_FILE")
fi
COMPOSE=(docker compose --env-file "$ENV_FILE" "${COMPOSE_FILE_ARGS[@]}" --profile full --profile tunnel)

log "Removing old tunnel container (if any)"
"${COMPOSE[@]}" rm -f tunnel 2>/dev/null || true

log "docker pull $IMAGE (MUST succeed — no || true)"
if ! docker pull "$IMAGE"; then
  die "docker pull failed for $IMAGE
  ECS 若配了 registry-mirrors，可能拦不到官方新 tag。
  试: 临时去掉 daemon.json 里的 mirrors，或手动从可访问的机器导出镜像。"
fi

log "Verify cloudflared binary version inside image"
ver_out="$(docker run --rm --entrypoint cloudflared "$IMAGE" version 2>&1 || true)"
echo "$ver_out"
echo "$ver_out" | grep -qE "$MIN_VERSION_REGEX" \
  || die "image $IMAGE reports too-old cloudflared (need >= 2026.7.x). Mirror likely served stale layers."

digest="$(docker image inspect "$IMAGE" --format '{{index .RepoDigests 0}}' 2>/dev/null || echo '(no digest)')"
echo "  RepoDigest: $digest"

log "Recreate tunnel with --pull never (already pulled) + force-recreate + http2"
# Pass image via env so compose interpolation matches what we pulled
CLOUDFLARED_IMAGE_REF="$IMAGE" CF_TUNNEL_TOKEN="$TOKEN" \
  TUNNEL_TRANSPORT_PROTOCOL="${TUNNEL_TRANSPORT_PROTOCOL:-http2}" \
  "${COMPOSE[@]}" up -d --no-deps --force-recreate --pull never tunnel

log "Wait for running"
ready=false
for _ in $(seq 1 30); do
  if "${COMPOSE[@]}" ps --status running --services 2>/dev/null | grep -qx tunnel; then
    ready=true
    break
  fi
  sleep 2
done
[[ "$ready" == true ]] || {
  "${COMPOSE[@]}" logs --tail=80 tunnel || true
  die "tunnel container not running"
}

log "Recent tunnel logs (expect: Registered tunnel connection)"
"${COMPOSE[@]}" logs --tail=40 tunnel || true

if "${COMPOSE[@]}" logs --tail=80 tunnel 2>&1 | grep -qiE 'Registered tunnel connection|Connected to the edge'; then
  echo "OK: tunnel registered with Cloudflare edge"
else
  echo "WARN: no Registered line yet — if still 1033, check token / Zero Trust dashboard" >&2
fi

# Origin probe via alpine on the same network (cloudflared image has no wget)
cid="$("${COMPOSE[@]}" ps -q tunnel | head -1)"
net="$(docker inspect "$cid" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' | awk '{print $1}')"
probe="${PROBE_IMAGE:-docker.m.daocloud.io/library/alpine:3.20}"
if [[ -n "$net" ]]; then
  log "Probe origin nginx:80 via network $net"
  if docker run --rm --network "$net" "$probe" wget -qO- "http://nginx:80/healthz" >/dev/null 2>&1; then
    echo "OK: tunnel network → nginx:80/healthz"
  else
    echo "WARN: cannot reach nginx:80 from tunnel network (public may 502 even if tunnel is up)" >&2
  fi
fi

echo
echo "Running image:"
docker ps --filter "id=$cid" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
echo
echo "Done. Public check: curl -sS -o /dev/null -w '%{http_code}\n' https://www.userbank.tech/healthz"
echo "If still 1033: npm run diagnose"
