"""MCP 领域查询内核包

化合物查询（tcm 族，有 ORM）：compounds.py
药食-疾病查询（rmchm 族，裸 SQL）：herb_disease.py

接口约定：async def query_x(db, *, args) -> dict | list[dict]，顶层/每条带 _source="db"，
宁缺毋滥（查不到返回 [] / {"error":...}，绝不编造），内核不吞异常（adapter 统一超时降级）。
"""
from __future__ import annotations

from . import compounds, herb_disease
from ._common import (
    DB_SOURCE,
    NETWORK_PHARMACO_DISCLAIMER,
    clamp_float,
    clamp_int,
    clamp_limit,
    clean_pmid,
    list_with_source,
    row_to_dict,
    with_source,
)

__all__ = [
    "DB_SOURCE",
    "NETWORK_PHARMACO_DISCLAIMER",
    "clamp_float",
    "clamp_int",
    "clamp_limit",
    "clean_pmid",
    "list_with_source",
    "row_to_dict",
    "with_source",
    "compounds",
    "herb_disease",
]
