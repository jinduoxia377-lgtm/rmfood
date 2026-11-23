# -*- coding: utf-8 -*-
"""EndpointRateLimiter（公开搜索端点限流）中间件的路由匹配与环境感知 rpm 单测。

背景：RULES 的 pattern 曾漏掉 /api/v1 + /databases 前缀，startswith 永远匹配不上，
中间件退化为"全部放行"的死代码。本测试锁定每个端点的**完整真实路径**都能命中对应规则，
并锁定 food-material 端点不命中（避免与端点级 rate_limit_dependency 双重限流）。

不启服务、不连库，纯逻辑断言（match_rule / _effective_rpm 均为静态/纯函数）。
"""
from types import SimpleNamespace

from app.core.config import Environment
from app.core.middleware import rate_limiter as rl
from app.core.middleware.rate_limiter import RateLimitMiddleware

# (真实完整请求路径, 期望 label, 期望生产 rpm)
EXPECTED_MATCHES = [
    ("/api/v1/databases/suggestions", "search_suggestions", 100),
    ("/api/v1/databases/suggest", "suggest", 100),
    ("/api/v1/databases/knowledge-graph/search", "kg_search", 50),
    ("/api/v1/databases/cross-search", "cross_search", 30),
    ("/api/v1/databases/openfoodfacts/search", "off_search", 60),
    ("/api/v1/databases/unified-search", "unified_search", 30),
]


def test_each_real_path_matches_its_rule():
    for path, label, rpm in EXPECTED_MATCHES:
        rule = RateLimitMiddleware.match_rule(path)
        assert rule is not None, f"{path} 应命中限流规则（修前漏前缀导致漏配）"
        assert rule["label"] == label, f"{path} 应命中 {label}"
        assert rule["rpm"] == rpm, f"{path} 生产 rpm 应为 {rpm}"


def test_food_material_endpoints_do_not_match():
    """food-material 端点已有端点级限流，必须不命中本中间件（否则双重限流）。"""
    for path in (
        "/api/v1/databases/food-materials",
        "/api/v1/databases/food-materials/160",
        "/api/v1/databases/food-materials?keyword=x",
    ):
        assert RateLimitMiddleware.match_rule(path) is None, f"{path} 不应命中"


def test_unrelated_paths_do_not_match():
    for path in (
        "/api/v1/databases/herbs",
        "/api/v1/formulas",
        "/health",
    ):
        assert RateLimitMiddleware.match_rule(path) is None, f"{path} 不应命中"


def _with_env(monkeypatch, env: Environment):
    monkeypatch.setattr(rl, "settings", SimpleNamespace(app_env=env))


def test_effective_rpm_raised_in_test_env(monkeypatch):
    _with_env(monkeypatch, Environment.TEST)
    assert RateLimitMiddleware._effective_rpm(30) == 30 * rl._TEST_RPM_MULTIPLIER
    assert RateLimitMiddleware._effective_rpm(100) == 100 * rl._TEST_RPM_MULTIPLIER


def test_effective_rpm_unchanged_in_non_test_env(monkeypatch):
    for env in (Environment.PRODUCTION, Environment.DEVELOPMENT, Environment.STAGING):
        _with_env(monkeypatch, env)
        assert RateLimitMiddleware._effective_rpm(30) == 30
        assert RateLimitMiddleware._effective_rpm(100) == 100
