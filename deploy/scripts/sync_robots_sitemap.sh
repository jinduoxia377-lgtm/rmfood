#!/bin/bash
# sync_robots_sitemap.sh — 确保 robots.txt / sitemap.xml / llms.txt / llms-full.txt 进入
#                          rmfood-web 镜像，并重建 + 校验
#
# 背景（2026-12-03 GEO 优化；2026-12-23 增补 llms.txt）：
#   这四个文件都在 frontend/public/，不在 frontend/dist/（Vite 构建产物，且被 gitignore）。
#   生产 web 镜像走「预构建 dist 直出」路径（Dockerfile.deploy frontend-runtime 阶段
#   COPY frontend/dist/ → /usr/share/nginx/html），因此 public/ 下的文件原本不会进镜像，
#   /robots.txt、/llms.txt 会被 location / 的 SPA fallback 兜底成 index.html（假 200），
#   AI 爬虫（GPTBot/ClaudeBot/PerplexityBot 等）拿不到真实文件。
#   根治两层：
#     1) Dockerfile.deploy frontend-runtime 阶段用 COPY 显式落这 4 个文件
#        （必须 COPY 不能 RUN cp：RUN 看不到构建上下文，条件判断恒为假 → 文件不进镜像）；
#     2) deploy/nginx/nginx.conf 对 /llms*.txt 精确 location 直出 text/plain，
#        并对 *.txt|xml|json|webmanifest 缺失文件返回 404（不再 SPA 回退假 200）。
#
# 用途：改动上述任一文件或 nginx 配置后，重新构建 web 镜像使其生效。
#   前置：scp 已把 deploy/Dockerfile.deploy、deploy/nginx/nginx.conf、
#         frontend/public/{robots.txt,sitemap.xml,llms.txt,llms-full.txt}
#         同步到 /opt/rmfood 对应路径（缺任何一个 docker build 会直接失败）。
# 用法：scp 本脚本到 /opt/rmfood 后 `bash deploy/scripts/sync_robots_sitemap.sh`
#       （或在服务器上仓库内直接 bash deploy/scripts/sync_robots_sitemap.sh）
set -e
cd /opt/rmfood

WEB_IMAGE_CONTAINER=rmfood_web
HOST_HEADER=rmfood.cn

echo "=== 1) 覆盖 Dockerfile.deploy（已加 public COPY）==="
# Dockerfile 与 public/ 下 4 个 GEO 文件由 scp 直接放到 /opt/rmfood 对应路径；
# 此处做存在性检查：Dockerfile.deploy 已改为硬 COPY（源文件缺失会让 docker build 直接失败），
# 提前在这里报错比等 3 分钟构建失败更清晰。
for f in deploy/Dockerfile.deploy deploy/nginx/nginx.conf \
         frontend/public/robots.txt frontend/public/sitemap.xml \
         frontend/public/llms.txt frontend/public/llms-full.txt; do
    if [ -f "$f" ]; then
        echo "  OK   $f"
    else
        echo "  FAIL $f 不存在（请先 scp 同步；llms* 是 GEO 入口，缺一个 docker build 就会失败）"
        exit 1
    fi
done

echo "=== 2) 重建 web 镜像 ==="
docker compose -f deploy/docker-compose.deploy.yml --env-file deploy/.env build web 2>&1 | tail -6
echo "BUILD_EXIT=${PIPESTATUS[0]}"

echo "=== 3) up -d web ==="
docker compose -f deploy/docker-compose.deploy.yml --env-file deploy/.env up -d web 2>&1 | grep -v warning | tail -6

echo "=== 4) nginx 配置语法检查（新 location 块写错会在这里暴露，避免静默 502）==="
docker exec "$WEB_IMAGE_CONTAINER" nginx -t 2>&1 | tail -3
NGX_T_EXIT=${PIPESTATUS[0]}
if [ "$NGX_T_EXIT" -ne 0 ]; then
    echo "FAIL: nginx -t 失败，配置有问题，请回滚 deploy/nginx/nginx.conf"
    exit 1
fi

echo "=== 5) 验证容器内 4 个 GEO 文件落盘 ==="
sleep 5
docker exec rmfood_web sh -c 'ls -la \
  /usr/share/nginx/html/robots.txt \
  /usr/share/nginx/html/sitemap.xml \
  /usr/share/nginx/html/llms.txt \
  /usr/share/nginx/html/llms-full.txt'
# 四个文件都必须存在且非空（Dockerfile 已是硬 COPY，缺任何一个说明镜像不是最新构建）
docker exec rmfood_web sh -c '
  for f in robots.txt sitemap.xml llms.txt llms-full.txt; do
    test -s "/usr/share/nginx/html/$f" || { echo "FAIL: 容器内缺少或为空 $f"; exit 1; }
  done
  echo "  OK   robots.txt / sitemap.xml / llms.txt / llms-full.txt 均已落盘且非空"
'

echo "=== 6) HTTPS 冒烟：/llms.txt、/llms-full.txt 必须 200 + text/plain，缺失 .txt 必须 404 ==="
# 80 已改为 301 → https（阶段 4），冒烟直接打 443；-k 因为这里校验的是内容而不是证书链
# （证书链由 deploy/scripts/enable_https.sh 用 --resolve 校验）。
smoke_fail=0
for path in /llms.txt /llms-full.txt; do
    out=$(curl -sS -k -o /dev/null -w '%{http_code} %{content_type}' \
          -H "Host: $HOST_HEADER" "https://127.0.0.1:443$path")
    code=${out%% *}; ctype=${out#* }
    if [ "$code" = "200" ] && echo "$ctype" | grep -q '^text/plain'; then
        echo "  OK   $path -> $code $ctype"
    else
        echo "  FAIL $path -> $code $ctype（期望 200 + text/plain）"
        smoke_fail=1
    fi
done
out=$(curl -sS -k -o /dev/null -w '%{http_code} %{content_type}' \
      -H "Host: $HOST_HEADER" "https://127.0.0.1:443/nonexistent-abc.txt")
code=${out%% *}; ctype=${out#* }
if [ "$code" = "404" ]; then
    echo "  OK   /nonexistent-abc.txt -> $code（不再 SPA 假 200）"
else
    echo "  FAIL /nonexistent-abc.txt -> $code $ctype（期望 404，出现 SPA 假 200）"
    smoke_fail=1
fi
if [ "$smoke_fail" -ne 0 ]; then
    echo "GEO_SYNC_FAILED"
    exit 1
fi

echo "ROBOTS_FIX_DONE"
