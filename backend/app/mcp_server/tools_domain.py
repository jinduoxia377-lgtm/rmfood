"""stdio MCP · 领域查询工具适配器（化合物 TCMSP + 药食-疾病 rmchm）

照 tools_pharmaco.py 模式：薄 adapter 只做「参数提取 → wait_for(内核, DB_TIMEOUT_S)
→ 渲染 text」。宁缺毋滥 + _source 标注 + 网络药理免责。查不到/超时诚实降级，不编造。

真正查询逻辑在 app/services/mcp_server/domain/（两形态共享内核）。
"""
from __future__ import annotations

import asyncio
from typing import Any

from app.mcp_server import db as mcp_db
from app.services.mcp_server.domain import compound_disease, compounds, herb_disease
from app.services.mcp_server.domain._common import NETWORK_PHARMACO_DISCLAIMER

DB_TIMEOUT_S = 3.0

TOOL_DEFINITIONS_DOMAIN: list[dict[str, Any]] = [
    # ── 化合物（TCMSP）──
    {
        "name": "get_compound",
        "description": "按 ID 或名称获取单个化合物详情：分子式、分子量、SMILES、OB%、DL、logP、TPSA 及来源。数据来自 TCMSP。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "compound_id": {"type": "integer", "description": "化合物 ID（与 name 二选一）"},
                "name": {"type": "string", "description": "化合物名称（如 preskimmianine）"},
            },
        },
    },
    {
        "name": "get_compound_diseases",
        "description": "按化合物查询其关联疾病（compound→target→disease 两跳链路），返疾病名/靶点/置信度。"
                       "⚠️TCMSP 计算预测关联，非临床验证疗效。当前仅覆盖麻黄(Mahuang)小样，非麻黄化合物返回空。"
                       + NETWORK_PHARMACO_DISCLAIMER,
        "inputSchema": {
            "type": "object",
            "properties": {
                "compound_id": {"type": "integer", "description": "tcm_compounds 化合物 ID（与 name 二选一）"},
                "name": {"type": "string", "description": "化合物名称或 TCMSP MOL_ID（如 MOL006268）"},
                "limit": {"type": "integer", "description": "疾病数上限（默认30）"},
            },
        },
    },
    {
        "name": "search_compounds",
        "description": "按名称关键词搜索化合物，可按 OB% 下限过滤（网络药理常用 OB%≥30），按 OB% 降序。数据来自 TCMSP。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "化合物名称关键词"},
                "min_ob": {"type": "number", "description": "OB% 下限过滤，如 30"},
                "limit": {"type": "integer", "description": "返回上限（默认20）"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "search_compounds_by_herb",
        "description": "按药材查询其活性成分（化合物）含含量%，按 OB% 降序。用于方解。数据来自 TCMSP。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "herb_name_cn": {"type": "string", "description": "药材中文名（如 甘草）"},
                "herb_id": {"type": "integer", "description": "tcm_herbs 药材 ID"},
                "min_ob": {"type": "number", "description": "OB% 下限过滤"},
                "limit": {"type": "integer", "description": "返回上限（默认20）"},
            },
        },
    },
    # ── 药食-疾病（rmchm）──
    {
        "name": "search_herbs_by_disease",
        "description": "按疾病查询相关药食同源药材（默认只返食药同源），返回性味归经/功能主治。用于配方选材。"
                       + NETWORK_PHARMACO_DISCLAIMER,
        "inputSchema": {
            "type": "object",
            "properties": {
                "disease": {"type": "string", "description": "疾病关键词，中英皆可（如 心律失常/arrhythmia）"},
                "food_homology_only": {"type": "boolean", "description": "只返食药同源（默认true）"},
                "limit": {"type": "integer", "description": "返回上限（默认20）"},
            },
            "required": ["disease"],
        },
    },
    {
        "name": "get_herb_diseases",
        "description": "按药材查询其关联疾病列表。"
                       + NETWORK_PHARMACO_DISCLAIMER,
        "inputSchema": {
            "type": "object",
            "properties": {
                "name_cn": {"type": "string", "description": "药材中文名（如 白果）"},
                "rmchm_id": {"type": "string", "description": "rmchm 药材 ID"},
                "limit": {"type": "integer", "description": "疾病数上限（默认50）"},
            },
        },
    },
    {
        "name": "get_herb_network",
        "description": "获取药材的化合物-靶点-疾病三元组网络（方解机理支撑）。"
                       + NETWORK_PHARMACO_DISCLAIMER,
        "inputSchema": {
            "type": "object",
            "properties": {
                "name_cn": {"type": "string", "description": "药材中文名（如 白果）"},
                "rmchm_id": {"type": "string", "description": "rmchm 药材 ID"},
                "limit": {"type": "integer", "description": "化合物/靶点上限（默认20）"},
            },
        },
    },
]

_TOOL_NAMES_DOMAIN = {t["name"] for t in TOOL_DEFINITIONS_DOMAIN}


# ── 渲染助手 ──
def _fmt_compound(c: dict) -> str:
    parts = [f"• {c.get('name') or '?'}"]
    if c.get("compound_id") is not None:
        parts.append(f"ID={c['compound_id']}")
    if c.get("molecular_formula"):
        parts.append(f"分子式={c['molecular_formula']}")
    if c.get("molecular_weight") is not None:
        parts.append(f"MW={c['molecular_weight']}")
    if c.get("ob_percent") is not None:
        parts.append(f"OB%={round(c['ob_percent'], 2)}")
    if c.get("dl_value") is not None:
        parts.append(f"DL={round(c['dl_value'], 3)}")
    if c.get("logp") is not None:
        parts.append(f"logP={round(c['logp'], 2)}")
    if c.get("tpsa") is not None:
        parts.append(f"TPSA={round(c['tpsa'], 1)}")
    if c.get("content_percent") is not None:
        parts.append(f"含量%={round(c['content_percent'], 3)}")
    if c.get("smiles"):
        parts.append(f"SMILES={c['smiles']}")
    if c.get("source"):
        parts.append(f"source={c['source']}")
    return "  " + " | ".join(parts)


def _fmt_herb(h: dict) -> str:
    tag = "食药同源" if h.get("is_food_homology") else ""
    tox = "有毒性" if h.get("is_toxic") else ""
    parts = [f"• {h.get('name_cn') or '?'}"]
    if h.get("name_latin"):
        parts.append(f"({h['name_latin']})")
    if tag:
        parts.append(f"[{tag}]")
    if tox:
        parts.append(f"[{tox}]")
    if h.get("nature_cn"):
        parts.append(f"性={h['nature_cn']}")
    if h.get("meridians_cn"):
        parts.append(f"归经={h['meridians_cn']}")
    if h.get("ob_percent") is not None:
        parts.append(f"OB%={round(h['ob_percent'], 1)}")
    if h.get("function_cn"):
        parts.append(f"主治={str(h['function_cn'])[:60]}")
    return "  " + " ".join(parts)


def _render_list(title: str, items: list[dict], render, empty_msg: str, disclaimer: str = "") -> str:
    if not items:
        return empty_msg + (f"\n{disclaimer}" if disclaimer else "")
    lines = [title]
    for it in items:
        lines.append(render(it))
    if disclaimer:
        lines.append(f"\n{disclaimer}")
    lines.append("（参考数据，非诊疗依据）")
    return "\n".join(lines)


def _render_single(title: str, rec: dict | None, render, empty_msg: str, disclaimer: str = "") -> str:
    if rec is None:
        return empty_msg + (f"\n{disclaimer}" if disclaimer else "")
    lines = [title, render(rec)]
    if disclaimer:
        lines.append(f"\n{disclaimer}")
    lines.append("（参考数据，非诊疗依据）")
    return "\n".join(lines)


# ── 真实查询（内核 + 超时）──
async def _q_get_compound(compound_id, name):
    async with mcp_db.db_session() as session:
        return await compounds.get_compound(session, compound_id=compound_id, name=name)


async def _q_compound_diseases(compound_id, name, limit):
    async with mcp_db.db_session() as session:
        return await compound_disease.get_compound_diseases(
            session, compound_id=compound_id, name=name, limit=limit)


async def _q_search_compounds(query, min_ob, limit):
    async with mcp_db.db_session() as session:
        return await compounds.search_compounds(session, query=query, min_ob=min_ob, limit=limit)


async def _q_compounds_by_herb(herb_name_cn, herb_id, min_ob, limit):
    async with mcp_db.db_session() as session:
        return await compounds.search_compounds_by_herb(
            session, herb_name_cn=herb_name_cn, herb_id=herb_id, min_ob=min_ob, limit=limit)


async def _q_herbs_by_disease(disease, food_only, limit):
    async with mcp_db.db_session() as session:
        return await herb_disease.search_herbs_by_disease(
            session, disease=disease, food_homology_only=food_only, limit=limit)


async def _q_herb_diseases(name_cn, rmchm_id, limit):
    async with mcp_db.db_session() as session:
        return await herb_disease.get_herb_diseases(session, name_cn=name_cn, rmchm_id=rmchm_id, limit=limit)


async def _q_herb_network(name_cn, rmchm_id, limit):
    async with mcp_db.db_session() as session:
        return await herb_disease.get_herb_network(session, name_cn=name_cn, rmchm_id=rmchm_id, limit=limit)


def _text_result(text: str, is_error: bool = False) -> dict:
    return {"content": [{"type": "text", "text": text}], **({"isError": True} if is_error else {})}


async def _run(coro):
    """统一 wait_for 超时；超时/异常返回 None（adapter 降级）。"""
    try:
        return await asyncio.wait_for(coro, timeout=DB_TIMEOUT_S)
    except (asyncio.TimeoutError, Exception):
        return None


async def call_tool_domain(name: str, args: dict, tenant_id: int | None = None) -> dict:
    """执行领域查询只读工具，返回 MCP content 结构。"""
    args = args or {}
    if name not in _TOOL_NAMES_DOMAIN:
        raise KeyError(name)

    if name == "get_compound":
        cid = args.get("compound_id")
        nm = (str(args.get("name") or "").strip() or None)
        try:
            cid = int(cid) if cid is not None else None
        except (TypeError, ValueError):
            cid = None
        if cid is None and not nm:
            return _text_result("必须提供 compound_id 或 name", is_error=True)
        res = await _run(_q_get_compound(cid, nm))
        if res is None:
            return _text_result("化合物查询暂不可用（数据库连接失败/超时）。参考数据，非诊疗依据。", is_error=True)
        if "error" in res:
            return _text_result(f"{res['error']}。未返回任何推测数值。参考数据，非诊疗依据。")
        return _text_result(_render_single(f"化合物详情（{res.get('name')}）：", res, _fmt_compound, "未找到。"))

    if name == "get_compound_diseases":
        cid = args.get("compound_id")
        nm = (str(args.get("name") or "").strip() or None)
        try:
            cid = int(cid) if cid is not None else None
        except (TypeError, ValueError):
            cid = None
        if cid is None and not nm:
            return _text_result("必须提供 compound_id 或 name", is_error=True)
        res = await _run(_q_compound_diseases(cid, nm, args.get("limit", 30)))
        if res is None:
            return _text_result("化合物-疾病查询暂不可用（数据库连接失败/超时）。"
                                + compound_disease.PREDICTION_DISCLAIMER, is_error=True)
        if not res:
            return _text_result(f"未找到化合物「{nm or cid}」的关联疾病（当前仅覆盖麻黄小样）。"
                                "未返回任何推测数据。" + compound_disease.PREDICTION_DISCLAIMER)
        label = nm or f"id={cid}"
        lines = [f"化合物「{label}」关联疾病共 {len(res)} 条（compound→target→disease）："]
        for d in res[:30]:
            conf = f" conf={round(d['confidence'], 3)}" if d.get("confidence") is not None else ""
            lines.append(f"  • {d['disease']}  [靶点 {d['target']}（{d.get('target_gene') or '-'}）{conf}]")
        lines.append("\n⚠️TCMSP 计算预测关联，非临床验证疗效。")
        lines.append("（参考数据，非诊疗依据）")
        return _text_result("\n".join(lines))

    if name == "search_compounds":
        q = str(args.get("query") or "").strip()
        if not q:
            return _text_result("必须提供 query", is_error=True)
        res = await _run(_q_search_compounds(q, args.get("min_ob"), args.get("limit", 20)))
        if res is None:
            return _text_result("化合物搜索暂不可用（数据库连接失败/超时）。参考数据，非诊疗依据。", is_error=True)
        return _text_result(_render_list(f"化合物搜索「{q}」共 {len(res)} 条：", res, _fmt_compound,
                                        f"未找到匹配「{q}」的化合物。"))

    if name == "search_compounds_by_herb":
        herb = (str(args.get("herb_name_cn") or "").strip() or None)
        hid = args.get("herb_id")
        try:
            hid = int(hid) if hid is not None else None
        except (TypeError, ValueError):
            hid = None
        if hid is None and not herb:
            return _text_result("必须提供 herb_name_cn 或 herb_id", is_error=True)
        res = await _run(_q_compounds_by_herb(herb, hid, args.get("min_ob"), args.get("limit", 20)))
        if res is None:
            return _text_result("药材活性成分查询暂不可用（数据库连接失败/超时）。参考数据，非诊疗依据。", is_error=True)
        label = herb or f"herb_id={hid}"
        return _text_result(_render_list(f"药材「{label}」的活性成分共 {len(res)} 条（按 OB% 降序）：",
                                         res, _fmt_compound, f"未找到药材「{label}」的活性成分。"))

    if name == "search_herbs_by_disease":
        disease = str(args.get("disease") or "").strip()
        if not disease:
            return _text_result("必须提供 disease", is_error=True)
        food_only = bool(args.get("food_homology_only", True))
        res = await _run(_q_herbs_by_disease(disease, food_only, args.get("limit", 20)))
        if res is None:
            return _text_result("疾病-药材查询暂不可用（数据库连接失败/超时）。"
                                + NETWORK_PHARMACO_DISCLAIMER, is_error=True)
        scope = "食药同源" if food_only else "全部"
        return _text_result(_render_list(
            f"与「{disease}」相关的{scope}药材共 {len(res)} 味：", res, _fmt_herb,
            f"未找到与「{disease}」相关的药材。",
            disclaimer=NETWORK_PHARMACO_DISCLAIMER))

    if name == "get_herb_diseases":
        nm = (str(args.get("name_cn") or "").strip() or None)
        rid = (str(args.get("rmchm_id") or "").strip() or None)
        if rid is None and not nm:
            return _text_result("必须提供 name_cn 或 rmchm_id", is_error=True)
        res = await _run(_q_herb_diseases(nm, rid, args.get("limit", 50)))
        if res is None:
            return _text_result("药材-疾病查询暂不可用（数据库连接失败/超时）。"
                                + NETWORK_PHARMACO_DISCLAIMER, is_error=True)
        if not res:
            return _text_result("未找到该药材。未返回任何推测数据。" + NETWORK_PHARMACO_DISCLAIMER)
        h = res[0]
        lines = [f"药材「{h['name_cn']}」关联疾病 {h['disease_count']} 条："]
        for d in h["diseases"][:20]:
            lines.append(f"  • {d['disease_name']}")
        lines.append(f"\n{NETWORK_PHARMACO_DISCLAIMER}")
        lines.append("（参考数据，非诊疗依据）")
        return _text_result("\n".join(lines))

    if name == "get_herb_network":
        nm = (str(args.get("name_cn") or "").strip() or None)
        rid = (str(args.get("rmchm_id") or "").strip() or None)
        if rid is None and not nm:
            return _text_result("必须提供 name_cn 或 rmchm_id", is_error=True)
        res = await _run(_q_herb_network(nm, rid, args.get("limit", 20)))
        if res is None:
            return _text_result("药材网络查询暂不可用（数据库连接失败/超时）。"
                                + NETWORK_PHARMACO_DISCLAIMER, is_error=True)
        if not res:
            return _text_result("未找到该药材。未返回任何推测数据。" + NETWORK_PHARMACO_DISCLAIMER)
        h = res[0]
        lines = [f"药材「{h['name_cn']}」化合物-靶点-疾病网络："]
        lines.append(f"活性化合物（前{h['counts']['compounds']}）：")
        for c in h["compounds"]:
            ob = f" OB%={round(c['ob'], 1)}" if c.get("ob") is not None else ""
            lines.append(f"  • {c['compound_name']}{ob}")
        lines.append(f"作用靶点（前{h['counts']['targets']}）：")
        for t in h["targets"]:
            lines.append(f"  • {t['target_name']}")
        lines.append(f"关联疾病（前{h['counts']['diseases']}）：")
        for d in h["diseases"]:
            lines.append(f"  • {d}")
        lines.append(f"\n{NETWORK_PHARMACO_DISCLAIMER}")
        lines.append("（参考数据，非诊疗依据）")
        return _text_result("\n".join(lines))

    raise KeyError(name)
