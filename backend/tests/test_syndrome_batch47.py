"""第47批证型扩展验证：阳虚寒盛 + 食滞胃脘 + synonym 扩词表。

沿 test_syndrome_constitution_c2.py 的隔离导入策略（绕开 bare venv 缺 numpy/fastapi 的
重 import 链；syndrome_induction.py 自述"纯函数、无外部依赖"，唯一外部依赖是
build_tcm_keywords）。只绕导入链，不伪造引擎逻辑。

本批新增（低风险项）：
- A. 扩 _SYMPTOM_SYNONYMS（纯增条目，零结构改动）
- B. 加 2 个证据扎实的独立证型：yangxu_hansheng（阳虚寒盛，理中/附子理中类）+
     shizhi_weidan（食滞胃脘，保和丸类），各补齐 5 处（证据/证型/治法/骨架/互斥）
- C. 本测试：新证型存在、required 门控、阳虚 exclusion 阴虚火旺、synonym 生效、
     既有 8 证型回归不受影响。

铁律校验点：新证型走严格 required 门控（score=0 时不参与 softmax 归一），对既有
证型匹配/打分零影响（新增证据 id 不被既有证型 required/supporting 引用）。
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
    """注册带 __path__ 的轻量包边界（不执行重 __init__）。"""
    if name in sys.modules:
        return sys.modules[name]
    pkg = types.ModuleType(name)
    pkg.__path__ = [str(path)]
    pkg.__package__ = name
    sys.modules[name] = pkg
    return pkg


def _isolate_import():
    """缺重依赖时隔离导入真实引擎；已可导入则直接返回。"""
    try:
        from app.services.ai.syndrome.syndrome_induction import SyndromeInductionEngine  # noqa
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

from app.services.ai.syndrome.syndrome_induction import (  # noqa: E402
    CLASSIC_SKELETONS,
    EVIDENCE_CATALOG,
    MUTUALLY_EXCLUSIVE_GROUPS,
    SYNDROME_PATTERNS,
    TREATMENT_METHOD_MAP,
    SyndromeInductionEngine,
    _evidence_by_name,
)


@pytest.fixture()
def engine():
    return SyndromeInductionEngine()


# ═══ B1. 新证型存在（5 处补齐的结构完整性）═══

def test_new_syndromes_registered():
    """两个新证型 id 已注册到 SYNDROME_PATTERNS。"""
    assert "yangxu_hansheng" in SYNDROME_PATTERNS
    assert "shizhi_weidan" in SYNDROME_PATTERNS


def test_new_syndromes_full_five_table_wiring():
    """每个新证型都补齐 5 处：证据/证型/治法/骨架，且 required 证据在目录中。"""
    for sid, method_id, skeleton_id in [
        ("yangxu_hansheng", "wenyang_sanhan", "fuzi_lizhong"),
        ("shizhi_weidan", "xiaoshi_daozhi", "baohe_wan"),
    ]:
        pat = SYNDROME_PATTERNS[sid]
        # required 证据均真实存在
        for rid in pat.required_evidence:
            assert rid in EVIDENCE_CATALOG, f"{sid} required 证据 {rid} 不在目录"
        # 治法已注册且 target 该证型、骨架 id 有效
        m = TREATMENT_METHOD_MAP[method_id]
        assert sid in m.target_syndromes
        assert skeleton_id in m.skeleton_ids
        assert skeleton_id in CLASSIC_SKELETONS
        assert CLASSIC_SKELETONS[skeleton_id].treatment_method == method_id


# ═══ B2. required 门控：给主症→命中；缺主症→score=0 ═══

def test_yangxu_gate_hit_with_required(engine):
    """给畏寒肢冷（阳虚特异主症）→ 命中阳虚寒盛，confidence>0。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["畏寒肢冷"], constitution=None)
    assert intent.primary_syndrome.id == "yangxu_hansheng"
    assert intent.confidence.get("yangxu_hansheng", 0) > 0


def test_yangxu_gate_miss_without_required(engine):
    """只给 supporting（面色苍白）缺主症畏寒肢冷 → 阳虚 score=0（门控归零）。"""
    ev, cw = engine._collect_user_evidence([], ["面色苍白"], None, None)
    score = engine._score(ev, SYNDROME_PATTERNS["yangxu_hansheng"], cw)
    assert score == 0.0


def test_shiji_gate_hit_with_required(engine):
    """给嗳腐吞酸+伤食史（食积特异主症）→ 命中食滞胃脘。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["嗳腐吞酸", "伤食史"],
                           constitution=None)
    assert intent.primary_syndrome.id == "shizhi_weidan"
    assert intent.confidence.get("shizhi_weidan", 0) > 0


def test_shiji_gate_miss_missing_hallmark(engine):
    """只给伤食史缺嗳腐吞酸 → 食积 score=0（门控要求两主症齐备）。"""
    ev, cw = engine._collect_user_evidence([], ["伤食史"], None, None)
    score = engine._score(ev, SYNDROME_PATTERNS["shizhi_weidan"], cw)
    assert score == 0.0


# ═══ B3. 阳虚 exclusion / 互斥组：与阴虚火旺治法相反不并成复合 ═══

def test_yangxu_mutually_exclusive_with_yinxu_huowang(engine):
    """畏寒肢冷+五心烦热+潮热：阳虚与阴虚火旺均过门控，但互斥→不输出复合证型。"""
    assert ("yangxu_hansheng", "yinxu_huowang") in MUTUALLY_EXCLUSIVE_GROUPS
    intent = engine.induce(efficacy_labels=[],
                           symptoms=["畏寒肢冷", "五心烦热", "潮热"], constitution=None)
    # 两者置信度均不低，若非互斥会触发复合；互斥组生效→非复合、无 secondary
    assert intent.is_composite is False
    assert intent.secondary_syndromes == ()


def test_yangxu_exclusion_evidence_downweights(engine):
    """阳虚 pattern 的 exclusion 含阴虚/湿热强证据：命中则整体减权 0.3×（非归零）。"""
    ev, cw = engine._collect_user_evidence([], ["畏寒肢冷", "五心烦热"], None, None)
    score = engine._score(ev, SYNDROME_PATTERNS["yangxu_hansheng"], cw)
    # 门控仍过（畏寒肢冷在），但 exclusion 减权 → score>0 且被压低
    assert score > 0.0
    # 对照：无 exclusion 证据时 score 更高
    ev2, cw2 = engine._collect_user_evidence([], ["畏寒肢冷", "面色苍白"], None, None)
    score2 = engine._score(ev2, SYNDROME_PATTERNS["yangxu_hansheng"], cw2)
    assert score2 > score


# ═══ A. synonym 扩词表生效 ═══

def test_new_synonyms_map_to_evidence():
    """新增口语键经 _evidence_by_name 归一到既有/新增证据名。"""
    assert _evidence_by_name("没力气").id == "e_shenpi"          # → 神疲乏力
    assert _evidence_by_name("怕冷").id == "e_weihan_zhileng"    # → 畏寒肢冷（阳虚）
    assert _evidence_by_name("手脚冰凉").id == "e_weihan_zhileng"
    assert _evidence_by_name("睡不着").id == "e_xu_fan_bu_mian"  # → 虚烦不眠
    assert _evidence_by_name("反酸").id == "e_ai_fu_tunsuan"     # → 嗳腐吞酸（食积）
    assert _evidence_by_name("暴饮暴食").id == "e_shangshi_shi"  # → 伤食史（食积）


def test_new_synonym_drives_yangxu(engine):
    """口语"怕冷"经 synonym 归一→触发阳虚寒盛（整串精确匹配生效）。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["怕冷"], constitution=None)
    assert intent.primary_syndrome.id == "yangxu_hansheng"


# ═══ C. 既有 8 证型回归不受影响（零影响校验）═══

def test_existing_eight_patterns_still_present():
    """既有 8 证型 id 全部保留，本批仅新增 2 个（总数 10）。

    第49批再加血瘀证型（总数 11）：此断言随每次诚实新增证型顺延（非回归，仅计数守卫），
    既有 8 证型 id 仍全部保留、打分零影响（由 test_existing_*_still_hits 与
    test_new_evidence_ids_not_referenced_by_existing_patterns 守卫）。
    """
    expected = {
        "qixu_weibiao_bugu", "pixu_shisheng", "ganyu_pixu", "qiyin_liangxu",
        "yinxu_huowang", "shire_yunzhong", "ganyang_shangkang", "xinpi_liangxu",
    }
    assert expected <= set(SYNDROME_PATTERNS)
    assert len(SYNDROME_PATTERNS) == 11  # 第49批 +血瘀


def test_existing_qixu_still_hits(engine):
    """给气虚卫表主症（神疲乏力+自汗）→ 仍命中气虚卫表不固（未被新证型干扰）。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["神疲乏力", "自汗", "易感冒"],
                           constitution=None)
    assert intent.primary_syndrome.id == "qixu_weibiao_bugu"


def test_existing_shire_still_hits(engine):
    """给湿热主症（口苦+舌红苔黄腻）→ 仍命中湿热蕴中。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["口苦", "舌红苔黄腻"],
                           constitution=None)
    assert intent.primary_syndrome.id == "shire_yunzhong"


def test_new_evidence_ids_not_referenced_by_existing_patterns():
    """新增证据 id 未被任何既有证型引用（保证既有证型打分零影响）。"""
    new_ids = {"e_weihan_zhileng", "e_mian_se_cangbai", "e_she_dan_pangnen",
               "e_mai_chenchi", "e_ai_fu_tunsuan", "e_shangshi_shi", "e_dabian_suanchou"}
    existing = [SYNDROME_PATTERNS[s] for s in [
        "qixu_weibiao_bugu", "pixu_shisheng", "ganyu_pixu", "qiyin_liangxu",
        "yinxu_huowang", "shire_yunzhong", "ganyang_shangkang", "xinpi_liangxu",
    ]]
    for pat in existing:
        refd = set(pat.required_evidence) | set(pat.supporting_evidence) | set(pat.exclusion)
        assert not (new_ids & refd), f"既有证型 {pat.id} 意外引用了新证据 {new_ids & refd}"


# ═══ B4. 骨架药材：106 目录精确键名 / 非目录标 allow_substitute ═══

def test_skeleton_herbs_use_catalog_keys_or_marked_substitute():
    """骨架内每个药材：在 106 目录内，或 allow_substitute=True 且有 substitutes。"""
    from app.services.compliance.formula_compliance import FOOD_HERB_MAX_DOSAGE
    for skid in ("fuzi_lizhong", "baohe_wan"):
        skel = CLASSIC_SKELETONS[skid]
        assert skel.roles, f"{skid} 应有君臣佐使位"
        for role, slot in skel.roles.items():
            for herb in slot.herbs:
                in_catalog = herb in FOOD_HERB_MAX_DOSAGE
                if not in_catalog:
                    assert slot.allow_substitute, \
                        f"{skid}.{role} 非目录药材 {herb} 未标 allow_substitute"
                    assert slot.substitutes, \
                        f"{skid}.{role} 非目录药材 {herb} 未给 substitutes"
                    # 替换药材本身应在 106 目录内
                    for sub in slot.substitutes:
                        assert sub in FOOD_HERB_MAX_DOSAGE, \
                            f"{skid}.{role} 替换药材 {sub} 不在 106 目录"


def test_skeleton_key_herbs_correct():
    """骨架关键药材符合真实古方（附子理中丸/保和丸）。"""
    fz = CLASSIC_SKELETONS["fuzi_lizhong"]
    # 理中四味 + 附子：干姜(君)/党参+白术(臣,代人参)/附子(佐)/甘草(使)
    assert "干姜" in fz.roles["jun"].herbs
    assert "党参" in fz.roles["chen"].herbs and "白术" in fz.roles["chen"].herbs
    assert "附子" in fz.roles["zuo"].herbs
    assert "甘草" in fz.roles["shi"].herbs
    bh = CLASSIC_SKELETONS["baohe_wan"]
    # 保和丸：山楂(君)/神曲+莱菔子(臣)/半夏+橘皮+茯苓(佐)/连翘(使)
    assert "山楂" in bh.roles["jun"].herbs
    assert "神曲" in bh.roles["chen"].herbs and "莱菔子" in bh.roles["chen"].herbs
    assert {"半夏", "橘皮", "茯苓"} <= set(bh.roles["zuo"].herbs)
    assert "连翘" in bh.roles["shi"].herbs
