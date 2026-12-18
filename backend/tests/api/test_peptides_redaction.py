"""P0 紧急收口回归：活性肽公开面泄漏（酶种/内部字段）

对应方案 docs/plans/peptide-catalog-v2-redaction-and-expansion.md §五 P0 行：
1. GET /api/v1/databases/peptides/export 必须登录（匿名 401/403），且响应中不出现任何酶名值；
2. GET /api/v1/databases/peptides（列表）匿名响应不含 hydrolysis_enzyme / food_material_id；
3. GET /api/v1/databases/peptides/{id}（详情）匿名响应同样；
4. deps.require_user 匿名 → 401 + WWW-Authenticate: Bearer。

关键坑（勿踩）：
- get_current_user 是 auto_error=False 的可选认证，匿名只返回 None 不抛错；
  本文件用「无 override 的新 app」验证真 401，用「override get_current_user」验证登录路径。
- 导出 CSV 表头是中文「水解酶」，故酶种验收按**值**判定（词表见 ENZYME_TOKENS），
  不用 grep hydrolysis_enzyme（修前该字符串在 CSV 中本就 0 命中）。

不启动 uvicorn，全部走 TestClient。
"""
import re

import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_current_user, require_user
from app.models import User

# 方案 S1/S3 要求隐藏的酶种词表（商品酶 + 通用蛋白酶，含中文）
ENZYME_TOKENS = [
    "Alcalase", "Flavourzyme", "Protamex", "Papain", "Bromelain",
    "Thermolysin", "Trypsin", "Pepsin", "Neutrase", "Corolase", "Collagenase",
    "胰蛋白酶", "风味酶", "碱性蛋白酶",
]

# 列表/详情匿名响应必须不出现的内部字段名（P0 收口口径）
INTERNAL_FIELDS = ("hydrolysis_enzyme", "food_material_id")


def _assert_no_enzyme_values(body: str, *, ignore_fields: tuple[str, ...] = ()) -> None:
    """按值判定：响应文本中不得出现任何酶名（大小写不敏感）。

    ignore_fields：先把这些字段的值从文本里剔除再扫描。目前仅用于 evidence_note ——
    它是**公开 PubMed 文献原文片段**（如“…papain/ficin 酶解…”），属文献引用而非本司
    工艺机密；是否也脱敏需 lead 拍板（实测全库仅 16 行命中：3 lit + 13 pubmed_audited）。
    """
    text = body
    for field in ignore_fields:
        text = re.sub(rf'"{field}"\s*:\s*"(?:[^"\\]|\\.)*"', f'"{field}":"<ignored>"', text)
    lowered = text.lower()
    hits = [t for t in ENZYME_TOKENS if t.lower() in lowered]
    assert not hits, f"响应中出现酶名值（企业机密泄漏）: {hits}"


@pytest.fixture(scope="module")
def anon_client():
    """匿名客户端：独立 create_app，不覆盖任何认证依赖（真 401 路径）。

    不用 `with TestClient(...)`：避免触发 lifespan（沙箱下调度器启动慢），
    本文件只测路由行为，不需要应用启动钩子。
    """
    from app.main import create_app

    app = create_app()
    yield TestClient(app)


@pytest.fixture(scope="module")
def authed_client():
    """登录客户端：覆盖 get_current_user（require_user 依赖它）为活跃用户。"""
    from unittest.mock import MagicMock

    from app.main import create_app

    app = create_app()

    async def _mock_user():
        user = MagicMock(spec=User)
        user.id = 1
        user.username = "test_peptides_redaction"
        user.email = "test@example.com"
        user.role = "researcher"
        user.is_active = True
        return user

    app.dependency_overrides[get_current_user] = _mock_user
    yield TestClient(app)


# ── ① export 匿名 → 401/403 ────────────────────────────────────────────
def test_export_anonymous_forbidden(anon_client):
    r = anon_client.get("/api/v1/databases/peptides/export")
    assert r.status_code in (401, 403), (
        f"匿名导出应为 401/403（必须登录），实际 {r.status_code}: {r.text[:200]}"
    )
    # 401 必须带标准 Bearer 挑战头（客户端据此跳登录而非静默重试）
    assert r.headers.get("www-authenticate", "").lower().startswith("bearer")


# ── ② export 登录 → 200 且不含任何酶名值 ───────────────────────────────
def test_export_authenticated_no_enzyme_values(authed_client):
    r = authed_client.get(
        "/api/v1/databases/peptides/export",
        params={"provenance": "literature_confirmed"},
    )
    assert r.status_code == 200, r.text[:300]
    assert "text/csv" in r.headers.get("content-type", "")
    body = r.content.decode("utf-8-sig")
    # 表头不含「水解酶」列；列数 22 → 21
    header = body.split("\n", 1)[0]
    assert "水解酶" not in header, f"导出表头仍含「水解酶」列: {header}"
    assert header.count(",") + 1 == 21, f"导出列数应为 21，实际: {header}"
    _assert_no_enzyme_values(body)


# ── ③ 列表匿名 → 不含 hydrolysis_enzyme / food_material_id ─────────────
def test_list_anonymous_hides_internal_fields(anon_client):
    r = anon_client.get(
        "/api/v1/databases/peptides",
        params={"provenance": "literature_confirmed", "page_size": 5},
    )
    assert r.status_code == 200, r.text[:300]
    data = r.json()
    assert data["items"], "测试前提失败：literature_confirmed 应有数据"
    for item in data["items"]:
        for field in INTERNAL_FIELDS:
            assert field not in item, (
                f"列表匿名响应仍下发内部字段 {field}: keys={sorted(item)}"
            )
    # 按值兜底：匿名整页响应文本不得出现任何酶名（含 evidence_note 打码后）
    _assert_no_enzyme_values(r.text)


# ── ④ 详情匿名 → 同样剥离 ─────────────────────────────────────────────
def test_detail_anonymous_hides_internal_fields(anon_client):
    lst = anon_client.get(
        "/api/v1/databases/peptides",
        params={"provenance": "literature_confirmed", "page_size": 1},
    )
    assert lst.status_code == 200, lst.text[:300]
    items = lst.json()["items"]
    assert items, "测试前提失败：列表为空，无法取 id 验证详情"
    peptide_id = items[0]["id"]

    r = anon_client.get(f"/api/v1/databases/peptides/{peptide_id}")
    assert r.status_code == 200, r.text[:300]
    body = r.json()
    for field in INTERNAL_FIELDS:
        assert field not in body, (
            f"详情匿名响应仍下发内部字段 {field}: keys={sorted(body)}"
        )
    _assert_no_enzyme_values(r.text)  # evidence_note 已按值打码，故不再豁免


# ── ⑤ require_user 匿名 → 401（直接调用依赖函数）─────────────────────
async def test_require_user_raises_401_for_anonymous():
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        await require_user(None)
    exc = exc_info.value
    assert exc.status_code == 401
    assert (exc.headers or {}).get("WWW-Authenticate") == "Bearer"


# ── 补充：登录用户仍可见 needs_review（内部审核态），但永不见酶种 ────────
def test_list_authenticated_keeps_needs_review_but_no_enzyme(authed_client):
    r = authed_client.get(
        "/api/v1/databases/peptides",
        params={"provenance": "literature_confirmed", "page_size": 5},
    )
    assert r.status_code == 200, r.text[:300]
    items = r.json()["items"]
    assert items, "测试前提失败：literature_confirmed 应有数据"
    for item in items:
        assert "hydrolysis_enzyme" not in item
        assert "needs_review" in item  # 登录用户保留内部审核态
    _assert_no_enzyme_values(r.text, ignore_fields=("evidence_note",))


# ══════════════════════════════════════════════════════════════════════
# ⑥–⑨ 同一根因的其余匿名端点：排行 / 仪表盘概览 / 交叉检索
#
# 这三个端点同样是匿名 200，且把 hydrolysis_enzyme 直接放进响应（实测：
# ranking 20 处、overview 20 处、cross-search 2 处）。收口口径与列表/详情一致：
# 匿名 → 删键 + 值内酶种打码；登录 → 原样内部视图。
# 投影发生在**响应组装层**（project_for_viewer），聚合 SQL 未改动。
# ══════════════════════════════════════════════════════════════════════

# 交叉检索的检索词：取一个确有 related_peptides 的常见药材
CROSS_SEARCH_HERB = "姜"


def _walk_strings(obj):
    """递归取出 payload 里所有字符串（含 dict 的键），供按值判定。"""
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield str(k)
            yield from _walk_strings(v)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            yield from _walk_strings(v)
    elif isinstance(obj, str):
        yield obj


def _assert_no_enzyme_values_deep(payload, label: str) -> None:
    """按值判定（遍历 JSON 结构，不依赖序列化后的转义形态）。"""
    hits = sorted({
        t for t in ENZYME_TOKENS
        for s in _walk_strings(payload)
        if t.lower() in s.lower()
    })
    assert not hits, f"{label} 响应中出现酶名值（企业机密泄漏）: {hits}"


def _has_secret_key(obj) -> bool:
    """递归检查响应里是否还有 hydrolysis_enzyme 键。"""
    if isinstance(obj, dict):
        if "hydrolysis_enzyme" in obj:
            return True
        return any(_has_secret_key(v) for v in obj.values())
    if isinstance(obj, (list, tuple)):
        return any(_has_secret_key(v) for v in obj)
    return False


def test_ranking_anonymous_no_enzyme(anon_client):
    """⑥ 高活性肽排行：匿名删键 + 打码，登录保留。"""
    r = anon_client.get("/api/v1/databases/ranking/active-peptides")
    assert r.status_code == 200, r.text[:300]
    payload = r.json()
    assert payload.get("items"), "测试前提失败：排行应有数据"
    assert not _has_secret_key(payload), "匿名排行仍含 hydrolysis_enzyme 键"
    _assert_no_enzyme_values_deep(payload, "排行")
    _assert_no_enzyme_values(r.text)


def test_ranking_authenticated_keeps_enzyme(authed_client):
    """⑥b 登录排行：内部视图原样（含 hydrolysis_enzyme）。"""
    r = authed_client.get("/api/v1/databases/ranking/active-peptides")
    assert r.status_code == 200, r.text[:300]
    payload = r.json()
    assert payload.get("items"), "测试前提失败：排行应有数据"
    assert any("hydrolysis_enzyme" in i for i in payload["items"]), (
        "登录排行应保留内部酶种字段（内部视图口径）"
    )


def test_dashboard_overview_anonymous_no_enzyme(anon_client):
    """⑦ 仪表盘概览：匿名删键 + 打码 + 酶种分布上卷为单桶。"""
    r = anon_client.get("/api/v1/databases/dashboard/overview")
    assert r.status_code == 200, r.text[:300]
    payload = r.json()
    assert not _has_secret_key(payload), "匿名概览仍含 hydrolysis_enzyme 键"
    _assert_no_enzyme_values_deep(payload, "概览")
    _assert_no_enzyme_values(r.text)
    # 酶种分布上卷：匿名不得暴露「共几种酶」，只能有一个「已隐去」桶
    enzymes = payload.get("enzymes")
    assert isinstance(enzymes, list), "概览缺少 enzymes 字段"
    assert len(enzymes) <= 1, f"匿名概览酶种分布未上卷（暴露酶种个数）: {enzymes}"


def test_dashboard_overview_authenticated_keeps_enzyme(authed_client):
    """⑦b 登录概览：内部视图保留酶种分布明细。"""
    r = authed_client.get("/api/v1/databases/dashboard/overview")
    assert r.status_code == 200, r.text[:300]
    payload = r.json()
    assert _has_secret_key(payload) or any(
        "hydrolysis_enzyme" in i for i in payload.get("top_active_peptides", [])
    ), "登录概览应保留内部酶种字段（内部看板口径）"


def test_cross_search_anonymous_no_enzyme(anon_client):
    """⑧ 交叉检索：匿名删键 + 打码，登录保留。"""
    r = anon_client.get(
        "/api/v1/databases/cross-search",
        params={"herb_name": CROSS_SEARCH_HERB, "limit": 5},
    )
    assert r.status_code == 200, r.text[:300]
    payload = r.json()
    assert not _has_secret_key(payload), "匿名交叉检索仍含 hydrolysis_enzyme 键"
    _assert_no_enzyme_values_deep(payload, "交叉检索")
    _assert_no_enzyme_values(r.text)


def test_cross_search_authenticated_keeps_enzyme(authed_client):
    """⑧b 登录交叉检索：内部视图保留酶种字段。"""
    r = authed_client.get(
        "/api/v1/databases/cross-search",
        params={"herb_name": CROSS_SEARCH_HERB, "limit": 5},
    )
    assert r.status_code == 200, r.text[:300]
    payload = r.json()
    related = payload.get("related_peptides") or []
    assert related, f"测试前提失败：药材 {CROSS_SEARCH_HERB} 应有关联肽"
    assert any("hydrolysis_enzyme" in i for i in related), (
        "登录交叉检索应保留内部酶种字段（内部视图口径）"
    )
