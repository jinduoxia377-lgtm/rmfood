#!/usr/bin/env bash
# issue_cert.sh — 为 rmfood.cn 签发 Let's Encrypt 泛域名证书（DNS-01 / 百度云云解析）
#
# ⚠️ 备选路径：生产已于 2026-12-23 用 certbot + HTTP-01（webroot）上线，
#    因为服务器上没有百度云 DNS AccessKey。拿到 AK/SK 后可用本脚本换成 *.rmfood.cn 泛域名证书；
#    没有 AK/SK 时请按 deploy/README-DEPLOY.md §9.2 路径 A 操作。
#
# 为什么用 DNS-01 而不是 HTTP-01：
#   * 不依赖 80 端口（80 被 CDN 占用、或只开 443 时仍可续期）
#   * 一张 *.rmfood.cn 覆盖 www 与未来任意子域
#   * 可在 443 打开之前先把证书签好，发布只需一步
#
# 前置：
#   1. 百度云「仅 DNS 读写」子用户的 AccessKey，写入服务器 /opt/rmfood/deploy/.env：
#        Baidu_AK=xxxxxxxx
#        Baidu_SK=xxxxxxxx
#      （chmod 600，禁止入库）
#   2. 域名 NS 指向百度智能云云解析（rmfood.cn 当前为 ns1/ns2.bdydns.cn，满足）
#
# 用法（服务器 root 执行）：
#   bash deploy/scripts/issue_cert.sh --staging   # 先用 LE staging 验证插件与 DNS 权限
#   bash deploy/scripts/issue_cert.sh             # 正式签发 + 落盘 + 热加载
#   bash deploy/scripts/issue_cert.sh --force     # 强制重签
#
# 证书落盘：/opt/rmfood/deploy/certs/{fullchain.pem,privkey.pem}
# 续期：acme.sh 安装时自动写入 crontab（每日检查），--reloadcmd 负责 nginx 热加载
set -euo pipefail

DOMAIN="${DOMAIN:-rmfood.cn}"
EMAIL="${EMAIL:-ops@rmfood.cn}"
ACME_HOME="${ACME_HOME:-/root/.acme.sh}"
ACME_BIN="${ACME_HOME}/acme.sh"
CERT_DIR="${CERT_DIR:-/opt/rmfood/deploy/certs}"
ENV_FILE="${ENV_FILE:-/opt/rmfood/deploy/.env}"
RELOAD_CMD="${RELOAD_CMD:-docker exec rmfood_web nginx -s reload || true}"

STAGING=0
FORCE=0
for arg in "$@"; do
    case "$arg" in
        --staging) STAGING=1 ;;
        --force)   FORCE=1 ;;
        -h|--help) sed -n '2,32p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "未知参数: $arg" >&2; exit 1 ;;
    esac
done

info() { printf '\033[32m[OK]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[WARN]\033[0m %s\n' "$*"; }
die()  { printf '\033[31m[FAIL]\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = "0" ] || die "请用 root 执行（acme.sh 与证书目录都在 root 下）"

# ---------- 1) 凭据 ----------
# 只按 KEY=value 精确取两行，不 source 整个 .env：deploy/.env 里还有 DB/SMTP 等带特殊字符的
# 口令，整文件 source 可能被 shell 解析炸掉（也避免把无关密钥加载进本进程环境）。
read_kv() {
    [ -f "$ENV_FILE" ] || return 0
    # 管道在 set -o pipefail 下，键不存在时 grep 返回 1 会让整个赋值中止；用 || true 兜住，
    # 让下面的 : "${...:?}" 给出可读的缺凭据提示。
    { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//'; } || true
}
Baidu_AK="${Baidu_AK:-$(read_kv Baidu_AK)}"
Baidu_SK="${Baidu_SK:-$(read_kv Baidu_SK)}"
: "${Baidu_AK:?缺少 Baidu_AK：请写入 ${ENV_FILE} 或导出环境变量}"
: "${Baidu_SK:?缺少 Baidu_SK：请写入 ${ENV_FILE} 或导出环境变量}"
export Baidu_AK Baidu_SK
info "百度云凭据已加载（${ENV_FILE}）"

# ---------- 2) 安装 acme.sh ----------
if [ ! -x "$ACME_BIN" ]; then
    warn "未检测到 acme.sh，从 Gitee 镜像安装（大陆服务器比 GitHub 稳定）"
    if ! command -v git >/dev/null 2>&1; then
        apt-get update -qq && apt-get install -y -qq git
    fi
    rm -rf /opt/acme.sh
    git clone --depth 1 https://gitee.com/neilpang/acme.sh.git /opt/acme.sh
    ( cd /opt/acme.sh && ./acme.sh --install -m "$EMAIL" )
    ACME_HOME="/root/.acme.sh"
    ACME_BIN="${ACME_HOME}/acme.sh"
fi
[ -x "$ACME_BIN" ] || die "acme.sh 安装失败"
info "acme.sh: $($ACME_BIN --version 2>/dev/null | head -1)"

# 默认 CA 是 ZeroSSL；显式切回 Let's Encrypt
"$ACME_BIN" --set-default-ca --server letsencrypt >/dev/null

# ---------- 3) 签发 ----------
mkdir -p "$CERT_DIR"
chmod 755 "$CERT_DIR"

ISSUE_ARGS=(--issue --dns dns_baidu -d "$DOMAIN" -d "*.${DOMAIN}" --keylength ec-256)
[ "$STAGING" = "1" ] && ISSUE_ARGS+=(--staging)
[ "$FORCE" = "1" ]   && ISSUE_ARGS+=(--force)

echo ">>> 签发 ${DOMAIN} + *.${DOMAIN}（staging=${STAGING}）"
"$ACME_BIN" "${ISSUE_ARGS[@]}"

# ---------- 4) 落盘 + 热加载 ----------
"$ACME_BIN" --install-cert -d "$DOMAIN" --ecc \
    --key-file       "${CERT_DIR}/privkey.pem" \
    --fullchain-file "${CERT_DIR}/fullchain.pem" \
    --reloadcmd      "$RELOAD_CMD"

chmod 600 "${CERT_DIR}/privkey.pem"
chmod 644 "${CERT_DIR}/fullchain.pem"

# ---------- 5) 自检 ----------
[ -s "${CERT_DIR}/fullchain.pem" ] || die "fullchain.pem 未生成"
[ -s "${CERT_DIR}/privkey.pem" ]   || die "privkey.pem 未生成"

echo ">>> 证书信息"
openssl x509 -in "${CERT_DIR}/fullchain.pem" -noout -subject -dates -ext subjectAltName

if [ "$STAGING" = "1" ]; then
    warn "这是 Let's Encrypt STAGING 证书：浏览器不信任，仅用于验证流程。"
    warn "验证通过后请去掉 --staging 重新执行本脚本（会覆盖为正式证书）。"
fi

info "完成。下一步：bash deploy/scripts/enable_https.sh"
