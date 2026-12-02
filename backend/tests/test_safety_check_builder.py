"""
test_safety_check_builder.py — 动态 safety_check 构建服务单元测试

纯单元测试，不依赖网络/真实 DB：用一个 mock 的 asyncpg 风格 conn（具备
``await conn.fetch(sql, *args)``）返回 formula_ingredients JOIN ingredients
与 food_materials 的行，验证 build_safety_check 的溯源结论 / 剂量判定 /
passed 值全部基于真实数据动态计算。

测试数据参照 formula 1746（专利 CN113142574A，23 味）的真实场景构造：
- 干姜 经别名匹配到「姜」（food_homology=true）
- 陈皮 经别名匹配到「橘皮」（food_homology=true）
- 人参 food_homology=false（reg=待审）→ compliance_review
- 陈皮 重量份字面超 safe_dose_max → above_safe_dose_max
"""
from __future__ import annotations

import asyncio
import os
import sys

import pytest

# 复用项目 conftest 的模块路径设置（backend/tests/conftest.py 已把项目根/backend
# 加入 sys.path），此处再兜底一次以便独立运行。
_PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_BACKEND_DIR = os.path.join(_PROJECT_ROOT, "backend")
for _p in (_PROJECT_ROOT, _BACKEND_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app.services.formula.safety_check_builder import (  # noqa: E402
    build_safety_check,
)


# ── mock food_materials（权威正名 + aliases 别名）─────────────────────────
def _fm(id, name_cn, aliases, food_homology, safe_dose_min, safe_dose_max,
        regulatory_status, toxicity_class="无毒", max_daily_intake=None,
        contraindications=None):
    return {
        "id": id,
        "name_cn": name_cn,
        # aliases 用逗号串形态，验证逗号串解析（另有 text[] 形态用例单独覆盖）
        "aliases": aliases,
        "food_homology": food_homology,
        "safe_dose_min": safe_dose_min,
        "safe_dose_max": safe_dose_max,
        "max_daily_intake": max_daily_intake,
        "regulatory_status": regulatory_status,
        "toxicity_class": toxicity_class,
        "contraindications": contraindications or [],
    }


MOCK_FOOD_MATERIALS = [
    _fm(1, "黄精", "黄精", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(2, "薏苡仁", "薏米,薏仁", True, 9, 30, "允许用于普通食品(药食同源)"),
    _fm(3, "决明子", "草决明", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(4, "茯苓", "云苓", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(5, "栀子", "山栀", True, 3, 10, "允许用于普通食品(药食同源)"),
    _fm(6, "麦芽", "大麦芽", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(7, "芡实", "鸡头米", True, 9, 12, "允许用于普通食品(药食同源)"),
    _fm(8, "荷叶", "荷叶片", True, 3, 20, "允许用于普通食品(药食同源)"),
    _fm(9, "山楂", "红果", True, 9, 12, "允许用于普通食品(药食同源)"),
    _fm(10, "槐花", "槐米", True, 5, 13, "允许用于普通食品(药食同源)"),
    _fm(11, "罗汉果", "拉汗果", True, 3, 8, "允许用于普通食品(药食同源)"),
    # 干姜 → 权威正名「姜」，别名含「干姜」（逗号串形态）；safe_dose_max=10 使 5<10
    _fm(69, "姜", "生姜,干姜", True, 2, 10, "允许用于普通食品(药食同源)"),
    _fm(12, "白扁豆", "白豆", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(13, "赤小豆", "红小豆", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(14, "佛手", "佛手柑", True, 3, 5, "允许用于普通食品(药食同源)"),
    _fm(15, "葛根", "粉葛", True, 9, 15, "允许用于普通食品(药食同源)"),
    _fm(16, "覆盆子", "覆盆", True, 6, 12, "允许用于普通食品(药食同源)"),
    _fm(17, "山药", "薯蓣", True, 15, 30, "允许用于普通食品(药食同源)"),
    # 人参 → 非药食同源（food_homology=false，reg=待审）
    _fm(18, "人参", "园参", False, 3, 5, "待审"),
    _fm(19, "菊花", "杭菊", True, 6, 10, "允许用于普通食品(药食同源)"),
    # 陈皮 → 权威正名「橘皮」，别名含「陈皮」（text[] 形态，单列覆盖）
    _fm(76, "橘皮", ["陈皮", "广陈皮"], True, 3, 5, "允许用于普通食品(药食同源)"),
    _fm(20, "甘草", "国老", True, 2, 5, "允许用于普通食品(药食同源)"),
    _fm(21, "桑叶", "霜桑叶", True, 5, 10, "允许用于普通食品(药食同源)"),
]


# ── formula 1746 的 23 味成分（name_cn, amount 重量份, unit）──────────────
FORMULA_1746_ITEMS = [
    ("黄精", 37.5), ("薏苡仁", 30), ("决明子", 15), ("茯苓", 15),
    ("栀子", 10), ("麦芽", 5), ("芡实", 12), ("荷叶", 20),
    ("山楂", 10), ("槐花", 13), ("罗汉果", 8), ("干姜", 5),
    ("白扁豆", 11), ("赤小豆", 15), ("佛手", 3), ("葛根", 3),
    ("覆盆子", 5), ("山药", 14), ("人参", 4), ("菊花", 7),
    ("陈皮", 13), ("甘草", 5), ("桑叶", 3),
]


def _make_mock_conn(ingredients, materials):
    """构造 asyncpg 风格 mock conn：await conn.fetch(sql, *args)。"""

    class _MockConn:
        async def fetch(self, sql, *args):
            if "FROM formula_ingredients" in sql:
                # 返回 formula_ingredients JOIN ingredients 的行
                return [
                    {
                        "ingredient_id": idx + 1,
                        "name": name,
                        "name_cn": name,
                        "amount": amount,
                        "unit": "重量份",
                        "sort_order": idx,
                    }
                    for idx, (name, amount) in enumerate(ingredients)
                ]
            if "FROM food_materials" in sql:
                return list(materials)
            raise AssertionError(f"unexpected sql: {sql[:60]}")

    return _MockConn()


def _run(coro):
    return asyncio.get_event_loop().run_until_complete(coro) if False else asyncio.run(coro)


# ── 测试用例 ───────────────────────────────────────────────────────────────

def test_alias_matching_dry_ginger_and_tangerine_peel():
    """干姜/陈皮 经 alias 正确匹配；溯源结论基于真实 food_materials。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))

    per = {e["name"]: e for e in result["per_ingredient"]}

    # 干姜 经别名匹配到「姜」
    gj = per["干姜"]
    assert gj["matched_via"] == "alias"
    assert gj["matched_name"] == "姜"
    assert gj["food_material_id"] == 69
    assert gj["food_homology"] is True
    assert gj["dose_check"] == "ratio_not_daily_dose"

    # 陈皮 经别名匹配到「橘皮」（aliases 为 text[] 形态）
    cp = per["陈皮"]
    assert cp["matched_via"] == "alias"
    assert cp["matched_name"] == "橘皮"
    assert cp["food_material_id"] == 76
    assert cp["food_homology"] is True


def test_full_match_and_homology_counts():
    """23味全匹配、22味 food_homology=true、仅人参 compliance_review。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))

    per_list = result["per_ingredient"]
    per = {e["name"]: e for e in per_list}
    assert len(per_list) == 23

    # 无未匹配
    unmatched = [e["name"] for e in per_list if e["dose_check"] == "not_in_platform"]
    assert unmatched == []

    # 22 味 food_homology=true
    homology_true = [e["name"] for e in per_list if e["food_homology"] is True]
    assert len(homology_true) == 22

    # 仅人参 food_homology=false → compliance_review
    homology_false = [e["name"] for e in per_list if e["food_homology"] is False]
    assert homology_false == ["人参"]
    assert per["人参"]["dose_check"] == "compliance_review"


def test_tangerine_peel_above_safe_dose_max():
    """陈皮 重量份 13 > safe_dose_max 5 → above_safe_dose_max，措辞带限定语。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))

    per = {e["name"]: e for e in result["per_ingredient"]}
    cp = per["陈皮"]
    assert cp["dose_check"] == "above_safe_dose_max"
    assert cp["amount"] == 13
    assert cp["safe_dose_range"]["max"] == 5

    # 顶层 warnings 含 above_safe_dose_max 条目，且措辞为「重量份…折算」而非「日摄入超上限」
    above_warnings = [w for w in result["warnings"]
                      if w["code"] == "ABOVE_SAFE_DOSE_MAX"]
    assert above_warnings, "应有 above_safe_dose_max 警告"
    msg = above_warnings[0]["message"]
    assert "重量份" in msg
    assert "折算" in msg
    assert "日摄入超上限" not in msg


def test_passed_false_due_to_compliance_review():
    """passed=false（人参 compliance_review）。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))
    assert result["passed"] is False
    assert result["generated_by"] == "safety_check_builder(dynamic)"


def test_data_sufficient_true_when_all_matched_have_reg_status():
    """所有匹配味 regulatory_status 非空 → data_sufficient=true。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))
    assert result["data_sufficient"] is True


def test_summary_has_no_legacy_errors_and_counts_consistent():
    """summary 不含旧错误字样（未溯源/20味等），且计数与 per_ingredient 一致。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))

    summary = result["summary"]
    # 旧错误字样不得出现
    for bad in ("未溯源", "无匹配", "20味", "仅20味", "23味中仅20味"):
        assert bad not in summary, f"summary 不应含旧错误字样: {bad}"

    per = result["per_ingredient"]
    total = len(per)
    m = len([e for e in per if e["food_homology"] is True])
    k = len([e for e in per if e["dose_check"] == "compliance_review"])
    j = len([e for e in per if e["dose_check"] == "not_in_platform"])

    # summary 计数与 per_ingredient 实测一致
    assert f"共 {total} 味" in summary
    assert f"{m} 味在平台 food_materials 可查" in summary
    if k:
        assert f"{k} 味非药食同源或法规状态待审" in summary
        # 合规存疑味应被列出
        review_names = [e["name"] for e in per
                        if e["dose_check"] == "compliance_review"]
        for nm in review_names:
            assert nm in summary
    if j:
        assert f"{j} 味未匹配" in summary


def test_summary_carries_weight_parts_caveat():
    """summary 含「重量份」与「折算」限定语。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))
    summary = result["summary"]
    assert "重量份" in summary
    assert "折算" in summary


def test_unmatched_and_pending_reg_make_data_insufficient():
    """未匹配味 + 待审状态 → data_sufficient=false（覆盖空/待审分支）。"""
    # 保留全部 23 味成分，但从 food_materials 移除「菊花」→ 菊花未匹配；
    # 并把「甘草」regulatory_status 置空 → 匹配到但 reg 为空（data 不充分）。
    materials = [m for m in MOCK_FOOD_MATERIALS if m["name_cn"] != "菊花"]
    materials = [
        dict(m, regulatory_status=None) if m["name_cn"] == "甘草" else m
        for m in materials
    ]

    conn = _make_mock_conn(FORMULA_1746_ITEMS, materials)
    result = _run(build_safety_check(conn, 1746))

    per = {e["name"]: e for e in result["per_ingredient"]}
    # 菊花未匹配
    assert per["菊花"]["dose_check"] == "not_in_platform"
    # 甘草 reg 为空但已匹配 → 合规存疑
    assert per["甘草"]["dose_check"] == "compliance_review"
    # 有未匹配 + 甘草 reg 空（匹配味中存在空 reg）→ data_sufficient=false
    assert result["data_sufficient"] is False
    assert result["passed"] is False


def test_aliases_text_array_parsing():
    """aliases 为 text[] 形态也能正确解析（橘皮用例已覆盖，这里再显式断言）。"""
    conn = _make_mock_conn(FORMULA_1746_ITEMS, MOCK_FOOD_MATERIALS)
    result = _run(build_safety_check(conn, 1746))
    per = {e["name"]: e for e in result["per_ingredient"]}
    # 橘皮的 aliases 是 list(["陈皮","广陈皮"])，陈皮应经别名命中
    assert per["陈皮"]["matched_via"] == "alias"
    assert per["陈皮"]["matched_name"] == "橘皮"


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
