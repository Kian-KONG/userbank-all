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
#   1) 所有 tunnel/cloudflare 容器 + cloudflared 镜像版本是否过旧
#   1b) .env 里 CF_TUNNEL_TOKEN / CLOUDFLARED_IMAGE_REF（不打印 token）
#   2) 本机 origin: UB :80 / ET :8090 :3101
#   3) 公网抽检（区分 1033/530 隧道断、502 origin 不通、000 DNS）
#   3b) DNS（UB + ET）
#   4) tunnel 连接态日志（Registered / Unauthorized / error）
#   4b) tunnel 网络 → origin（nginx:80 / frontend:80）
#   4c) 隧道网络内实测 → Cloudflare edge 连通性（复现 1033 根因：
#       host 上 nc 通但容器内 cloudflared TLS 握手 i/o timeout 时看这节）
#   5) Logto → admin OIDC 容器内回环（Admin 登录 500 常见原因）
#   6) API 后端 app/app2: 容器状态、nginx→app upstream 可达性、启动日志与生效配置
# ==============================================================================
set -u

# latest is preferred (official Hub); pin still accepted for rollback.
EXPECTED_CLOUDFLARED="${EXPECTED_CLOUDFLARED:-2026.7.3}"

ok()   { printf '  OK   %s\n' "$*"; }
bad()  { printf '  FAIL %s\n' "$*"; }
info() { printf '  --   %s\n' "$*"; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UB_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

env_get() {
  # env_get KEY file → value (last match), empty if missing
  local key="$1" file="$2"
  [[ -f "$file" ]] || return 0
  grep -E "^${key}=" "$file" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r' || true
}

check_dns() {
  local host="$1"
  if command -v dig >/dev/null 2>&1; then
    local cname a
    cname=$(dig +short "$host" CNAME 2>/dev/null | head -1)
    a=$(dig +short "$host" A 2>/dev/null | head -3 | tr '\n' ' ')
    if [[ -n "$cname" ]]; then
      ok "$host CNAME $cname"
      echo "$cname" | grep -q 'cfargotunnel.com' && ok "$host 指向 Cloudflare Tunnel" \
        || info "$host CNAME 不是 *.cfargotunnel.com（橙云 A 也可能正常，请对照 Zero Trust）"
    elif [[ -n "$a" ]]; then
      info "$host A $a（橙云代理常见；隧道场景更常见 CNAME → *.cfargotunnel.com）"
    else
      bad "$host 无法解析（DNS 未配置/未生效）— 公网会是 000"
    fi
  else
    getent hosts "$host" >/dev/null 2>&1 && ok "$host getent 可解析" || bad "$host 无法解析"
  fi
}

echo "========================================"
echo " Cohost diagnose  $(date -Is 2>/dev/null || date)"
echo " host=$(hostname)  arch=$(uname -m)"
echo " expected cloudflared: $EXPECTED_CLOUDFLARED"
echo "========================================"

echo
echo "=== 1. Tunnel / cloudflared 容器 ==="
mapfile -t TUNNEL_LINES < <(docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Image}}' 2>/dev/null | grep -iE 'tunnel|cloudflare' || true)
if [[ ${#TUNNEL_LINES[@]} -eq 0 ]]; then
  bad "没有任何 tunnel/cloudflare 容器 → 公网典型 Error 1033 / HTTP 530"
else
  printf '  %-36s %-28s %s\n' NAME STATUS IMAGE
  for line in "${TUNNEL_LINES[@]}"; do
    IFS=$'\t' read -r n s i <<<"$line"
    printf '  %-36s %-28s %s\n' "$n" "$s" "$i"
    if echo "$s" | grep -qiE 'exit|restarting|dead|created'; then
      bad "$n 未稳定运行（$s）→ 1033"
    fi
    if echo "$i" | grep -q 'cloudflared'; then
      if echo "$i" | grep -qE 'daocloud|docker\.m\.'; then
        bad "$n 仍走国内镜像: $i（cloudflared 请用 docker.io/...，国内源常缺新 tag）"
      elif echo "$i" | grep -qE "cloudflared:(latest|${EXPECTED_CLOUDFLARED})"; then
        ok "$n 镜像=$i"
      elif echo "$i" | grep -qE 'cloudflared:2026\.(7|8|9)\.'; then
        info "$n 镜像=$i（较新 pin，可接受；推荐 latest 自官方 Hub）"
      else
        bad "$n 镜像过旧或未更新: $i — 需 docker.io/...:latest 并 pull + force-recreate"
      fi
    fi
  done
  running=$(docker ps --format '{{.Names}}' | grep -iE 'tunnel|cloudflare' | wc -l | tr -d ' ')
  info "running cloudflared-like containers: $running (期望 UB+ET 同机时为 2)"
  if [[ "$running" -eq 0 ]]; then
    bad "0 个 running tunnel → 公网 Error 1033"
  fi
fi

echo
echo "=== 1b. .env token / cloudflared 钉死版本（不打印 token）==="
for f in \
  "$UB_ROOT/.env.prod" \
  "$UB_ROOT/.env" \
  "$(cd "$UB_ROOT/../EffortTracking" 2>/dev/null && pwd)/.env" \
  "$(cd "$UB_ROOT/../../EffortTracking" 2>/dev/null && pwd)/.env"
do
  [[ -n "$f" && -f "$f" ]] || continue
  # de-dupe if paths resolve the same
  real="$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"
  case " ${seen_env:-} " in *" $real "*) continue ;; esac
  seen_env="${seen_env:-} $real"

  token="$(env_get CF_TUNNEL_TOKEN "$f")"
  img="$(env_get CLOUDFLARED_IMAGE_REF "$f")"
  echo "  file: $real"
  if [[ -n "$token" && "$token" != "<your-cloudflare-tunnel-token>" ]]; then
    ok "CF_TUNNEL_TOKEN 已设置 (len=${#token})"
  else
    bad "CF_TUNNEL_TOKEN 缺失/占位 → tunnel profile 不会真正连上"
  fi
  if [[ -n "$img" ]]; then
    if echo "$img" | grep -qE 'daocloud|docker\.m\.'; then
      bad "CLOUDFLARED_IMAGE_REF 仍走国内源: $img（请改 docker.io/cloudflare/cloudflared:latest）"
    elif echo "$img" | grep -qE 'cloudflare/cloudflared:(latest|2026\.(7|8|9)\.)'; then
      ok "CLOUDFLARED_IMAGE_REF=$img"
    else
      bad "CLOUDFLARED_IMAGE_REF 可疑/过旧: $img（推荐 docker.io/cloudflare/cloudflared:latest）"
    fi
  else
    info "未设置 CLOUDFLARED_IMAGE_REF（将用 compose 默认 docker.io/...:latest）"
  fi
done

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
# 530 ≈ Error 1033（隧道断）；502 ≈ 隧道在但 origin 不通；000 ≈ DNS/网络
check_http() {
  local url="$1"
  local expect="$2" # e.g. 200 or 200|302
  local code body hint=""
  body=$(mktemp)
  code=$(curl -sS -o "$body" -w '%{http_code}' --max-time 12 "$url" 2>/dev/null || echo 000)
  if echo "|$expect|" | grep -q "|$code|"; then
    ok "$code  $url"
  else
    if [[ "$code" == "530" ]] || grep -q 'Error 1033\|Cloudflare Tunnel error' "$body" 2>/dev/null; then
      hint=" → Error 1033：cloudflared 未连上（容器挂了/未 pull 新镜像/token 无效）"
    elif [[ "$code" == "502" ]]; then
      hint=" → 502：隧道边沿可达，但 origin（nginx/frontend）不可达或 hostname 配错"
    elif [[ "$code" == "000" ]]; then
      hint=" → 000：DNS 解析失败或出网不通"
    fi
    bad "$code  $url (expect $expect)$hint"
  fi
  rm -f "$body"
}
check_http https://www.userbank.tech/healthz 200
check_http https://www.userbank.tech/api/health 200
check_http https://auth.userbank.tech/oidc/.well-known/openid-configuration 200
check_http https://admin.userbank.tech/console/welcome '200|302'
check_http https://admin.userbank.tech/console '200|302'
check_http https://efforttracking.online/health 200

echo
echo "=== 3b. DNS ==="
check_dns www.userbank.tech
check_dns auth.userbank.tech
check_dns efforttracking.online

echo
echo "=== 4. 各 tunnel 连接态 / 错误日志 ==="
mapfile -t TUNNEL_NAMES < <(docker ps -a --format '{{.Names}}' | grep -iE 'tunnel|cloudflare' || true)
if [[ ${#TUNNEL_NAMES[@]} -eq 0 ]]; then
  info "无 tunnel 容器可查日志"
else
  for name in "${TUNNEL_NAMES[@]}"; do
    echo "  ---- $name ----"
    logs=$(docker logs --tail 120 "$name" 2>&1 || true)
    if echo "$logs" | grep -qiE 'Registered tunnel connection|Connected to the edge'; then
      ok "$name 近期有 Registered/Connected（隧道已连上边沿）"
    else
      bad "$name 近期未见 Registered tunnel connection（未连上 → 1033）"
    fi
    if echo "$logs" | grep -qiE 'unauthorized|invalid token|token is invalid'; then
      bad "$name token 无效/过期 — 到 Zero Trust 重新复制 Install token"
    fi
    errs=$(echo "$logs" | grep -iE 'error|fail|panic|unable|refused|unregistered|unauthorized' | tail -20)
    if [[ -n "$errs" ]]; then
      echo "$errs"
    else
      echo "  (无匹配 error/fail 行；完整日志: docker logs --tail 100 $name)"
    fi
  done
fi

echo
echo "=== 4b. tunnel 网络 → origin ==="
# UB: tunnel 与 nginx 同 compose 网络，服务名 nginx
# ET: container_name=effort-tracking-tunnel，origin=frontend:80
NGINX=$(docker ps --format '{{.Names}}' | grep -E 'nginx' | grep -ivE 'effort|stag' | head -1 || true)
ET_TUNNEL=$(docker ps --format '{{.Names}}' | grep -E 'effort-tracking-tunnel' | head -1 || true)
UB_TUNNEL=$(docker ps --format '{{.Names}}' | grep -iE 'tunnel|cloudflare' | grep -ivE 'effort' | head -1 || true)

if [[ -n "${UB_TUNNEL:-}" && -n "${NGINX:-}" ]]; then
  # cloudflared 镜像多为 distroless，无 wget；用临时 alpine 挂到同一网络探测
  net=$(docker inspect "$UB_TUNNEL" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null | awk '{print $1}')
  if [[ -n "$net" ]]; then
    probe="${PROBE_IMAGE:-docker.m.daocloud.io/library/alpine:3.20}"
    if docker run --rm --network "$net" "$probe" wget -qO- "http://nginx:80/healthz" >/dev/null 2>&1; then
      ok "UB tunnel 网络 → nginx:80/healthz"
    else
      bad "UB tunnel 网络不可达 nginx:80/healthz（公网易 502；或探测镜像 $probe 拉不到）"
    fi
  fi
else
  info "跳过 UB tunnel→nginx 探测（缺 tunnel 或 nginx 容器）"
fi

if [[ -n "${ET_TUNNEL:-}" ]]; then
  net=$(docker inspect "$ET_TUNNEL" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null | awk '{print $1}')
  if [[ -n "$net" ]]; then
    probe="${PROBE_IMAGE:-docker.m.daocloud.io/library/alpine:3.20}"
    if docker run --rm --network "$net" "$probe" wget -qO- "http://frontend:80/health" >/dev/null 2>&1; then
      ok "ET tunnel 网络 → frontend:80/health"
    else
      bad "ET tunnel 网络不可达 frontend:80/health（公网易 502；Public Hostname 应为 http://frontend:80）"
    fi
  fi
else
  info "跳过 ET tunnel→frontend 探测（无 effort-tracking-tunnel）"
fi

echo
echo "=== 4c. 隧道网络内实测 → Cloudflare edge 连通性（复现 1033 根因）==="
# 背景：host 上 nc -vz 通不代表 cloudflared 通——
#   · nc -vz 只测 TCP connect，cloudflared 还要 TLS 握手（数据被 DPI/防火墙掐 → i/o timeout）
#   · nc -vzu 的 UDP "succeed" 无意义（UDP 无连接，发出去即报成功）
#   · Docker 容器内 DNS 解析的 edge IP 可能与 host 不同，cloudflared 轮换可能撞上被封 IP
# 因此本段用临时 alpine 挂到与 tunnel 相同的 docker 网络，复现容器视角的真实链路。
EDGE_HOST="${EDGE_HOST:-region1.v2.argotunnel.com}"
EDGE_PORT=7844
PROBE_IMAGE="${PROBE_IMAGE:-docker.m.daocloud.io/library/alpine:3.20}"
edge_probe() {
  # edge_probe net cmd...  → 在 tunnel 同一网络里执行探测，返回退出码
  # 整体套 timeout 30，避免容器内 apk/DNS 等无限重试卡死 diagnose
  local net="$1"; shift
  if command -v timeout >/dev/null 2>&1; then
    timeout 30 docker run --rm --network "$net" "$PROBE_IMAGE" sh -c "$*" 2>/dev/null || true
  else
    docker run --rm --network "$net" "$PROBE_IMAGE" sh -c "$*" 2>/dev/null || true
  fi
}
mapfile -t TUNNEL_NAMES < <(docker ps -a --format '{{.Names}}' | grep -iE 'tunnel|cloudflare' || true)
if [[ ${#TUNNEL_NAMES[@]} -eq 0 ]]; then
  info "无 tunnel 容器可测"
else
  for name in "${TUNNEL_NAMES[@]}"; do
    echo "  ---- $name ----"
    net=$(docker inspect "$name" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null | awk '{print $1}')
    if [[ -z "$net" ]]; then
      bad "$name 无法获取 docker 网络，跳过"
      continue
    fi

    # 4c-1) 容器内 DNS 解析 vs host（edge IP 可能不同 → cloudflared 撞上被封 IP）
    host_ip=$(getent ahostsv4 "$EDGE_HOST" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')
    ctr_ip=$(edge_probe "$net" "getent ahostsv4 $EDGE_HOST 2>/dev/null | awk '{print \$1}' | sort -u | tr '\n' ' '")
    info "host 解析 $EDGE_HOST → ${host_ip:-失败}"
    info "容器内解析 $EDGE_HOST → ${ctr_ip:-失败}"
    if [[ -n "$host_ip" && "$host_ip" == "$ctr_ip" ]]; then
      ok "host 与容器内解析的 edge IP 一致"
    else
      bad "host 与容器内解析的 edge IP 不一致（cloudflared 用的可能是被拦的那组 IP）"
    fi

    # 4c-2) TCP connect（容器内真实路径，非 host）
    if edge_probe "$net" "nc -zv -w 5 $EDGE_HOST $EDGE_PORT >/dev/null 2>&1"; then
      ok "容器内 TCP connect $EDGE_HOST:$EDGE_PORT 成功"
    else
      bad "容器内 TCP connect $EDGE_HOST:$EDGE_PORT 失败（出站 7844 被拦 → 1033）"
    fi

    # 4c-3) TCP 能连 ≠ 数据能过：发数据并等回包（复现 TLS 握手 i/o timeout）
    if edge_probe "$net" "echo probe | nc -w 5 $EDGE_HOST $EDGE_PORT >/dev/null 2>&1"; then
      ok "TCP 数据可双向回环（握手阶段不会 i/o timeout）"
    else
      bad "TCP 能连但数据/回包超时（典型 DPI/防火墙按内容掐流量 → cloudflared TLS 握手 i/o timeout）"
    fi

    # 4c-4) TLS 握手真实测（alpine 无 openssl，先 apk 装，装不上/超时则提示）
    tls_out=$(edge_probe "$net" "timeout 15 apk add --no-cache openssl >/dev/null 2>&1 && echo | timeout 6 openssl s_client -connect $EDGE_HOST:$EDGE_PORT 2>&1 | grep -oE 'CONNECTED|verify error|SSL handshake has read' | sort -u | tr '\n' ' '")
    if [[ -z "$tls_out" ]]; then
      info "TLS 探测: 无法安装 openssl 或无输出（apk 网络也不通时请关注 §4c-3 结论）"
    elif echo "$tls_out" | grep -q 'CONNECTED'; then
      ok "TLS 握手 CONNECTED（网络链路对 cloudflared 协议可达）"
    else
      bad "TLS 握手未 CONNECTED（${tls_out:-无输出}）→ 与 cloudflared i/o timeout 相符"
    fi

    # 4c-5) 容器内是否有残留代理变量（会让 cloudflared 走死代理/不走直连）
    prox=$(docker inspect "$name" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -iE '^(HTTP|HTTPS|ALL|NO)_PROXY=' || true)
    if [[ -n "$prox" ]]; then
      bad "$name 容器内有代理变量: $(echo "$prox" | tr '\n' ' ')"
    else
      ok "$name 无代理变量"
    fi

    # 4c-6) 日志中 cloudflared 实际连过的 edge IP 逐一实测
    # region1 DNS 只返回一组 IP；日志里出现的另一组（常是 198.41.200.x）才可能是被封的。
    log_ips=$(docker logs --tail 200 "$name" 2>&1 \
      | grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:7844' | sed 's/:7844//' \
      | sort -u | head -5 | tr '\n' ' ')
    if [[ -n "$log_ips" ]]; then
      info "cloudflared 日志实际 edge IP: $log_ips"
      for ip in $log_ips; do
        if edge_probe "$net" "nc -zv -w 4 $ip 7844 >/dev/null 2>&1"; then
          if edge_probe "$net" "echo x | nc -w 4 $ip 7844 >/dev/null 2>&1"; then
            ok "  $ip:7844 TCP+数据 OK"
          else
            bad "  $ip:7844 TCP 通但数据超时（该 edge IP 被 DPI/掐流量）"
          fi
        else
          bad "  $ip:7844 TCP connect 失败（cloudflared 撞上该 IP 即 i/o timeout）"
        fi
      done
    else
      info "日志中未提取到 edge IP"
    fi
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
cat <<EOF
  - 公网 530 / Error 1033：隧道断了。看 §1 容器是否 Up、§1 是否官方 latest、§4 有无 Registered。
  - §4c 是 1033 核心：TCP connect OK 但数据回环/TLS 握手 FAIL = 防火墙/DPI 掐数据，不是镜像问题。
      · §4c-1 DNS 不一致：cloudflared 轮换到被封的 edge IP（198.41.x.x 国内常部分不通）。
      · §4c-3 数据超时：TCP 通但发数据被掐（TLS 握手 i/o timeout 同源）。
      · §4c-4 TLS 未 CONNECTED：链路对 cloudflared 协议不可达，改网络或换边缘节点。
      · §4c-5 有代理变量：清掉再 recreate；无则忽略。
      · §4c-6 日志实际 edge IP 逐测：region1 DNS 只给一组 IP，cloudflared 常轮换到另一组（如
        198.41.200.x）被掐导致 i/o timeout；定位后可用 hosts/--edge 钉到通的那组。
      · 修复顺序：先清代理 → 强制 http2 协议（绕 QUIC/UDP）→ 放行出站 7844/443 → 钉通可达的 edge IP。
  - 公网 502：隧道在，origin 不通。看 §2 本机 health、§4b tunnel 网络 → nginx/frontend。
  - 公网 000：DNS。看 §3b；ET 需 CNAME → *.cfargotunnel.com（或橙云 A）。
  - cloudflared 请用 docker.io/cloudflare/cloudflared:latest；国内镜像常缺新 tag，会一直 1033。
  - .env 钉死旧 CLOUDFLARED_IMAGE_REF 会覆盖 compose 默认；改完必须 pull + force-recreate tunnel。
  - rolling 部署旧逻辑只 up -d tunnel 不会换镜像；现脚本已改为 pull + recreate。
  - tunnel 容器数 = 2 且都 Up：不是「互踢」；QUIC timeout 多为短暂断线，容器仍 Up 可忽略。
  - 本机 UB /healthz OK 但 /api/health FAIL：app/app2 未运行或崩了，看第 6 节。
  - 本机 UB /api 需带 Host: www.userbank.tech（脚本已带）。
  - admin /console/welcome → 302 /console 属正常。
  - 期望 Hostname：
      www/auth/admin.userbank.tech → http://nginx:80   (UB 隧道)
      efforttracking.online        → http://frontend:80 (ET 隧道，独立 token)
  - 修复示例：
      # .env / .env.prod:
      # CLOUDFLARED_IMAGE_REF=docker.io/cloudflare/cloudflared:latest
      docker compose --env-file .env.prod -f docker-compose.prod.yml --profile tunnel pull tunnel
      docker compose --env-file .env.prod -f docker-compose.prod.yml --profile tunnel up -d --no-deps --force-recreate tunnel
EOF

echo
echo "Done."
