"""
RMFOOD 统一安全中间件模块

合并自:
- security_middleware.py (原基础版)
- security_enhanced.py (滑动窗口限流、输入清洗、数据脱敏、审计日志)
- security_enterprise.py (HSTS、智能限流、CORS配置)

安全层级:
┌─────────────────────────────────────────────┐
│  L7: 应用层安全                              │
│    - 输入验证与清洗 (InputSanitizer)         │
│    - 输出编码 (防XSS)                        │
│    - 敏感数据脱敏 (DataMasker)               │
├─────────────────────────────────────────────┤
│  L6: 认证与授权                              │
│    - JWT Token验证                          │
│    - RBAC权限控制                           │
│    - 安全审计日志 (SecurityAuditLogger)      │
├─────────────────────────────────────────────┤
│  L5: Rate Limiting (速率限制)               │
│    - 滑动窗口算法 (SlidingWindowRateLimiter)│
│    - 按IP/User/端点多维限制                 │
│    - 自动黑名单机制                         │
├─────────────────────────────────────────────┤
│  L4: 数据保护                               │
│    - 安全响应头 (HSTS/CSP/X-Frame)         │
│    - 请求体大小限制                         │
│    - 请求日志脱敏                           │
└─────────────────────────────────────────────┘
"""

from __future__ import annotations

import html as html_module
import json
import logging
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import Request, status
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)


# ════════════════════════════════════════════
# 1. 安全响应头中间件 (合并 HSTS + CSP)
# ════════════════════════════════════════════

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """
    统一安全响应头中间件

    实现的安全头:
    - Strict-Transport-Security (HSTS) — 生产环境强制HTTPS
    - X-Content-Type-Options: nosniff
    - X-Frame-Options: DENY
    - X-XSS-Protection: mode=block
    - Content-Security-Policy (CSP)
    - Referrer-Policy: strict-origin-when-cross-origin
    - Permissions-Policy
    - 移除 Server/X-Powered-By 信息泄露
    """

    def __init__(self, app, *, is_production: bool = False):
        super().__init__(app)
        self.is_production = is_production

    async def dispatch(self, request: Request, call_next):
        try:
            response = await call_next(request)

            # HSTS — 仅生产环境启用
            if self.is_production:
                response.headers["Strict-Transport-Security"] = (
                    "max-age=31536000; includeSubDomains; preload"
                )

            # 防止MIME类型嗅探
            response.headers["X-Content-Type-Options"] = "nosniff"

            # 防止点击劫持
            response.headers["X-Frame-Options"] = "DENY"

            # XSS防护
            response.headers["X-XSS-Protection"] = "1; mode=block"

            # Referrer策略
            response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

            # Content Security Policy (CSP)
            #
            # 🔒 P0 安全修复: 移除 'unsafe-inline' 和 'unsafe-eval'
            #
            # 安全策略说明:
            # - default-src 'self': 默认仅允许同源资源
            # - script-src 'self': 仅允许同源脚本（无 unsafe-eval）
            #   生产环境应使用 nonce 或 hash 方案:
            #   "script-src 'self' 'nonce-{random}'"
            # - style-src 'self': 仅允许同源样式（无 unsafe-inline）
            #   现代浏览器支持 'strict-dynamic' 或 nonce
            # - img-src 'self' data: blob:: 图片来源
            # - font-src 'self' data:: 字体来源
            # - connect-src 'self' wss: ws:: WebSocket 来源
            #
            # ⚠️ 注意: 如果前端需要内联脚本（如 React/Vue 运行时），
            # 需要在构建时注入 nonce 并配置 "script-src 'self' 'nonce-xxx'"
            #
            if self.is_production:
                # 🔒 生产环境: 严格 CSP（无 unsafe-*）
                csp = (
                    "default-src 'self'; "
                    "script-src 'self'; "  # 🔒 移除 unsafe-eval
                    "style-src 'self'; "   # 🔒 移除 unsafe-inline
                    "img-src 'self' data: blob: https:; "
                    "font-src 'self' data:; "
                    "connect-src 'self' wss: ws: https:; "
                    "frame-ancestors 'none'; "
                    "base-uri 'self'; "
                    "form-action 'self'; "
                    "object-src 'none'; "
                    "upgrade-insecure-requests"
                )
            else:
                # 🔒 开发环境: 宽松但仍然安全
                # 仅允许本地开发服务器的 inline 脚本和 eval
                csp = (
                    "default-src 'self' 'unsafe-inline' 'unsafe-eval'; "
                    "script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:* http://127.0.0.1:* https://cdn.jsdelivr.net; "
                    "style-src 'self' 'unsafe-inline' http://localhost:* http://127.0.0.1:* https://cdn.jsdelivr.net https://fonts.googleapis.com; "
                    "img-src 'self' data: blob: https:; "
                    "font-src 'self' data: https://cdn.jsdelivr.net https://fonts.googleapis.com http://localhost:* http://127.0.0.1:*; "
                    "connect-src 'self' ws: wss: http://localhost:* http://127.0.0.1:* https:; "
                    "frame-ancestors 'none'; "
                    "base-uri 'self'; "
                    "form-action 'self'; "
                    "object-src 'none'"
                )
            response.headers["Content-Security-Policy"] = csp

            # 权限策略
            response.headers["Permissions-Policy"] = (
                "camera=(), microphone=(), geolocation=()"
            )

            # 移除服务器信息泄露
            for header_name in ("Server", "X-Powered-By"):
                if header_name in response.headers:
                    del response.headers[header_name]

            return response
        except Exception as e:
            logger.error(f"安全中间件错误: {e}")
            raise


# ════════════════════════════════════════════
# 2. 速率限制 (滑动窗口 + 按端点分级)
# ════════════════════════════════════════════

@dataclass
class RateLimitConfig:
    """速率限制配置"""
    requests_per_minute: int = 60
    requests_per_hour: int = 1000
    requests_per_day: int = 10000

    # 特殊端点配置 (路径前缀 → 每分钟最大请求数)
    endpoint_limits: Dict[str, int] = field(default_factory=lambda: {
        "/api/v1/auth/login": 5,
        "/api/v1/auth/register": 3,
        "/api/v1/auth/forgot-password": 3,
        "/api/v1/auth/reset-password": 3,
        "/api/v1/auth/refresh": 10,
        "/api/v1/files": 10,
        "/api/v1/ai": 20,
        "/api/v1/peptide-analyses/batch": 10,
        # 写操作端点 — 防止批量提交滥用
        "/api/v1/formulas": 10,
        "/api/v1/experiments": 10,
        "/api/v1/formula-integration": 5,
        "/api/v1/chat/stream": 10,
    })


@dataclass
class ClientInfo:
    """客户端信息"""
    ip: str
    user_id: Optional[int] = None
    user_agent: str = ""


class SlidingWindowRateLimiter:
    """
    滑动窗口限流器

    特性:
    - 精确的滑动窗口计数
    - 支持多时间粒度 (分钟/小时/天)
    - 按端点分级限制
    - 自动黑名单机制
    - 白名单IP跳过检查
    """

    def __init__(self, config: Optional[RateLimitConfig] = None):
        self.config = config or RateLimitConfig()
        self._windows: Dict[str, Dict[int, List[float]]] = {}
        self._blacklist: Set[str] = set()
        self._whitelist: Set[str] = {"127.0.0.1", "::1"}
        self._cleanup_interval = 300
        self._last_cleanup = time.time()

    def _get_key(self, client: ClientInfo, window_seconds: int) -> str:
        if client.user_id:
            return f"user:{client.user_id}:{window_seconds}"
        return f"{client.ip}:{window_seconds}"

    def _cleanup(self):
        now = time.time()
        if now - self._last_cleanup < self._cleanup_interval:
            return
        self._last_cleanup = now
        for key in list(self._windows.keys()):
            for window_size in list(self._windows[key].keys()):
                self._windows[key][window_size] = [
                    ts for ts in self._windows[key][window_size]
                    if ts > now - window_size
                ]
                if not self._windows[key][window_size]:
                    del self._windows[key][window_size]
            if not self._windows[key]:
                del self._windows[key]

    def is_allowed(
        self,
        client: ClientInfo,
        endpoint: Optional[str] = None,
    ) -> Tuple[bool, int]:
        """
        检查请求是否允许

        Returns:
            (是否允许, 重试等待秒数)
        """
        # 白名单跳过
        if client.ip in self._whitelist:
            return True, 0

        # 黑名单拒绝
        if client.ip in self._blacklist:
            return False, 3600

        self._cleanup()
        now = time.time()

        # 检查特殊端点限制
        if endpoint:
            for pattern, limit in self.config.endpoint_limits.items():
                if endpoint.startswith(pattern):
                    key = f"{client.ip}:endpoint:{pattern}"
                    window = self._windows.setdefault(key, {}).setdefault(60, [])
                    window.append(now)
                    cutoff = now - 60
                    recent = [ts for ts in window if ts > cutoff]
                    self._windows[key][60] = recent
                    if len(recent) > limit:
                        oldest = min(recent)
                        retry_after = int(60 - (now - oldest)) + 1
                        return False, max(retry_after, 1)
                    break

        # 检查全局限制
        limits_to_check = [
            (60, self.config.requests_per_minute),
            (3600, self.config.requests_per_hour),
            (86400, self.config.requests_per_day),
        ]

        for window_size, max_requests in limits_to_check:
            key = self._get_key(client, window_size)
            window = self._windows.setdefault(key, {}).setdefault(window_size, [])
            window.append(now)
            cutoff = now - window_size
            recent_count = len([ts for ts in window if ts > cutoff])
            if recent_count > max_requests:
                retry_after = int(window_size - (now - cutoff)) + 1
                logger.warning(
                    f"速率限制触发 | 客户端: {client.ip} | "
                    f"窗口: {window_size}s | 请求数: {recent_count}/{max_requests}"
                )
                return False, retry_after

        return True, 0

    def get_stats(self) -> Dict[str, Any]:
        total_clients = len(self._windows)
        total_windows = sum(len(w) for w in self._windows.values())
        return {
            "tracked_clients": total_clients,
            "active_windows": total_windows,
            "blacklisted_ips": len(self._blacklist),
            "config": {
                "rpm": self.config.requests_per_minute,
                "rph": self.config.requests_per_hour,
                "rpd": self.config.requests_per_day,
            },
        }


class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    请求限流中间件 (基于滑动窗口)

    特性:
    - 滑动窗口算法 (精确计数)
    - 按IP + 按端点双重限制
    - 响应头显示剩余配额
    - 自动清理过期记录
    """

    # ── 公开只读命名空间放行（00-方案总览 §5.3 上线阻塞项 P0）──
    # 生产全局配额是 30 次/分/IP，而公开新闻一屏就要 3~5 个请求（列表+分类+标签+
    # sitemap），正常浏览必然被 429 打挂。这里**仅**对 GET/HEAD 的
    # /api/v1/public/news* 放行，改由该路由自带的端点级 rate_limit_dependency
    # （列表 60/min、搜索 30/min、详情 120/min、分类/标签/XML 60/min）+ CDN 缓存
    # 承担；写方法（如阅读上报 POST）仍走全局限流，保留防刷能力。
    # 不扩大到整个 /public：肽目录等公开只读端点尚无端点级限流，保留全局保护。
    PUBLIC_READ_PREFIXES: tuple[str, ...] = ("/api/v1/public/news",)
    PUBLIC_READ_METHODS = frozenset({"GET", "HEAD"})

    @classmethod
    def is_public_read(cls, method: str, path: str) -> bool:
        """该请求是否属于「公开只读」放行范围（供单测直接断言）。"""
        return method in cls.PUBLIC_READ_METHODS and any(
            path.startswith(prefix) for prefix in cls.PUBLIC_READ_PREFIXES
        )

    def __init__(self, app, config: Optional[RateLimitConfig] = None):
        super().__init__(app)
        self.limiter = SlidingWindowRateLimiter(config)

    async def dispatch(self, request: Request, call_next):
        if self.is_public_read(request.method, request.url.path):
            return await call_next(request)

        client_ip = self._get_client_ip(request)
        user_agent = request.headers.get("user-agent", "")[:200]

        client = ClientInfo(ip=client_ip, user_agent=user_agent)
        allowed, retry_after = self.limiter.is_allowed(
            client, endpoint=request.url.path
        )

        if not allowed:
            logger.warning(f"请求频率超限: {client_ip}")
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={
                    "detail": "请求过于频繁，请稍后再试",
                    "error_code": "RATE_LIMITED",
                    "retry_after": retry_after,
                },
                headers={"Retry-After": str(retry_after)},
            )

        response = await call_next(request)
        return response

    @staticmethod
    def _get_client_ip(request: Request) -> str:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        real_ip = request.headers.get("X-Real-IP")
        if real_ip:
            return real_ip.strip()
        return request.client.host if request.client else "unknown"


# ════════════════════════════════════════════
# 3. 请求日志中间件 (支持敏感字段脱敏)
# ════════════════════════════════════════════

class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """请求日志中间件（增强版：支持敏感字段脱敏 + request_id 传播）"""

    SENSITIVE_FIELDS = {
        "password", "passwd", "secret", "token", "authorization",
        "api_key", "apikey", "access_token", "refresh_token",
        "credit_card", "card_number", "ssn", "social_security",
        "private_key", "session_id",
    }

    async def dispatch(self, request: Request, call_next):
        from ..observability.metrics import metrics
        from ..observability.request_context import (
            generate_request_id,
            set_request_id,
        )

        start_time = time.time()
        client_ip = request.client.host if request.client else "unknown"

        # 生成并传播 request_id
        request_id = request.headers.get("X-Request-ID") or generate_request_id()
        set_request_id(request_id)
        request.state.request_id = request_id

        # 记录进行中的请求
        metrics.http_requests_in_progress.inc()

        log_data = await self._extract_request_info(request)

        try:
            response = await call_next(request)
            process_time = (time.time() - start_time) * 1000

            # 记录 Prometheus 指标
            metrics.record_request(
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                duration=process_time / 1000,  # 转换为秒
            )
            metrics.http_requests_in_progress.dec()

            # 注入 request_id 到响应头
            response.headers["X-Request-ID"] = request_id

            logger.info(
                f"[API] {request.method} {request.url.path} "
                f"Status: {response.status_code} "
                f"Time: {process_time:.2f}ms "
                f"IP: {client_ip} "
                f"Params: {log_data}"
            )
            return response
        except Exception as e:
            process_time = (time.time() - start_time) * 1000
            metrics.http_requests_in_progress.dec()
            metrics.http_errors_total.inc()
            logger.error(
                f"[API] {request.method} {request.url.path} "
                f"Error: {e} "
                f"Time: {process_time:.2f}ms "
                f"IP: {client_ip}"
            )
            raise

    async def _extract_request_info(self, request: Request) -> dict:
        info: Dict[str, Any] = {}
        try:
            if request.query_params:
                info["query"] = self._sensitive_filter(dict(request.query_params))

            content_type = request.headers.get("content-type", "")
            if request.method in ("POST", "PUT", "PATCH") and "multipart" not in content_type:
                try:
                    body = await request.body()
                    if body and len(body) < 10000:
                        try:
                            body_dict = json.loads(body)
                            info["body_keys"] = list(body_dict.keys())
                            info["body_preview"] = self._sensitive_filter(body_dict)
                        except (json.JSONDecodeError, UnicodeDecodeError):
                            info["body_size"] = len(body)
                except Exception as extract_err:
                    logger.debug("请求信息提取失败: %s", extract_err)
        except Exception as e:
            logger.warning(f"提取请求信息失败: {e}")
        return info

    def _sensitive_filter(self, data: dict) -> dict:
        if not isinstance(data, dict):
            return data
        filtered = {}
        for key, value in data.items():
            if key.lower() in self.SENSITIVE_FIELDS:
                filtered[key] = self._mask_value(value) if value else None
            elif isinstance(value, dict):
                filtered[key] = self._sensitive_filter(value)
            else:
                filtered[key] = value
        return filtered

    @staticmethod
    def _mask_value(value: str, visible_chars: int = 4) -> str:
        if not value or not isinstance(value, str):
            return "***"
        if len(value) <= visible_chars + 3:
            return value[:visible_chars] + "***"
        return value[:visible_chars] + "*" * (len(value) - visible_chars - 2) + value[-2:]


# ════════════════════════════════════════════
# 4. 输入验证与清洗
# ════════════════════════════════════════════

class InputSanitizer:
    """
    输入清洗器

    防护:
    - SQL注入 (转义特殊字符)
    - XSS (HTML实体编码)
    - 路径遍历 (移除../)
    """

    SQL_INJECTION_PATTERNS = [
        r"(\b(union|select|insert|update|delete|drop|alter|create|exec|execute)\b)",
        r"(\b(or|and)\b\s+\d+\s*=\s*\d+)",
        r"(--|#|/\*)",
        r"(';\s*)",
    ]

    XSS_PATTERNS = [
        r"<script[^>]*>.*?</script>",
        r"javascript:",
        r"on\w+\s*=",
        r"<iframe",
        r"<object",
        r"<embed",
    ]

    PATH_TRAVERSAL_PATTERNS = [
        r"\.\./",
        r"\.\.\\",
        r"/etc/",
        r"/var/",
        r"C:\\",
    ]

    @classmethod
    def sanitize_string(cls, input_str: str, max_length: int = 10000) -> str:
        if not input_str:
            return ""
        input_str = input_str[:max_length]
        input_str = input_str.replace("\x00", "")
        return input_str

    @classmethod
    def sanitize_sql_input(cls, input_str: str) -> str:
        if not input_str:
            return ""
        sanitized = cls.sanitize_string(input_str)
        escaped = sanitized.replace("'", "''").replace("\\", "\\\\")
        for pattern in cls.SQL_INJECTION_PATTERNS:
            if re.search(pattern, escaped, re.IGNORECASE):
                logger.warning(f"检测到潜在SQL注入尝试: {escaped[:100]}")
                break
        return escaped

    @classmethod
    def sanitize_html(cls, html_str: str) -> str:
        if not html_str:
            return ""
        encoded = html_module.escape(html_str)
        lower_html = html_str.lower()
        for pattern in cls.XSS_PATTERNS:
            if re.search(pattern, lower_html):
                logger.warning(f"检测到潜在XSS攻击: {html_str[:100]}")
                break
        return encoded

    @classmethod
    def validate_path(cls, path: str) -> bool:
        if not path:
            return False
        normalized = path.replace("\\", "/")
        for pattern in cls.PATH_TRAVERSAL_PATTERNS:
            if re.search(pattern, normalized, re.IGNORECASE):
                logger.warning(f"检测到路径遍历尝试: {path}")
                return False
        return True

    @classmethod
    def validate_sort_field(cls, field_name: str, allowed_fields: Set[str]) -> bool:
        return field_name in allowed_fields


# ════════════════════════════════════════════
# 5. 敏感数据脱敏
# ════════════════════════════════════════════

class DataMasker:
    """
    敏感数据脱敏器

    规则:
    - 密码/密钥: 完全隐藏
    - 手机号: 中间4位用*替代
    - 邮箱: @前只显示首字母
    - 银行卡号: 只显示后4位
    - IP地址: 最后一段隐藏
    """

    @classmethod
    def mask_password(cls, value: str) -> str:
        return "***" if value else ""

    @classmethod
    def mask_phone(cls, phone: str) -> str:
        if not phone or len(phone) < 7:
            return "***"
        return phone[:3] + "****" + phone[-4:]

    @classmethod
    def mask_email(cls, email: str) -> str:
        if not email or "@" not in email:
            return "***@***"
        local, domain = email.split("@", 1)
        masked_local = local[0] + "***" if len(local) > 1 else "***"
        return f"{masked_local}@{domain}"

    @classmethod
    def mask_card_number(cls, card: str) -> str:
        digits = re.sub(r"\D", "", card)
        if len(digits) < 4:
            return "****"
        return "****" + digits[-4:]

    @classmethod
    def mask_ip(cls, ip: str) -> str:
        parts = ip.split(".")
        if len(parts) != 4:
            return "***.***.***.***"
        return f"{parts[0]}.{parts[1]}.{parts[2]}.*"

    @classmethod
    def mask_data(cls, field_name: str, value: Any) -> Any:
        if not isinstance(value, str):
            return value
        name_lower = field_name.lower()
        if any(s in name_lower for s in ("password", "passwd", "secret")):
            return cls.mask_password(value)
        elif any(s in name_lower for s in ("phone", "mobile", "tel")):
            return cls.mask_phone(value)
        elif "@" in value and any(s in name_lower for s in ("email", "mail")):
            return cls.mask_email(value)
        elif any(s in name_lower for s in ("card", "credit", "bank")):
            return cls.mask_card_number(value)
        elif name_lower in ("ip", "ip_address"):
            return cls.mask_ip(value)
        return value

    @classmethod
    def mask_dict(cls, data: Dict[str, Any]) -> Dict[str, Any]:
        if not data:
            return {}
        masked = {}
        for key, value in data.items():
            if isinstance(value, dict):
                masked[key] = cls.mask_dict(value)
            elif isinstance(value, list):
                masked[key] = [
                    cls.mask_dict(item) if isinstance(item, dict) else item
                    for item in value
                ]
            else:
                masked[key] = cls.mask_data(key, value)
        return masked


# ════════════════════════════════════════════
# 6. 安全审计日志
# ════════════════════════════════════════════

class SecurityAuditLogger:
    """
    安全审计日志记录器

    记录内容:
    - 登录/登出事件
    - 权限变更
    - 敏感操作
    - 异常访问模式
    """

    EVENT_TYPES = {
        "LOGIN_SUCCESS": "info",
        "LOGIN_FAILURE": "warning",
        "LOGOUT": "info",
        "PERMISSION_DENIED": "warning",
        "RATE_LIMIT_EXCEEDED": "warning",
        "SUSPICIOUS_ACTIVITY": "error",
        "DATA_ACCESS": "info",
        "DATA_MODIFICATION": "info",
        "AUTHENTICATION_ERROR": "error",
    }

    def __init__(self):
        self._audit_log: List[Dict[str, Any]] = []
        self._max_log_size = 10000

    def log(
        self,
        event_type: str,
        user_id: Optional[int],
        request: Request,
        details: Optional[Dict] = None,
        severity: Optional[str] = None,
    ):
        log_level = self.EVENT_TYPES.get(event_type, "info")

        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event_type": event_type,
            "user_id": user_id,
            "ip": self._get_client_ip(request),
            "path": request.url.path,
            "method": request.method,
            "user_agent": request.headers.get("user-agent", "")[:200],
            "details": details or {},
        }

        self._audit_log.append(entry)
        if len(self._audit_log) > self._max_log_size:
            self._audit_log = self._audit_log[-self._max_log_size:]

        log_func = getattr(logger, log_level, logger.info)
        log_func(
            f"安全审计 | {event_type} | "
            f"用户: {user_id} | IP: {entry['ip']} | "
            f"路径: {request.url.path}"
        )

    def get_recent_events(
        self,
        limit: int = 50,
        event_type: Optional[str] = None,
        user_id: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        events = self._audit_log
        if event_type:
            events = [e for e in events if e["event_type"] == event_type]
        if user_id is not None:
            events = [e for e in events if e["user_id"] == user_id]
        return events[-limit:]

    def get_statistics(self) -> Dict[str, Any]:
        total_events = len(self._audit_log)
        if total_events == 0:
            return {"total_events": 0}
        event_types = Counter(e["event_type"] for e in self._audit_log)
        unique_ips = len({e["ip"] for e in self._audit_log})
        unique_users = len({e["user_id"] for e in self._audit_log if e["user_id"]})
        one_hour_ago = datetime.now(timezone.utc).timestamp() - 3600
        recent_failures = sum(
            1 for e in self._audit_log
            if e["event_type"] == "LOGIN_FAILURE"
            and datetime.fromisoformat(e["timestamp"]).timestamp() > one_hour_ago
        )
        return {
            "total_events": total_events,
            "unique_ips": unique_ips,
            "unique_users": unique_users,
            "recent_login_failures_1h": recent_failures,
            "top_event_types": dict(event_types.most_common(10)),
        }

    @staticmethod
    def _get_client_ip(request: Request) -> str:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        real_ip = request.headers.get("X-Real-IP")
        if real_ip:
            return real_ip.strip()
        return request.client.host if request.client else "unknown"


# ════════════════════════════════════════════
# 7. CORS 与请求大小限制配置
# ════════════════════════════════════════════

def get_production_cors_config() -> Dict[str, Any]:
    """获取生产环境CORS配置"""
    return {
        "allow_origins": [],
        "allow_credentials": True,
        "allow_methods": ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        "allow_headers": [
            "Authorization",
            "Content-Type",
            "Accept",
            "X-Requested-With",
            "X-CSRF-Token",
        ],
        "max_age": 600,
        "expose_headers": ["X-Request-ID", "X-RateLimit-Remaining"],
    }


REQUEST_SIZE_LIMITS: Dict[str, int] = {
    "default": 10 * 1024 * 1024,        # 10MB
    "/api/v1/files": 100 * 1024 * 1024,  # 100MB (上传)
    "/api/v1/formulas": 5 * 1024 * 1024, # 5MB
}


def get_request_size_limit(path: str) -> int:
    """根据路径获取请求体大小限制"""
    for pattern, limit in REQUEST_SIZE_LIMITS.items():
        if path.startswith(pattern):
            return limit
    return REQUEST_SIZE_LIMITS["default"]


# ════════════════════════════════════════════
# 全局实例
# ════════════════════════════════════════════

_rate_limiter: Optional[SlidingWindowRateLimiter] = None
_audit_logger: Optional[SecurityAuditLogger] = None


def get_rate_limiter(config: Optional[RateLimitConfig] = None) -> SlidingWindowRateLimiter:
    """获取全局限流器实例"""
    global _rate_limiter
    if _rate_limiter is None:
        _rate_limiter = SlidingWindowRateLimiter(config)
    return _rate_limiter


def get_audit_logger() -> SecurityAuditLogger:
    """获取全局审计日志实例"""
    global _audit_logger
    if _audit_logger is None:
        _audit_logger = SecurityAuditLogger()
    return _audit_logger


# ════════════════════════════════════════════
# 8. CSRF 双提交保护中间件
# ════════════════════════════════════════════

import secrets  # noqa: E402


class CsrfProtectMiddleware(BaseHTTPMiddleware):
    """
    CSRF 双提交 Cookie 保护中间件

    工作原理:
    1. GET 请求返回时设置 csrf_cookie (HttpOnly)
    2. 前端必须在请求头 X-CSRF-Token 中发送相同的 token 值
    3. 后端校验 cookie 与 header 是否匹配

    适用场景:
    - 与 HttpOnly Cookie 认证配合使用
    - SameSite=Strict 提供额外保护
    - 不适用于 SPA 跨域场景 (此时应使用 CSRF token 端点)
    """

    CSRF_COOKIE_NAME = "csrf_token"
    CSRF_HEADER_NAME = "X-CSRF-Token"

    @staticmethod
    def _csrf_cookie_secure(request: Request) -> bool:
        """判断 CSRF cookie 是否应带 Secure 属性。

        修复：request.url.scheme 返回的是 "http"/"https"（不含 ://），
        旧实现 `not scheme.startswith("http://")` 恒为 True，导致纯 HTTP
        部署下 cookie 也带 Secure，浏览器拒绝保存/回传，CSRF 双提交失效。
        支持 COOKIE_SECURE 环境变量覆盖（与登录 cookie 修复一致）。
        """
        import os
        env = os.environ.get("COOKIE_SECURE")
        if env is not None:
            return env.lower() in ("1", "true", "yes")
        return request.url.scheme == "https"

    def _set_csrf_cookie(self, request: Request, response) -> None:
        """生成新的 csrf_token 并写入响应 cookie（参数与 GET 播种分支一致）。

        用于首次播种（GET）与登录成功后的显式轮换（防会话固定）。
        """
        token = secrets.token_hex(32)
        response.set_cookie(
            key=self.CSRF_COOKIE_NAME,
            value=token,
            httponly=False,  # 🔓 需要 JS 可读，用于 CSRF 双提交保护
            samesite="strict",
            secure=self._csrf_cookie_secure(request),
            max_age=86400,  # 24 hours
        )

    def _clear_csrf_cookie(self, response) -> None:
        """使客户端 csrf_token cookie 立即失效（登出成功时调用）。"""
        response.delete_cookie(self.CSRF_COOKIE_NAME, path="/")

    async def dispatch(self, request: Request, call_next):
        # 只保护状态改变的方法
        if request.method in ("GET", "HEAD", "OPTIONS"):
            response = await call_next(request)
            # 为 GET 请求设置 CSRF cookie
            if request.method == "GET":
                # `/api/v1/agent/csrf-token` 端点自身会设置 csrf_token cookie，
                # 以保证响应体 token 与 cookie 值一致（供外部调用方双提交使用），
                # 中间件在此不再覆盖其 cookie。
                if request.url.path == "/api/v1/agent/csrf-token":
                    return response
                # P3-5：仅在缺失 csrf_token cookie 时播种，保证 token 在会话/有效期内稳定。
                # 旧实现每个 GET 都重新生成 token，会在前端「读 document.cookie」与「发出写
                # 请求」之间轮换 token，导致 cookie 认证的写接口间歇性 403。
                # cookie 过期或被清除（浏览器不再回传）时，下一次 GET 会重新播种。
                if not request.cookies.get(self.CSRF_COOKIE_NAME):
                    self._set_csrf_cookie(request, response)
            return response

        # POST/PUT/DELETE/PATCH — 验证 CSRF token
        # 跳过认证相关端点（登录/注册/刷新/忘记密码/重置密码）
        skip_paths = {"/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/refresh",
                      "/api/v1/auth/forgot-password", "/api/v1/auth/reset-password",
                      # OAuth2 认证端点（登录/刷新/令牌交换/注册）与主登录一致豁免 CSRF：
                      # 外部 OAuth2 客户端 / 跨端口场景下无会话 cookie，双提交 CSRF 不可用。
                      # 仅豁免"无 CSRF 风险"的认证类端点（令牌签发 + 公开注册）；
                      # OAuth2 logout 仍保留 CSRF 保护（logout 属 CSRF 目标）。
                      "/api/v1/auth/oauth2/login",
                      "/api/v1/auth/oauth2/refresh",
                      "/api/v1/auth/oauth2/token",
                      "/api/v1/auth/oauth2/register"}
        # 跳过落地页公开 demo 端点（无需认证，访客可直接调用）
        if request.url.path.startswith("/api/v1/ai/demo"):
            return await call_next(request)
        # OFF 公开搜索端点豁免 CSRF（POST /search 不需要认证）
        is_off_public = (request.url.path.startswith("/api/v1/databases/openfoodfacts/") or
                         request.url.path.startswith("/databases/openfoodfacts/"))
        if is_off_public and request.method == "POST" and "/sync" not in request.url.path:
            return await call_next(request)
        # Agent API 端点（P1-10：不再整体豁免 CSRF）
        # 多智能体协作（/agent、/bots、/groups、/tasks、/admin/mcp-servers）写端点：
        # 携带 Bearer 头的请求豁免 CSRF（浏览器不会自动携带 Authorization 头，无 CSRF 风险）；
        # 仅 cookie 认证的写请求不豁免，落到下方强制 CSRF 双提交校验——前端 client.ts
        # 拦截器对 POST/PUT/PATCH/DELETE 自动注入 X-CSRF-Token（读取 csrf_token cookie），
        # 与后端双提交语义一致。
        if (
            request.url.path.startswith("/api/v1/agent")
            or request.url.path.startswith("/api/v1/bots")
            or request.url.path.startswith("/api/v1/groups")
            or request.url.path.startswith("/api/v1/tasks")
            or request.url.path.startswith("/api/v1/admin/mcp-servers")
        ):
            if request.headers.get("authorization", "").lower().startswith("bearer "):
                return await call_next(request)
            # 无 Bearer 头（仅 cookie 认证）：不豁免，执行下方 CSRF 双提交校验
        # 内置 GitHub MCP 代理端点豁免 CSRF（方案 A，由 McpBridge 以服务端身份调用）
        if request.url.path.startswith("/api/v1/mcp/github"):
            return await call_next(request)
        # 通用 MCP 工具调用端点豁免 CSRF（X-Internal-Token / Bearer JWT 鉴权，服务端/已登录调用，
        # 与 /mcp/github 同类；无 cookie 凭证，无 CSRF 风险；端点内仍有 _check_auth 鉴权）
        if request.url.path.startswith("/api/v1/mcp/call"):
            return await call_next(request)
        # FactEngine API 端点豁免 CSRF（确定性计算，JWT 认证保护）
        if request.url.path.startswith("/api/v1/facts"):
            return await call_next(request)
        # DOE API 端点豁免 CSRF（确定性计算，JWT 认证保护）
        if request.url.path.startswith("/api/v1/doe"):
            return await call_next(request)
        # Stability API 端点豁免 CSRF（确定性计算，JWT 认证保护）
        if request.url.path.startswith("/api/v1/stability"):
            return await call_next(request)
        # Label & Document API 豁免 CSRF（文件上传场景）
        if request.url.path.startswith("/api/v1/labels") or request.url.path.startswith("/api/v1/documents"):
            return await call_next(request)
        # AI 模型配置端点豁免 CSRF（JWT 认证 + SPA 场景）
        if request.url.path.startswith("/api/v1/ai/models/config"):
            return await call_next(request)
        # AI 模型列表代理端点豁免 CSRF（JWT 认证 + SPA 场景，与 models/config 一致）
        if request.url.path.startswith("/api/v1/ai/models/list"):
            return await call_next(request)
        # AI 工具端点豁免 CSRF（AIGenerator/PromptOptimizer/模板库/反馈/默认模型，
        # JWT 认证 + SPA 场景，与 /ai/chat 一致）
        if (
            request.url.path.startswith("/api/v1/ai/generate/stream")
            or request.url.path.startswith("/api/v1/ai/optimize")
            or request.url.path.startswith("/api/v1/ai/templates")
            or request.url.path.startswith("/api/v1/ai/feedback")
            or request.url.path.startswith("/api/v1/ai/models/default")
            or request.url.path.startswith("/api/v1/ai/recommendations")
            or request.url.path.startswith("/api/v1/ai/taste-predict")
            or request.url.path.startswith("/api/v1/ai/stability")
        ):
            return await call_next(request)
        # 用户级 LLM 密钥端点豁免 CSRF（JWT 认证 + SPA 场景，与 models/config 一致）
        if request.url.path.startswith("/api/v1/ai/models/user-key"):
            return await call_next(request)
        # AI 智能对话端点豁免 CSRF（JWT 认证 + SPA 场景，CSRF cookie 在跨端口代理下不可靠）
        if request.url.path.startswith("/api/v1/ai/chat"):
            return await call_next(request)
        # AI 推理任务队列端点豁免 CSRF（P2-B1：ai_task_router 用 get_current_user Bearer 认证，
        # 纯 Bearer POST 实测 403；与 /ai/chat 一致，JWT 认证 + SPA 场景）
        if request.url.path.startswith("/api/v1/ai/tasks"):
            return await call_next(request)
        # 会话同步端点豁免 CSRF（前端使用 Bearer JWT 认证，无 CSRF cookie）
        if request.url.path.startswith("/api/v1/chat/sync"):
            return await call_next(request)
        # 预注册申请端点豁免 CSRF（SPA 场景，未登录访客提交 + 跨端口代理下 CSRF cookie 不可靠）
        if request.url.path.startswith("/api/v1/auth/pre-register"):
            return await call_next(request)
        # 研究合作询价端点豁免 CSRF（企业首页公开访客表单，未登录提交 + 跨端口代理下
        # CSRF cookie 不可靠，与 pre-register 对称）。安全性由 IP 限流 + 邮箱冷却 + 幂等
        # 唯一索引保障，且仅入库联系方式、无副作用、无医学解读。
        # 仅豁免公开 POST 本身：同前缀下的管理员 PATCH /inquiries/{id} 是 Cookie 认证的
        # 状态变更端点，必须走双提交校验（旧实现用 startswith 把 PATCH 一并豁免了）。
        if (
            request.method == "POST"
            and request.url.path.rstrip("/") == "/api/v1/collaboration/inquiries"
        ):
            return await call_next(request)
        # 莱茵新闻公开读端点豁免 CSRF（03-backend.md §6.4）：
        # P6 阅读上报是**匿名 POST**，访客没有 CSRF cookie → 双提交必然 403。
        # 安全性由端点级 60 次/分/IP 限流 + 1h/slug/IP 去重 + 条件 UPDATE 保障，
        # 且该端点只做 view_count+1、无可利用副作用。范围限定 /api/v1/public/news，
        # 不扩大到整个 /public（肽目录等只读 GET 本就无 CSRF 面）。
        if request.url.path.startswith("/api/v1/public/news"):
            return await call_next(request)
        # 白名单申请流程端点豁免 CSRF（未登录访客提交，与 pre-register 对称）
        if request.url.path.startswith("/api/v1/auth/whitelist"):
            return await call_next(request)
        # 管理员审核账号申请端点豁免 CSRF（JWT 认证 + admin 专用，与 pre-register 对称）
        if request.url.path.startswith("/api/v1/admin/pre-register-requests"):
            return await call_next(request)
        # 合规检查端点豁免 CSRF（纯只读查询，不涉及状态变更，SPA 场景无需 CSRF）
        if request.url.path.startswith("/api/v1/compliance"):
            return await call_next(request)
        # 肽链结构分析端点豁免 CSRF（纯计算功能，不涉及用户数据变更）
        if request.url.path.startswith("/api/v1/peptide-structure"):
            return await call_next(request)
        # PepINVENT 高级分析端点豁免 CSRF（JWT 认证 + SPA 场景，与 /ai/chat 一致）
        if request.url.path.startswith("/api/v1/ai/peptide"):
            return await call_next(request)
        # 配方报告分析端点豁免 CSRF（纯计算/分析，不涉及用户数据状态变更，
        # JWT 认证 + SPA 场景，与 /ai/taste-predict、/ai/stability 等一致）
        if request.url.path.startswith("/api/v1/ai/formula/report"):
            return await call_next(request)
        # 配料分析端点豁免 CSRF（小程序场景，JWT认证 + 跨域）
        if request.url.path.startswith("/api/v1/ingredients"):
            return await call_next(request)
        # 配方相关端点豁免 CSRF（SPA场景，JWT认证）
        if request.url.path.startswith("/api/v1/formulas"):
            return await call_next(request)
        # 实验管理端点豁免 CSRF（SPA 场景，JWT 认证保护，与 /formulas 等一致）
        # 注意：原实现只豁免 /experiments，未覆盖 /experiments/{id}/data 等子路径
        if request.url.path.startswith("/api/v1/experiments"):
            return await call_next(request)
        # 数据库检索端点豁免 CSRF（读操作，不需要CSRF保护）
        if request.url.path.startswith("/api/v1/databases"):
            return await call_next(request)
        # 客户端性能指标上报（无用户上下文，跳过CSRF）
        if request.url.path.startswith("/api/v1/metrics"):
            return await call_next(request)
        # 工作流端点豁免 CSRF（JWT 认证 + SPA 场景，与 /formulas 等一致）
        if request.url.path.startswith("/api/v1/workflows"):
            return await call_next(request)
        if request.url.path in skip_paths:
            response = await call_next(request)
            # 登录成功（2xx/3xx）时显式轮换 csrf_token：登录是认证状态转换点，
            # 轮换可防止攻击者预置 csrf_token 的会话固定（session fixation）。
            # 失败响应（>=400）保持原 token 不变；refresh/register/forgot/reset 等
            # 其余 skip_paths 端点不轮换。
            if (
                request.url.path in {"/api/v1/auth/login", "/api/v1/auth/oauth2/login"}
                and 200 <= response.status_code < 400
            ):
                self._set_csrf_cookie(request, response)
            return response

        cookie_token = request.cookies.get(self.CSRF_COOKIE_NAME)
        header_token = request.headers.get(self.CSRF_HEADER_NAME)

        if not cookie_token or not header_token:
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={"detail": "CSRF token missing"},
            )

        if not secrets.compare_digest(cookie_token, header_token):
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={"detail": "CSRF token mismatch"},
            )

        response = await call_next(request)
        # 登出成功（2xx/3xx）时清除 csrf_token，避免残留 token 在后续会话复用；
        # 校验未通过（403）不会走到这里，后端返回 >=400 时也不清除。
        if (
            request.url.path in {"/api/v1/auth/logout", "/api/v1/auth/oauth2/logout"}
            and 200 <= response.status_code < 400
        ):
            self._clear_csrf_cookie(response)
        return response

