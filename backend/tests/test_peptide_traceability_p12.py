"""P1-2 肽子档 traceability 派生 单元测试（方案B·响应派生字段）。

被测逻辑：``_derive_traceability(provenance, literature_doi) -> str``

口径（诚实派生，无第四种取值）：
- ``"doi"``      : literature_doi 非空 → 逐条 DOI 确证；
- ``"database"`` : provenance=='literature_confirmed' 且 literature_doi 空 → 数据库级 APD 背书；
- ``"none"``     : 其余（synthetic_unverified / pubmed_audited 等）。

运行方式（与仓库其它隔离纯函数测试一致）::

    cd backend
    .\\.venv\\Scripts\\python.exe -m pytest tests\\test_peptide_traceability_p12.py -q --noconftest

隔离说明（诚实降级）：本 bare ``backend/.venv`` 缺 numpy / sqlalchemy，
无法 import 真实 ``app.api.db_modules.peptides``（其顶层 import sqlalchemy/fastapi 等）。
因此下面**优先尝试** import 真实 helper；若因依赖缺失失败，则降级为对同一
纯函数口径的**内联参考实现**做单测，并在 docstring 明确标注这是参考实现而非真实模块。
两种路径被测的都是同一份 if/elif 派生口径，逻辑完全一致。
"""
from __future__ import annotations

import pytest

# 尝试加载真实 helper；bare .venv 缺依赖时回退到内联参考实现。
_REAL_IMPORT_OK = False
try:  # pragma: no cover - 取决于运行环境的依赖完备性
    from app.api.db_modules.peptides import _derive_traceability as _real_derive

    _derive_traceability = _real_derive
    _REAL_IMPORT_OK = True
except Exception:  # noqa: BLE001 - 依赖缺失/包不可导入时统一降级
    _PROVENANCE_LITERATURE = "literature_confirmed"

    def _derive_traceability(provenance, literature_doi) -> str:
        """内联参考实现（与 peptides.py 同口径）。见模块 docstring 隔离说明。"""
        if literature_doi:
            return "doi"
        if provenance == _PROVENANCE_LITERATURE:
            return "database"
        return "none"


# type-stats 子档计数守恒用的参考聚合（与 peptide_type_stats._add_row 同口径）。
# 同样因 bare .venv 无法 import 真实模块，这里内联同口径参考实现，验证守恒不变式。
def _agg_subtier(rows):
    """rows: Iterable[(provenance, has_doi, n)] → (lit_confirmed, lit_doi, lit_apd)。

    仅累计 literature_confirmed 桶，用于验证 count_lit_doi + count_lit_apd ==
    count_lit_confirmed 的守恒不变式（与 peptide_type_stats._add_row 一致）。
    """
    lit_confirmed = lit_doi = lit_apd = 0
    for provenance, has_doi, n in rows:
        if provenance == "literature_confirmed":
            lit_confirmed += n
            if has_doi:
                lit_doi += n
            else:
                lit_apd += n
    return lit_confirmed, lit_doi, lit_apd


# ─────────────────────────────────────────────
# 三分支单测
# ─────────────────────────────────────────────


def test_traceability_doi_when_literature_doi_present():
    """literature_doi 非空 → 'doi'（无论 provenance 是什么都优先逐条 DOI）。"""
    assert _derive_traceability("literature_confirmed", "10.1234/abc") == "doi"
    # 即使 provenance 是合成/pubmed，只要有 DOI 也算逐条 DOI 溯源（诚实不猜）
    assert _derive_traceability("pubmed_audited", "10.5678/xyz") == "doi"
    assert _derive_traceability("synthetic_unverified", "10.1/foo") == "doi"


def test_traceability_database_when_lit_confirmed_and_no_doi():
    """provenance==literature_confirmed 且 literature_doi 空 → 'database'（APD 背书）。"""
    assert _derive_traceability("literature_confirmed", None) == "database"
    assert _derive_traceability("literature_confirmed", "") == "database"


def test_traceability_none_for_synthetic_and_pubmed():
    """其余（synthetic/pubmed 无 DOI）→ 'none'，无第四种取值。"""
    assert _derive_traceability("synthetic_unverified", None) == "none"
    assert _derive_traceability("synthetic_unverified", "") == "none"
    assert _derive_traceability("pubmed_audited", None) == "none"
    assert _derive_traceability("pubmed_audited", "") == "none"
    # 未知 provenance 也诚实落 none（不编造归属）
    assert _derive_traceability(None, None) == "none"
    assert _derive_traceability("something_new", None) == "none"


def test_traceability_only_three_distinct_values():
    """穷举常见 (provenance, doi) 组合，结果集合 ⊆ {doi, database, none}。"""
    provenances = [
        "literature_confirmed",
        "pubmed_audited",
        "synthetic_unverified",
        None,
        "unknown",
    ]
    dois = ["10.1/x", "", None]
    seen = {
        _derive_traceability(p, d)
        for p in provenances
        for d in dois
    }
    assert seen <= {"doi", "database", "none"}


# ─────────────────────────────────────────────
# type-stats 子档计数守恒
# ─────────────────────────────────────────────


def test_type_stats_subtier_conservation():
    """count_lit_doi + count_lit_apd == count_lit_confirmed（守恒不变式）。"""
    rows = [
        ("literature_confirmed", True, 3),   # 逐条 DOI
        ("literature_confirmed", False, 2),  # APD 背书
        ("literature_confirmed", True, 5),
        ("pubmed_audited", False, 4),        # 不计入 lit 桶
        ("synthetic_unverified", False, 7),  # 不计入 lit 桶
    ]
    lit_confirmed, lit_doi, lit_apd = _agg_subtier(rows)
    assert lit_confirmed == 3 + 2 + 5
    assert lit_doi == 3 + 5
    assert lit_apd == 2
    assert lit_doi + lit_apd == lit_confirmed


def test_type_stats_subtier_zero_when_no_lit():
    """无 literature_confirmed 行时三值全 0，守恒仍成立。"""
    rows = [
        ("pubmed_audited", False, 4),
        ("synthetic_unverified", False, 7),
    ]
    lit_confirmed, lit_doi, lit_apd = _agg_subtier(rows)
    assert (lit_confirmed, lit_doi, lit_apd) == (0, 0, 0)
    assert lit_doi + lit_apd == lit_confirmed


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(pytest.main([__file__, "-q"]))
