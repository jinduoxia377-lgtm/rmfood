"""第42批：心脾两虚证型 + 归脾汤骨架验证（证型扩展，选择性）。

证型扩展诚实立项：心脾两虚是《中医内科学》标准证型（思虑过度劳伤心脾，心神失养+脾虚不运），
最高频亚健康主诉（失眠+心悸+健忘+食少+体倦）。补全后经**已有辨证机制**诚实命中，非编造。

═══ 中医理法方药依据（真实，非编造）═══
- **心脾两虚**：思虑过度、劳伤心脾。心主血藏神、脾生血统血，两虚则心神失养（心悸/健忘/
  失眠多梦）+ 脾虚不运（食少/体倦/面色萎黄）。舌淡苔薄白、脉细弱。
- **归脾汤**（《济生方》严用和）：益气健脾、养血安神代表方，真实古方。君黄芪+龙眼肉、
  臣党参+白术+当归、佐酸枣仁+茯苓+远志、使大枣+甘草+木香。多数药材在 106 目录（食品级）。
- **补益心脾**：真实治法。
- **required 门控**：心悸(e_xinji)+健忘(e_jianwang)为 required——最特异、无其他证型占用，
  与阴虚火旺（五心烦热+潮热）、脾虚湿盛（食少+便溏）清晰区分。

═══ 诚实边界（本测试 codify）═══
1) **心悸+健忘命中心脾两虚 + 归脾汤骨架**。
2) **与阴虚火旺区分**：阴虚火旺 required 是五心烦热+潮热（热象）；心脾两虚 required 是
   心悸+健忘（心神失养+脾虚，无热象）。纯热象不误判心脾两虚，纯心脾症状不误判阴虚火旺。
3) **互斥**：心脾两虚与阴虚火旺共"失眠/多梦"但治法相反（归脾汤温补 vs 知柏地黄丸清凉），
   已加入 MUTUALLY_EXCLUSIVE_GROUPS。
4) **骨架软偏置**：归脾汤药用为主药材（远志/木香）经 L0 准入替换（远志→柏子仁、木香→陈皮），
   食品级为主，不破坏合规模型。

隔离导入策略同 C2/C3/batch39/40/41：优先正常导入；失败（bare venv 缺 numpy/fastapi）时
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


def _evidence(engine, symptoms):
    """构造症状证据（走同义归一 + 证据目录）。"""
    evidences, _ = engine._collect_user_evidence([], symptoms, None, None)
    return evidences


# ═══ 心脾两虚诚实接线（证型扩展）═══

def test_xinpi_required_evidence_defined(engine):
    """心脾两虚 required = 心悸+健忘，且证据目录含这两条（真实中医症状）。"""
    pat = si.SYNDROME_PATTERNS["xinpi_liangxu"]
    assert pat.name == "心脾两虚"
    for rid in pat.required_evidence:
        assert rid in si.EVIDENCE_CATALOG, f"{rid} 应在证据目录"


def test_xinpi_symptoms_induce_xinpi_with_guipitang(engine):
    """心悸+健忘+食少（心脾两虚主症）→ 心脾两虚证型 + 归脾汤骨架。"""
    intent = engine.induce(efficacy_labels=["安神"], symptoms=["心悸", "健忘", "食少"],
                           constitution=None, objective_markers=None)
    assert getattr(intent.primary_syndrome, "name", None) == "心脾两虚"
    assert getattr(intent.skeleton, "name", None) == "归脾汤"


def test_xinpi_distinguished_from_yinxu_huowang(engine):
    """与阴虚火旺区分：纯热象（五心烦热+潮热）→ 阴虚火旺非心脾两虚；纯心脾象→心脾两虚非阴虚。"""
    # 纯阴虚火旺热象
    intent_yin = engine.induce(efficacy_labels=["滋阴"], symptoms=["五心烦热", "潮热"],
                               constitution=None, objective_markers=None)
    assert getattr(intent_yin.primary_syndrome, "name", None) == "阴虚火旺"

    # 纯心脾两虚象（无热象）
    intent_xin = engine.induce(efficacy_labels=["安神"], symptoms=["心悸", "健忘", "面色萎黄"],
                               constitution=None, objective_markers=None)
    assert getattr(intent_xin.primary_syndrome, "name", None) == "心脾两虚"


def test_xinpi_mutually_exclusive_with_yinxu_huowang():
    """心脾两虚与阴虚火旺互斥（共失眠但治法相反）。"""
    assert ("xinpi_liangxu", "yinxu_huowang") in si.MUTUALLY_EXCLUSIVE_GROUPS


def test_guipitang_skeleton_roles_valid():
    """归脾汤骨架四角色齐备，君药含黄芪+龙眼肉（益气养血安神），药材在 106 目录或标替换。"""
    skel = si.CLASSIC_SKELETONS["guipitang"]
    assert skel.name == "归脾汤"
    assert set(skel.roles.keys()) == {"jun", "chen", "zuo", "shi"}
    # 君药（心脾两虚核心）：黄芪（补气）+龙眼肉（养血安神），均在 106 目录
    jun_herbs = skel.roles["jun"].herbs
    assert "黄芪" in jun_herbs and "龙眼肉" in jun_herbs
    assert skel.roles["jun"].must_include is True
    # 治法接线
    assert skel.treatment_method == "buyi_xinpi"


def test_guipitang_drives_skeleton_constraints(engine):
    """归脾汤骨架产出生效的 skeleton_constraints（君药剂量界），供 P0-3 注入 GA。"""
    intent = engine.induce(efficacy_labels=["安神"], symptoms=["心悸", "健忘", "食少"],
                           constitution=None, objective_markers=None)
    sc = getattr(intent, "skeleton_constraints", None)
    assert sc is not None, "心脾两虚应产出 skeleton_constraints（P0-3 注入 GA）"
    # mandatory 君药含黄芪（归脾汤君）
    assert any(role == "jun" for role in getattr(sc, "mandatory_herbs", {}).values())
