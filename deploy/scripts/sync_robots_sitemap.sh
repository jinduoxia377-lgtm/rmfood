#!/bin/bash
# sync_robots_sitemap.sh — 确保 robots.txt / sitemap.xml 进入 rmfood-web 镜像并重建
#
# 背景（2026-12-03 GEO 优化）：
#   robots.txt / sitemap.xml 放在 frontend/public/，不在 frontend/dist/（Vite 构建产物）。
#   生产 web 镜像走「预构建 dist 直出」路径（Dockerfile.deploy frontend-runtime 阶段 COPY frontend/dist/），
#   因此这两个文件原本不会进镜像，/robots.txt 被 location / 的 SPA fallback 兜底成 index.html（假 200），
#   AI 爬虫（GPTBot/ClaudeBot/PerplexityBot 等）拿不到真实文件。
#   根治：Dockerfile.deploy frontend-runtime 阶段已显式 COPY frontend/public/robots.txt、sitemap.xml。
#
# 用途：改动 robots.txt / sitemap.xml 或 Dockerfile 后，重新构建 web 镜像使其生效。
#   前置：scp 已把 Dockerfile.deploy / robots.txt / sitemap.xml 同步到 /opt/rmfood 对应路径。
# 用法：scp 本脚本到 /opt/rmfood 后 `bash _robots_fix.sh`（或在仓库内 bash deploy/scripts/sync_robots_sitemap.sh）
set -e
cd /opt/rmfood
echo "=== 1) 覆盖 Dockerfile.deploy（已加 public COPY）==="
# Dockerfile 与 robots/sitemap 由 scp 直接放到 /opt/rmfood 对应路径

echo "=== 2) 重建 web 镜像 ==="
docker compose -f deploy/docker-compose.deploy.yml --env-file deploy/.env build web 2>&1 | tail -6
echo "BUILD_EXIT=${PIPESTATUS[0]}"

echo "=== 3) up -d web ==="
docker compose -f deploy/docker-compose.deploy.yml --env-file deploy/.env up -d web 2>&1 | grep -v warning | tail -6

echo "=== 4) 验证容器内 robots.txt 存在 ==="
sleep 5
docker exec rmfood_web sh -c 'ls -la /usr/share/nginx/html/robots.txt /usr/share/nginx/html/sitemap.xml'

echo "ROBOTS_FIX_DONE"