"""P0-4 收口：降级辨证 evidence 条目必须带独立的非权威标记。

后端降级路径（规则引擎）产出的 evidence 是自我声明条目，措辞已诚实，
但此前与真实证据（LLM 路径 level 可能是「药典」「临床研究」）在结构上无区分度。
本测试锁定：降级 evidence 每条显式 authoritative=False，供前端进一步视觉降权。
LLM 路径真实证据不设该字段（视为 authoritative），保持区分。
"""
import pytest

from app.services.ai.dialectics_service import (
    _rule_based_analyze,
    _build_rule_result,
)


def _assert_all_evidence_non_authoritative(result):
    evidence = result.get("evidence") or []
    assert evidence, "降级结果应携带自我声明 evidence 条目"
    for e in evidence:
        assert e.get("authoritative") is False, (
            f"降级 evidence 缺少 authoritative=False 标记: {e}"
        )


def test_rule_based_analyze_evidence_marked_non_authoritative():
    """未命中兜底路径：evidence 每条 authoritative=False。"""
    result = _rule_based_analyze("最近睡不太好，想调理一下")
    assert result["engine"] == "rule_engine_fallback"
    _assert_all_evidence_non_authoritative(result)


def test_build_rule_result_evidence_marked_non_authoritative():
    """命中案例组合路径：evidence 每条 authoritative=False。"""
    matched = [
        {
            "constitution": "阴虚质",
            "syndrome": "阴虚火旺",
            "goals": ["滋阴"],
            "cautions": ["忌辛辣"],
            "recommend": ["百合", "麦冬"],
        }
    ]
    result = _build_rule_result(matched)
    assert result["engine"] == "rule_engine_fallback"
    _assert_all_evidence_non_authoritative(result)