"""
OAuth2 认证端点 CSRF skip_paths 行为验证。

背景：security_middleware.py 的 skip_paths 只含主登录 `/api/v1/auth/login` 等，
OAuth2 令牌签发端点（`/api/v1/auth/oauth2/{login,refresh,token}`）不在其中，
外部 OAuth2 客户端 / 跨端口场景下无会话 cookie，双提交 CSRF 不可用 → 403。

本测试验证：
- OAuth2 login/refresh/token（令牌签发）不再被 CSRF 拦截（≠403）；
- OAuth2 register（与主 register 一致）不再被 CSRF 拦截（≠403）；
- OAuth2 logout（CSRF 目标）仍受 CSRF 保护（==403）；
- 主登录仍被 skip（回归，≠403）。
"""
import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    from app.main import create_app
    return TestClient(create_app())


def test_oauth2_login_not_csrf_blocked(client):
    """OAuth2 登录端点不应因缺少 CSRF token 而 403（应到达端点 → 401/422）。"""
    r = client.post("/api/v1/auth/oauth2/login",
                    json={"username": "no_such_oauth2_user", "password": "x"})
    assert r.status_code != 403, f"OAuth2 login 被 CSRF 拦截: {r.status_code} {r.text[:120]}"


def test_oauth2_token_not_csrf_blocked(client):
    """OAuth2 /token（密码流令牌交换）不应因缺少 CSRF token 而 403。"""
    r = client.post("/api/v1/auth/oauth2/token",
                    data={"grant_type": "password", "username": "no_such_oauth2_user", "password": "x"})
    assert r.status_code != 403, f"OAuth2 token 被 CSRF 拦截: {r.status_code} {r.text[:120]}"


def test_oauth2_refresh_not_csrf_blocked(client):
    """OAuth2 刷新端点不应因缺少 CSRF token 而 403（应到达端点 → 401/422）。"""
    r = client.post("/api/v1/auth/oauth2/refresh", json={"refresh_token": "invalid-token"})
    assert r.status_code != 403, f"OAuth2 refresh 被 CSRF 拦截: {r.status_code} {r.text[:120]}"


def test_oauth2_logout_still_csrf_protected(client):
    """OAuth2 logout 属 CSRF 目标，未加入 skip_paths → 仍应 403（无 CSRF 时）。"""
    r = client.post("/api/v1/auth/oauth2/logout", json={})
    assert r.status_code == 403, f"OAuth2 logout 未被 CSRF 保护: {r.status_code} {r.text[:120]}"


def test_oauth2_register_not_csrf_blocked(client):
    """OAuth2 register（与主 register 一致）不应因缺少 CSRF token 而 403（应到达端点 → 400/422）。"""
    r = client.post("/api/v1/auth/oauth2/register", json={})
    assert r.status_code != 403, f"OAuth2 register 被 CSRF 拦截: {r.status_code} {r.text[:120]}"


def test_main_login_still_skipped(client):
    """回归：主登录 /api/v1/auth/login 仍应被 skip（不因本次改动回归）。"""
    r = client.post("/api/v1/auth/login", json={"username": "no_such_user", "password": "x"})
    assert r.status_code != 403, f"主登录被 CSRF 拦截: {r.status_code} {r.text[:120]}"
