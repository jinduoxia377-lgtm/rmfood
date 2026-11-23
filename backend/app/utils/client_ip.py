"""
可信客户端 IP 提取（限流/审计用）

背景（S1 缺陷）：生产部署为 nginx 反代 → uvicorn。若 uvicorn 未开
`--proxy-headers`，`request.client.host` 恒为 nginx 上游地址（127.0.0.1），
导致按 IP 限流退化成「全站单一桶」（所有用户共享配额）。

本模块提供统一的 `get_client_ip(request)`：优先取反代注入的真实 IP 头，
回落到 `request.client.host`。与既有 `SecurityHeadersMiddleware._get_client_ip`
（app/core/security/security_middleware.py）保持同一口径，避免多套 IP 提取逻辑。

防伪造说明：
- 生产 nginx 应**总是设置/覆盖** X-Forwarded-For 与 X-Real-IP，客户端伪造的头会被
  nginx 重写。配合 start.sh 的 `--proxy-headers --forwarded-allow-ips 127.0.0.1`，
  uvicorn 也只会信任来自 127.0.0.1 的转发头。直接暴露（无反代）时这两个头不存在，
  自然回落到 `request.client.host`（真实直连 IP），不受影响。
"""
from typing import Optional

from fastapi import Request


def get_client_ip(request: Request) -> str:
    """提取客户端真实 IP（反代感知）。

    顺序：X-Forwarded-For 首跳 → X-Real-IP → request.client.host → "unknown"。
    与 SecurityHeadersMiddleware._get_client_ip 完全一致（单一口径）。
    """
    forwarded: Optional[str] = request.headers.get("X-Forwarded-For")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    real_ip: Optional[str] = request.headers.get("X-Real-IP")
    if real_ip:
        real_ip = real_ip.strip()
        if real_ip:
            return real_ip
    return request.client.host if request.client else "unknown"
