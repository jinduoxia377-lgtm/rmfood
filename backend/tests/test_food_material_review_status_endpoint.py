"""food_materials 行级审校判定端点 PATCH /food-materials/{id}/review-status —— 安全边界回归。

背景：专家审校面板的「通过/需修改/驳回」判定此前仅是前端本地状态（通用 PUT 的字段
白名单 _WRITEABLE_MATERIAL_FIELDS 有意排除 review_status/reviewed_by/reviewed_at 以防
越权）。新增的 PATCH 端点打开一条**独立、显式角色门控**的写路径，仅写这三个审校字段。

本文件**不依赖 db_session**（规避 tests/conftest.py db_session fixture 在共享开发库上
因 organizations→users 外键遗留数据导致的、与本次改动无关的 fixture ERROR）。
下列用例全部在端点进入 DB 查询**之前**即被拒绝（401/403/422）或是纯 schema 校验，
因此无需真实数据库即可证明安全边界：
- 401 未认证
- 403 非 admin/formulator 角色
- 422 受控词表外的 review_status（自由文本 status 绝不接受）
- 422 夹带 reviewed_by / reviewed_at 的越权尝试（schema extra="forbid"）
- 受控词表内四个值均通过 schema 校验
"""

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_current_user
from app.main import create_app
from app.models.user_model import User

_BASE = "/api/v1/databases/food-materials/-999999/review-status"


def _client_with_role(role):
    """构造 mock 指定角色的 TestClient（role=None 表示未认证）。"""
    app = create_app()

    if role is None:
        async def mock_user():
            return None
    else:
        async def mock_user():
            u = MagicMock(spec=User)
            u.id = 999
            u.username = "reviewer"
            u.role = role
            u.is_active = True
            return u

    app.dependency_overrides[get_current_user] = mock_user
    return TestClient(app)


def test_review_status_anonymous_rejected():
    """未认证 PATCH review-status 应回 401（进入 DB 前拒绝）。"""
    resp = _client_with_role(None).patch(_BASE, json={"review_status": "approved"})
    assert resp.status_code == 401, resp.text


def test_review_status_non_privileged_forbidden():
    """非 admin/formulator（researcher）PATCH review-status 应回 403。"""
    resp = _client_with_role("researcher").patch(_BASE, json={"review_status": "approved"})
    assert resp.status_code == 403, resp.text


def test_review_status_reviewer_role_also_forbidden():
    """reviewer 角色可读 provenance 但**不能**改行级判定（仅 admin/formulator 可写）。"""
    resp = _client_with_role("reviewer").patch(_BASE, json={"review_status": "approved"})
    assert resp.status_code == 403, resp.text


def test_review_status_rejects_unknown_status_value():
    """受控词表外的 review_status（自由文本）须 422，绝不做自由文本 status。"""
    resp = _client_with_role("admin").patch(
        _BASE, json={"review_status": "whatever_i_want"}
    )
    assert resp.status_code == 422, resp.text


def test_review_status_rejects_spoofed_audit_fields():
    """夹带 reviewed_by / reviewed_at 的越权尝试须被 extra=forbid 拒绝（422）。"""
    resp = _client_with_role("admin").patch(
        _BASE,
        json={
            "review_status": "approved",
            "reviewed_by": 1,
            "reviewed_at": "2020-01-01T00:00:00Z",
        },
    )
    assert resp.status_code == 422, resp.text


@pytest.mark.parametrize("value", ["pending", "approved", "needs_revision", "rejected"])
def test_review_status_accepts_controlled_vocabulary(value):
    """受控词表内四个值均通过 schema 校验（DB 写由集成测试/联调覆盖）。"""
    from app.schemas.search_new import FoodMaterialReviewStatusUpdate

    parsed = FoodMaterialReviewStatusUpdate(review_status=value)
    assert parsed.review_status == value
