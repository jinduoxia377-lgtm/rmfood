"""
公开搜索端点的 Rate Limiting 中间件

使用 app.core.security.security_middleware.SlidingWindowRateLimiter
为公共搜索接口添加请求频率限制，防止滥用。
"""
import time

from fastapi import Request, Response, status
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import Environment, settings
from app.utils.client_ip import get_client_ip

# 测试环境下把每个端点的 rpm 放大该倍数，避免集成测试因密集请求误触 429。
# 生产/开发保持原有限流语义（免费信息站阈值宽松，仅脚本轰炸才会 429）。
# 与 main.py 全局 RateLimitMiddleware 的 `requests_per_minute=3000 if TEST else ...`
# 采用同一套环境判断（settings.app_env == Environment.TEST）。
_TEST_RPM_MULTIPLIER = 50


class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    轻量级限流中间件。

    仅对匹配的端点生效，未匹配的端点直接放行。
    所有限流信息通过 X-RateLimit-* 响应头返回。
    """

    # 端点 -> 限流规则 (requests_per_minute)
    #
    # ⚠️ pattern 必须是**完整请求路径前缀**。这些端点都挂在
    # 全局 api_prefix="/api/v1" + db_modules 共享路由器 prefix="/databases" 下，
    # 实际请求路径形如 /api/v1/databases/unified-search。
    # 历史坑：此处曾只写 /unified-search、/knowledge-graph/search 等无前缀路径，
    # dispatch() 用 startswith 永远匹配不上，中间件退化成"全部放行"的死代码。
    # 不要把 food-material 端点加进来——它们已由端点级
    # rate_limit_dependency("food_material_public", ...) 单独限流，加了会双重限流。
    RULES = {
        "/api/v1/databases/suggestions": {"rpm": 100, "label": "search_suggestions"},
        "/api/v1/databases/suggest": {"rpm": 100, "label": "suggest"},
        "/api/v1/databases/knowledge-graph/search": {"rpm": 50, "label": "kg_search"},
        "/api/v1/databases/cross-search": {"rpm": 30, "label": "cross_search"},
        "/api/v1/databases/openfoodfacts/search": {"rpm": 60, "label": "off_search"},
        "/api/v1/databases/unified-search": {"rpm": 30, "label": "unified_search"},
    }

    @staticmethod
    def match_rule(path: str) -> dict | None:
        """返回匹配 path 的限流规则；无匹配返回 None。

        抽成静态方法以便单测：可直接断言每个真实路径命中对应规则，
        且 /api/v1/databases/food-materials 不命中（保持不双重限流）。
        保留 startswith 前缀匹配语义（不变），但按 pattern 长度降序迭代，
        使最长/最具体的前缀优先命中——消除对 RULES 字典插入顺序的隐式依赖。
        """
        # 按模式长度降序迭代，最具体（最长）的 pattern 优先命中。
        # 修复前缀碰撞：/suggest 同时 startswith 匹配 /suggestions，反之亦然。
        # 若按 RULES 字典插入顺序遍历，较短者可能先命中并返回错误规则。
        # 降序后 /suggestions 先于 /suggest 被检查，命中与字典顺序解耦。
        # startswith 语义不变；/api/v1/databases/food-materials 仍不命中任何规则。
        for pattern, limits in sorted(
            RateLimitMiddleware.RULES.items(),
            key=lambda kv: len(kv[0]),
            reverse=True,
        ):
            if path.startswith(pattern):
                return limits
        return None

    @staticmethod
    def _effective_rpm(base_rpm: int) -> int:
        """按运行环境返回实际生效的 rpm。

        测试环境（settings.app_env == Environment.TEST）放大 rpm，
        防止集成测试密集请求误触 429；生产/开发返回原值。
        """
        if settings.app_env == Environment.TEST:
            return base_rpm * _TEST_RPM_MULTIPLIER
        return base_rpm

    def __init__(self, app, *args, **kwargs):
        super().__init__(app, *args, **kwargs)
        # Simple in-memory sliding window per endpoint+IP
        self._windows: dict = {}  # key="endpoint:ip" -> list[float]
        self._cleanup_age = 60  # seconds before cleanup
        self._last_cleanup: float = 0.0  # 上次清理时间，用于确定性节流（L-B1）

    def _get_key(self, path: str, client_ip: str) -> str:
        return f"{path}:{client_ip}"

    def _check(self, key: str, rpm: int) -> tuple[bool, int, int]:
        """Returns (allowed, remaining, reset_seconds)"""
        now = time.time()
        window_start = now - 60

        if key not in self._windows:
            self._windows[key] = []

        timestamps = [t for t in self._windows[key] if t > window_start]
        current_count = len(timestamps)

        if current_count >= rpm:
            return False, 0, int(60 - (now - timestamps[0]))

        timestamps.append(now)
        self._windows[key] = timestamps
        remaining = rpm - current_count - 1

        # Cleanup old entries periodically (deterministic time-based throttle).
        # 旧写法 `now % self._cleanup_age < 1` 基于浮点秒取模，只在 ~1/60 的请求上
        # 恰好成立，并非"每分钟一次"。改为确定性节流：距上次清理满 _cleanup_age
        # 秒才执行，并记录本次时间。单事件循环下足够安全；极端并发最多多清一次，无害。
        if now - self._last_cleanup >= self._cleanup_age:
            self._last_cleanup = now
            for k in list(self._windows.keys()):
                ts_list = [t for t in self._windows[k] if t > window_start]
                if ts_list:
                    self._windows[k] = ts_list
                else:
                    del self._windows[k]

        return True, remaining, 60

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        rule = self.match_rule(path)

        if not rule:
            return await call_next(request)

        client_ip = get_client_ip(request)
        key = self._get_key(path, client_ip)

        rpm = self._effective_rpm(rule["rpm"])
        allowed, remaining, reset_sec = self._check(key, rpm)

        if not allowed:
            response = Response(
                content='{"detail":"请求过于频繁，请稍后重试"}',
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                media_type="application/json",
            )
            response.headers["X-RateLimit-Limit"] = str(rpm)
            response.headers["X-RateLimit-Remaining"] = "0"
            response.headers["X-RateLimit-Reset"] = str(reset_sec)
            response.headers["Retry-After"] = str(reset_sec)
            return response

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(rpm)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        response.headers["X-RateLimit-Reset"] = str(reset_sec)
        return response
