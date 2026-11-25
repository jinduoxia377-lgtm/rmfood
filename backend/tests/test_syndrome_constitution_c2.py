"""C2 端到端运行时验证：SyndromeInductionEngine 是否真消费体质影响选材。

第 38 批（选项 C 收尾）。第 37 批 C1（commit d45e8a97）把引擎算出的
「体质→证型→治法→经典方骨架」推理链透传到研发报告"辨证与目标"段，假设
"不同体质→不同骨架"。本测试用**隔离导入**（绕开 bare venv 缺 numpy/fastapi 的重
import 链）实测引擎真实行为，诚实验证该假设。

═══ 诚实验证结论（实测，非推测；第40批已强化兜底，见下"第40批更新"）═══
体质对辨证选材的影响分两种场景：

场景 A（无症状，仅功效标签+体质）——生产 GenerateTab 的典型输入：
    所有的证型 required_evidence（如神疲/食少/五心烦热）用户都没提供 →
    `_gate` 全部归零 → 所有证型 score=0 → 走 `_fallback_intent` 兜底。

    【第38批原始状态】兜底只按功效标签关键词（滋阴/清热/健脾）选骨架，
        完全不用 constitution_weights ⇒ 体质被完全忽略（不同体质恒同）。

    【第40批更新·体质真生效】`_fallback_intent` 增强为三级优先：
        ① 功效标签明确指向（滋阴/清热族，用户显式目标优先）；
        ② 体质亲和度 + 客观指标软打分（复用已有 constitution_affinity + lab 方向匹配，
           零编造）——功效未定位时，气虚质→气虚卫表不固(affinity 1.5)、湿热质→湿热蕴中(1.5)等；
        ③ 无任何线索→默认健脾益气。
        ⇒ 无症状+无功效指向时，**不同体质→不同证型/骨架**（体质真驱动兜底选材）。

场景 B（有满足门控的症状）：
    症状决定主证型；体质仅经 `constitution_affinity`（1.5 vs 0.8）**轻微加权**，
    不足以翻越症状证据差 ⇒ **不改变主证型**（实测气虚症状下 6 种体质主证型恒为
    "气虚卫表不固/玉屏风散"，体质只把 score 从 0.4186 微调到 0.5393）。

⇒ 结论（第40批后）：体质在**无症状兜底场景是真驱动**（经 affinity 选证型，有据），
  在**有症状场景是弱修饰**（症状主导）。本测试 codify 第40批强化后的行为；
  兜底融合复用已有 affinity+lab 匹配，**不编造体质→药材直连**（体质→证型→经典方骨架）。

隔离导入策略：syndrome_induction.py 自述"纯函数、无外部依赖"，唯一外部依赖是
`from app.services.ai.formula_generation_service import build_tcm_keywords`，而后者
模块级仅 import fastapi + stdlib（build_tcm_keywords 本身只用模块级纯数据 dict）。
故：优先正常导入；失败（缺重依赖）时 stub `fastapi` + 预注册 `app`/`app.services`/
`app.services.ai`/`safety.herb_whitelist` 轻量边界（绕开重 __init__ → numpy），再加载
真实引擎。**只绕导入链，不伪造引擎逻辑**。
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

    # stub fastapi（formula_generation_service 模块级只需 HTTPException）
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

    # stub safety.herb_whitelist：formula_generation_service 模块级 _build_fallback_pool()
    # 会 `from .safety.herb_whitelist import L1_FOOD_GRADE`，真实 safety/__init__ 链
    # batch_safety_check → ai_models → numpy（venv 缺）。C2 只用 build_tcm_keywords
    # （纯数据），L1_FOOD_GRADE 内容无关，给空集 stub 绕过重链。
    _ensure_pkg("app.services.ai.safety", _APP / "services" / "ai" / "safety")
    hw = types.ModuleType("app.services.ai.safety.herb_whitelist")
    hw.L1_FOOD_GRADE = set()
    sys.modules["app.services.ai.safety.herb_whitelist"] = hw

    _load_module("app.services.ai.formula_generation_service",
                 _APP / "services" / "ai" / "formula_generation_service.py")


_isolate_import()

from app.services.ai.syndrome.syndrome_induction import (  # noqa: E402
    SYNDROME_PATTERNS,
    SyndromeInductionEngine,
)


@pytest.fixture()
def engine():
    return SyndromeInductionEngine()


# ═══ 场景 A：无症状（生产 GenerateTab 典型输入）═══

def test_scene_a_no_symptoms_constitution_now_drives_fallback(engine):
    """第40批后：无症状+无功效指向时，不同体质经 affinity → 不同证型/骨架（体质真生效）。"""
    intents = {
        c: engine.induce(efficacy_labels=[], symptoms=None, constitution=c)
        for c in ["气虚质", "湿热质", "阴虚质", "气郁质", "痰湿质"]
    }
    primaries = {c: getattr(i.primary_syndrome, "name", None) for c, i in intents.items()}
    # 体质真驱动兜底（复用 constitution_affinity，零编造）：不同体质→不同证型
    assert len(set(primaries.values())) >= 4, f"不同体质应产出不同证型，实得 {primaries}"
    assert primaries["气虚质"] == "气虚卫表不固", primaries  # affinity 1.5
    assert primaries["湿热质"] == "湿热蕴中", primaries  # affinity 1.5
    # 仍为兜底路径（confidence 为空 dict，未经症状门控确诊）
    assert all(i.confidence == {} for i in intents.values())


def test_scene_a_efficacy_still_overrides_constitution(engine):
    """功效标签明确指向时优先于体质倾向：养阴类功效+气虚质 → 气阴两虚（非气虚卫表不固）。"""
    # "明目护肝"经 build_tcm_keywords 产出含"养阴"关键词 → 触发优先级1滋阴分支
    intent = engine.induce(efficacy_labels=["明目护肝"], symptoms=None, constitution="气虚质")
    assert getattr(intent.primary_syndrome, "name", None) == "气阴两虚"


def test_scene_a_objective_marker_drives_fallback(engine):
    """第40批后：无症状+客观指标（尿酸偏高）→ 经 lab 方向匹配 → 湿热蕴中（指标真生效）。"""
    intent = engine.induce(efficacy_labels=[], symptoms=None, constitution=None,
                           objective_markers={"尿酸": "480"})
    assert getattr(intent.primary_syndrome, "name", None) == "湿热蕴中"


# ═══ 场景 B：有满足门控的症状 ═══

def test_scene_b_symptoms_dominate_constitution_only_reweights(engine):
    """有满足门控的症状时，症状决定主证型；体质仅轻微加权不改主证型。"""
    qixu_symptoms = ["神疲乏力", "自汗", "易感冒", "气短"]  # 满足气虚卫表不固门控
    primaries = set()
    scores_by_constitution = {}
    for c in ["气虚质", "阴虚质", "湿热质", "痰湿质", "气郁质", "血瘀质"]:
        intent = engine.induce(efficacy_labels=[], symptoms=qixu_symptoms, constitution=c)
        primaries.add(getattr(intent.primary_syndrome, "name", None))
        ev, cw = engine._collect_user_evidence([], qixu_symptoms, c, None)
        scores_by_constitution[c] = engine._score(ev, SYNDROME_PATTERNS["qixu_weibiao_bugu"], cw)
    # 诚实现状：症状主导，6 种体质主证型恒为气虚卫表不固
    assert primaries == {"气虚卫表不固"}, f"症状应主导主证型，实得 {primaries}"
    # 体质确有被读取（气虚质 affinity 1.5 > 其他，score 略高），但不翻转选材
    assert scores_by_constitution["气虚质"] > scores_by_constitution["阴虚质"]


def test_scene_b_constitution_is_read_not_fabricated(engine):
    """体质确实进入证据与权重（被读取），非被丢弃——只是影响弱。"""
    ev, cw = engine._collect_user_evidence([], ["神疲乏力"], "气虚质", None)
    assert cw.get("气虚质") == 1.0
    assert any(e.kind == "constitution" and e.name == "气虚质" for e in ev)


def test_no_constitution_still_induces_via_fallback(engine):
    """无体质也能出结果（走兜底），不报错——防御式降级。"""
    intent = engine.induce(efficacy_labels=["增强免疫"], symptoms=None, constitution=None)
    assert intent.primary_syndrome is not None
    assert intent.skeleton is not None
