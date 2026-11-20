"""
MCP 工具处理器

将 MCP 工具名称映射到实际的数据查询逻辑。
所有查询都是只读的，不修改数据库状态。
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List

logger = logging.getLogger(__name__)


async def handle_tool_call(db, tool_name: str, args: Dict[str, Any]) -> Any:
    """
    路由 MCP 工具调用到对应的查询函数。
    """
    handlers = {
        "list_formulas": _list_formulas,
        "get_formula": _get_formula,
        "search_formulas": _search_formulas,
        "search_herbs": _search_herbs,
        "get_ingredient": _get_ingredient,
        "list_ingredients": _list_ingredients,
        "check_compliance": _check_compliance,
        "check_contraindications": _check_contraindications,
        "calculate_cost": _calculate_cost,
        "get_stability_prediction": _get_stability_prediction,
        "get_batch": _get_batch,
        "trace_batch_ingredients": _trace_batch_ingredients,
        "trace_ingredient_forward": _trace_ingredient_forward,
        "list_samples": _list_samples,
        "get_sample_result": _get_sample_result,
        "list_doe_runs": _list_doe_runs,
        "get_doe_model": _get_doe_model,
        "list_organizations": _list_organizations,
        "get_organization": _get_organization,
        "search_knowledge_graph": _search_knowledge_graph,
        "get_erb_property": _get_erb_property,
        "search_literature": _search_literature,
        "get_compound": _get_compound,
        "get_compound_diseases": _get_compound_diseases,
        "search_compounds": _search_compounds,
        "search_compounds_by_herb": _search_compounds_by_herb,
        "search_herbs_by_disease": _search_herbs_by_disease,
        "get_herb_diseases": _get_herb_diseases,
        "get_herb_network": _get_herb_network,
    }

    handler = handlers.get(tool_name)
    if handler is None:
        raise KeyError(tool_name)

    return await handler(db, args)


# ═══════════════════════════════════════════
# 配方查询
# ═══════════════════════════════════════════

async def _list_formulas(db, args: Dict) -> List[Dict]:
    """列出配方"""
    from sqlalchemy import select

    from app.models.formula import Formula

    org_id = args.get("organization_id")
    status = args.get("status")
    limit = args.get("limit", 20)

    stmt = select(Formula)
    if org_id is not None:
        stmt = stmt.where(Formula.organization_id == org_id)
    if status:
        stmt = stmt.where(Formula.status == status)
    stmt = stmt.order_by(Formula.updated_at.desc()).limit(limit)

    rows = list(db.execute(stmt).scalars().all())
    return [
        {
            "id": r.id,
            "name": r.name,
            "status": r.status,
            "category": r.category,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


async def _get_formula(db, args: Dict) -> Dict:
    """获取配方详情。

    原实现用同步 db.execute（对 AsyncSession 会抛 AttributeError，从未能工作）；
    已迁到领域内核 domain/formula.py（正确 await + 组成药材查询），修 bug 后返回结构不变。
    """
    from app.services.mcp_server.domain import formula

    formula_id = args["formula_id"]
    row, ing_rows = await formula.find_formula(db, formula_id=formula_id)
    if not row:
        return {"error": f"Formula {formula_id} not found"}

    ingredients = [
        {
            "ingredient_id": r.id,
            "name": r.name,
            "amount": r.amount,
            "unit": r.unit,
            "percentage": r.percentage,
        }
        for r in ing_rows
    ]
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "status": row.status,
        "category": row.category,
        "ingredients": ingredients or [],
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


async def _search_formulas(db, args: Dict) -> List[Dict]:
    """搜索配方。

    原实现用同步 db.execute（对 AsyncSession 会抛 AttributeError，从未能工作）；
    已迁到领域内核 domain/formula.py（正确 await），修 bug 后返回结构不变。
    """
    from app.services.mcp_server.domain import formula

    query = args.get("query", "")
    limit = args.get("limit", 10)

    rows = await formula.find_formulas_by_keyword(db, query=query, limit=limit)
    return [
        {"id": r.id, "name": r.name, "category": r.category, "status": r.status}
        for r in rows
    ]


# ═══════════════════════════════════════════
# 药材/食材查询
# ═══════════════════════════════════════════

async def _search_herbs(db, args: Dict) -> List[Dict]:
    """搜索药材/食材（按中文名/英文名模糊匹配）。

    字段映射对齐真实模型 app/models/food_material.py（与 stdio 版
    app/mcp_server/tools.py 保持一致）：
    - 名称 = ``name_cn``（中文名，非空）；另有 ``name_en``（英文名）。
    - 模型**无 pinyin 列**，故拼音搜索受限（原 ``FoodMaterial.pinyin`` 会抛
      AttributeError）；如需拼音检索需新增数据列。
    - 返回 key 保持兼容：``name`` 取 name_cn 值、``toxicity`` 取 toxicity_class 值；
      原恒为 None 的 pinyin/property/flavor 不再返回（属误导）。
    - db 为 AsyncSession（api.py 经 get_db 注入），``execute`` 必须 await。
    - 查询逻辑已迁到领域内核 domain/food_material.py（消除双实现）；此处只做字段映射。
    """
    from app.services.mcp_server.domain import food_material

    query = args.get("query", "")
    limit = args.get("limit", 20)

    rows = await food_material.find_herbs_by_keyword(db, query=query, limit=limit)
    return [
        {
            "id": r.id,
            "name": r.name_cn,
            "name_en": getattr(r, "name_en", None),
            "category": getattr(r, "category", None),
            "food_homology": getattr(r, "food_homology", None),
            "toxicity": getattr(r, "toxicity_class", None),
            "effects": getattr(r, "effects", None) or [],
        }
        for r in rows
    ]


async def _get_ingredient(db, args: Dict) -> Dict:
    """获取食材详情（按 id 或中文名）。

    字段映射对齐真实模型：``name_cn`` / ``category`` / ``toxicity_class`` /
    ``effects``(数组) / ``food_homology`` / ``safe_dose_min-max`` /
    ``contraindications`` / ``indications``。模型**无** pinyin / property(四气) /
    flavor(五味) / meridian(归经)，不再返回这些恒为 None 的误导性 key。
    返回 key 保持兼容：``name`` 取 name_cn 值、``toxicity`` 取 toxicity_class 值。
    db 为 AsyncSession，``execute`` 必须 await。
    查询逻辑已迁到领域内核 domain/food_material.py（消除双实现）；此处只做字段映射。
    """
    from app.services.mcp_server.domain import food_material

    ingredient_id = args.get("ingredient_id")
    name = args.get("name")

    row = await food_material.find_ingredient(
        db, ingredient_id=ingredient_id, name=name
    )

    if not row:
        return {"error": "Ingredient not found"}

    return {
        "id": row.id,
        "name": row.name_cn,
        "name_en": getattr(row, "name_en", None),
        "category": getattr(row, "category", None),
        "food_homology": getattr(row, "food_homology", None),
        "toxicity": getattr(row, "toxicity_class", None),
        "effects": getattr(row, "effects", None) or [],
        "indications": getattr(row, "indications", None),
        "safe_dose_min": getattr(row, "safe_dose_min", None),
        "safe_dose_max": getattr(row, "safe_dose_max", None),
        "contraindications": getattr(row, "contraindications", None) or [],
    }


async def _list_ingredients(db, args: Dict) -> List[Dict]:
    """列出食材（支持按药食同源/分类筛选）。

    字段映射对齐真实模型。原实现按 ``FoodMaterial.property``（性味）筛选会抛
    AttributeError——模型**无该列**；改为按 ``food_homology``（药食同源布尔，
    本工具定位即"药食同源食材"）与 ``category`` 筛选。旧 ``property`` 参数若仍
    传入则**忽略不报错**（保持向后兼容），并在 tool schema 层同步替换为
    ``food_homology``（见 __init__.py registry）。
    db 为 AsyncSession，``execute`` 必须 await。
    """
    from sqlalchemy import select

    from app.models.food_material import FoodMaterial

    food_homology = args.get("food_homology")
    category_filter = args.get("category")
    limit = args.get("limit", 50)

    stmt = select(FoodMaterial)
    if food_homology is not None:
        # 容忍字符串 "true"/"false"（来自查询串/宽松客户端）
        if isinstance(food_homology, str):
            food_homology = food_homology.strip().lower() in ("true", "1", "yes")
        stmt = stmt.where(FoodMaterial.food_homology == bool(food_homology))
    if category_filter:
        stmt = stmt.where(FoodMaterial.category == category_filter)
    stmt = stmt.limit(limit)

    result = await db.execute(stmt)
    rows = list(result.scalars().all())
    return [
        {
            "id": r.id,
            "name": r.name_cn,
            "category": getattr(r, "category", None),
            "food_homology": getattr(r, "food_homology", None),
        }
        for r in rows
    ]


# ═══════════════════════════════════════════
# 合规检查
# ═══════════════════════════════════════════

async def _check_compliance(db, args: Dict) -> Dict:
    """检查配方合规性"""
    from app.services.ai_models.safety_checker import SafetyCheckerService

    checker = SafetyCheckerService()

    formula_id = args.get("formula_id")
    ingredients = args.get("ingredients")

    if formula_id and not ingredients:
        # 从公式获取成分
        from sqlalchemy import select

        from app.models.formula import Formula
        formula = db.execute(select(Formula).where(Formula.id == formula_id)).scalar_one_or_none()
        if formula:
            ingredients = formula.ingredients or []

    if not ingredients:
        return {"error": "No ingredients provided"}

    result = checker.check_formula(ingredients)
    return {
        "formula_id": formula_id,
        "is_compliant": result.get("is_compliant", False),
        "violations": result.get("violations", []),
        "warnings": result.get("warnings", []),
    }


async def _check_contraindications(db, args: Dict) -> Dict:
    """检查十八反十九畏"""
    from app.services.ai_models.safety_checker import SafetyCheckerService

    checker = SafetyCheckerService()
    ingredients = args.get("ingredients", [])

    result = checker.check_contraindications(ingredients)
    return result


# ═══════════════════════════════════════════
# 成本计算
# ═══════════════════════════════════════════

async def _calculate_cost(db, args: Dict) -> Dict:
    """计算批次成本"""
    from app.services.fact_engine.engine import FactEngine

    engine = FactEngine()
    formula_id = args.get("formula_id")
    batch_size_kg = args.get("batch_size_kg", 1.0)

    if not formula_id:
        return {"error": "formula_id is required"}

    # 获取配方成分
    from sqlalchemy import select

    from app.models.formula import Formula
    formula = db.execute(select(Formula).where(Formula.id == formula_id)).scalar_one_or_none()
    if not formula:
        return {"error": f"Formula {formula_id} not found"}

    ingredients = formula.ingredients or []
    result = engine.calculate_cost(ingredients, batch_size_kg)
    return result


# ═══════════════════════════════════════════
# 稳定性预测
# ═══════════════════════════════════════════

async def _get_stability_prediction(db, args: Dict) -> Dict:
    """获取稳定性预测"""
    from app.services.ai_models.stability_model import ArrheniusStabilityModelService

    model = ArrheniusStabilityModelService()
    formula_id = args.get("formula_id")
    storage_temp = args.get("storage_temp_c", 25.0)
    months = args.get("months", 24)

    if not formula_id:
        return {"error": "formula_id is required"}

    from sqlalchemy import select

    from app.models.formula import Formula
    formula = db.execute(select(Formula).where(Formula.id == formula_id)).scalar_one_or_none()
    if not formula:
        return {"error": f"Formula {formula_id} not found"}

    ingredients = formula.ingredients or []
    result = await model.predict(
        ingredients=ingredients,
        storage_temp=storage_temp,
        months_to_predict=months,
    )
    return result


# ═══════════════════════════════════════════
# 批次追溯
# ═══════════════════════════════════════════

async def _get_batch(db, args: Dict) -> Dict:
    """获取批记录"""
    from sqlalchemy import select

    from app.models.batch_record import Batch

    batch_id = args["batch_id"]
    row = db.execute(select(Batch).where(Batch.id == batch_id)).scalar_one_or_none()
    if not row:
        return {"error": f"Batch {batch_id} not found"}

    return {
        "id": row.id,
        "batch_code": row.batch_code,
        "formula_id": row.formula_id,
        "status": row.status,
        "target_weight_kg": row.target_weight_kg,
        "actual_weight_kg": row.actual_weight_kg,
        "yield_rate": row.yield_rate,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


async def _trace_batch_ingredients(db, args: Dict) -> List[Dict]:
    """反向追溯：批次的原料"""
    from sqlalchemy import select

    from app.models.batch_record import Batch
    from app.models.ingredient_lot import IngredientLot

    batch_id = args["batch_id"]
    batch = db.execute(select(Batch).where(Batch.id == batch_id)).scalar_one_or_none()
    if not batch:
        return [{"error": f"Batch {batch_id} not found"}]

    # 简化：返回与该批次相关的原料批号
    stmt = (
        select(IngredientLot)
        .where(IngredientLot.organization_id == batch.organization_id)
        .limit(50)
    )
    lots = list(db.execute(stmt).scalars().all())
    return [
        {
            "lot_id": lot.id,
            "ingredient_name": lot.ingredient_name,
            "supplier_lot": lot.supplier_lot_number,
            "received_qty_kg": lot.received_qty_kg,
            "status": lot.status,
        }
        for lot in lots
    ]


async def _trace_ingredient_forward(db, args: Dict) -> List[Dict]:
    """正向追溯：原料用到哪些批次"""
    lot_id = args["lot_id"]
    # Simplified: return batches using this lot
    return [{"lot_id": lot_id, "note": "Forward trace requires batch_ingredient_lots join table"}]


# ═══════════════════════════════════════════
# 样品与测试
# ═══════════════════════════════════════════

async def _list_samples(db, args: Dict) -> List[Dict]:
    """列出样品"""
    from sqlalchemy import select

    from app.models.sample import Sample

    batch_id = args.get("batch_id")
    stmt = select(Sample)
    if batch_id:
        stmt = stmt.where(Sample.batch_id == batch_id)
    stmt = stmt.limit(50)
    rows = list(db.execute(stmt).scalars().all())
    return [
        {
            "id": r.id,
            "sample_code": r.sample_code,
            "batch_id": r.batch_id,
            "test_type": getattr(r, "test_type", None),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


async def _get_sample_result(db, args: Dict) -> Dict:
    """获取样品测试结果"""
    from sqlalchemy import select

    from app.models.test_report import TestReport

    sample_id = args["sample_id"]
    row = db.execute(select(TestReport).where(TestReport.sample_id == sample_id)).scalar_one_or_none()
    if not row:
        return {"error": f"Test report for sample {sample_id} not found"}

    return {
        "sample_id": row.sample_id,
        "test_results": row.test_results or {},
        "conclusion": row.conclusion,
        "tested_at": row.tested_at.isoformat() if row.tested_at else None,
    }


# ═══════════════════════════════════════════
# 实验设计
# ═══════════════════════════════════════════

async def _list_doe_runs(db, args: Dict) -> List[Dict]:
    """列出 DOE 运行"""
    return [{"note": "DOE runs are ephemeral; use POST /api/v1/doe/* endpoints directly"}]


async def _get_doe_model(db, args: Dict) -> Dict:
    """获取 DOE 拟合模型"""
    run_id = args["run_id"]
    return {"note": f"DOE model for run {run_id} must be retrieved from in-memory state"}


# ═══════════════════════════════════════════
# 组织
# ═══════════════════════════════════════════

async def _list_organizations(db, args: Dict) -> List[Dict]:
    """列出组织"""
    from sqlalchemy import select

    from app.models.organization import Organization

    rows = list(db.execute(select(Organization).limit(50)).scalars().all())
    return [{"id": r.id, "name": r.name, "created_at": r.created_at.isoformat() if r.created_at else None} for r in rows]


async def _get_organization(db, args: Dict) -> Dict:
    """获取组织详情"""
    from sqlalchemy import select

    from app.models.organization import Organization

    org_id = args["organization_id"]
    row = db.execute(select(Organization).where(Organization.id == org_id)).scalar_one_or_none()
    if not row:
        return {"error": f"Organization {org_id} not found"}
    return {"id": row.id, "name": row.name}


# ═══════════════════════════════════════════
# 知识图谱
# ═══════════════════════════════════════════

async def _search_knowledge_graph(db, args: Dict) -> List[Dict]:
    """搜索知识图谱。

    原实现 import 了不存在的 KnowledgeGraphNode（会 ImportError，从未能工作）；
    已迁到领域内核 domain/knowledge_graph.py（正确模型 KGNode/KGEdge），修 bug。
    返回结构对齐 stdio 版（id/node_type/node_label/properties/source_system/edges）。
    """
    from app.services.mcp_server.domain import knowledge_graph

    query = args.get("query", "")
    node_type = args.get("node_type")
    limit = args.get("limit", 20)

    return await knowledge_graph.search_nodes_with_edges(
        db, query=query, node_type=node_type, limit=limit
    )


async def _get_erb_property(db, args: Dict) -> Dict:
    """获取药材性味归经"""
    name = args.get("name", "")
    from sqlalchemy import select

    from app.models.food_material import FoodMaterial

    row = db.execute(select(FoodMaterial).where(FoodMaterial.name == name)).scalar_one_or_none()
    if not row:
        return {"error": f"He herb '{name}' not found"}

    return {
        "name": row.name,
        "property": getattr(row, "property", None),      # 四气：寒/凉/平/温/热
        "flavor": getattr(row, "flavor", None),           # 五味：酸/苦/甘/辛/咸
        "meridian": getattr(row, "meridian", None),        # 归经
        "toxicity": getattr(row, "toxicity", None),        # 毒性
        "functions": getattr(row, "functions", None),      # 功效
    }


# ═══════════════════════════════════════════
# 文献检索（PubMed，复用平台原生适配器）
# ═══════════════════════════════════════════

async def _search_literature(db, args: Dict) -> Dict:
    """检索 PubMed 文献（复用 app/services/ai/rag/pubmed_adapter.py）。

    只读、不碰 DB（PubMed 走真实 E-utilities）。每条结果带 source=pubmed 标注，
    宁缺毋滥：适配器返回空/异常时返回友好提示，不编造文献。
    """
    query = str(args.get("query", "")).strip()
    if not query:
        return {"error": "参数 query 不能为空", "query": "", "results": [], "source": "pubmed"}

    try:
        max_results = max(1, min(int(args.get("max_results", 5) or 5), 20))
    except (TypeError, ValueError):
        max_results = 5

    try:
        from app.services.ai.rag.pubmed_adapter import get_pubmed_adapter

        adapter = get_pubmed_adapter()
        papers = await adapter.search(query, max_results=max_results)
    except Exception as exc:  # noqa: BLE001 - 网络不可达/适配器异常，友好降级不崩
        logger.warning("search_literature PubMed 检索失败: %s", exc)
        return {
            "error": f"PubMed 检索失败：{type(exc).__name__} {str(exc)[:200]}",
            "query": query,
            "results": [],
            "source": "pubmed",
        }

    results = [
        {
            "pmid": p.get("pmid"),
            "title": p.get("title"),
            "abstract_snippet": (p.get("abstract") or "")[:300] or None,
            "doi": p.get("doi") or None,
            "journal": p.get("journal") or None,
            "year": p.get("year") or None,
            "authors": p.get("authors") or [],
            "source": "pubmed",
        }
        for p in papers
    ]
    return {
        "query": query,
        "count": len(results),
        "results": results,
        "source": "pubmed",
    }


# ═══════════════════════════════════════════
# 领域查询（化合物 TCMSP / 药食-疾病 rmchm）
# 只做取值→调领域内核→返回；宁缺毋滥、_source 标注由内核保证。
# ═══════════════════════════════════════════

async def _get_compound(db, args: Dict) -> Any:
    from app.services.mcp_server.domain import compounds

    return await compounds.get_compound(
        db,
        compound_id=args.get("compound_id"),
        name=args.get("name"),
    )


async def _get_compound_diseases(db, args: Dict) -> Any:
    """compound→target→disease 链路（TCMSP 计算预测关联，非临床验证）。"""
    from app.services.mcp_server.domain import compound_disease

    return await compound_disease.get_compound_diseases(
        db,
        compound_id=args.get("compound_id"),
        name=args.get("name"),
        limit=args.get("limit", 30),
    )


async def _search_compounds(db, args: Dict) -> Any:
    from app.services.mcp_server.domain import compounds

    return await compounds.search_compounds(
        db,
        query=args.get("query", ""),
        min_ob=args.get("min_ob"),
        limit=args.get("limit", 20),
    )


async def _search_compounds_by_herb(db, args: Dict) -> Any:
    from app.services.mcp_server.domain import compounds

    return await compounds.search_compounds_by_herb(
        db,
        herb_name_cn=args.get("herb_name_cn"),
        herb_id=args.get("herb_id"),
        min_ob=args.get("min_ob"),
        limit=args.get("limit", 20),
    )


async def _search_herbs_by_disease(db, args: Dict) -> Any:
    from app.services.mcp_server.domain import herb_disease

    return await herb_disease.search_herbs_by_disease(
        db,
        disease=args.get("disease", ""),
        food_homology_only=bool(args.get("food_homology_only", True)),
        limit=args.get("limit", 20),
    )


async def _get_herb_diseases(db, args: Dict) -> Any:
    from app.services.mcp_server.domain import herb_disease

    return await herb_disease.get_herb_diseases(
        db,
        name_cn=args.get("name_cn"),
        rmchm_id=args.get("rmchm_id"),
        limit=args.get("limit", 50),
    )


async def _get_herb_network(db, args: Dict) -> Any:
    from app.services.mcp_server.domain import herb_disease

    return await herb_disease.get_herb_network(
        db,
        name_cn=args.get("name_cn"),
        rmchm_id=args.get("rmchm_id"),
        limit=args.get("limit", 20),
    )
