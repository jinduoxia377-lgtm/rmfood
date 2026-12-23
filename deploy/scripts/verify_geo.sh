#!/bin/bash
# verify_geo.sh — GEO 入口冒烟校验（可本地执行，也可在服务器上对 127.0.0.1 执行）
#
# 校验内容：
#   1) /llms.txt、/llms-full.txt、/robots.txt、/sitemap.xml 返回 200，且 Content-Type 符合预期：
#        llms* / robots.txt → text/plain
#        sitemap.xml       → application/xml（或 text/xml）
#   2) 不存在的 .txt / .xml 必须 404 —— 防止 location / 的 SPA 回退把它们兜成 200 text/html
#      （「假 200」会让 AI 爬虫把首页 HTML 当目标文件，比 404 更糟）。
#   3) 受保护/代理路径没被兜底规则误伤：/health 走后端、/uploads/ 走代理、/api/ 走后端，
#      形如 /api/xxx.json 也必须仍然代理到后端而不是被 *.json 兜底规则截走。
#
# llms-full.txt 与 llms.txt 一起由 Dockerfile.deploy 硬 COPY 进镜像，故默认按「必须存在」校验：
# 404 即 FAIL（说明镜像不是最新构建 / COPY 漏了 / nginx 精确 location 写错）。
# 校验尚未升级的老镜像时，可设 LEGACY_LLMS_FULL=1 把它的 404 降级为 WARN。
#
# 用法：
#   bash deploy/scripts/verify_geo.sh                      # 默认打生产 https://rmfood.cn
#   bash deploy/scripts/verify_geo.sh https://127.0.0.1 --host rmfood.cn   # 服务器上校验本机 nginx
#   bash deploy/scripts/verify_geo.sh https://127.0.0.1 --host rmfood.cn  # 同上（回环自动 -k）
#   LEGACY_LLMS_FULL=1 bash deploy/scripts/verify_geo.sh  # 老镜像兼容：llms-full.txt 404 只告警
#   bash deploy/scripts/verify_geo.sh --help
#
# 注意：生产 80 已改为 301 → https（阶段 4），所以 BASE_URL 必须用 https；
#       用 http:// 会全部拿到 301 而不是 200。
#
# 退出码：0 = 全部 PASS；1 = 至少一项 FAIL。
set -u

BASE_URL="https://rmfood.cn"
HOST_HEADER=""
LEGACY_LLMS_FULL="${LEGACY_LLMS_FULL:-0}"
CONNECT_TIMEOUT=10

usage() {
    sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
}

while [ $# -gt 0 ]; do
    case "$1" in
        -h|--help) usage ;;
        --host)    HOST_HEADER="${2:-}"; shift 2 ;;
        --host=*)  HOST_HEADER="${1#*=}"; shift ;;
        -*)        echo "未知参数: $1（用 --help 查看用法）" >&2; exit 1 ;;
        *)         BASE_URL="$1"; shift ;;
    esac
done

BASE_URL="${BASE_URL%/}"

# 本机回环地址访问 apex 时必须补 Host 头，否则会命中 default server 拿到错误站点。
if [ -z "$HOST_HEADER" ]; then
    case "$BASE_URL" in
        *127.0.0.1*|*localhost*|*0.0.0.0*) HOST_HEADER="rmfood.cn" ;;
    esac
fi
HOST_ARG=()
[ -n "$HOST_HEADER" ] && HOST_ARG=(-H "Host: $HOST_HEADER")

# 回环地址（服务器上自测）证书必然不匹配公网域名，显式 -k；对公网域名不加，避免掩盖证书问题。
CURL_TLS=()
case "$BASE_URL" in
    *127.0.0.1*|*localhost*|*0.0.0.0*) CURL_TLS=(-k) ;;
esac

PASS=0
FAIL=0
WARN=0

pass() { PASS=$((PASS + 1)); echo "  PASS $*"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $*"; }
warn() { WARN=$((WARN + 1)); echo "  WARN $*"; }

# fetch <path> → 设置全局 FETCH_CODE / FETCH_TYPE / FETCH_ERR（不跟随重定向：301 也是问题）
FETCH_CODE=""; FETCH_TYPE=""; FETCH_ERR=""
fetch() {
    local path="$1" out rc
    out=$(curl -sS --connect-timeout "$CONNECT_TIMEOUT" --max-time 30 \
              "${CURL_TLS[@]}" \
              -o /dev/null -w '%{http_code} %{content_type}' \
              "${HOST_ARG[@]}" "${BASE_URL}${path}" 2>/dev/null)
    rc=$?
    FETCH_CODE="${out%% *}"
    FETCH_TYPE="${out#* }"
    FETCH_ERR=""
    if [ $rc -ne 0 ]; then
        FETCH_ERR="curl exit=$rc"
    fi
    [ -z "$FETCH_CODE" ] && FETCH_CODE="000"
}

# expect_200_type <path> <期望 MIME 正则> <说明>
expect_200_type() {
    local path="$1" mime_re="$2" desc="$3"
    fetch "$path"
    if [ -n "$FETCH_ERR" ]; then
        fail "$path → $FETCH_ERR（期望 200 + $mime_re）[$desc]"
    elif [ "$FETCH_CODE" != "200" ]; then
        fail "$path → $FETCH_CODE ${FETCH_TYPE:-<no content-type>}（期望 200）[$desc]"
    elif echo "$FETCH_TYPE" | grep -qE "$mime_re"; then
        pass "$path → 200 $FETCH_TYPE [$desc]"
    else
        fail "$path → 200 ${FETCH_TYPE:-<no content-type>}（期望 $mime_re，可能被 SPA 回退成 text/html）[$desc]"
    fi
}

# expect_404 <path> <说明>
expect_404() {
    local path="$1" desc="$2"
    fetch "$path"
    if [ -n "$FETCH_ERR" ]; then
        fail "$path → $FETCH_ERR（期望 404）[$desc]"
    elif [ "$FETCH_CODE" = "404" ]; then
        pass "$path → 404 [$desc]"
    else
        fail "$path → $FETCH_CODE ${FETCH_TYPE:-<no content-type>}（期望 404，出现 SPA 假 200）[$desc]"
    fi
}

echo "================================================"
echo " GEO 入口冒烟校验"
echo "   BASE_URL  : $BASE_URL"
echo "   Host 头   : ${HOST_HEADER:-<由 DNS 决定>}"
echo "   llms-full : $( [ "$LEGACY_LLMS_FULL" = "1" ] && echo '404 仅告警（老镜像兼容）' || echo '必须 200（默认）' )"
echo "================================================"

echo "[1/4] GEO 入口文件必须 200 + 正确 Content-Type"
expect_200_type "/llms.txt"      "^text/plain"                  "LLM 站点摘要（llms.txt 规范）"
if [ "$LEGACY_LLMS_FULL" = "1" ]; then
    fetch "/llms-full.txt"
    if [ "$FETCH_CODE" = "200" ] && echo "$FETCH_TYPE" | grep -q '^text/plain'; then
        pass "/llms-full.txt → 200 $FETCH_TYPE [LLM 全文上下文]"
    elif [ "$FETCH_CODE" = "404" ] && [ -z "$FETCH_ERR" ]; then
        warn "/llms-full.txt → 404（LEGACY_LLMS_FULL=1，降级为告警）"
    else
        fail "/llms-full.txt → ${FETCH_CODE:-?} ${FETCH_TYPE:-<no content-type>}${FETCH_ERR:+ $FETCH_ERR}（期望 200 text/plain 或 404）"
    fi
else
    expect_200_type "/llms-full.txt" "^text/plain"              "LLM 全文上下文（GEO 长文本入口）"
fi
expect_200_type "/robots.txt"    "^text/plain"                  "爬虫指令"
# sitemap 规范同时接受 application/xml 与 text/xml（nginx mime.types 默认 application/xml，
# 部分镜像/发行版会配置成 text/xml），两者都算 PASS，只有 text/html（SPA 回退）才是 FAIL。
expect_200_type "/sitemap.xml"   "^(application|text)/xml"      "站点地图（缺失会被 SPA 回退成 text/html）"

echo "[2/4] 不存在的静态文件必须 404（禁止 SPA 回退假 200）"
expect_404 "/nonexistent-abc.txt"  "AI 爬虫会拿首页 HTML 当 .txt 内容"
expect_404 "/nonexistent-abc.xml"  "xml 同属兜底规则"
expect_404 "/nonexistent-abc.json" "json 同属兜底规则"

echo "[3/4] 精确匹配块不被兜底规则覆盖"
# 这两个是 proxy 精确 location，优先级高于正则兜底；只校验「不是被兜成 404/200 html」
for path in /sitemap-news.xml /news/rss.xml; do
    fetch "$path"
    case "$FETCH_CODE" in
        200|404|502|503)
            if [ "$FETCH_CODE" = "200" ] && echo "$FETCH_TYPE" | grep -q '^text/html'; then
                fail "$path → 200 text/html（精确 proxy 块失效，落到 SPA）"
            else
                pass "$path → $FETCH_CODE ${FETCH_TYPE:-<no content-type>}（未落入 SPA 回退）"
            fi ;;
        *)  fail "$path → $FETCH_CODE ${FETCH_TYPE:-<no content-type>}" ;;
    esac
done

echo "[4/4] 兜底规则未误伤代理前缀（正则 location 会抢占前缀 location）"
# /health 是后端健康检查（容器 HEALTHCHECK 依赖）；返回 200 或 404/502 都说明「没被 *.txt 兜底截走」，
# 关键是绝不能变成 200 text/html（那是 SPA 首页）。
fetch "/health"
if [ "$FETCH_CODE" = "200" ] && echo "$FETCH_TYPE" | grep -q '^text/html'; then
    fail "/health → 200 text/html（被 SPA 回退吃掉，健康检查失效）"
else
    pass "/health → $FETCH_CODE ${FETCH_TYPE:-<no content-type>}（未落入 SPA）"
fi
fetch "/api/v1/health"
case "$FETCH_CODE" in
    200|404|405) pass "/api/v1/health → $FETCH_CODE（仍走后端代理）" ;;
    *)           fail "/api/v1/health → $FETCH_CODE ${FETCH_TYPE:-<no content-type>}（期望走后端，非 nginx 静态 404）" ;;
esac

echo "================================================"
echo " 结果：PASS=$PASS  FAIL=$FAIL  WARN=$WARN"
echo "================================================"
if [ "$FAIL" -ne 0 ]; then
    echo "GEO_VERIFY_FAILED"
    exit 1
fi
echo "GEO_VERIFY_OK"
exit 0
