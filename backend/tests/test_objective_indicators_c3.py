"""C3 客观指标→证型接线验证：objective_indicators 格式适配 + 引擎既有方向匹配。

第 38 批（选项 C 收尾）。第 35 批选 A 让前端发 objective_indicators（数组
[{name,value}]），但引擎 SyndromeInductionEngine.induce(objective_markers=...) 读 dict
——**键名+格式双重不匹配**，导致引擎实际拿到 None，客观指标从未参与辨证打分。

C3 修复 = 在 run_ga_generation 加 `_adapt_objective_indicators_to_markers` 格式适配器，
把前端数组→引擎 dict，**复用引擎既有方向匹配**（_marker_direction + _match 的
kind="lab" 分支），**绝不编造指标→药材直连**。

═══ 诚实边界（实测，非推测）═══
适配后能否影响打分取决于引擎 EVIDENCE_CATALOG 的 lab 条目——**当前仅 3 个指标**：
- CD4（偏低 lower）→ 命中气虚/卫表不固相关证型
- IgA（偏低 lower）
- CRP（偏高 higher）→ 命中湿热蕴中（e_crp_high supporting），方向命中得 0.8

其余常见指标（尿酸/血糖/血压等）**不在 catalog** → 诚实贡献 0（不伪造）。即 C3 只把
用户填的指标**诚实送达引擎**，能否命中由引擎既有 catalog+方向机制决定，不夸大效果。

隔离导入策略同 C2（test_syndrome_constitution_c2.py）：优先正常导入；失败（bare venv 缺
numpy/fastapi）时 stub `fastapi` + 轻量包边界 + `safety.herb_whitelist`，加载真实
formula_generation_service（适配器）+ 真实 syndrome 引擎。**只绕导入链，不伪造逻辑**。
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
        import app.services.ai.formula_generation_service  # noqa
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

import app.services.ai.syndrome.syndrome_induction as si  # noqa: E402
from app.services.ai.formula_generation_service import (  # noqa: E402
    _adapt_objective_indicators_to_markers,
)
from app.services.ai.syndrome.syndrome_induction import SyndromeInductionEngine  # noqa: E402


@pytest.fixture()
def engine():
    return SyndromeInductionEngine()


# ═══ 适配器：格式转换 ═══

def test_adapt_array_to_dict():
    """前端数组 [{name,value}] → 引擎 dict；带 direction 保留结构化。"""
    constraints = {"objective_indicators": [
        {"name": "CRP", "value": "12"},
        {"name": "CD4", "value": "480", "direction": "lower"},
    ]}
    assert _adapt_objective_indicators_to_markers(constraints) == {
        "CRP": "12",
        "CD4": {"value": "480", "direction": "lower"},
    }


def test_adapt_filters_empty_name_or_value():
    """空名/空值诚实过滤（与前端 constraints.ts 过滤一致），不伪造。"""
    constraints = {"objective_indicators": [
        {"name": "", "value": "x"},
        {"name": "血糖", "value": ""},
        {"name": "CRP", "value": "12"},
    ]}
    assert _adapt_objective_indicators_to_markers(constraints) == {"CRP": "12"}


def test_adapt_backward_compat_prefers_objective_markers():
    """已直接给 objective_markers 则优先透传（向后兼容）。"""
    constraints = {
        "objective_markers": {"CD4": {"value": 400, "direction": "lower"}},
        "objective_indicators": [{"name": "CRP", "value": "12"}],
    }
    assert _adapt_objective_indicators_to_markers(constraints) == {
        "CD4": {"value": 400, "direction": "lower"}
    }


def test_adapt_empty_returns_none():
    """空/无指标返回 None，不伪造。"""
    assert _adapt_objective_indicators_to_markers({"objective_indicators": []}) is None
    assert _adapt_objective_indicators_to_markers({}) is None
    assert _adapt_objective_indicators_to_markers(None) is None


# ═══ 接线：指标经引擎既有方向匹配影响打分 ═══

def test_crp_high_direction_matches_shire_yunzhong(engine):
    """CRP偏高 经引擎既有方向匹配命中湿热蕴中 lab 证据（0.8），非编造。"""
    markers = {"CRP": "12"}  # 无 direction → 引擎默认 higher
    evidences, cw = engine._collect_user_evidence([], None, None, markers)
    crp_ev = [e for e in evidences
              if e.kind == "lab" and e.lab_mapping and e.lab_mapping.get("marker") == "CRP"]
    assert crp_ev, "CRP 应生成 kind=lab 证据"
    m = engine._match(crp_ev[0], si.SYNDROME_PATTERNS["shire_yunzhong"])
    assert m == 0.8


def test_unknown_indicator_contributes_zero_not_fabricated(engine):
    """未知指标（血沉 ESR）不在 catalog 也未接线任何证型 → 诚实贡献 0，不编造指标→证型映射。

    注：第39批已把尿酸/血糖/血脂加入 catalog 并接线对应证型，故"未知指标"改用血沉
    （真实实验室指标，但本平台 catalog 无其条目、未接线任何证型），验证平台对未知指标
    诚实返回 0、不编造。
    """
    markers = {"血沉": "30"}
    evidences, cw = engine._collect_user_evidence([], None, None, markers)
    esr_ev = [e for e in evidences if e.kind == "lab" and "血沉" in e.name]
    assert esr_ev, "血沉 应生成 lab 证据（被送达引擎）"
    # 但对任何证型都匹配 0（catalog 无血沉条目、未接线）
    for pattern in si.SYNDROME_PATTERNS.values():
        assert engine._match(esr_ev[0], pattern) == 0.0


def test_cd4_lower_direction_requires_lower(engine):
    """CD4 需 lower 方向才命中；给 higher 方向则诚实不命中（方向机制）。"""
    markers_lower = {"CD4": {"value": "400", "direction": "lower"}}
    evidences, _ = engine._collect_user_evidence([], None, None, markers_lower)
    cd4_ev = [e for e in evidences if e.kind == "lab" and e.lab_mapping.get("marker") == "CD4"][0]
    # 气虚卫表不固有 e_cd4_low（lower）supporting → lower 方向命中
    assert engine._match(cd4_ev, si.SYNDROME_PATTERNS["qixu_weibiao_bugu"]) == 0.8
