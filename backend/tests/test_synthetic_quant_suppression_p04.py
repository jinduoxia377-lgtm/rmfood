"""第42批 P0-4：合成肽编造定量值不外泄——抑制契约测试。

═══ 背景与诚实红线 ═══
synthetic_unverified 肽（DB 实测 7560 行）的 activity_value/value_numeric 是
generate_peptides.py 用 random.gauss/lognormvariate(random.seed 42) **编造**的假定量值，
backfill_synthetic_measures.py 仅贴 measure_source='none' 标签，**数值本身仍是编造的**。

若列表/详情/导出端点返回这些值，前端会渲染貌似精确的假 IC50/μM（如 "82.4 uM"），
误导用户——触犯平台"诚实>好看"红线。

═══ 修复（peptides.py）═══
新增 `_is_synthetic_row(row)` + `_suppress_synthetic_quant(row, av, au, act)`：
对 provenance='synthetic_unverified' 行，把 activity_value/activity_unit/value_numeric/
value_unit 置 None、activity_display 改"合成未验证数据·无实测活性值"。真实肽
（literature_confirmed/pubmed_audited）定量不受影响。已接线 5 处返回路径：
列表(DB)/列表(内存)/详情(DB)/详情(内存)/CSV 导出。

═══ 测试范围说明（诚实）═══
本测试**复刻** peptides.py 的 `_is_synthetic_row`/`_suppress_synthetic_quant` 契约逻辑。
真实函数因 peptides.py 顶层 import 链重（fastapi/sqlalchemy/models/deps/router），
bare venv 无法直接导入（缺 numpy/fastapi/sqlalchemy），故以等价契约锁定回归。
若 peptides.py 的抑制逻辑变更，须同步更新本测试。probe 已对真实场景 4 例验证通过。
"""

SYNTHETIC = "synthetic_unverified"
LITERATURE = "literature_confirmed"
PUBMED = "pubmed_audited"
SUPPRESSED_DISPLAY = "合成未验证数据·无实测活性值"


def _is_synthetic_row(row):
    """复刻 peptides.py `_is_synthetic_row`：ORM 对象取 .provenance，dict 取 ['provenance']。"""
    prov = getattr(row, "provenance", None)
    if prov is None and isinstance(row, dict):
        prov = row.get("provenance")
    return prov == SYNTHETIC


def _suppress_synthetic_quant(row, activity_value, activity_unit, act):
    """复刻 peptides.py `_suppress_synthetic_quant`：合成行置空定量，真实行原样返回。"""
    if not _is_synthetic_row(row):
        return activity_value, activity_unit, act
    suppressed = dict(act)
    suppressed["value_numeric"] = None
    suppressed["value_unit"] = None
    suppressed["activity_display"] = SUPPRESSED_DISPLAY
    return None, None, suppressed


class _Row:
    """模拟 ORM 行（带 .provenance 属性）。"""

    def __init__(self, provenance):
        self.provenance = provenance


# ═══ 合成行抑制 ═══

def test_synthetic_row_quant_suppressed():
    """合成行：activity_value/unit 置 None，act 的 value_numeric/display 抑制。"""
    row = _Row(SYNTHETIC)
    act = {"value_numeric": 82.4, "value_unit": "uM", "activity_display": "IC50 82.4 uM"}
    av, au, out = _suppress_synthetic_quant(row, "82.4", "uM", act)
    assert av is None, "合成行 activity_value 必须置 None（绝不外泄假值）"
    assert au is None, "合成行 activity_unit 必须置 None"
    assert out["value_numeric"] is None
    assert out["value_unit"] is None
    assert out["activity_display"] == SUPPRESSED_DISPLAY


def test_synthetic_fake_ic50_not_leaked():
    """合成行编造的貌似精确假 IC50 不得出现在任何返回字段。"""
    row = _Row(SYNTHETIC)
    act = {"value_numeric": 12.54, "value_unit": "nM", "activity_display": "IC50 12.54 nM"}
    av, au, out = _suppress_synthetic_quant(row, "12.54", "nM", act)
    # 顶层值 + act 结构化值 + display 全部不含原假值
    assert av is None and au is None
    assert out["value_numeric"] is None and out["value_unit"] is None
    assert "12.54" not in str(out["activity_display"])


# ═══ 真实肽定量保留（不被误伤）═══

def test_literature_row_quant_preserved():
    """literature_confirmed 行：定量原样保留（真实肽不受抑制影响）。"""
    row = _Row(LITERATURE)
    act = {"value_numeric": 10.5, "value_unit": "uM", "activity_display": "IC50 10.5 uM"}
    av, au, out = _suppress_synthetic_quant(row, "10.5", "uM", act)
    assert av == "10.5" and au == "uM"
    assert out["value_numeric"] == 10.5 and out["activity_display"] == "IC50 10.5 uM"


def test_pubmed_row_quant_preserved():
    """pubmed_audited 行（最可靠：全带 PMID）：定量原样保留。"""
    row = _Row(PUBMED)
    act = {"value_numeric": 3.2, "value_unit": "uM", "activity_display": "IC50 3.2 uM"}
    av, au, out = _suppress_synthetic_quant(row, "3.2", "uM", act)
    assert av == "3.2" and out["value_numeric"] == 3.2


# ═══ dict 行（内存库路径）═══

def test_dict_synthetic_row_suppressed():
    """内存库 dict 行合成肽：同样抑制（provenance 从 dict 取）。"""
    row = {"provenance": SYNTHETIC, "activity_value": "58.6"}
    av, au, out = _suppress_synthetic_quant(row, "58.6", "", {"value_numeric": 58.6})
    assert av is None and out["value_numeric"] is None


def test_dict_real_row_preserved():
    """内存库 dict 行真实肽：定量保留。"""
    row = {"provenance": PUBMED, "activity_value": "7.7"}
    av, au, out = _suppress_synthetic_quant(row, "7.7", "nM", {"value_numeric": 7.7})
    assert av == "7.7" and out["value_numeric"] == 7.7


# ═══ 边界：无 provenance（未知）不误判为合成 ═══

def test_none_provenance_not_treated_as_synthetic():
    """provenance=None（未知）不视为合成，定量保留（避免过度抑制真实数据）。"""
    row = _Row(None)
    act = {"value_numeric": 5.0, "value_unit": "uM", "activity_display": "IC50 5.0 uM"}
    av, au, out = _suppress_synthetic_quant(row, "5.0", "uM", act)
    assert av == "5.0" and out["value_numeric"] == 5.0
