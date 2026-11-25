"""第41批：肝阳上亢证型 + 血压诚实接线验证（收尾第39批"血压诚实留空"）。

第39批(c870a4b1)诚实留空血压——因中医高血压主证型是"肝阳上亢"而 catalog 无此证型，
硬映射到阴虚火旺等属牵强编造。本批补全肝阳上亢证型，让血压经**已有方向匹配机制**诚实命中。

═══ 中医理法方药依据（真实，非编造）═══
- **肝阳上亢**：中医高血压主证型（共识）。主症眩晕/头痛/面红目赤/耳鸣/腰膝酸软/急躁易怒，
  舌红苔黄、脉弦数。
- **天麻钩藤饮**（《中医内科杂病证治新义》）：肝阳上亢/肝风内动代表方，真实古方。
- **平肝潜阳**：真实治法。
- **血压接线**：e_bp_high（血压偏高 higher）经已有 _match 方向匹配命中，非新造机制。
- **药材软偏置**：天麻/钩藤/石决明等药用为主，但只作经典方骨架**软偏置**（非硬性），
  经 L0 食品目录准入过滤（钩藤→菊花、石决明→决明子、杜仲→杜仲叶、茯神→茯苓均 L0
  同功效目录内替换），非食品级被诚实排除，不破坏合规模型。

═══ 诚实边界（本测试 codify）═══
1) **血压只命中肝阳上亢**，不误命中其他证型（湿热/气阴两虚/脾虚湿盛等仍 0）。
2) **单证型覆盖诚实标注**：肝阳上亢只是高血压证型之一（还有痰湿中阻/阴阳两虚等），
   平台仅覆盖肝阳上亢——contraindications 已标注"血压偏高者须遵医嘱监测、不可自行停药"。
3) **体质亲和未被破坏**：气郁质 affinity 肝郁脾虚1.5 > 肝阳上亢1.3、阴虚质 气阴两虚1.5 >
   肝阳上亢1.2，故纯体质兜底不抢（肝阳上亢主要靠血压/症状驱动，合理）。

隔离导入策略同 C2/C3/batch39/40：优先正常导入；失败（bare venv 缺 numpy/fastapi）时
stub fastapi + 轻量包边界 + safety.herb_whitelist，加载真实 syndrome 引擎。只绕导入链，
不伪造逻辑。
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
from app.services.ai.syndrome.syndrome_induction import SyndromeInductionEngine  # noqa: E402


@pytest.fixture()
def engine():
    return SyndromeInductionEngine()


def _bp_evidence(engine):
    """构造血压偏高 lab 证据。"""
    evidences, _ = engine._collect_user_evidence([], None, None, {"血压": "135/85"})
    bp_ev = [e for e in evidences
             if e.kind == "lab" and e.lab_mapping and e.lab_mapping.get("marker") == "血压"]
    assert bp_ev, "血压 应生成 kind=lab 证据"
    return bp_ev[0]


# ═══ 血压诚实接线（收尾第39批留空）═══

def test_blood_pressure_matches_ganyang_shangkang(engine):
    """血压偏高 经已有方向匹配命中肝阳上亢 lab 证据（0.8），非编造。"""
    bp_ev = _bp_evidence(engine)
    assert engine._match(bp_ev, si.SYNDROME_PATTERNS["ganyang_shangkang"]) == 0.8


def test_blood_pressure_does_not_mismatch_other_syndromes(engine):
    """血压偏高 只命中肝阳上亢，不误命中其他证型（湿热/气阴两虚/脾虚湿盛/气虚卫表仍 0）。"""
    bp_ev = _bp_evidence(engine)
    for pid in ["shire_yunzhong", "qiyin_liangxu", "pixu_shisheng", "qixu_weibiao_bugu"]:
        assert engine._match(bp_ev, si.SYNDROME_PATTERNS[pid]) == 0.0


def test_blood_pressure_drives_fallback_to_ganyang_shangkang(engine):
    """血压偏高（无症状，经兜底）→ 肝阳上亢证型 + 天麻钩藤饮骨架。"""
    intent = engine.induce(efficacy_labels=[], symptoms=None, constitution=None,
                           objective_markers={"血压": "135/85"})
    assert getattr(intent.primary_syndrome, "name", None) == "肝阳上亢"
    assert getattr(intent.skeleton, "name", None) == "天麻钩藤饮"


def test_ganyang_symptoms_plus_bp_confirms_not_fallback(engine):
    """有满足门控症状（眩晕+头痛）+ 血压 → 肝阳上亢主证型（非兜底，confidence 非空）。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["眩晕", "头痛", "面红目赤", "急躁易怒"],
                           constitution=None, objective_markers={"血压": "135/85"})
    assert getattr(intent.primary_syndrome, "name", None) == "肝阳上亢"
    assert getattr(intent.skeleton, "name", None) == "天麻钩藤饮"
    assert intent.confidence != {}  # 非兜底路径


# ═══ 天麻钩藤饮骨架（真实古方 + L0 替换标注）═══

def test_tianma_gouteng_skeleton_structure():
    """天麻钩藤饮骨架：出处真实、含君臣佐使、药用药材标注 L0 替换。"""
    sk = si.CLASSIC_SKELETONS["tianma_gouteng"]
    assert sk.name == "天麻钩藤饮"
    assert sk.source == "《中医内科杂病证治新义》"
    assert sk.treatment_method == "pinggan_qianyang"
    # 君臣佐使齐全
    assert set(sk.roles) == {"jun", "chen", "zuo", "shi"}
    # 药用为主药材标注 allow_substitute（钩藤/石决明/杜仲/牛膝/茯神不在 106 目录）
    assert sk.roles["jun"].allow_substitute  # 钩藤→菊花
    assert sk.roles["chen"].allow_substitute  # 石决明→决明子
    assert sk.roles["zuo"].allow_substitute  # 杜仲→杜仲叶、牛膝→桑椹
    assert sk.roles["shi"].allow_substitute  # 茯神→茯苓


def test_ganyang_pattern_wired_into_engine():
    """肝阳上亢证型已接入引擎：在 SYNDROME_PATTERNS、治法、互斥无关。"""
    assert "ganyang_shangkang" in si.SYNDROME_PATTERNS
    pat = si.SYNDROME_PATTERNS["ganyang_shangkang"]
    assert "e_bp_high" in pat.supporting_evidence  # 血压接线
    assert "e_xuanyun" in pat.required_evidence  # 眩晕主症门控
    # 治法已注册
    method = si.TREATMENT_METHOD_MAP["pinggan_qianyang"]
    assert "ganyang_shangkang" in method.target_syndromes


# ═══ 诚实标注：单证型覆盖 + 体质亲和未破坏 ═══

def test_ganyang_contraindication_honest_single_syndrome(engine):
    """肝阳上亢禁忌诚实标注：高血压多证型，平台仅覆盖肝阳上亢，须遵医嘱监测血压。"""
    intent = engine.induce(efficacy_labels=[], symptoms=["眩晕", "头痛"],
                           constitution=None, objective_markers={"血压": "135/85"})
    contra = " ".join(intent.contraindications)
    assert "肝阳上亢只是高血压证型之一" in contra
    assert "遵医嘱" in contra and "不可自行停" in contra


def test_constitution_affinity_not_displaced_by_ganyang(engine):
    """体质亲和未被肝阳上亢破坏：气郁质仍肝郁脾虚(1.5)、阴虚质仍气阴两虚(1.5)。"""
    qi_yu = engine.induce(efficacy_labels=[], symptoms=None, constitution="气郁质")
    yin_xu = engine.induce(efficacy_labels=[], symptoms=None, constitution="阴虚质")
    assert getattr(qi_yu.primary_syndrome, "name", None) == "肝郁脾虚"
    assert getattr(yin_xu.primary_syndrome, "name", None) == "气阴两虚"
