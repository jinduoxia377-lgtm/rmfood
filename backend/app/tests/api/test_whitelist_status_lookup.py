"""白名单「查询申请进度」接口测试（status 查询：状态 token 优先，纯数字按申请编号回退）

覆盖：
- 缺失 token -> 422（FastAPI 必填查询参数校验）
- 无效 token -> 404 NOT_FOUND
- 纯数字申请号（存在）-> 返回该申请，且响应不含 email 等 PII
- 纯数字申请号（不存在）-> 404 NOT_FOUND
- 纯空白 token -> 404（非 token、非数字，视为无效查询标识）
- allow_status 的 IP 限流（每小时 IP_STATUS_LIMIT 次，超限拒绝）

服务级用例用 mock db（AsyncMock）隔离数据库；
API 级用例用最小 FastAPI app（仅挂 whitelist 路由 + 覆盖 get_db_session 依赖），
不触发 lifespan/DB/Redis，避免依赖真实基础设施。
"""
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.deps import get_db_session
from app.api.whitelist import router as whitelist_router
from app.services.whitelist import (
    IP_STATUS_LIMIT,
    allow_status,
    get_application_status,
    reset_rate_limits,
)

# ── 测试辅助 ──────────────────────────────────────────────────────

def _fake_request(
    id_: int,
    status: str = "pending",
    reject_reason: str | None = None,
    cooldown_until: datetime | None = None,
) -> SimpleNamespace:
    """构造一个伪 PreRegisterRequest（带 email/full_name/department，用于断言响应不含 PII）。"""
    return SimpleNamespace(
        id=id_,
        status=status,
        created_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
        review_deadline=datetime(2026, 1, 8, tzinfo=timezone.utc),
        reviewed_at=datetime(2026, 1, 5, tzinfo=timezone.utc) if status == "approved" else None,
        reject_reason=reject_reason,
        cooldown_until=cooldown_until,
        # 故意设置敏感字段，若响应泄漏 email/full_name/department 测试会失败
        email="pii@example.com",
        full_name="张三",
        department="研发部",
    )


def _exec_result(value):
    """mock db.execute(...) 的返回值，含 .scalar_one_or_none()。"""
    result = MagicMock()
    result.scalar_one_or_none.return_value = value
    return result


def _mock_db(*exec_values):
    """mock 异步会话：execute 依次返回给定值。"""
    db = AsyncMock()
    db.execute.side_effect = list(exec_values)
    return db


@pytest.fixture()
def status_client():
    """最小 FastAPI app：仅挂 whitelist 路由 + 覆盖 get_db_session，不跑 lifespan/DB/Redis。"""
    app = FastAPI()
    app.include_router(whitelist_router)

    stub_db = _mock_db(_exec_result(None))  # 任意查询均返回 None -> 触发 404 路径

    async def _stub_db_dep():
        yield stub_db

    app.dependency_overrides[get_db_session] = _stub_db_dep
    with TestClient(app) as c:
        yield c


# ── get_application_status（服务级，mock db） ─────────────────────

@pytest.mark.asyncio
async def test_status_by_token_found():
    """状态 token 命中 -> 返回该申请状态，且响应不含 email/full_name/department。"""
    req = _fake_request(42, status="pending")
    result = await get_application_status(_mock_db(_exec_result(req)), "deadbeef" * 8)
    assert result["request_id"] == 42
    assert result["status"] == "pending"
    assert "submitted_at" in result
    # 防枚举：响应不得包含 PII
    assert "email" not in result
    assert "full_name" not in result
    assert "department" not in result


@pytest.mark.asyncio
async def test_status_by_numeric_id_found():
    """纯数字申请号（token 未命中）-> 回退按 id 查询并返回该申请。"""
    req = _fake_request(7, status="approved", reject_reason=None)
    # 第 1 次 execute（token 哈希查询）返回 None；第 2 次（id 查询）返回 req
    result = await get_application_status(_mock_db(_exec_result(None), _exec_result(req)), "7")
    assert result["request_id"] == 7
    assert result["status"] == "approved"
    assert "approved_at" in result
    assert "email" not in result


@pytest.mark.asyncio
async def test_status_invalid_token_404():
    """无效 token（非数字、非哈希）-> 404 NOT_FOUND。"""
    result = await get_application_status(_mock_db(_exec_result(None)), "invalidtoken123")
    assert result["error"]["code"] == "NOT_FOUND"
    assert result["error"]["status"] == 404


@pytest.mark.asyncio
async def test_status_numeric_id_not_found_404():
    """纯数字申请号但不存在 -> 404 NOT_FOUND。"""
    result = await get_application_status(_mock_db(_exec_result(None), _exec_result(None)), "999")
    assert result["error"]["code"] == "NOT_FOUND"
    assert result["error"]["status"] == 404


@pytest.mark.asyncio
async def test_status_whitespace_404():
    """纯空白 token -> 非 token、非数字 -> 404。"""
    result = await get_application_status(_mock_db(_exec_result(None)), "   ")
    assert result["error"]["code"] == "NOT_FOUND"
    assert result["error"]["status"] == 404


@pytest.mark.asyncio
async def test_status_digit_length_boundary_404():
    """纯数字但超长（>12 位，如 13 位）-> 不按 id 查询 -> 404（仅一次 execute，证明未二次查询）。"""
    db = _mock_db(_exec_result(None))  # 仅一个返回值：若发生第二次查询会 StopIteration
    result = await get_application_status(db, "1234567890123")
    assert result["error"]["code"] == "NOT_FOUND"
    assert result["error"]["status"] == 404
    assert db.execute.await_count == 1  # 只做了 token 查询，未触发 id 回退


# ── allow_status IP 限流（强制走内存路径） ────────────────────────

@pytest.mark.asyncio
async def test_allow_status_rate_limited():
    """同一 IP 每小时最多 IP_STATUS_LIMIT 次；超限返回 (False, retry_after)。"""
    with patch("app.core.distributed.redis_client.is_redis_enabled", return_value=False):
        reset_rate_limits()
        try:
            results = [await allow_status("203.0.113.9") for _ in range(IP_STATUS_LIMIT)]
            assert all(ok for ok, _ in results), "窗口内前 N 次应全部允许"
            ok, retry_after = await allow_status("203.0.113.9")
            assert ok is False
            assert retry_after >= 1
        finally:
            reset_rate_limits()


@pytest.mark.asyncio
async def test_allow_status_different_ip_not_limited():
    """不同 IP 不受同桶限流影响（各自独立计数）。"""
    with patch("app.core.distributed.redis_client.is_redis_enabled", return_value=False):
        reset_rate_limits()
        try:
            for _ in range(IP_STATUS_LIMIT):
                await allow_status("203.0.113.10")
            ok, _ = await allow_status("198.51.100.20")  # 新 IP，应放行
            assert ok is True
        finally:
            reset_rate_limits()


# ── API 级（最小 app + 覆盖依赖，不跑 lifespan/DB/Redis） ─────────

def test_status_missing_token_422(status_client):
    """缺少必填查询参数 token -> 422。"""
    resp = status_client.get("/auth/whitelist/status")
    assert resp.status_code == 422


def test_status_invalid_token_api_404(status_client):
    """无效 token 经完整 API 链路（含 IP 限流 + 服务查询）-> 404。

    注意：_raise_error 将服务层 error dict 转为 HTTPException.detail，
    FastAPI 默认异常处理器返回 {"detail": {"code": ..., "message": ...}}。
    """
    with patch("app.core.distributed.redis_client.is_redis_enabled", return_value=False):
        resp = status_client.get("/auth/whitelist/status?token=invalidtoken123")
    assert resp.status_code == 404
    assert resp.json()["detail"]["code"] == "NOT_FOUND"
