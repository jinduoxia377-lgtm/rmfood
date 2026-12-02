"""
动态 safety_check 构建服务

替代历史上 seed 脚本里「纯硬编码中文文案」的 formulas.safety_check 做法。
溯源结论 / 剂量判定 / passed 值全部基于真实 food_materials 动态计算，永不腐化。

只读复用（绝不修改）：
- app/services/search/compliance_engine.py
- app/services/search/compliance_engine_v2.py
- app/services/ai_models/safety_checker.py

设计要点：
- conn 为 asyncpg 风格连接（具备 ``await conn.fetch(sql, *args)``）。
  亦可传入任何实现同名 ``fetch`` 协程的对象（便于单元测试 mock）。
- 配方成分来自 formula_ingredients JOIN ingredients。
- 每味按 ingredients.name_cn（优先）→ name 精确匹配 food_materials.name_cn；
  匹配不到再做 aliases 别名匹配（aliases 可为 text[] 或逗号串）。
- amount 为「重量份」（浓缩配方比），不是每日克重。凡涉「超限」措辞，
  一律带「重量份≠每日克重、需按单剂量折算复核」限定语。
"""
import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# 「重量份≠每日克重、需折算」统一限定语，避免把重量份字面值误读为日摄入。
_WEIGHT_PARTS_CAVEAT = "重量份≠每日克重，需按压片单剂量折算复核"

# 待审类法规状态（视为「合规存疑，非剂量问题」）
_PENDING_REG_STATUSES = {"待审", "待定", "评估中", "pending", "under_review"}


def _row_get(row: Any, key: str) -> Any:
    """兼容 asyncpg Record 与普通 dict 的取值。"""
    if row is None:
        return None
    if isinstance(row, dict):
        return row.get(key)
    try:
        return row[key]
    except (KeyError, TypeError, IndexError):
        return getattr(row, key, None)


def _normalize_aliases(raw: Any) -> List[str]:
    """把 aliases 字段归一成别名列表。

    aliases 可能是 text[]（asyncpg 返回 list）或逗号串（中文/英文逗号、
    顿号、分号均可），两种形态都要支持。
    """
    if raw is None:
        return []
    parts: List[str] = []
    if isinstance(raw, (list, tuple, set)):
        for item in raw:
            if item is None:
                continue
            parts.extend(_split_alias_str(str(item)))
    else:
        parts.extend(_split_alias_str(str(raw)))
    return [p.strip() for p in parts if p and p.strip()]


def _split_alias_str(s: str) -> List[str]:
    for sep in (",", "，", "、", ";", "；", "|"):
        s = s.replace(sep, ",")
    return s.split(",")


class FoodMaterialIndex:
    """food_materials 查找索引：name_cn 精确表 + 别名表。"""

    def __init__(self, rows: List[Any]):
        self.by_name: Dict[str, Any] = {}
        self.by_alias: Dict[str, Any] = {}
        for row in rows:
            name_cn = _row_get(row, "name_cn")
            if name_cn:
                # 同名以后者为准（一般不重复）；不覆盖已有别名指向，保持首个正名优先
                self.by_name.setdefault(str(name_cn).strip(), row)
            for alias in _normalize_aliases(_row_get(row, "aliases")):
                self.by_alias.setdefault(alias, row)

    def match(self, name_cn: Optional[str], name: Optional[str]):
        """返回 (row, matched_via) 或 (None, None)。

        优先 name_cn 精确 → name 精确 → 别名匹配。
        """
        for candidate, via in ((name_cn, "name_cn"), (name, "name")):
            if not candidate:
                continue
            row = self.by_name.get(str(candidate).strip())
            if row is not None:
                return row, via
        for candidate in (name_cn, name):
            if not candidate:
                continue
            row = self.by_alias.get(str(candidate).strip())
            if row is not None:
                return row, "alias"
        return None, None


async def _load_formula_ingredients(conn: Any, formula_id: int) -> List[Any]:
    sql = """
        SELECT i.id AS ingredient_id,
               i.name AS name,
               i.name_cn AS name_cn,
               fi.amount AS amount,
               fi.unit AS unit,
               fi.sort_order AS sort_order
        FROM formula_ingredients fi
        JOIN ingredients i ON i.id = fi.ingredient_id
        WHERE fi.formula_id = $1
        ORDER BY fi.sort_order NULLS LAST, i.id
    """
    return await conn.fetch(sql, formula_id)


async def _load_food_materials(conn: Any) -> List[Any]:
    sql = """
        SELECT id,
               name_cn,
               aliases,
               food_homology,
               safe_dose_min,
               safe_dose_max,
               max_daily_intake,
               regulatory_status,
               toxicity_class,
               contraindications
        FROM food_materials
    """
    return await conn.fetch(sql)


def _to_float(v: Any) -> Optional[float]:
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _is_hard_violation(regulatory_status: Any, toxicity_class: Any) -> bool:
    """食物材料硬违规：禁用 或 大毒。"""
    if regulatory_status == "禁用":
        return True
    if toxicity_class in ("大毒",):
        return True
    return False


def _determine_dose_check(
    matched: bool,
    food_homology: Any,
    regulatory_status: Any,
    amount: Optional[float],
    safe_dose_max: Optional[float],
) -> str:
    if not matched:
        return "not_in_platform"
    # 合规存疑（非剂量问题）：非药食同源 或 法规状态空/待审
    homology_ok = bool(food_homology)
    reg_pending = (regulatory_status is None
                   or str(regulatory_status).strip() == ""
                   or str(regulatory_status).strip() in _PENDING_REG_STATUSES)
    if (not homology_ok) or reg_pending:
        return "compliance_review"
    # 剂量字面比较（重量份，非日摄入）
    if amount is not None and safe_dose_max is not None:
        if amount > safe_dose_max:
            return "above_safe_dose_max"
        if amount == safe_dose_max:
            return "at_safe_dose_max"
    return "ratio_not_daily_dose"


def _build_summary(
    total: int,
    homology_true_names: List[str],
    compliance_review_names: List[str],
    unmatched_names: List[str],
    above_max: List[Dict[str, Any]],
    total_amount: Optional[float],
) -> str:
    """用模板 + 实测计数拼装中文 summary，绝不硬编码数字/药名。"""
    m = len(homology_true_names)
    k = len(compliance_review_names)
    j = len(unmatched_names)

    lines: List[str] = []
    lines.append(
        f"诚实合规核验：共 {total} 味，{m} 味在平台 food_materials 可查且 "
        f"food_homology=true"
    )
    if compliance_review_names:
        lines.append(
            f"；{k} 味非药食同源或法规状态待审（{'、'.join(compliance_review_names)}）"
        )
    if unmatched_names:
        lines.append(
            f"；{j} 味未匹配（{'、'.join(unmatched_names)}）"
        )
    lines.append("。")

    # 重量份合计与超限提示（带限定语）
    total_str = f"{total_amount:g}" if total_amount is not None else "—"
    lines.append(f"重量份合计 {total_str} 为浓缩配方比")
    if above_max:
        over_desc = "、".join(
            f"{item['name']}（{item['amount']:g}>{item['safe_dose_max']:g}）"
            for item in above_max
        )
        # caveat 已含「需按压片单剂量折算复核」，勿再手写同义短语致重复
        lines.append(f"，字面超限味（{over_desc}）——{_WEIGHT_PARTS_CAVEAT}")
    else:
        lines.append(f"，各味重量份未超 safe_dose_max 字面上限（{_WEIGHT_PARTS_CAVEAT}）")
    lines.append("。")
    return "".join(lines)


def _build_warnings(per_ingredient: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """逐味按 dose_check / regulatory_status / toxicity 动态生成 warnings。"""
    warnings: List[Dict[str, Any]] = []
    for item in per_ingredient:
        name = item["name"]
        dose_check = item.get("dose_check")
        if dose_check == "not_in_platform":
            warnings.append({
                "code": "NOT_IN_PLATFORM",
                "message": f"'{name}' 未在平台 food_materials 匹配到记录，溯源待补",
                "severity": "warning",
            })
        elif dose_check == "compliance_review":
            if item.get("food_homology") is False:
                warnings.append({
                    "code": "NOT_FOOD_HOMOLOGY",
                    "message": f"'{name}' 非药食同源（food_homology=false），"
                               f"合规存疑，需人工复核",
                    "severity": "warning",
                })
            else:
                warnings.append({
                    "code": "REGULATORY_STATUS_PENDING",
                    "message": f"'{name}' 法规状态为空或待审，合规性待评估",
                    "severity": "warning",
                })
        elif dose_check == "above_safe_dose_max":
            warnings.append({
                "code": "ABOVE_SAFE_DOSE_MAX",
                "message": f"'{name}' 重量份 {item['amount']:g} 字面超过 safe_dose_max "
                           f"{item['safe_dose_range'].get('max'):g}，"
                           f"重量份字面超限，待按单剂量折算复核（{_WEIGHT_PARTS_CAVEAT}）",
                "severity": "warning",
            })
        elif dose_check == "at_safe_dose_max":
            warnings.append({
                "code": "AT_SAFE_DOSE_MAX",
                "message": f"'{name}' 重量份 {item['amount']:g} 恰等于 safe_dose_max "
                           f"{item['safe_dose_range'].get('max'):g}，处于上限（需折算）",
                "severity": "info",
            })

        # 硬违规：禁用 / 大毒 / 有毒
        reg = item.get("regulatory_status")
        tox = item.get("toxicity_class")
        if reg == "禁用":
            warnings.append({
                "code": "REGULATORY_BANNED",
                "message": f"'{name}' 法规状态为禁用，不可用于食品",
                "severity": "critical",
            })
        if tox == "大毒":
            warnings.append({
                "code": "HIGH_TOXICITY",
                "message": f"'{name}' 毒性等级为大毒，不可用于食品",
                "severity": "critical",
            })
        elif tox == "有毒":
            warnings.append({
                "code": "TOXIC_TCM",
                "message": f"'{name}' 毒性等级为有毒，需谨慎使用",
                "severity": "warning",
            })
    return warnings


async def build_safety_check(conn: Any, formula_id: int) -> dict:
    """动态构建某 formula 的 safety_check。

    Args:
        conn: asyncpg 风格连接（具备 ``await conn.fetch(sql, *args)``）。
        formula_id: 配方 id。

    Returns:
        dict: {passed, data_sufficient, summary, warnings, per_ingredient,
               generated_by:"safety_check_builder(dynamic)"}
    """
    ingredient_rows = await _load_formula_ingredients(conn, formula_id)
    material_rows = await _load_food_materials(conn)
    index = FoodMaterialIndex(material_rows)

    per_ingredient: List[Dict[str, Any]] = []
    homology_true_names: List[str] = []
    compliance_review_names: List[str] = []
    unmatched_names: List[str] = []
    above_max: List[Dict[str, Any]] = []
    matched_reg_statuses: List[Any] = []
    hard_violation = False
    total_amount_sum = 0.0
    has_amount = False

    for row in ingredient_rows:
        name_cn = _row_get(row, "name_cn")
        name = _row_get(row, "name")
        amount = _to_float(_row_get(row, "amount"))
        unit = _row_get(row, "unit")
        display_name = name_cn or name or ""

        mat, matched_via = index.match(name_cn, name)
        matched = mat is not None

        entry: Dict[str, Any] = {
            "name": display_name,
            "amount": amount,
            "unit": unit,
            "matched_name": None,
            "matched_via": None,
            "food_material_id": None,
            "food_homology": None,
            "safe_dose_range": {"min": None, "max": None},
            "regulatory_status": None,
            "toxicity_class": None,
            "dose_check": "not_in_platform",
        }

        if matched:
            mat_id = _row_get(mat, "id")
            food_homology = _row_get(mat, "food_homology")
            reg_status = _row_get(mat, "regulatory_status")
            tox = _row_get(mat, "toxicity_class")
            sd_min = _to_float(_row_get(mat, "safe_dose_min"))
            sd_max = _to_float(_row_get(mat, "safe_dose_max"))

            entry.update({
                "matched_name": _row_get(mat, "name_cn"),
                "matched_via": matched_via,
                "food_material_id": mat_id,
                "food_homology": bool(food_homology) if food_homology is not None else None,
                "safe_dose_range": {"min": sd_min, "max": sd_max},
                "regulatory_status": reg_status,
                "toxicity_class": tox,
            })

            dose_check = _determine_dose_check(
                matched=True,
                food_homology=food_homology,
                regulatory_status=reg_status,
                amount=amount,
                safe_dose_max=sd_max,
            )
            entry["dose_check"] = dose_check

            matched_reg_statuses.append(reg_status)

            if food_homology:
                homology_true_names.append(display_name)
            if dose_check == "compliance_review":
                compliance_review_names.append(display_name)
            if dose_check == "above_safe_dose_max":
                above_max.append({
                    "name": display_name,
                    "amount": amount,
                    "safe_dose_max": sd_max,
                })
            if _is_hard_violation(reg_status, tox):
                hard_violation = True
        else:
            entry["dose_check"] = "not_in_platform"
            unmatched_names.append(display_name)

        if amount is not None:
            total_amount_sum += amount
            has_amount = True

        per_ingredient.append(entry)

    total = len(per_ingredient)

    # passed：有任一未匹配 / 合规存疑 / 硬违规 → false
    passed = not (unmatched_names or compliance_review_names or hard_violation)

    # data_sufficient：所有「匹配到的味」regulatory_status 非空
    data_sufficient = all(
        s is not None and str(s).strip() != "" for s in matched_reg_statuses
    )

    total_amount = total_amount_sum if has_amount else None
    summary = _build_summary(
        total=total,
        homology_true_names=homology_true_names,
        compliance_review_names=compliance_review_names,
        unmatched_names=unmatched_names,
        above_max=above_max,
        total_amount=total_amount,
    )
    warnings = _build_warnings(per_ingredient)

    return {
        "passed": passed,
        "data_sufficient": data_sufficient,
        "summary": summary,
        "warnings": warnings,
        "per_ingredient": per_ingredient,
        "generated_by": "safety_check_builder(dynamic)",
    }
