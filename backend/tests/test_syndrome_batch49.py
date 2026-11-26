"""第49批：血瘀证型 + 桃红四物汤食养加减版骨架 + 结构化舌脉后端地基 + A-0健壮性修复验证。

═══ 中医理法方药依据（真实，非编造）═══
- **血瘀**：瘀血内阻、血脉不通。主症刺痛固定不移（痛如针刺、固定不移为标志性主症），
  佐证面色黧黑/肌肤甲错/痛处拒按/经血紫暗有块。舌紫暗或有瘀斑、脉涩。桃红四物汤主之。
- **桃红四物汤食养加减版**：原方 6 味（桃仁/红花/当归/川芎/熟地/白芍）。白芍无 106 目录
  内佳替 → 去；红花/川芎/熟地以 106 目录近效药替（西红花/姜黄/地黄）。替换 3/6 但君药
  桃仁、臣当归养血保真，确有真实活血化瘀功效。诚实降标写明「食养加减版」。
- **活血化瘀**：真实治法。
- **required 门控**：刺痛固定不移(e_citong_guding)为 required（单主症，与肝郁脾虚
  「胀痛走窜」对立不撞车）。舌脉(e_she_zian_yuban/e_mai_se)只进 supporting，绝不进 required
  ——守住「主症缺失归零」设计红线。

═══ 本测试 codify 的诚实边界 ═══
1) 刺痛固定不移命中血瘀 + 桃红四物汤食养加减版骨架；缺主症则 score=0 不归一。
2) 舌紫暗/脉涩单给（无刺痛主症）→ 血瘀 score=0 不触发（舌脉不进 required）。
3) 舌脉参数默认 None 时行为与改动前完全一致（回归）。
4) 桃红四物骨架药材均在 106 目录（西红花限量 500 全场最低）。
5) _build_constraints 空 role 槽不崩（A-0 修复）。

隔离导入策略同 C2/C3/batch39/40/41/42：优先正常导入；失败（bare venv 缺 numpy/fastapi）
时 stub fastapi + 轻量包边界 + safety.herb_whitelist，加载真实 syndrome 引擎。
"""
import importlib.util
import sys
import types
from pathlib import Path

import pytest

_BACKEND = Path(__file__).resolve().parent.parent
_APP = _BACKEND / "app"


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def _ensure_pkg(name: str, path: Path):
    if name in sys.modules:
        return sys.modules[name]
    pkg = types.ModuleType(name)
    pkg.__path__ = [str(path)]
    pkg.__package__ = name
    sys.modules[name] = pkg
    return pkg


def _isolate_import():
    try:
        import app.services.ai.syndrome.syndrome_induction  # noqa
        return
    except Exception:
        pass

    if "fastapi" not in sys.modules:
        fastapi = types.ModuleType("fastapi")

        class HTTPException(Exception):
            def __init__(self, status_code: int = 500, detail: str = ""):
                self.status_code = status_code
                self.detail = detail

        fastapi.HTTPException = HTTPException
        sys.modules["fastapi"] = fastapi

    _ensure_pkg("app", _APP)
    _ensure_pkg("app.services", _APP / "services")
    _ensure_pkg("app.services.ai", _APP / "services" / "ai")
    _ensure_pkg("app.services.ai.safety", _APP / "services" / "ai" / "safety")
    hw = types.ModuleType("app.services.ai.safety.herb_whitelist")
    hw.L1_FOOD_GRADE = set()
    sys.modules["app.services.ai.safety.herb_whitelist"] = hw

    _load_module("app.services.ai.formula_generation_service",
                 _APP / "services" / "ai" / "formula_generation_service.py")


_isolate_import()

import app.services.ai.syndrome.syndrome_induction as si  # noqa: E402
from app.services.ai.syndrome.syndrome_induction import (  # noqa: E402
    ClassicSkeleton,
    RoleSlot,
    SyndromeInductionEngine,
)

try:  # 106 目录（bare venv 可能缺合规模块，缺失则跳过目录校验）
    from app.services.compliance.formula_compliance import FOOD_HERB_MAX_DOSAGE as _FOOD
    FOOD_HERB_KEYS = frozenset(_FOOD.keys())
except Exception:  # pragma: no cover
    _FOOD = {}
    FOOD_HERB_KEYS = frozenset()


@pytest.fixture()
def engine():
    return SyndromeInductionEngine()


# ═══ 改动1：血瘀证型 required 门控 ═══

def test_xueyu_required_evidence_defined(engine):
    """血瘀 required = 刺痛固定不移，且证据目录含该条（真实中医主症）。"""
    pat = si.SYNDROME_PATTERNS["xueyu"]
    assert pat.name == "血瘀"
    assert "e_citong_guding" in pat.required_evidence
    for rid in pat.required_evidence:
        assert rid in si.EVIDENCE_CATALOG, f"{rid} 应在证据目录"


def test_xueyu_tongue_pulse_in_supporting_not_required():
    """舌脉（舌紫暗或有瘀斑/脉涩）只进 supporting，绝不进 required（守红线）。"""
    pat = si.SYNDROME_PATTERNS["xueyu"]
    assert "e_she_zian_yuban" in pat.supporting_evidence
    assert "e_mai_se" in pat.supporting_evidence
    assert "e_she_zian_yuban" not in pat.required_evidence
    assert "e_mai_se" not in pat.required_evidence


def test_xueyu_symptoms_induce_xueyu_with_taohong_skeleton(engine):
    """刺痛固定不移+痛处拒按（血瘀主症）→ 血瘀证型 + 桃红四物汤食养加减版骨架。"""
    intent = engine.induce(efficacy_labels=["活血"], symptoms=["刺痛固定不移", "痛处拒按"],
                           constitution=None, objective_markers=None)
    assert getattr(intent.primary_syndrome, "name", None) == "血瘀"
    assert getattr(intent.skeleton, "name", None) == "桃红四物汤食养加减版"


def test_xueyu_missing_required_scores_zero(engine):
    """缺刺痛固定不移主症（只给面色黧黑）→ 血瘀 score=0，不参与 softmax 归一。"""
    intent = engine.induce(efficacy_labels=["活血"], symptoms=["面色黧黑", "肌肤甲错"],
                           constitution=None, objective_markers=None)
    # 血瘀过不了 required 门控，不应成为主证型
    assert getattr(intent.primary_syndrome, "id", None) != "xueyu"
    # confidence 中血瘀应为 0（未过门控）
    conf = getattr(intent, "confidence", {})
    assert conf.get("xueyu", 0.0) == 0.0


def test_xueyu_distinguished_from_ganyu_pixu(engine):
    """与肝郁脾虚区分：刺痛固定不移→血瘀非肝郁；胁肋胀痛走窜→肝郁非血瘀（对立不撞车）。"""
    # 血瘀象
    intent_xy = engine.induce(efficacy_labels=["活血"],
                              symptoms=["刺痛固定不移", "经血紫暗有块"],
                              constitution=None, objective_markers=None)
    assert getattr(intent_xy.primary_syndrome, "name", None) == "血瘀"

    # 肝郁象（胀痛走窜，治法理气 vs 活血化瘀）
    intent_gy = engine.induce(efficacy_labels=["疏肝"],
                              symptoms=["情绪抑郁", "胁肋胀痛"],
                              constitution=None, objective_markers=None)
    assert getattr(intent_gy.primary_syndrome, "name", None) == "肝郁脾虚"


def test_xueyu_not_in_any_exclusive_group():
    """勘察判定血瘀暂不加互斥组（靠 required+exclusion 区分），确认未误收。"""
    for group in si.MUTUALLY_EXCLUSIVE_GROUPS:
        assert "xueyu" not in group, f"血瘀不应入互斥组，误收于 {group}"


# ═══ 改动2：舌脉只进 supporting 不进 required ═══

def test_tongue_pulse_alone_does_not_trigger_xueyu(engine):
    """舌紫暗/脉涩单给（无刺痛固定不移主症）→ 血瘀 score=0 不触发（舌脉不进 required）。"""
    intent = engine.induce(efficacy_labels=["活血"],
                           symptoms=["面色黧黑"],
                           constitution=None, objective_markers=None,
                           tongue=["舌紫暗或有瘀斑"], pulse="脉涩")
    # 舌脉归一为 supporting sign 证据，但过不了 required 门控
    assert getattr(intent.primary_syndrome, "id", None) != "xueyu"
    conf = getattr(intent, "confidence", {})
    assert conf.get("xueyu", 0.0) == 0.0


def test_tongue_pulse_structured_enters_supporting_not_required(engine):
    """结构化舌脉归一为 kind=sign 证据，且绝不碰 required_evidence（机制守红线）。"""
    ev_no_tongue, _ = engine._collect_user_evidence([], ["刺痛固定不移"], None, None)
    ev_with_tongue, _ = engine._collect_user_evidence(
        [], ["刺痛固定不移"], None, None, tongue=["舌紫暗或有瘀斑"], pulse="脉涩")
    # 舌脉参数让证据列表增长（归一为 sign 证据）
    assert len(ev_with_tongue) > len(ev_no_tongue)
    # 新增证据都是 sign 类，且没有任何 required_evidence 被修改（机制不变）
    pat = si.SYNDROME_PATTERNS["xueyu"]
    assert "e_citong_guding" in pat.required_evidence  # required 未变
    added_kinds = {e.kind for e in ev_with_tongue} - {e.kind for e in ev_no_tongue}
    assert added_kinds <= {"sign"}


def test_tongue_pulse_default_none_matches_old_behavior(engine):
    """回归：舌脉参数默认 None 时 induce 行为与改动前完全一致（血瘀主症仍正常触发）。"""
    # 不传 tongue/pulse（默认 None）
    intent_old = engine.induce(efficacy_labels=["活血"],
                               symptoms=["刺痛固定不移", "痛处拒按"],
                               constitution=None, objective_markers=None)
    # 显式传 None
    intent_none = engine.induce(efficacy_labels=["活血"],
                                symptoms=["刺痛固定不移", "痛处拒按"],
                                constitution=None, objective_markers=None,
                                tongue=None, pulse=None)
    assert getattr(intent_old.primary_syndrome, "id", None) == "xueyu"
    assert getattr(intent_none.primary_syndrome, "id", None) == "xueyu"
    assert getattr(intent_old, "skeleton", None) is not None
    assert getattr(intent_none, "skeleton", None) is not None


def test_tongue_pulse_enriches_but_requires_main_symptom(engine):
    """舌脉佐证可加权但不能替代主症：有主症时舌脉佐证存在（数量归一分母含它）。"""
    ev, _ = engine._collect_user_evidence(
        ["活血"], ["刺痛固定不移"], None, None,
        tongue=["舌紫暗或有瘀斑"], pulse="脉涩")
    names = {e.name for e in ev}
    assert "舌紫暗或有瘀斑" in names
    assert "脉涩" in names
    # 主症仍在
    assert any(e.name == "刺痛固定不移" for e in ev)


# ═══ 改动1：桃红四物骨架 106 目录约束 ═══

def test_taohong_skeleton_honest_source_label():
    """骨架方名/source 诚实写明「食养加减版」，不冒充原方。"""
    skel = si.CLASSIC_SKELETONS["taohong_siwu_shiyang"]
    assert "食养加减版" in skel.name
    assert "食养加减版" in skel.source
    assert "白芍去" in skel.source or "白芍" in skel.source


def test_taohong_skeleton_herbs_in_catalog():
    """桃红四物骨架药材均在 106 目录（桃仁/当归/姜黄/西红花/地黄/甘草），且西红花限量。"""
    skel = si.CLASSIC_SKELETONS["taohong_siwu_shiyang"]
    all_herbs = {h for slot in skel.roles.values() for h in slot.herbs}
    expected = {"桃仁", "当归", "姜黄", "西红花", "地黄", "甘草"}
    assert all_herbs == expected, f"骨架药材 {all_herbs} 与预期 {expected} 不符"
    if FOOD_HERB_KEYS:  # bare venv 缺合规模块时跳过
        for h in all_herbs:
            assert h in FOOD_HERB_KEYS, f"{h} 应在 106 目录"


@pytest.mark.skipif(not FOOD_HERB_KEYS, reason="bare venv 缺合规模块")
def test_taohong_skeleton_xihonghua_limited():
    """西红花（替红花）真在 106 目录，日限 500mg 全场最低，限量约束生效。"""
    assert _FOOD["西红花"] == 500
    skel = si.CLASSIC_SKELETONS["taohong_siwu_shiyang"]
    # 西红花剂量界（每 100g 配方 mg）应在合理低位（远低于日限 500）
    zuo_bounds = skel.roles["zuo"].dose_range_100g
    assert zuo_bounds[1] <= 8.0  # 上限不超 8g/100g，保守安全


def test_taohong_skeleton_roles_valid():
    """桃红四物骨架四角色齐备，君药含桃仁（活血君药保真），治法接线正确。"""
    skel = si.CLASSIC_SKELETONS["taohong_siwu_shiyang"]
    assert set(skel.roles.keys()) == {"jun", "chen", "zuo", "shi"}
    assert "桃仁" in skel.roles["jun"].herbs
    assert skel.roles["jun"].must_include is True
    assert skel.treatment_method == "huoxue_huayu"


def test_huoxue_huayu_method_wired(engine):
    """活血化瘀治法含血瘀证型，且指向桃红四物食养加减版骨架。"""
    m = si.TREATMENT_METHOD_MAP["huoxue_huayu"]
    assert m.name == "活血化瘀"
    assert "xueyu" in m.target_syndromes
    assert "taohong_siwu_shiyang" in m.skeleton_ids
    # induce 走通治法→骨架链
    intent = engine.induce(efficacy_labels=["活血"], symptoms=["刺痛固定不移"],
                           constitution=None, objective_markers=None)
    method_ids = [m.id for m in intent.treatment_methods]
    assert "huoxue_huayu" in method_ids


def test_new_evidence_ids_not_referenced_by_existing_patterns():
    """新证据 id（血瘀特异）不被任何既有证型引用（对既有 10 证型零影响）。"""
    new_ids = {"e_citong_guding", "e_mian_se_lihei", "e_jifu_jiacuo",
               "e_tongchu_ju_an", "e_jingxue_zian", "e_she_zian_yuban", "e_mai_se"}
    for sid, pat in si.SYNDROME_PATTERNS.items():
        if sid == "xueyu":
            continue
        referenced = set(pat.required_evidence) | set(pat.supporting_evidence) | set(pat.exclusion)
        overlap = new_ids & referenced
        assert not overlap, f"既有证型 {sid} 误引用了血瘀新证据 {overlap}"


# ═══ 改动3：_build_constraints 健壮性修复（A-0）═══

def test_build_constraints_empty_role_no_crash():
    """空 herbs 元组的 role 槽不崩（修 slot.herbs[0] IndexError）。"""
    skel = ClassicSkeleton(
        id="test_empty_role", name="测试空槽", source="测试",
        treatment_method="huoxue_huayu",
        roles={
            "jun": RoleSlot("jun", ("桃仁",), (8.0, 15.0), must_include=True),
            "chen": RoleSlot("chen", (), (0.0, 0.0)),  # 空槽
            "zuo": RoleSlot("zuo", ("西红花",), (3.0, 8.0)),
            "shi": RoleSlot("shi", ("甘草",), (3.0, 8.0)),
        },
    )
    engine = SyndromeInductionEngine()
    # 修复前：slot.herbs[0] 对空元组会 IndexError；修复后跳过不崩
    constraints = engine._build_constraints(skel, [])
    assert constraints is not None
    # 空 role 的剂量界不进 role_dose_bounds
    assert len(constraints.role_dose_bounds) == 3  # jun/zuo/shi 各 1，空槽跳过


def test_build_constraints_normal_path_unchanged():
    """回归：_build_constraints 正常路径输出语义不变（真实桃红四物骨架）。"""
    skel = si.CLASSIC_SKELETONS["taohong_siwu_shiyang"]
    engine = SyndromeInductionEngine()
    constraints = engine._build_constraints(skel, [])
    # 君药桃仁在 mandatory
    assert constraints.mandatory_herbs.get("桃仁") == "jun"
    # 各 role 剂量界 = dose_range_100g × 1000
    for role, slot in skel.roles.items():
        if slot.herbs:
            herb = slot.herbs[0]
            expected = (slot.dose_range_100g[0] * 1000.0, slot.dose_range_100g[1] * 1000.0)
            assert constraints.role_dose_bounds[herb] == expected
