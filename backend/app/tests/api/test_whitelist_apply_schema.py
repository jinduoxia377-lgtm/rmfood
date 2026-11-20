"""白名单申请接口（WhitelistApplyRequest）必填字段校验测试

验证 2026-10-31 的契约收紧：full_name / organization 由选填改为必填，
且纯空白（如 "   "）应被拒绝，正常值在 strip 后通过。

采用 Pydantic 模型级单测（不依赖 ASGI/DB），因为 422 语义在 schema 校验层即可确定：
- 缺失字段 -> ValidationError（FastAPI 映射为 422）
- 纯空白   -> ValidationError（str_strip_whitespace + min_length=1）
- 正常值   -> 通过，且 full_name / organization 被 strip
"""
import pytest
from pydantic import ValidationError

from app.api.whitelist import WhitelistApplyRequest


def _base_payload() -> dict:
    """构造一个合法的完整申请载荷。"""
    return {
        "email": "user@example.com",
        "full_name": "张三",
        "organization": "研发部",
        "reason": "希望使用配方设计功能",
        "source": "whitelist_page",
        "lang": "zh-CN",
        "captcha_id": "a" * 16,
        "captcha_answer": "ABCD",
    }


# ── 缺失字段 -> 422 ──────────────────────────────────────────────

def test_missing_full_name_rejected():
    """缺失 full_name 应触发 ValidationError（FastAPI 422 语义）。"""
    payload = {k: v for k, v in _base_payload().items() if k != "full_name"}
    with pytest.raises(ValidationError) as exc_info:
        WhitelistApplyRequest(**payload)
    errors = exc_info.value.errors()
    assert any(e["loc"] == ("full_name",) and e["type"] == "missing" for e in errors)


def test_missing_organization_rejected():
    """缺失 organization 应触发 ValidationError（FastAPI 422 语义）。"""
    payload = {k: v for k, v in _base_payload().items() if k != "organization"}
    with pytest.raises(ValidationError) as exc_info:
        WhitelistApplyRequest(**payload)
    errors = exc_info.value.errors()
    assert any(e["loc"] == ("organization",) and e["type"] == "missing" for e in errors)


# ── 纯空白 -> 422 ────────────────────────────────────────────────

def test_whitespace_full_name_rejected():
    """full_name 为纯空白应被拒绝。"""
    with pytest.raises(ValidationError):
        WhitelistApplyRequest(**{**_base_payload(), "full_name": "   "})


def test_whitespace_organization_rejected():
    """organization 为纯空白应被拒绝。"""
    with pytest.raises(ValidationError):
        WhitelistApplyRequest(**{**_base_payload(), "organization": "   "})


# ── 正常必填 -> 通过并 strip ──────────────────────────────────────

def test_complete_payload_accepted_and_stripped():
    """完整必填载荷应通过，且 full_name / organization 被 strip。"""
    req = WhitelistApplyRequest(
        **{
            **_base_payload(),
            "full_name": "  张三  ",
            "organization": "  研发部  ",
        }
    )
    assert req.full_name == "张三"
    assert req.organization == "研发部"


def test_reason_still_optional():
    """reason 仍为选填：缺省为 None，提供时被保留。"""
    req = WhitelistApplyRequest(**{k: v for k, v in _base_payload().items() if k != "reason"})
    assert req.reason is None
    req2 = WhitelistApplyRequest(**{**_base_payload(), "reason": "补充说明"})
    assert req2.reason == "补充说明"
