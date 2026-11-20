"""配方报告真实分析服务。

编排后端已有的真实分析引擎，为「生成报告」提供结构化数据：
- 协同作用：synergy_engine.SynergyEngine.analyze_synergy（两两分析，5 种机制 + 综合 SI）
- 兼容性：compatibility_checker.CompatibilityChecker.check_compatibility（4 层检测）
- 感官：sensory_engine.SensoryEvaluationEngine.evaluate（味觉/口感 profile）

诚实优先原则：
- 引擎真实算出的数据才返回；引擎知识库未收录的成分/维度明确标注 pending 或 None。
- 协同机制中依赖实测参数（Bliss 药效、PK 血药、Gibbs 热力学、Network 靶点）的，
  仅在确有数据源时计入，否则标记 data_source="pending"，不以默认常量冒充实测值。
- 味觉矩阵机制在成分收录于 taste_predictor.TASTE_DATABASE 时使用真实味觉数据。
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from itertools import combinations
from typing import Any, Dict, Iterable, List, Optional

logger = logging.getLogger(__name__)

# 协同机制类型 → 中文名（用于报告展示）
_MECHANISM_LABELS: Dict[str, str] = {
    "bliss_independence": "药效增强协同 (Bliss 独立性)",
    "pk_interaction": "药代动力学协同 (PK 互作)",
    "gibbs_stability": "结构稳定性协同 (Gibbs 自由能)",
    "network_pharmacology": "靶点通路协同 (网络药理学)",
    "taste_matrix": "感官品质协同 (味觉矩阵)",
}

# 依赖实测参数的机制（无数据源时不应计入综合 SI 的"真实"贡献）
_MECHANISMS_NEEDING_DATA = {
    "bliss_independence",
    "pk_interaction",
    "gibbs_stability",
    "network_pharmacology",
}


@dataclass
class ReportIngredient:
    """报告分析入参中的单个成分（已归一化）。"""

    name: str
    dosage: float = 0.0
    efficacy: Optional[str] = None
    role: Optional[str] = None
    amount_mg: Optional[float] = None
    percentage: Optional[float] = None

    @classmethod
    def from_dict(cls, raw: Dict[str, Any]) -> "ReportIngredient":
        name = str(raw.get("name") or raw.get("ingredient_name") or "").strip()
        dosage = _to_float(raw.get("dosage", raw.get("dosage_g", raw.get("amount_g", 0.0))))
        amount_mg = _to_float(raw.get("amount_mg"))
        percentage = _to_float(raw.get("percentage"))
        return cls(
            name=name,
            dosage=dosage if dosage is not None else 0.0,
            efficacy=raw.get("efficacy"),
            role=raw.get("role"),
            amount_mg=amount_mg,
            percentage=percentage,
        )


def _to_float(value: Any) -> Optional[float]:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _load_taste_profile(name: str) -> Optional[Dict[str, float]]:
    """从 taste_predictor 知识库加载成分真实味觉轮廓（键与 TasteType 枚举值一致）。"""
    try:
        from ..formula.taste_predictor import TASTE_DATABASE

        profile = TASTE_DATABASE.get(name)
        if profile is None and name.endswith("子"):
            profile = TASTE_DATABASE.get(name[:-1])
        return dict(profile) if profile else None
    except Exception:  # noqa: BLE001
        return None


async def _load_network_targets(name: str, db: Any) -> Optional[List[str]]:
    """从 tcm_herbs 表加载成分真实靶点（网络药理学机制数据源）。无库/无记录返回 None。"""
    if db is None:
        return None
    try:
        from sqlalchemy import select

        from ...models.external_data import TCMHerb

        result = await db.execute(select(TCMHerb).where(TCMHerb.name_cn == name))
        herb = result.scalar_one_or_none()
        if herb is None:
            return None
        targets = getattr(herb, "targets", None) or []
        if isinstance(targets, list):
            return [t.get("name") for t in targets if isinstance(t, dict) and t.get("name")]
    except Exception:  # noqa: BLE001
        return None
    return None


def _build_synergy_context(
    ing_a: ReportIngredient,
    ing_b: ReportIngredient,
    targets_a: Optional[List[str]],
    targets_b: Optional[List[str]],
) -> Dict[str, Any]:
    """构建协同分析 context：仅填入有真实数据源的部分。"""
    ctx: Dict[str, Any] = {}
    taste_a = _load_taste_profile(ing_a.name)
    taste_b = _load_taste_profile(ing_b.name)
    if taste_a or taste_b:
        taste_ctx: Dict[str, Any] = {}
        if taste_a:
            taste_ctx["taste_profile_a"] = taste_a
        if taste_b:
            taste_ctx["taste_profile_b"] = taste_b
        ctx["taste"] = taste_ctx
    network_ctx: Dict[str, Any] = {}
    if targets_a:
        network_ctx["targets_a"] = targets_a
    if targets_b:
        network_ctx["targets_b"] = targets_b
    if network_ctx:
        ctx["network"] = network_ctx
    return ctx


def _serialize_mechanism(mech: Any, has_real_source: bool) -> Dict[str, Any]:
    """序列化单个协同机制得分，标注其数据来源真实性。"""
    mech_type = getattr(getattr(mech, "mechanism_type", None), "value", None)
    needs_data = mech_type in _MECHANISMS_NEEDING_DATA
    details = getattr(mech, "details", None)
    # 无真实数据源的实测型机制：明确标注 pending，score 不作为实测结论
    if needs_data and not has_real_source:
        data_source = "pending"
        note = "缺少实测参数（药效/血药/热力学/靶点），该项为默认参数占位，非实测结论"
    elif mech_type == "taste_matrix":
        data_source = "taste_predictor" if has_real_source else "default"
        note = None if has_real_source else "成分未收录于味觉数据库，使用默认味觉特征"
    else:
        data_source = "engine"
        note = None
    return {
        "mechanism_type": mech_type,
        "mechanism_label": _MECHANISM_LABELS.get(mech_type, mech_type),
        "score": getattr(mech, "score", 0.0),
        "confidence": getattr(mech, "confidence", 0.0),
        "data_source": data_source,
        "note": note or details,
    }


async def _analyze_pair(
    engine: Any,
    ing_a: ReportIngredient,
    ing_b: ReportIngredient,
    db: Any,
) -> Dict[str, Any]:
    """分析单个成分对的协同作用。"""
    targets_a = await _load_network_targets(ing_a.name, db)
    targets_b = await _load_network_targets(ing_b.name, db)
    ctx = _build_synergy_context(ing_a, ing_b, targets_a, targets_b)

    try:
        report = engine.analyze_synergy(ing_a.name, ing_b.name, context=ctx)
    except Exception as exc:  # noqa: BLE001
        logger.warning("协同分析失败 (%s + %s): %s", ing_a.name, ing_b.name, exc)
        return {
            "ingredient_pair": [ing_a.name, ing_b.name],
            "overall_si": None,
            "dominant_mechanism": None,
            "mechanisms": [],
            "data_coverage": {
                "has_taste_data": bool(_load_taste_profile(ing_a.name) or _load_taste_profile(ing_b.name)),
                "has_network_targets": bool(targets_a or targets_b),
                "note": "协同引擎调用失败，无有效结果",
            },
            "error": str(exc),
        }

    # 判断各机制是否有真实数据源
    mechanisms_out: List[Dict[str, Any]] = []
    has_taste = bool(ctx.get("taste"))
    has_network = bool(ctx.get("network"))
    for mech in getattr(report, "mechanisms", []):
        m_type = getattr(getattr(mech, "mechanism_type", None), "value", None)
        if m_type == "taste_matrix":
            real = has_taste
        elif m_type == "network_pharmacology":
            real = has_network
        else:
            # bliss/pk/gibbs：当前无外部实测参数注入，标记 pending
            real = False
        mechanisms_out.append(_serialize_mechanism(mech, real))

    coverage = {
        "has_taste_data": has_taste,
        "has_network_targets": has_network,
        "note": (
            "综合 SI 由 5 种机制加权得出；标记 pending 的机制使用默认参数，"
            "其得分不代表实测协同强度。"
        ),
    }

    dominant = getattr(report, "dominant_mechanism", None)
    return {
        "ingredient_pair": list(getattr(report, "ingredient_pair", (ing_a.name, ing_b.name))),
        "overall_si": getattr(report, "overall_si", None),
        "dominant_mechanism": getattr(dominant, "value", None) if dominant else None,
        "dominant_mechanism_label": _MECHANISM_LABELS.get(
            getattr(dominant, "value", None), None
        )
        if dominant
        else None,
        "mechanisms": mechanisms_out,
        "data_coverage": coverage,
    }


def _serialize_compatibility(ingredients: List[ReportIngredient], target_population: str, formula_id: Optional[str]) -> Dict[str, Any]:
    """执行 4 层兼容性检测并序列化（同步引擎）。"""
    try:
        from ..formula.compatibility_checker import CompatibilityChecker
    except Exception as exc:  # noqa: BLE001
        logger.warning("兼容性模块导入失败: %s", exc)
        return {"available": False, "error": "兼容性检测模块不可用"}

    payload = []
    for ing in ingredients:
        item: Dict[str, Any] = {"name": ing.name}
        if ing.amount_mg is not None:
            item["amount_mg"] = ing.amount_mg
        elif ing.dosage:
            item["amount_mg"] = ing.dosage * 1000.0
        if ing.percentage is not None:
            item["percentage"] = ing.percentage
        payload.append(item)

    try:
        checker = CompatibilityChecker()
        report = checker.check_compatibility(
            ingredients=payload,
            formula_id=formula_id,
            target_population=target_population,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("兼容性检测失败: %s", exc)
        return {"available": False, "error": str(exc)}

    # 数据覆盖率（诚实标注：未收录成分可能存在未知相互作用）
    coverage = _compatibility_coverage(ingredients)

    return {
        "available": True,
        "overall_score": getattr(report, "overall_score", None),
        "passed_checks": getattr(report, "passed_checks", 0),
        "total_checks": getattr(report, "total_checks", 0),
        "error_count": getattr(report, "error_count", 0),
        "warning_count": getattr(report, "warning_count", 0),
        "info_count": getattr(report, "info_count", 0),
        "issues": [
            {
                "level": i.level.value,
                "category": i.category.value,
                "description": i.description,
                "scientific_basis": i.scientific_basis,
                "suggestion": i.suggestion,
                "affected_ingredients": i.affected_ingredients,
                "severity_score": i.severity_score,
            }
            for i in getattr(report, "issues", [])
        ],
        "recommendations": list(getattr(report, "recommendations", [])),
        "data_coverage": coverage,
    }


def _compatibility_coverage(ingredients: List[ReportIngredient]) -> Dict[str, Any]:
    try:
        from ..formula.compatibility_checker import (
            ANTINUTRIENT_FACTORS_DB,
            CHEMICAL_PROPERTIES_DB,
            GB2760_LIMITS_DB,
        )

        covered = set()
        for db in (CHEMICAL_PROPERTIES_DB, ANTINUTRIENT_FACTORS_DB, GB2760_LIMITS_DB):
            covered.update(db.keys())
        total = len(ingredients)
        matched = sum(1 for i in ingredients if i.name in covered)
        return {
            "total_ingredients": total,
            "covered_ingredients": matched,
            "coverage_ratio": round(matched / total, 2) if total else 0.0,
            "note": "仅覆盖兼容性数据库收录的成分；未收录成分可能存在未知相互作用，得分不代表绝对安全。",
        }
    except Exception:  # noqa: BLE001
        return {}


def _serialize_sensory(ingredients: List[ReportIngredient]) -> Dict[str, Any]:
    """执行感官评价并序列化（同步引擎）。"""
    try:
        from ...infrastructure.sensory_engine import SensoryEvaluationEngine
    except Exception as exc:  # noqa: BLE001
        logger.warning("感官引擎导入失败: %s", exc)
        return {"available": False, "error": "感官评价模块不可用"}

    payload = [{"name": i.name, "dosage": i.dosage or 1.0} for i in ingredients]
    try:
        engine = SensoryEvaluationEngine()
        report = engine.evaluate(payload)
    except Exception as exc:  # noqa: BLE001
        logger.warning("感官评价失败: %s", exc)
        return {"available": False, "error": str(exc)}

    taste = getattr(report, "taste_profile", None)
    mouthfeel = getattr(report, "mouthfeel", None)
    scores = getattr(report, "scores", None)
    covered = [
        i.name
        for i in ingredients
        if getattr(engine, "_herb_db", {}).get(i.name)
    ]
    return {
        "available": True,
        "formula_name": getattr(report, "formula_name", ""),
        "taste_profile": _dataclass_to_dict(taste),
        "mouthfeel": _dataclass_to_dict(mouthfeel),
        "scores": scores.to_dict() if scores is not None and hasattr(scores, "to_dict") else _dataclass_to_dict(scores),
        "flavor_notes": [
            {"name": n.name, "intensity": n.intensity, "description": n.description}
            for n in getattr(report, "flavor_notes", [])
        ],
        "pros": list(getattr(report, "pros", [])),
        "cons": list(getattr(report, "cons", [])),
        "optimization_suggestions": list(getattr(report, "optimization_suggestions", [])),
        "recommended_uses": list(getattr(report, "recommended_uses", [])),
        "data_coverage": {
            "total_ingredients": len(ingredients),
            "covered_ingredients": len(covered),
            "covered_names": covered,
            "note": "感官味觉/口感基于药典记载的药材味觉知识库加权预测；未收录成分不参与加权，属理论预测非人体感官实测。",
        },
    }


def _dataclass_to_dict(obj: Any) -> Optional[Dict[str, Any]]:
    if obj is None:
        return None
    import dataclasses

    if dataclasses.is_dataclass(obj) and not isinstance(obj, type):
        return dataclasses.asdict(obj)
    return None


async def analyze_formula_report(
    ingredients: Iterable[Dict[str, Any]],
    formula_id: Optional[str] = None,
    target_population: str = "adult",
    db: Any = None,
) -> Dict[str, Any]:
    """
    汇总配方报告的真实分析结果。

    Args:
        ingredients: 成分列表 [{name, dosage?, efficacy?, role?, amount_mg?, percentage?}]
        formula_id: 配方标识（可选，透传给兼容性检测）
        target_population: 目标人群 (adult/pregnant/children/elderly)
        db: 可选 AsyncSession，用于加载 tcm_herbs 靶点（网络药理学机制）

    Returns:
        结构化分析结果 dict（协同/兼容性/感官），含各维度的数据覆盖说明。
    """
    normalized = [ReportIngredient.from_dict(r) for r in ingredients if isinstance(r, dict)]
    normalized = [i for i in normalized if i.name]

    result: Dict[str, Any] = {
        "success": True,
        "ingredient_count": len(normalized),
        "formula_id": formula_id,
        "target_population": target_population,
        "synergy": None,
        "compatibility": None,
        "sensory": None,
        "pending_dimensions": [],
    }

    if not normalized:
        result["success"] = False
        result["error"] = "成分列表为空，无法分析"
        return result

    # ── 协同作用（两两） ──
    if len(normalized) >= 2:
        try:
            from ..formula.synergy_engine import SynergyEngine

            engine = SynergyEngine()
            pairs = []
            for a, b in combinations(normalized, 2):
                pairs.append(await _analyze_pair(engine, a, b, db))
            sis = [p["overall_si"] for p in pairs if p.get("overall_si") is not None]
            dominant_counts: Dict[str, int] = {}
            for p in pairs:
                dm = p.get("dominant_mechanism")
                if dm:
                    dominant_counts[dm] = dominant_counts.get(dm, 0) + 1
            result["synergy"] = {
                "available": True,
                "pair_count": len(pairs),
                "pairs": pairs,
                "mean_si": round(sum(sis) / len(sis), 4) if sis else None,
                "max_si": round(max(sis), 4) if sis else None,
                "min_si": round(min(sis), 4) if sis else None,
                "dominant_mechanism_distribution": dominant_counts,
                "engine": "synergy_engine.SynergyEngine",
            }
        except Exception as exc:  # noqa: BLE001
            logger.warning("协同引擎不可用: %s", exc)
            result["synergy"] = {"available": False, "error": "协同分析引擎不可用"}
            result["pending_dimensions"].append("synergy")
    else:
        result["synergy"] = {
            "available": False,
            "note": "成分少于 2 个，无法进行两两协同分析",
        }
        result["pending_dimensions"].append("synergy")

    # ── 兼容性 ──
    compat = _serialize_compatibility(normalized, target_population, formula_id)
    result["compatibility"] = compat
    if not compat.get("available"):
        result["pending_dimensions"].append("compatibility")

    # ── 感官 ──
    sensory = _serialize_sensory(normalized)
    result["sensory"] = sensory
    if not sensory.get("available"):
        result["pending_dimensions"].append("sensory")

    return result


def build_analysis_digest(analysis: Dict[str, Any], formula_name: Optional[str] = None) -> str:
    """
    将分析结果压缩为一段供 LLM 生成执行摘要的事实摘要（中文）。
    仅罗列引擎真实算出的数据，pending 维度明确标注。
    """
    lines: List[str] = []
    if formula_name:
        lines.append(f"配方名称：{formula_name}")

    ing_count = analysis.get("ingredient_count")
    if ing_count is not None:
        lines.append(f"成分数量：{ing_count}")

    synergy = analysis.get("synergy") or {}
    if synergy.get("available"):
        lines.append(
            f"协同分析：共 {synergy.get('pair_count', 0)} 对成分；"
            f"平均 SI={synergy.get('mean_si')}，最高 SI={synergy.get('max_si')}，最低 SI={synergy.get('min_si')}。"
        )
        dist = synergy.get("dominant_mechanism_distribution") or {}
        if dist:
            dist_str = "、".join(f"{k}({v})" for k, v in dist.items())
            lines.append(f"主导机制分布：{dist_str}。")
        # 罗列 SI 最高的成分对
        pairs = synergy.get("pairs") or []
        scored = [p for p in pairs if p.get("overall_si") is not None]
        if scored:
            top = max(scored, key=lambda p: p["overall_si"])
            lines.append(
                f"协同最强组合：{' + '.join(top['ingredient_pair'])}（SI={top['overall_si']}，"
                f"主导机制={top.get('dominant_mechanism_label') or top.get('dominant_mechanism') or '未识别'}）。"
            )
        pending_mechs = sorted({
            m["mechanism_type"]
            for p in pairs
            for m in (p.get("mechanisms") or [])
            if m.get("data_source") == "pending"
        })
        if pending_mechs:
            lines.append(
                f"协同机制中缺少实测参数（仅占位、非实测）：{', '.join(pending_mechs)}。"
            )
    else:
        lines.append("协同分析：待实测（成分不足或引擎不可用）。")

    compat = analysis.get("compatibility") or {}
    if compat.get("available"):
        lines.append(
            f"兼容性检测：总分 {compat.get('overall_score')}/100，"
            f"通过 {compat.get('passed_checks')}/{compat.get('total_checks')}；"
            f"问题（错误 {compat.get('error_count')} / 警告 {compat.get('warning_count')} / 提示 {compat.get('info_count')}）。"
        )
        for issue in (compat.get("issues") or [])[:5]:
            lines.append(f"  - [{issue.get('level')}/{issue.get('category')}] {issue.get('description')}；建议：{issue.get('suggestion')}")
        coverage = compat.get("data_coverage") or {}
        if coverage:
            lines.append(
                f"兼容性数据覆盖：{coverage.get('covered_ingredients')}/{coverage.get('total_ingredients')}"
                f"（{coverage.get('coverage_ratio')}）。"
            )
    else:
        lines.append("兼容性检测：待实测（引擎不可用）。")

    sensory = analysis.get("sensory") or {}
    if sensory.get("available"):
        scores = sensory.get("scores") or {}
        lines.append(
            f"感官评价（理论预测）：总体 {scores.get('overall')}/100，味觉 {scores.get('taste')}，"
            f"风味 {scores.get('flavor')}，口感 {scores.get('mouthfeel')}，外观 {scores.get('appearance')}。"
        )
        pros = sensory.get("pros") or []
        cons = sensory.get("cons") or []
        if pros:
            lines.append(f"感官优点：{'；'.join(pros)}。")
        if cons:
            lines.append(f"感官不足：{'；'.join(cons)}。")
        for s in (sensory.get("optimization_suggestions") or [])[:3]:
            lines.append(f"  - 感官优化建议：{s}")
    else:
        lines.append("感官评价：待实测（引擎不可用或成分未收录）。")

    pending = analysis.get("pending_dimensions") or []
    if pending:
        lines.append(f"以下维度暂无真实数据，标注为待实测：{', '.join(pending)}。")

    return "\n".join(lines)
