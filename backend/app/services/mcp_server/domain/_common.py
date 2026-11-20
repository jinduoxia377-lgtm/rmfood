"""MCP 领域查询内核 · 公共助手

约定（照蓝图 §A2）：
- 内核是 async 纯函数层，首参 db（AsyncSession），由 adapter 注入；内核不自建 engine/session。
- 顶层/每条返回带 ``_source="db"``；宁缺毋滥——查不到返回 [] 或 {"error":...}，绝不编造。
- 内核不吞异常：DB 异常/超时由 adapter 统一 ``asyncio.wait_for(DB_TIMEOUT_S)`` 降级。
"""
from __future__ import annotations

from typing import Any, Iterable, Optional

DB_SOURCE = "db"

# 暴露给 MCP 工具描述的固定免责说明（网络药理关联类工具共用）
NETWORK_PHARMACO_DISCLAIMER = "网络药理关联为计算预测结果，仅供研究参考，非临床诊断依据。"


def clamp_limit(v: Any, default: int = 20, max_: int = 100) -> int:
    """limit 轻防御 clamp。参数类型校验放 adapter 层，内核只 clamp。"""
    try:
        n = int(v)
    except (TypeError, ValueError):
        return default
    if n < 1:
        return default
    return min(n, max_)


def clamp_float(v: Any) -> Optional[float]:
    """可选 float 安全转换，非法返回 None（不做硬校验，交 adapter）。"""
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def clamp_int(v: Any) -> Optional[int]:
    """可选 int 安全转换，非法返回 None。"""
    if v is None:
        return None
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def row_to_dict(row: Any) -> dict:
    """ORM row → dict（getattr 安全取值），跳过私有/关系属性。"""
    if row is None:
        return {}
    if isinstance(row, dict):
        return dict(row)
    return {k: getattr(row, k) for k in row.__table__.columns.keys()}


def with_source(record: dict, source: str = DB_SOURCE) -> dict:
    """给单条记录补 _source。"""
    out = dict(record)
    out.setdefault("_source", source)
    return out


def list_with_source(records: Iterable[dict], source: str = DB_SOURCE) -> list[dict]:
    """给列表每条补 _source。"""
    return [with_source(dict(r), source) for r in records]


def clean_pmid(raw: Any) -> Optional[str]:
    """清洗 pubmed_id：DB 里是 '22944069.0' 这类带 .0 的字符串，规范成纯 PMID。

    非法/空返回 None（宁缺毋滥，不编造 PMID）。
    """
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if s.endswith(".0"):
        s = s[:-2]
    # 只保留数字（PMID 本质是数字）
    digits = "".join(ch for ch in s if ch.isdigit())
    return digits or None
