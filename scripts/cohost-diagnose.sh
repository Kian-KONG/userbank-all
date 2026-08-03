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
#   6) API 后端 app/app2: 容器状态、nginx→app upstream 可达性、启动日志与生效配置
#      （:80/healthz OK 但 /api/health FAIL 时，登录失败的根因在 app/app2）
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
# nginx 按 server_name 分流，必须带 Host，否则 /api 会打到 auth/logto 块而误报 FAIL
if curl -sf --max-time 3 -H 'Host: www.userbank.tech' http://127.0.0.1/healthz >/dev/null; then
  ok "UB  :80/healthz (Host: www.userbank.tech)"
else
  bad "UB  :80/healthz"
fi
if curl -sf --max-time 3 -H 'Host: www.userbank.tech' http://127.0.0.1/api/health >/dev/null; then
  ok "UB  :80/api/health (Host: www.userbank.tech)"
else
  bad "UB  :80/api/health"
fi
if curl -sf --max-time 3 http://127.0.0.1:8090/health >/dev/null; then ok "ET  :8090/health"; else bad "ET  :8090/health"; fi
if curl -sf --max-time 3 http://127.0.0.1:3101/health >/dev/null; then ok "ET  :3101/health"; else bad "ET  :3101/health"; fi

echo
echo "=== 3. 公网抽检（经 Cloudflare）==="
# admin /console/welcome 常 302 → /console，属正常
check_http() {
  local url="$1"
  local expect="$2" # e.g. 200 or 200|302
  local code
  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 12 "$url" 2>/dev/null || echo 000)
  if echo "|$expect|" | grep -q "|$code|"; then
    ok "$code  $url"
  else
    bad "$code  $url (expect $expect)"
  fi
}
check_http https://www.userbank.tech/healthz 200
check_http https://www.userbank.tech/api/health 200
check_http https://auth.userbank.tech/oidc/.well-known/openid-configuration 200
check_http https://admin.userbank.tech/console/welcome '200|302'
check_http https://admin.userbank.tech/console '200|302'
check_http https://efforttracking.online/health 200

echo
echo "=== 3b. efforttracking.online DNS ==="
if command -v dig >/dev/null 2>&1; then
  cname=$(dig +short efforttracking.online CNAME 2>/dev/null | head -1)
  a=$(dig +short efforttracking.online A 2>/dev/null | head -3 | tr '\n' ' ')
  if [[ -n "$cname" ]]; then
    ok "CNAME $cname"
    echo "$cname" | grep -q 'cfargotunnel.com' && ok "指向 Cloudflare Tunnel" || info "CNAME 不是 *.cfargotunnel.com，请确认是否 ET 那条隧道"
  elif [[ -n "$a" ]]; then
    info "A $a（橙云代理时通常应是 CNAME → <tunnel-id>.cfargotunnel.com）"
  else
    bad "efforttracking.online 无法解析（DNS 未配置或未生效）— 这是 ET 公网 000 的主因"
  fi
else
  getent hosts efforttracking.online >/dev/null 2>&1 && ok "getent 可解析" || bad "efforttracking.online 无法解析"
fi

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
echo "=== 6. API 后端 app/app2（登录失败主因：/healthz OK 但 /api/health FAIL）==="
mapfile -t APP_LINES < <(docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Image}}' | grep -E 'userbank-prod-app' || true)
if [[ ${#APP_LINES[@]} -eq 0 ]]; then
  bad "找不到 userbank-prod-app* 容器（app/app2 未部署或被删）"
else
  printf '  %-40s %-32s %s\n' NAME STATUS IMAGE
  for line in "${APP_LINES[@]}"; do
    IFS=$'\t' read -r n s i <<<"$line"
    printf '  %-40s %-32s %s\n' "$n" "$s" "$i"
    if ! docker ps --format '{{.Names}}' | grep -qx "$n"; then
      echo "  ^^^ $n 未运行（Exited / CrashLoopBackOff）"
    fi
  done
fi

echo
echo "=== 6b. nginx → app/app2 upstream 可达性 ==="
NGINX_APP=$(docker ps --format '{{.Names}}' | grep -E 'nginx' | grep -ivE 'effort|stag' | head -1 || true)
if [[ -n "${NGINX_APP:-}" ]]; then
  for upstream in app:3000 app2:3000; do
    if docker exec "$NGINX_APP" wget -qO- "http://$upstream/health" >/dev/null 2>&1; then
      ok "nginx 容器内可达 $upstream/health"
    else
      bad "nginx 容器内不可达 $upstream/health"
    fi
  done
else
  bad "找不到 nginx 容器"
fi

echo
echo "=== 6c. app/app2 启动日志与生效配置 ==="
mapfile -t APP_NAMES < <(docker ps -a --format '{{.Names}}' | grep -E 'userbank-prod-app' || true)
for name in "${APP_NAMES[@]}"; do
  echo "  ---- $name 最近错误/迁移日志 ----"
  logs=$(docker logs --tail 120 "$name" 2>&1 | grep -iE 'error|fatal|panic|migration|exit|unhandled|throw' | tail -25)
  if [[ -n "$logs" ]]; then
    echo "$logs"
  else
    echo "  (无匹配 error/fatal/migration 行；完整日志: docker logs --tail 200 $name)"
  fi

  echo "  ---- $name 实际生效配置（密码已打码）----"
  if docker ps --format '{{.Names}}' | grep -qx "$name"; then
    docker exec "$name" sh -c 'env | grep -E "^(LOGTO_|DATABASE_URL|DATABASE_SSL|DATABASE_POOL_MAX|PORT|HOST|NODE_ENV|CORS_ORIGIN)="' 2>/dev/null \
      | sed -E 's#(DATABASE_URL=postgresql://[^:]*:)[^@]*@#\1***@#g' \
      || echo "  (无法 exec 读取 env)"

    lt=$(docker exec "$name" sh -c 'env | grep -E "^LOGTO_ENDPOINT="' 2>/dev/null | head -1)
    if [[ -z "$lt" ]]; then
      bad "$name 缺少 LOGTO_ENDPOINT → 退化为 http://localhost:3001，登录/鉴权必坏（需用当前 compose 重建）"
    elif [[ "$lt" == "LOGTO_ENDPOINT=http://localhost:3001" ]]; then
      bad "$name LOGTO_ENDPOINT 仍是默认 localhost（应 http://logto:3001），登录/鉴权必坏"
    else
      ok "$name $lt"
    fi
  else
    echo "  (容器未运行，无法读取 env)"
  fi
done

echo
echo "=== 7. 判读提示 ==="
cat <<'EOF'
  - tunnel 容器数 = 2 且都 Up：不是「互踢」；QUIC timeout 多为短暂断线，容器仍 Up 可忽略。
  - 本机 UB /healthz OK 但 /api/health FAIL：app/app2 未运行或崩了，看第 6 节状态与日志（登录失败主因）。
  - 第 6b 节 nginx 内不可达 app/app2：app/app2 与 nginx 不在同一网络，或容器崩了。
  - 本机 UB /api 需带 Host: www.userbank.tech（脚本已带）；裸 curl 127.0.0.1 会误打到 auth 块。
  - admin /console/welcome → 302 /console 属正常，不是故障。
  - Logto 回环 OK 时，Admin 登不进请看浏览器 Network 具体失败 API（非 nginx 别名问题）。
  - efforttracking.online 无法解析：在 Cloudflare DNS 为该域名加橙云 CNAME → ET 隧道 <id>.cfargotunnel.com，
    且 Zero Trust 该隧道 Public Hostname → http://frontend:80。
  - 期望 Hostname：
      www/auth/admin.userbank.tech → http://nginx:80   (UB 隧道)
      efforttracking.online        → http://frontend:80 (ET 隧道，独立 token)
EOF

echo
echo "Done."
