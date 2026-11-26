"""
多肽类型下拉双口径计数（P1 缺陷修复 · 独立只读端点）

背景：旧 ``GET /databases/peptides/types`` 的 ``count`` 只统计
``provenance='literature_confirmed'``，而列表端点 ``GET /databases/peptides``
按全表过滤，两者口径不一致 —— MEAT / ALB / EGG-Y / MOLLUSK / FISH-ROE /
YEAST / SEED-OTHER 等以合成或 PubMed 审计行为主的码在下拉里 count=0，
被前端置灰，实际全表有数据（下拉合计 291 vs 全表 8451）。

本模块提供一个**独立**的只读端点，一次分组查询同时给出四个口径的计数，
不改动 ``peptides.py``（该文件另有并行开发流占用），也不写库。

路由注册顺序约束：
``databases.py`` 的导入清单中本模块排在 ``peptides`` 之前，因此
``/peptides/type-stats`` 先于 ``/peptides/{peptide_id}`` 注册。FastAPI 按注册
顺序匹配，静态路径先命中，``type-stats`` 不会被当作 ``peptide_id`` 解析。
（若日后调整导入顺序，务必保持本模块仍在 ``peptides`` 之前。）
"""
from typing import Any

from fastapi import Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...models import BioactivePeptide, PeptideTypeCategory
from ..deps import get_db_session

# Shared router for db_modules; prefix="/databases" 已由 __init__.py 统一声明。
from . import router

PROVENANCE_LITERATURE = "literature_confirmed"
PROVENANCE_PUBMED = "pubmed_audited"
PROVENANCE_SYNTHETIC = "synthetic_unverified"

_COUNT_KEYS = (
    "count_all",
    "count_lit_confirmed",
    "count_pubmed_audited",
    "count_synthetic_unverified",
    # P1-2 子档：lit_confirmed 桶内再分「逐条 DOI 确证」vs「数据库级 APD 背书」。
    # 守恒：count_lit_doi + count_lit_apd == count_lit_confirmed。
    "count_lit_doi",
    "count_lit_apd",
)


def _zero_counts() -> dict[str, int]:
    """四个口径的零值容器。"""
    return dict.fromkeys(_COUNT_KEYS, 0)


# 词表 parent_code 软分层 → is_food_derived（第九批扩词表后区分食源/非食源/不可判定）。
# parent_code 是自由文本软标签（无 FK），据此派生布尔，**不新增表列、不迁移**。
FOOD_PARENTS = frozenset({"ANIMAL", "PLANT", "MILK", "ALGAE", "FOOD-UNRESOLVED"})
NONFOOD_PARENTS = frozenset({"SYNTHETIC", "NON-FOOD"})
UNRESOLVED_PARENTS = frozenset({"UNRESOLVED"})


def _classify_food(parent_code: str | None) -> bool | None:
    """由词表 parent_code 派生 is_food_derived。

    True  = 食源（含「食源物种但蛋白型未定」的 FOOD-UNRESOLVED）；
    False = 非食源（合成/人工 SYNTHETIC、非食源蛋白/物种 NON-FOOD）；
    None  = 来源不可判定（UNRESOLVED，如实标注 unknown，不强行归食源或非食源）。
    """
    if parent_code in FOOD_PARENTS:
        return True
    if parent_code in NONFOOD_PARENTS:
        return False
    if parent_code in UNRESOLVED_PARENTS:
        return None
    return True  # 既有 22 个食源码的 parent 均属 FOOD_PARENTS；兜底保守视为食源


def _add_row(
    counts: dict[str, int],
    provenance: str | None,
    n: int,
    has_doi: bool = False,
) -> None:
    """把一条 ``(peptide_type_code, provenance, has_doi)`` 分组行累加进各口径。

    ``count_all`` 无条件累加（与列表按全表过滤的语义一致）；其余口径按
    provenance 落入各自桶；未知 provenance 只进 ``count_all``，不编造归属。

    P1-2 子档：lit_confirmed 桶内再按 ``has_doi``（literature_doi IS NOT NULL）
    细分为 ``count_lit_doi``（逐条 DOI 确证）与 ``count_lit_apd``（数据库级 APD
    背书 = literature_confirmed 且无 DOI）。既有四口径不变；
    守恒：count_lit_doi + count_lit_apd == count_lit_confirmed。
    """
    counts["count_all"] += n
    if provenance == PROVENANCE_LITERATURE:
        counts["count_lit_confirmed"] += n
        if has_doi:
            counts["count_lit_doi"] += n
        else:
            counts["count_lit_apd"] += n
    elif provenance == PROVENANCE_PUBMED:
        counts["count_pubmed_audited"] += n
    elif provenance == PROVENANCE_SYNTHETIC:
        counts["count_synthetic_unverified"] += n


@router.get("/peptides/type-stats", summary="活性肽类型四口径计数（下拉用）")
async def get_peptide_type_stats(
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """活性肽类型下拉的四口径计数（只读）。

    口径定义：
    - ``count_all``：该 ``peptide_type_code`` 的全表行数（不按 provenance 过滤），
      与列表端点 ``GET /databases/peptides?peptide_type=<code>`` 的默认全量语义一致，
      用于修复「全表有数据但下拉置灰」；
    - ``count_lit_confirmed``：``provenance='literature_confirmed'`` 行数，即旧
      ``/peptides/types`` 的窄口径（保留对照，供前端诚实标注证据强度）；
    - ``count_pubmed_audited``：``provenance='pubmed_audited'`` 行数；
    - ``count_synthetic_unverified``：``provenance='synthetic_unverified'`` 行数。

    P1-2 子档（诚实区分证据强度，纯增量不改既有四口径）：
    - ``count_lit_doi``：lit_confirmed 且 ``literature_doi`` 非空 → 逐条 DOI 确证；
    - ``count_lit_apd``：lit_confirmed 且 ``literature_doi`` 空 → 数据库级 APD 背书；
    - 守恒：``count_lit_doi + count_lit_apd == count_lit_confirmed``。
      totals 中对应键为 ``lit_doi`` / ``lit_apd``。

    词表行：``peptide_type_categories`` 中 ``dimension='peptide_type'`` 且
    ``is_active`` 的记录，按 ``sort_order, code`` 排序；只有这些码进入
    ``peptide_types`` 列表。``unclassified`` 是 ``peptide_type_code IS NULL``
    的聚合，不是词表行，单独返回而不混入列表。``totals`` 为全表口径合计
    （含未分类及任何非启用码），用于总数核对。

    实现：一次 ``GROUP BY peptide_type_code, provenance`` 查询后在 Python 中
    聚合，词表另一次查询，共 2 条只读 SQL，不做 22 次 N+1 计数查询。
    """
    group_rows = (
        await db.execute(
            select(
                BioactivePeptide.peptide_type_code,
                BioactivePeptide.provenance,
                # P1-2 子档：literature_doi 是否非空（逐条 DOI 确证 vs APD 背书）
                BioactivePeptide.literature_doi.isnot(None).label("has_doi"),
                func.count(),
            ).group_by(
                BioactivePeptide.peptide_type_code,
                BioactivePeptide.provenance,
                BioactivePeptide.literature_doi.isnot(None),
            )
        )
    ).all()

    by_code: dict[str | None, dict[str, int]] = {}
    totals = _zero_counts()
    for code, provenance, has_doi, count in group_rows:
        _add_row(by_code.setdefault(code, _zero_counts()), provenance, count, has_doi)
        _add_row(totals, provenance, count, has_doi)

    vocab_rows = (
        await db.execute(
            select(PeptideTypeCategory)
            .where(
                PeptideTypeCategory.dimension == "peptide_type",
                PeptideTypeCategory.is_active.is_(True),
            )
            .order_by(PeptideTypeCategory.sort_order, PeptideTypeCategory.code)
        )
    ).scalars().all()

    peptide_types: list[dict[str, Any]] = []
    food_partition = {"food_derived": 0, "non_food": 0, "unresolved": 0}
    for category in vocab_rows:
        counts = by_code.get(category.code, _zero_counts())
        is_food = _classify_food(category.parent_code)
        # 按食源分区累加 count_all，供「只统计真食源」的分析避免混入合成/非食源/不可判定
        if is_food is True:
            food_partition["food_derived"] += counts["count_all"]
        elif is_food is False:
            food_partition["non_food"] += counts["count_all"]
        else:
            food_partition["unresolved"] += counts["count_all"]
        peptide_types.append(
            {
                "code": category.code,
                "name_cn": category.name_cn,
                "name_en": category.name_en,
                "parent_code": category.parent_code,
                "definition": category.definition,
                "sort_order": category.sort_order,
                "is_active": category.is_active,
                "is_food_derived": is_food,
                **counts,
            }
        )

    return {
        "peptide_types": peptide_types,
        "unclassified": by_code.get(None, _zero_counts()),
        "food_partition": food_partition,
        "totals": {
            "all": totals["count_all"],
            "lit_confirmed": totals["count_lit_confirmed"],
            "pubmed_audited": totals["count_pubmed_audited"],
            "synthetic_unverified": totals["count_synthetic_unverified"],
            # P1-2 子档：lit_confirmed 再分逐条 DOI / 数据库级 APD（守恒合计 = lit_confirmed）
            "lit_doi": totals["count_lit_doi"],
            "lit_apd": totals["count_lit_apd"],
        },
    }
