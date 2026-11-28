"""
CSRF token cookie 稳定性验证（P3-5）。

背景：CsrfProtectMiddleware 旧实现对「每个 GET」都用 secrets.token_hex(32)
重新生成 csrf_token 并 set_cookie。前端在并发/连续 GET 之间读取
`document.cookie` 拿到 token A，随后发出的写请求可能已被另一个 GET 轮换成
token B → 双提交校验失败，cookie 认证的写接口间歇性 403。

修复后语义：仅当请求未携带 csrf_token cookie 时才下发；cookie 存在时保持
token 稳定；cookie 过期/被清除后由下一次 GET 重新播种。

本测试刻意使用最小 Starlette/FastAPI app 挂载中间件，不加载 app.main:app，
避免重型 lifespan / AI 初始化，保证单测快速且隔离。

覆盖：
a. 首次 GET 无 cookie → 响应带 Set-Cookie: csrf_token=...；
b. 带已有 csrf_token cookie 的 GET → 不再下发（值不变）；
c. POST 无 X-CSRF-Token → 403；
d. POST 带与 cookie 一致的 X-CSRF-Token → 200；
e. 删除 cookie 后的 GET → 重新下发（缺失可恢复）。
"""
import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from app.core.security.security_middleware import CsrfProtectMiddleware

PROBE_PATH = "/api/v1/csrf-probe"
LOGIN_PATH = "/api/v1/auth/login"
LOGOUT_PATH = "/api/v1/auth/logout"


def _build_app() -> FastAPI:
    """最小 FastAPI app：GET/POST 探针 + 登录/登出端点（认证状态转换）。"""
    app = FastAPI()
    app.add_middleware(CsrfProtectMiddleware)

    @app.get(PROBE_PATH)
    async def _probe_get():
        return {"ok": True}

    @app.post(PROBE_PATH)
    async def _probe_post():
        return {"ok": True}

    @app.post(LOGIN_PATH)
    async def _auth_login(fail: int = 0):
        if fail:
            return JSONResponse(status_code=401, content={"detail": "invalid credentials"})
        return {"ok": True}

    @app.post(LOGOUT_PATH)
    async def _auth_logout():
        return {"ok": True}

    return app


@pytest.fixture()
def client(monkeypatch):
    """每个用例独立的 TestClient。

    固定 COOKIE_SECURE=0，避免环境配置让 csrf_token 带 Secure 属性后
    httpx 在 http://testserver 下拒绝保存/回传 cookie，干扰断言。
    """
    monkeypatch.setenv("COOKIE_SECURE", "0")
    with TestClient(_build_app()) as test_client:
        yield test_client


def _csrf_cookie_values(response) -> list:
    """从响应的全部 Set-Cookie 头中取出 csrf_token 的值列表。"""
    values = []
    for raw in response.headers.get_list("set-cookie"):
        name, sep, rest = raw.partition("=")
        if sep and name.strip() == CsrfProtectMiddleware.CSRF_COOKIE_NAME:
            values.append(rest.split(";", 1)[0].strip())
    return values


def _session_csrf_token(client: TestClient) -> str:
    token = client.cookies.get(CsrfProtectMiddleware.CSRF_COOKIE_NAME)
    assert token, "客户端 cookie jar 中未保存 csrf_token"
    return token


def _csrf_set_cookie_headers(response) -> list:
    """取出响应中所有以 csrf_token= 开头的原始 Set-Cookie 头（含清除用的空值头）。"""
    prefix = CsrfProtectMiddleware.CSRF_COOKIE_NAME + "="
    return [raw for raw in response.headers.get_list("set-cookie") if raw.startswith(prefix)]


# ── a. 首次 GET 无 cookie → 下发 ──────────────────────────────
def test_first_get_without_cookie_seeds_token(client):
    response = client.get(PROBE_PATH)
    assert response.status_code == 200

    values = _csrf_cookie_values(response)
    assert len(values) == 1, f"首次 GET 应下发一次 csrf_token: {values}"
    assert len(values[0]) == 64, "token 应为 token_hex(32) 的 64 位十六进制"
    int(values[0], 16)  # 只接受十六进制字符
    assert _session_csrf_token(client) == values[0]


# ── b. 已有 cookie 的 GET → 不再下发，token 稳定 ─────────────
def test_get_with_existing_cookie_does_not_reseed(client):
    assert client.get(PROBE_PATH).status_code == 200
    first_token = _session_csrf_token(client)

    for _ in range(3):  # 连续 GET 模拟并发/多次导航
        response = client.get(PROBE_PATH)
        assert response.status_code == 200
        assert _csrf_cookie_values(response) == [], "cookie 已存在时不应再下发 csrf_token"
        assert _session_csrf_token(client) == first_token, "已有 cookie 时 token 必须保持不变"


# ── c. POST 无 X-CSRF-Token → 403 ────────────────────────────
def test_post_without_header_is_forbidden(client):
    response = client.post(PROBE_PATH, json={"x": 1})
    assert response.status_code == 403
    assert response.json().get("detail") == "CSRF token missing"


def test_post_with_cookie_but_without_header_is_forbidden(client):
    """只有 cookie、没有 header 也必须 403（双提交缺一不可）。"""
    assert client.get(PROBE_PATH).status_code == 200
    assert _session_csrf_token(client)
    response = client.post(PROBE_PATH, json={"x": 1})
    assert response.status_code == 403
    assert response.json().get("detail") == "CSRF token missing"


# ── d. POST 带一致的 X-CSRF-Token → 200 ──────────────────────
def test_post_with_matching_header_succeeds(client):
    assert client.get(PROBE_PATH).status_code == 200
    token = _session_csrf_token(client)

    response = client.post(
        PROBE_PATH,
        json={"x": 1},
        headers={CsrfProtectMiddleware.CSRF_HEADER_NAME: token},
    )
    assert response.status_code == 200, response.text
    assert response.json() == {"ok": True}


def test_post_with_mismatched_header_is_forbidden(client):
    """header 与 cookie 不一致 → 403（回归：校验逻辑未被改动）。"""
    assert client.get(PROBE_PATH).status_code == 200
    token = _session_csrf_token(client)
    response = client.post(
        PROBE_PATH,
        json={"x": 1},
        headers={CsrfProtectMiddleware.CSRF_HEADER_NAME: token[::-1]},
    )
    assert response.status_code == 403
    assert response.json().get("detail") == "CSRF token mismatch"


# ── e. cookie 丢失后的 GET → 重新播种 ────────────────────────
def test_get_after_cookie_removed_reseeds(client):
    assert client.get(PROBE_PATH).status_code == 200
    first_token = _session_csrf_token(client)

    client.cookies.delete(CsrfProtectMiddleware.CSRF_COOKIE_NAME)
    assert client.cookies.get(CsrfProtectMiddleware.CSRF_COOKIE_NAME) is None

    response = client.get(PROBE_PATH)
    assert response.status_code == 200
    values = _csrf_cookie_values(response)
    assert len(values) == 1, "cookie 缺失时应由本次 GET 重新播种"
    assert values[0] != first_token, "重新播种应生成新 token"
    assert _session_csrf_token(client) == values[0]

    # 重新播种后再次稳定
    again = client.get(PROBE_PATH)
    assert _csrf_cookie_values(again) == []
    assert _session_csrf_token(client) == values[0]


# ── 回归：/api/v1/agent/csrf-token 仍由端点自行管理，中间件不覆盖 ──
def test_agent_csrf_token_path_still_exempt_from_seeding(client):
    app = _build_app()

    @app.get("/api/v1/agent/csrf-token")
    async def _agent_token():
        return {"token": "endpoint-managed"}

    with TestClient(app) as test_client:
        response = test_client.get("/api/v1/agent/csrf-token")
        assert response.status_code == 200
        assert _csrf_cookie_values(response) == [], "中间件不应覆盖该端点的 csrf_token"


# ── f. 登录成功 → 显式轮换 csrf_token（防会话固定） ──────────
def test_login_success_rotates_csrf_token(client):
    assert client.get(PROBE_PATH).status_code == 200
    token_a = _session_csrf_token(client)

    response = client.post(LOGIN_PATH, json={"username": "u", "password": "p"})
    assert response.status_code == 200, response.text
    values = _csrf_cookie_values(response)
    assert len(values) == 1, f"登录成功应轮换一次 csrf_token: {values}"
    token_b = values[0]
    assert token_b != token_a, "登录成功后必须轮换 csrf_token"
    assert _session_csrf_token(client) == token_b

    # 轮换后回到稳定语义：GET 不再下发，token 固定为 B
    again = client.get(PROBE_PATH)
    assert _csrf_cookie_values(again) == []
    assert _session_csrf_token(client) == token_b


# ── g. 登录失败（401）→ 不轮换 ───────────────────────────────
def test_login_failure_does_not_rotate(client):
    assert client.get(PROBE_PATH).status_code == 200
    token_a = _session_csrf_token(client)

    response = client.post(LOGIN_PATH + "?fail=1", json={"username": "u", "password": "bad"})
    assert response.status_code == 401
    assert _csrf_cookie_values(response) == [], "登录失败不应下发/轮换 csrf_token"
    assert _session_csrf_token(client) == token_a


# ── h. 登出成功 → 清除 csrf_token，后续 GET 重新播种 ─────────
def test_logout_success_clears_csrf_token(client):
    assert client.get(PROBE_PATH).status_code == 200
    token = _session_csrf_token(client)

    response = client.post(
        LOGOUT_PATH,
        json={},
        headers={CsrfProtectMiddleware.CSRF_HEADER_NAME: token},
    )
    assert response.status_code == 200, response.text
    raw_headers = _csrf_set_cookie_headers(response)
    assert len(raw_headers) == 1, f"登出成功应清除 csrf_token: {raw_headers}"
    lowered = raw_headers[0].lower()
    assert "max-age=0" in lowered or "expires=thu, 01 jan 1970" in lowered, (
        f"清除 cookie 应带 Max-Age=0 或过去时间: {raw_headers[0]}"
    )
    assert client.cookies.get(CsrfProtectMiddleware.CSRF_COOKIE_NAME) is None, (
        "客户端 jar 中的 csrf_token 应被删除"
    )

    # 清除后由下一次 GET 重新播种新 token
    response = client.get(PROBE_PATH)
    values = _csrf_cookie_values(response)
    assert len(values) == 1, "登出清除后应由 GET 重新播种"
    assert values[0] != token
    assert _session_csrf_token(client) == values[0]


# ── i. 登出无 X-CSRF-Token → 403 且保留 cookie ──────────────
def test_logout_without_csrf_header_is_forbidden_and_keeps_cookie(client):
    assert client.get(PROBE_PATH).status_code == 200
    token = _session_csrf_token(client)

    response = client.post(LOGOUT_PATH, json={})
    assert response.status_code == 403
    assert response.json().get("detail") == "CSRF token missing"
    assert _csrf_set_cookie_headers(response) == [], "403 响应不应清除 csrf_token"
    assert _session_csrf_token(client) == token
