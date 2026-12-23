#!/usr/bin/env bash
# enable_https.sh — 启用 443：预检 nginx 配置 → 重建 web 容器 → 端到端验收
#
# 为什么需要它：deploy/nginx/nginx.conf 现在同时监听 80/443 并引用
#   /etc/nginx/certs/{fullchain,privkey}.pem。若证书缺失就直接 docker compose up，
#   nginx 会启动失败、80 也跟着挂。本脚本先在一个一次性容器里跑 nginx -t，
#   通过后才重建正式容器，避免「配错一次全站下线」。
#
# 前置：已执行 bash deploy/scripts/issue_cert.sh，且 deploy/certs/ 下有证书。
#
# 用法（服务器 root，仓库根目录执行）：
#   bash deploy/scripts/enable_https.sh
#   bash deploy/scripts/enable_https.sh --skip-pull   # 不拉 nginx:1.25-alpine 镜像（本地已有）
#
# 回滚（出现任何异常）：
#   cp deploy/nginx/nginx.conf.bak deploy/nginx/nginx.conf
#   docker compose --env-file deploy/.env -f deploy/docker-compose.deploy.yml up -d --no-deps web
#   （部署前请先备份：cp deploy/nginx/nginx.conf deploy/nginx/nginx.conf.bak）
set -euo pipefail

BASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${BASE_DIR}/deploy/docker-compose.deploy.yml"
NGINX_CONF="${BASE_DIR}/deploy/nginx/nginx.conf"
CERT_DIR="${BASE_DIR}/deploy/certs"
DOMAIN="${DOMAIN:-rmfood.cn}"
NGINX_IMAGE="${NGINX_IMAGE:-nginx:1.25-alpine}"
SKIP_PULL=0
for arg in "$@"; do
    case "$arg" in
        --skip-pull) SKIP_PULL=1 ;;
        -h|--help) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "未知参数: $arg" >&2; exit 1 ;;
    esac
done

info() { printf '\033[32m[OK]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[WARN]\033[0m %s\n' "$*"; }
die()  { printf '\033[31m[FAIL]\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = "0" ] || die "请用 root 执行（需要 docker）"
cd "$BASE_DIR"

# ---------- 1) 证书存在性 ----------
[ -s "${CERT_DIR}/fullchain.pem" ] || die "缺少 ${CERT_DIR}/fullchain.pem，请先执行 issue_cert.sh"
[ -s "${CERT_DIR}/privkey.pem" ]   || die "缺少 ${CERT_DIR}/privkey.pem，请先执行 issue_cert.sh"
info "证书文件就绪：$(openssl x509 -in "${CERT_DIR}/fullchain.pem" -noout -enddate)"

# ---------- 2) 一次性容器预检 nginx -t ----------
# --add-host backend:127.0.0.1：nginx -t 会解析 proxy_pass 的 upstream 主机名，
# 一次性容器里没有 rmfood-net，不补 hosts 会误报 host not found。
if [ "$SKIP_PULL" = "0" ]; then
    docker image inspect "$NGINX_IMAGE" >/dev/null 2>&1 || docker pull "$NGINX_IMAGE"
fi

echo ">>> 预检 nginx 配置（一次性容器）"
if ! docker run --rm --add-host backend:127.0.0.1 \
        -v "${NGINX_CONF}:/etc/nginx/conf.d/default.conf:ro" \
        -v "${CERT_DIR}:/etc/nginx/certs:ro" \
        "$NGINX_IMAGE" nginx -t; then
    die "nginx -t 未通过，已中止部署（当前线上容器未受影响）"
fi
info "nginx -t 通过"

# ---------- 3) 重建 web 容器 ----------
COMPOSE_ARGS=(-f "$COMPOSE_FILE")
[ -f "${BASE_DIR}/deploy/.env" ] && COMPOSE_ARGS+=(--env-file "${BASE_DIR}/deploy/.env")
[ -f "${BASE_DIR}/deploy/nginx/nginx.conf.bak" ] || cp "$NGINX_CONF" "${NGINX_CONF}.bak"

echo ">>> 重建 rmfood_web"
docker compose "${COMPOSE_ARGS[@]}" up -d --no-deps --force-recreate web

for i in $(seq 1 20); do
    sleep 1
    running=$(docker inspect -f '{{.State.Running}}' rmfood_web 2>/dev/null || echo false)
    [ "$running" = "true" ] && break
    [ "$i" = "20" ] && die "rmfood_web 未在 20s 内启动，请执行 docker logs rmfood_web"
done
info "rmfood_web 已启动"

# ---------- 4) 端到端验收 ----------
echo ">>> 验收"
fail=0
check() { # check <说明> <期望正则> <curl 参数...>
    local desc="$1" expect="$2"; shift 2
    local out
    out=$(curl -sS -o /dev/null -w '%{http_code} %{http_version}' --max-time 10 "$@" 2>/dev/null || echo "000 -")
    if [[ "$out" =~ $expect ]]; then
        info "$desc → $out"
    else
        printf '\033[31m[FAIL]\033[0m %s → %s（期望 %s）\n' "$desc" "$out" "$expect"
        fail=1
    fi
}

# --resolve：强制把域名解析到本机，验证真实 SNI 与证书链（不加 -k，证书无效会失败）
check "HTTP 80 → 301 协议升级"  "^301 "  -H "Host: ${DOMAIN}" "http://127.0.0.1/"
check "HTTPS 443 证书校验通过" "^200 "  --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/"
check "HTTPS HTTP/2"          "^200 2"  --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/"

hsts=$(curl -sSI --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/" 2>/dev/null | tr -d '\r' | grep -i '^strict-transport-security' || true)
if [ -n "$hsts" ]; then info "HSTS: ${hsts#*: }"; else printf '\033[31m[FAIL]\033[0m 缺少 HSTS 响应头\n'; fail=1; fi

www_code=$(curl -sS -o /dev/null -w '%{http_code}' --resolve "www.${DOMAIN}:443:127.0.0.1" "https://www.${DOMAIN}/" 2>/dev/null || echo 000)
[ "$www_code" = "301" ] && info "www → apex 301" || { printf '\033[31m[FAIL]\033[0m www 期望 301，实际 %s\n' "$www_code"; fail=1; }

san=$(openssl s_client -connect 127.0.0.1:443 -servername "$DOMAIN" </dev/null 2>/dev/null | openssl x509 -noout -ext subjectAltName 2>/dev/null | tr -d ' ' || true)
echo "$san" | grep -q "DNS:${DOMAIN}" || { printf '\033[31m[FAIL]\033[0m 证书 SAN 不含 %s：%s\n' "$DOMAIN" "$san"; fail=1; }
echo "$san" | grep -q 'DNS:\*\.' && info "证书含泛域名 SAN"

if [ "$fail" -ne 0 ]; then
    echo
    warn "验收未全通过。回滚步骤："
    warn "  cp ${NGINX_CONF}.bak ${NGINX_CONF}"
    warn "  docker compose ${COMPOSE_ARGS[*]} up -d --no-deps --force-recreate web"
    exit 1
fi
info "HTTPS 已启用且全站协议已迁移到 https。后续：观察 1 周无混合内容告警后，把 HSTS 升到 31536000 + includeSubDomains。"
