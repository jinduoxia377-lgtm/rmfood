"""
Model Context Protocol (MCP) 服务器

提供只读工具集供外部 AI 助手查询 RMFOODFP 平台数据。
遵循标准 MCP 协议，通过 SSE 或 stdio 传输。
对标 FormLab 的 20+ 只读 MCP 工具。
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# MCP server 运行时状态（由 main.py 注入）
_mcp_app = None
_db_getter = None


def init_mcp_server(app, get_db):
    """注入 FastAPI app 和数据库会话工厂"""
    global _mcp_app, _db_getter
    _mcp_app = app
    _db_getter = get_db


def get_mcp_app():
    return _mcp_app


# ═══════════════════════════════════════════
# MCP 工具定义（用于 /api/v1/mcp/tools 元数据端点）
# ═══════════════════════════════════════════

MCP_TOOL_REGISTRY: List[Dict[str, Any]] = [
    # ── 配方查询 ──
    {
        "name": "list_formulas",
        "description": "列出配方，支持按组织和状态筛选",
        "input_schema": {
            "type": "object",
            "properties": {
                "organization_id": {"type": ["integer", "null"], "description": "组织 ID，null 表示全部"},
                "status": {"type": ["string", "null"], "description": "状态过滤：draft | active | archived"},
                "limit": {"type": "integer", "default": 20, "description": "返回数量上限"},
            },
            "required": [],
        },
    },
    {
        "name": "get_formula",
        "description": "获取配方详情，包括成分列表、比例、功效标签",
        "input_schema": {
            "type": "object",
            "properties": {
                "formula_id": {"type": "integer", "description": "配方 ID"},
                "include_versions": {"type": "boolean", "default": False},
            },
            "required": ["formula_id"],
        },
    },
    {
        "name": "search_formulas",
        "description": "搜索配方（按名称、功效标签、成分关键词）",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "搜索关键词"},
                "category": {"type": ["string", "null"], "description": "功效分类：sleep | immunity | digestion | etc."},
                "limit": {"type": "integer", "default": 10},
            },
            "required": ["query"],
        },
    },
    # ── 药材/食材查询 ──
    {
        "name": "search_herbs",
        "description": "搜索药食同源药材，返回性味归经和现代研究摘要",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "药材名称或关键词"},
                "limit": {"type": "integer", "default": 20},
                "include_properties": {"type": "boolean", "default": True},
            },
            "required": ["query"],
        },
    },
    {
        "name": "get_ingredient",
        "description": "获取单个药材/食材的完整信息（性味、功效、禁忌、营养成分）",
        "input_schema": {
            "type": "object",
            "properties": {
                "ingredient_id": {"type": "integer", "description": "食材 ID"},
                "name": {"type": ["string", "null"], "description": "食材名称（与 ID 二选一）"},
            },
            "required": [],
        },
    },
    {
        "name": "list_ingredients",
        "description": "列出所有药食同源食材，支持按药食同源标记/分类筛选",
        "input_schema": {
            "type": "object",
            "properties": {
                "food_homology": {"type": ["boolean", "null"], "description": "是否仅看药食同源食材：true | false（默认不过滤）"},
                "category": {"type": ["string", "null"], "description": "分类：中药材 | 食品添加剂 | 普通食品 | 保健食品"},
                "limit": {"type": "integer", "default": 50},
            },
            "required": [],
        },
    },
    # ── 合规检查 ──
    {
        "name": "check_compliance",
        "description": "检查配方是否合规（药食同源目录、十八反十九畏、GB 16740）",
        "input_schema": {
            "type": "object",
            "properties": {
                "formula_id": {"type": "integer", "description": "配方 ID"},
                "ingredients": {
                    "type": "array",
                    "items": {"type": "object", "properties": {"name": {"type": "string"}, "dosage_mg": {"type": "number"}}},
                    "description": "或手动传入成分列表",
                },
            },
            "required": [],
        },
    },
    {
        "name": "check_contraindications",
        "description": "检查十八反十九畏配伍禁忌",
        "input_schema": {
            "type": "object",
            "properties": {
                "ingredients": {"type": "array", "items": {"type": "string"}, "description": "药材名称列表"},
            },
            "required": ["ingredients"],
        },
    },
    # ── 成本计算 ──
    {
        "name": "calculate_cost",
        "description": "计算配方批次成本（含原料成本、加工成本分摊）",
        "input_schema": {
            "type": "object",
            "properties": {
                "formula_id": {"type": "integer", "description": "配方 ID"},
                "batch_size_kg": {"type": "number", "default": 1.0, "description": "批量 kg"},
            },
            "required": [],
        },
    },
    # ── 稳定性 ──
    {
        "name": "get_stability_prediction",
        "description": "获取配方稳定性预测（Arrhenius 模型）",
        "input_schema": {
            "type": "object",
            "properties": {
                "formula_id": {"type": "integer", "description": "配方 ID"},
                "storage_temp_c": {"type": "number", "default": 25.0, "description": "存储温度 °C"},
                "months": {"type": "integer", "default": 24, "description": "预测月数"},
            },
            "required": [],
        },
    },
    # ── 批次追溯 ──
    {
        "name": "get_batch",
        "description": "获取批记录详情（含原料批号、生产参数、产量）",
        "input_schema": {
            "type": "object",
            "properties": {
                "batch_id": {"type": "integer", "description": "批记录 ID"},
            },
            "required": ["batch_id"],
        },
    },
    {
        "name": "trace_batch_ingredients",
        "description": "反向追溯：该批次使用了哪些原料批号",
        "input_schema": {
            "type": "object",
            "properties": {
                "batch_id": {"type": "integer", "description": "批记录 ID"},
            },
            "required": ["batch_id"],
        },
    },
    {
        "name": "trace_ingredient_forward",
        "description": "正向追溯：该原料批号用到了哪些产品批次",
        "input_schema": {
            "type": "object",
            "properties": {
                "lot_id": {"type": "integer", "description": "原料批号 ID"},
            },
            "required": ["lot_id"],
        },
    },
    # ── 样品与测试 ──
    {
        "name": "list_samples",
        "description": "列出样品种类及测试项目",
        "input_schema": {
            "type": "object",
            "properties": {
                "batch_id": {"type": "integer", "description": "批记录 ID 筛选"},
                "test_type": {"type": ["string", "null"], "description": "测试类型：microbial | chemical | sensory"},
            },
            "required": [],
        },
    },
    {
        "name": "get_sample_result",
        "description": "获取单个样品的测试结果",
        "input_schema": {
            "type": "object",
            "properties": {
                "sample_id": {"type": "integer", "description": "样品 ID"},
            },
            "required": ["sample_id"],
        },
    },
    # ── 实验设计 ──
    {
        "name": "list_doe_runs",
        "description": "列出实验设计运行记录",
        "input_schema": {
            "type": "object",
            "properties": {
                "formula_id": {"type": "integer", "description": "配方 ID 筛选"},
                "design_type": {"type": ["string", "null"], "description": "设计类型：ccd | bbd | mixture"},
            },
            "required": [],
        },
    },
    {
        "name": "get_doe_model",
        "description": "获取实验设计的响应面拟合模型",
        "input_schema": {
            "type": "object",
            "properties": {
                "run_id": {"type": "integer", "description": "DOE 运行 ID"},
            },
            "required": ["run_id"],
        },
    },
    # ── 组织/用户 ──
    {
        "name": "list_organizations",
        "description": "列出所有组织",
        "input_schema": {
            "type": "object",
            "properties": {},
            "required": [],
        },
    },
    {
        "name": "get_organization",
        "description": "获取组织详情",
        "input_schema": {
            "type": "object",
            "properties": {
                "organization_id": {"type": "integer"},
            },
            "required": ["organization_id"],
        },
    },
    # ── 知识库 ──
    {
        "name": "search_knowledge_graph",
        "description": "在知识图谱中搜索节点和关系",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "搜索关键词"},
                "node_type": {"type": ["string", "null"], "description": "节点类型：herb | compound | pathway | symptom"},
                "limit": {"type": "integer", "default": 20},
            },
            "required": ["query"],
        },
    },
    {
        "name": "get_erb_property",
        "description": "获取药材的中医性味归经信息",
        "input_schema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "药材名称"},
            },
            "required": ["name"],
        },
    },
    # ── 文献检索（PubMed，复用平台原生适配器）──
    {
        "name": "search_literature",
        "description": "检索 PubMed 科研文献（复用平台原生 PubMed E-utilities 适配器），返回 PMID、标题、摘要片段、DOI、期刊、年份，每条带 source=pubmed 标注。用于为药材/成分/靶点查找现代科研证据。",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "检索词，支持 PubMed 高级语法，如 ginsenoside Rb1 anti-inflammatory"},
                "max_results": {"type": "integer", "default": 5, "description": "返回数量上限（1-20）"},
            },
            "required": ["query"],
        },
    },
    # ── 化合物查询（TCMSP 体系，tcm_compounds/tcm_herb_compounds）──
    {
        "name": "get_compound",
        "description": "按 ID 或名称获取单个化合物详情：分子式、分子量、SMILES、口服生物利用度 OB%、类药性 DL、logP、TPSA 及数据来源。数据来自 TCMSP 数据库。",
        "input_schema": {
            "type": "object",
            "properties": {
                "compound_id": {"type": ["integer", "null"], "description": "化合物 ID（与 name 二选一）"},
                "name": {"type": ["string", "null"], "description": "化合物名称（精确匹配，如 preskimmianine）"},
            },
            "required": [],
        },
    },
    {
        "name": "get_compound_diseases",
        "description": "⭐按化合物查询其关联疾病（compound→target→disease 两跳链路）。返回疾病名、关联靶点、置信度 confidence 及证据来源。⚠️TCMSP 计算预测关联，非临床验证疗效，仅供研究参考。当前仅覆盖麻黄(Mahuang)小样导入数据，非麻黄化合物返回空。数据来自 TCMSP 关联边。",
        "input_schema": {
            "type": "object",
            "properties": {
                "compound_id": {"type": ["integer", "null"], "description": "tcm_compounds 化合物 ID（与 name 二选一）"},
                "name": {"type": ["string", "null"], "description": "化合物名称或 TCMSP MOL_ID（如 MOL006268）"},
                "limit": {"type": "integer", "default": 30, "description": "返回疾病数上限"},
            },
            "required": [],
        },
    },
    {
        "name": "search_compounds",
        "description": "按名称关键词搜索化合物，可按口服生物利用度 OB% 下限过滤（网络药理常用 OB%≥30 筛选活性成分），按 OB% 降序。数据来自 TCMSP。",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "化合物名称关键词，如 ginsenoside"},
                "min_ob": {"type": ["number", "null"], "description": "OB% 下限过滤，如 30"},
                "limit": {"type": "integer", "default": 20, "description": "返回数量上限（1-100）"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "search_compounds_by_herb",
        "description": "⭐按药材查询其活性成分（化合物），含含量百分比，按 OB% 降序，可加 OB% 下限过滤。用于方解——分析某药材的药效物质基础。数据来自 TCMSP 药材-化合物关联。",
        "input_schema": {
            "type": "object",
            "properties": {
                "herb_name_cn": {"type": ["string", "null"], "description": "药材中文名（精确，如 甘草；与 herb_id 二选一）"},
                "herb_id": {"type": ["integer", "null"], "description": "tcm_herbs 药材 ID"},
                "min_ob": {"type": ["number", "null"], "description": "OB% 下限过滤，如 30"},
                "limit": {"type": "integer", "default": 20, "description": "返回数量上限（1-100）"},
            },
            "required": [],
        },
    },
    # ── 药食-疾病查询（rmchm 体系）──
    {
        "name": "search_herbs_by_disease",
        "description": "⭐按疾病/病症查询相关药食同源药材（默认只返回食药同源品种），返回性味归经、功能主治、OB%/DL。用于配方选材。支持中英疾病名模糊匹配。关联为网络药理计算结果，仅供研究参考，非临床诊断依据。",
        "input_schema": {
            "type": "object",
            "properties": {
                "disease": {"type": "string", "description": "疾病/病症关键词，中英皆可，如 心律失常 或 arrhythmia"},
                "food_homology_only": {"type": "boolean", "default": True, "description": "是否只返回食药同源药材（默认 true）"},
                "limit": {"type": "integer", "default": 20, "description": "返回数量上限（1-100）"},
            },
            "required": ["disease"],
        },
    },
    {
        "name": "get_herb_diseases",
        "description": "按药材查询其关联的疾病列表。返回药材基本信息（性味归经/功能主治）+ 关联疾病名列表。关联为网络药理计算结果，仅供研究参考，非临床诊断依据。",
        "input_schema": {
            "type": "object",
            "properties": {
                "name_cn": {"type": ["string", "null"], "description": "药材中文名（精确，如 白果；与 rmchm_id 二选一）"},
                "rmchm_id": {"type": ["string", "null"], "description": "rmchm 药材 ID"},
                "limit": {"type": "integer", "default": 50, "description": "返回疾病数上限"},
            },
            "required": [],
        },
    },
    {
        "name": "get_herb_network",
        "description": "获取药材的化合物-靶点-疾病三元组网络（方解机理支撑）。返回该药材的活性化合物、作用靶点、关联疾病。关联为网络药理计算结果，仅供研究参考，非临床诊断依据。",
        "input_schema": {
            "type": "object",
            "properties": {
                "name_cn": {"type": ["string", "null"], "description": "药材中文名（精确，如 白果；与 rmchm_id 二选一）"},
                "rmchm_id": {"type": ["string", "null"], "description": "rmchm 药材 ID"},
                "limit": {"type": "integer", "default": 20, "description": "化合物/靶点各返回上限"},
            },
            "required": [],
        },
    },
]


def list_tools() -> List[Dict[str, Any]]:
    """返回 MCP 工具注册表（JSON Schema 格式）"""
    return MCP_TOOL_REGISTRY


def get_tool_metadata(tool_name: str) -> Optional[Dict[str, Any]]:
    """获取单个工具的元数据"""
    for tool in MCP_TOOL_REGISTRY:
        if tool["name"] == tool_name:
            return tool
    return None


def list_all_tool_names() -> List[str]:
    """返回所有工具名称列表"""
    return [t["name"] for t in MCP_TOOL_REGISTRY]
