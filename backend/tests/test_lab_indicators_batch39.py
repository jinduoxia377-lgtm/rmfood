"""第39批：EVIDENCE_CATALOG 常见客观指标 lab 条目扩展验证（零编造）。

第38批C3(commit 2020a5a4)已打通前端 objective_indicators → 引擎 objective_markers，
复用引擎方向匹配。但 EVIDENCE_CATALOG 的 lab 条目当时仅 3 个（CD4 lower/IgA lower/
CRP higher），常见指标（尿酸/血糖/血脂/血压）不在 catalog → 诚实贡献 0。

本批据**中医病机共识**扩展 catalog，把常见指标映射到**已有证型**：
- 尿酸偏高(higher) → 湿热蕴中(shire_yunzhong)：高尿酸/痛风属"湿热痹"，中医共识
- 血糖偏高(higher) → 气阴两虚(qiyin_liangxu)：消渴(糖尿病)气阴两虚病机，中医共识
- 血脂偏高(higher) → 脾虚湿盛(pixu_shisheng)：高脂血症属"痰湿/脾虚湿盛"，中医共识

═══ 诚实边界（本测试 codify）═══
1) **血压诚实不接**：中医高血压主证型是"肝阳上亢"，catalog 无此证型；硬映射到阴虚火旺
   等属牵强编造。诚实留空（同第36批阳虚质处理）——待未来补肝阳上亢证型再接。本测试
   断言血压对**所有**证型匹配 0，不编造。
2) **机制是方向匹配非阈值**：不编造数值阈值（机制看 higher/lower 方向，不看数值大小）。
3) **别名靠双向子串**：catalog 用规范短中文名，"尿酸"命中"血尿酸"、"血糖"命中"空腹
   血糖"（子串）；英文缩写(UA/GLU/TC)不覆盖中文名 → 诚实不命中，不硬凑。
4) **lab 计分局限**：lab 证据在 supporting_evidence（非 required），仅当证型过 required
   门控（用户提供对应症状）时才计分；无症状场景走 _fallback_intent 兜底（只看功效标签），
   客观指标不参与——引擎既有机制（见 test_syndrome_constitution_c2.py），本批不改变，
   仅让常见指标在**有症状场景**真正命中。

隔离导入策略同 C2/C3：优先正常导入；失败（bare venv 缺 numpy/fastapi）时 stub fastapi +
轻量包边界 + safety.herb_whitelist，加载真实 syndrome 引擎。只绕导入链，不伪造逻辑。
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


def _match_marker(engine, marker: str, pattern_id: str, direction: str = "higher") -> float:
    """构造单指标 lab 证据，返回其对该证型的方向匹配度。"""
    evidences, _ = engine._collect_user_evidence([], None, None, {marker: {"value": "1", "direction": direction}})
    lab_ev = [e for e in evidences
              if e.kind == "lab" and e.lab_mapping and e.lab_mapping.get("marker") == marker]
    assert lab_ev, f"{marker} 应生成 kind=lab 证据"
    return engine._match(lab_ev[0], si.SYNDROME_PATTERNS[pattern_id])


# ═══ 新增 lab 条目：方向命中对应证型 ═══

def test_uric_acid_high_matches_shire_yunzhong(engine):
    """尿酸偏高 → 湿热蕴中（高尿酸/痛风属湿热痹，中医共识），方向命中 0.8。"""
    assert _match_marker(engine, "尿酸", "shire_yunzhong") == 0.8


def test_blood_glucose_high_matches_qiyin_liangxu(engine):
    """血糖偏高 → 气阴两虚（消渴气阴两虚病机，中医共识），方向命中 0.8。"""
    assert _match_marker(engine, "血糖", "qiyin_liangxu") == 0.8


def test_blood_lipid_high_matches_pixu_shisheng(engine):
    """血脂偏高 → 脾虚湿盛（高脂血症痰湿，中医共识），方向命中 0.8。"""
    assert _match_marker(engine, "血脂", "pixu_shisheng") == 0.8


# ═══ 血压接线（第39批留空→第41批补肝阳上亢后接线）═══

def test_blood_pressure_only_matches_ganyang(engine):
    """血压偏高只命中肝阳上亢（第41批补全该证型后接线），不误命中其他证型。

    注：第39批时血压诚实留空（catalog 无肝阳上亢证型，硬映射属编造）；第41批补全
    肝阳上亢证型后，血压经已有方向匹配诚实命中——预期演进，非编造。本测试验证血压
    只命中肝阳上亢，不扩散误命中其他证型。
    """
    evidences, _ = engine._collect_user_evidence([], None, None, {"血压": {"value": "135/85", "direction": "higher"}})
    bp_ev = [e for e in evidences if e.kind == "lab" and e.lab_mapping.get("marker") == "血压"]
    assert bp_ev, "血压 应生成 lab 证据（被送达引擎）"
    # 只命中肝阳上亢
    assert engine._match(bp_ev[0], si.SYNDROME_PATTERNS["ganyang_shangkang"]) == 0.8
    # 不误命中其他证型
    for pid in ["shire_yunzhong", "qiyin_liangxu", "pixu_shisheng", "qixu_weibiao_bugu",
                "yinxu_huowang", "ganyu_pixu"]:
        assert engine._match(bp_ev[0], si.SYNDROME_PATTERNS[pid]) == 0.0


# ═══ 别名双向子串覆盖 ═══

def test_alias_substring_coverage(engine):
    """规范短名靠双向子串覆盖常见别名：血尿酸→尿酸、空腹血糖→血糖。"""
    assert _match_marker(engine, "血尿酸", "shire_yunzhong") == 0.8
    assert _match_marker(engine, "空腹血糖", "qiyin_liangxu") == 0.8


def test_english_abbrev_honestly_no_match(engine):
    """英文缩写 UA 不覆盖中文名尿酸 → 诚实全 0，不硬凑。"""
    evidences, _ = engine._collect_user_evidence([], None, None, {"UA": {"value": "480", "direction": "higher"}})
    ua_ev = [e for e in evidences if e.kind == "lab" and e.lab_mapping.get("marker") == "UA"]
    assert ua_ev
    for pattern in si.SYNDROME_PATTERNS.values():
        assert engine._match(ua_ev[0], pattern) == 0.0


# ═══ 新条目已在 catalog 且接线到证型 supporting_evidence ═══

def test_new_lab_evidence_wired_into_patterns():
    """新增 3 个 lab 证据已插入对应证型 supporting_evidence（接线确认）。"""
    assert "e_ua_high" in si.SYNDROME_PATTERNS["shire_yunzhong"].supporting_evidence
    assert "e_glu_high" in si.SYNDROME_PATTERNS["qiyin_liangxu"].supporting_evidence
    assert "e_lipid_high" in si.SYNDROME_PATTERNS["pixu_shisheng"].supporting_evidence
    assert si.EVIDENCE_CATALOG["e_ua_high"].lab_mapping == {"marker": "尿酸", "direction": "higher"}
    assert si.EVIDENCE_CATALOG["e_glu_high"].lab_mapping == {"marker": "血糖", "direction": "higher"}
    assert si.EVIDENCE_CATALOG["e_lipid_high"].lab_mapping == {"marker": "血脂", "direction": "higher"}
