#!/usr/bin/env bash
# ==============================================================================
# cohost-diagnose.sh — UserBank + EffortTracking + Logto 同机一键排查
# ==============================================================================
# 用法（在 ECS 上）:
#   bash scripts/cohost-diagnose.sh
#   # 或任意路径拷贝后:
#   bash /tmp/cohost-diagnose.sh
#
# 检查项:
#   1) 所有 tunnel/cloudflare 容器（期望同机 UB+ET 时为 2 个 running）
#   2) 本机 origin: UB :80 / ET :8090 :3101
#   3) 公网抽检（经 Cloudflare）
#   4) 各 tunnel 容器错误日志
#   5) Logto → admin OIDC 容器内回环（Admin 登录 500 常见原因）
# ==============================================================================
set -u

ok()   { printf '  OK   %s\n' "$*"; }
bad()  { printf '  FAIL %s\n' "$*"; }
info() { printf '  --   %s\n' "$*"; }

echo "========================================"
echo " Cohost diagnose  $(date -Is 2>/dev/null || date)"
echo " host=$(hostname)  arch=$(uname -m)"
echo "========================================"

echo
echo "=== 1. Tunnel / cloudflared 容器 ==="
mapfile -t TUNNEL_LINES < <(docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Image}}' 2>/dev/null | grep -iE 'tunnel|cloudflare' || true)
if [[ ${#TUNNEL_LINES[@]} -eq 0 ]]; then
  bad "没有任何 tunnel/cloudflare 容器"
else
  printf '  %-36s %-28s %s\n' NAME STATUS IMAGE
  for line in "${TUNNEL_LINES[@]}"; do
    IFS=$'\t' read -r n s i <<<"$line"
    printf '  %-36s %-28s %s\n' "$n" "$s" "$i"
  done
  running=$(docker ps --format '{{.Names}}' | grep -iE 'tunnel|cloudflare' | wc -l | tr -d ' ')
  info "running cloudflared-like containers: $running (期望 UB+ET 同机时为 2)"
fi

echo
echo "=== 2. 本机 origin ==="
if curl -sf --max-time 3 http://127.0.0.1/healthz >/dev/null; then ok "UB  :80/healthz"; else bad "UB  :80/healthz"; fi
if curl -sf --max-time 3 http://127.0.0.1/api/health >/dev/null; then ok "UB  :80/api/health"; else bad "UB  :80/api/health"; fi
if curl -sf --max-time 3 http://127.0.0.1:8090/health >/dev/null; then ok "ET  :8090/health"; else bad "ET  :8090/health"; fi
if curl -sf --max-time 3 http://127.0.0.1:3101/health >/dev/null; then ok "ET  :3101/health"; else bad "ET  :3101/health"; fi

echo
echo "=== 3. 公网抽检（经 Cloudflare）==="
for url in \
  https://www.userbank.tech/healthz \
  https://auth.userbank.tech/oidc/.well-known/openid-configuration \
  https://admin.userbank.tech/console/welcome \
  https://efforttracking.online/health
do
  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 12 "$url" 2>/dev/null || echo err)
  if [[ "$code" == "200" ]]; then ok "$code  $url"; else bad "$code  $url"; fi
done

echo
echo "=== 4. 各 tunnel 容器最近错误日志 ==="
mapfile -t TUNNEL_NAMES < <(docker ps -a --format '{{.Names}}' | grep -iE 'tunnel|cloudflare' || true)
if [[ ${#TUNNEL_NAMES[@]} -eq 0 ]]; then
  info "无 tunnel 容器可查日志"
else
  for name in "${TUNNEL_NAMES[@]}"; do
    echo "  ---- $name ----"
    docker logs --tail 80 "$name" 2>&1 | grep -iE 'error|fail|panic|unable|refused|unregistered' | tail -20 \
      || echo "  (无匹配 error/fail 行；完整日志: docker logs --tail 100 $name)"
  done
fi

echo
echo "=== 5. Logto → admin OIDC 容器内回环（Admin 登不进关键）==="
LOGTO=$(docker ps --format '{{.Names}}' | grep -E 'logto' | grep -v postgres | head -1 || true)
NGINX=$(docker ps --format '{{.Names}}' | grep -E 'nginx' | grep -ivE 'effort|stag' | head -1 || true)

if [[ -z "${LOGTO:-}" ]]; then
  bad "找不到 logto 容器"
else
  info "logto container: $LOGTO"
  if docker exec "$LOGTO" node -e \
    "fetch('https://admin.userbank.tech/oidc/.well-known/openid-configuration')
      .then(async r=>{const t=await r.text(); if(!r.ok) throw new Error(r.status+' '+t.slice(0,200));
        if(!t.includes('admin.userbank.tech')) throw new Error('bad issuer body');
        console.log('OK', r.status)})
      .catch(e=>{console.error(String(e)); process.exit(1)})" 2>&1; then
    ok "logto 容器内可达 https://admin.userbank.tech/oidc/.well-known"
  else
    bad "logto 容器内访问 admin OIDC 失败（典型：nginx 缺 :443 或缺 auth/admin 网络别名）"
  fi
fi

if [[ -n "${NGINX:-}" ]]; then
  info "nginx container: $NGINX"
  aliases=$(docker inspect "$NGINX" --format '{{range $k,$v := .NetworkSettings.Networks}}{{range $v.Aliases}}{{.}} {{end}}{{end}}' 2>/dev/null || true)
  echo "  aliases: ${aliases:-"(none)"}"
  echo "$aliases" | grep -q 'auth.userbank.tech' && ok "alias auth.userbank.tech" || bad "缺少 alias auth.userbank.tech"
  echo "$aliases" | grep -q 'admin.userbank.tech' && ok "alias admin.userbank.tech" || bad "缺少 alias admin.userbank.tech"
else
  bad "找不到 nginx 容器"
fi

echo
echo "=== 6. 判读提示 ==="
cat <<'EOF'
  - tunnel 容器数 < 2：缺的那条用对应 compose --profile tunnel 补起（不同 token 不会互踢）。
  - 本机 UB OK、公网 FAIL：查该域名 Cloudflare Public Hostname / DNS 是否指错隧道。
  - 公网 admin console 200，但本节 5 FAIL：recreate nginx+logto（Admin 登录 500 常见原因）。
  - ET 本机 OK、efforttracking 公网 FAIL：ET 隧道 Public Hostname 应为 http://frontend:80。
  - 期望 Hostname：
      www/auth/admin.userbank.tech → http://nginx:80   (UB 隧道)
      efforttracking.online        → http://frontend:80 (ET 隧道，独立 token)
EOF

echo
echo "Done."
