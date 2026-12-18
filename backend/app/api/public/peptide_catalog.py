"""公开只读投影：活性肽目录（L2 公开集）三个端点。

路径（由 ``app/api/public/__init__.py`` 的 ``/public`` 前缀 + ``main.py`` 的
``/api/v1`` 前缀叠加）：

- ``GET /api/v1/public/peptide-catalog/categories``  家族目录 + 分层计数
- ``GET /api/v1/public/peptide-catalog/items``       分页列表（可按家族/活性/链长/关键词过滤）
- ``GET /api/v1/public/peptide-catalog/items/{code}`` 单条详情（含 familyDefinition）

设计要点
--------
1. **只读**：全部为 ``SELECT``，不 DDL / 不 DML / 不建表；不重启 uvicorn。
2. **L2 公开集口径**（方案 G1–G6，实测 291 条）::

       provenance = 'literature_confirmed'
       AND peptide_type_code NOT IN ('UNRESOLVED','FOOD-UNRESOLVED','SYNTHETIC',
                                     'NON-FOOD-PROTEIN','NON-FOOD-SPECIES')
       AND COALESCE(sequence_canonical, sequence) ~ '^[ACDEFGHIKLMNPQRSTVWYO]{2,}$'
       AND source_protein IS NOT NULL
       AND source_protein NOT ILIKE '%APD%'

   注意序列匹配用 ``COALESCE(sequence_canonical, sequence)``（规范 v2.0 §2 的
   规范化单字母大写序列，三字母→单字母、Hyp→O），而非裸 ``sequence`` 列：
   裸 ``sequence`` 口径为 282 条，规范化后为 291 条，与方案给出的 291 一致
   （差的 9 条是 DB 中仍是三字母写法、可被规范化成合法单字母序列的行）。

3. **白名单投影**：SQL 只 SELECT 显式列清单，响应体在 Python 里逐个字段手工
   组装，绝不 ``model_dump`` 整个 ORM 对象。因此 ``id`` / ``hydrolysis_enzyme`` /
   ``food_material_id`` / ``dfbp_id`` / ``dfbp_version`` / ``source_version`` /
   ``synced_at`` / ``created_at`` / ``updated_at`` / ``needs_review`` /
   ``measure_source`` / ``measure_evidence`` / ``quality_score`` /
   ``is_food_safety`` / ``activity_type``（原文）/ ``name`` 一律不出网。
   ``measure_source`` 只作为**过滤条件**参与判定，不作为响应字段。

4. **code 稳定性**：``PT-{家族码}-{sha1(sequence)前6位大写}``，与 DB 自增 id
   无关；同一 (家族, 序列) 若有多行（不同 DOI），详情取确定性排序后的首行。
"""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, HTTPException, Query, Response
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...models import BioactivePeptide, PeptideTypeCategory
from ..deps import get_db_session

# 共享 router（prefix="/public" 已在 __init__.py 声明）
from . import router

PROVENANCE_LITERATURE = "literature_confirmed"
PROVENANCE_SYNTHETIC = "synthetic_unverified"

# L2 公开集排除的类型码（非食源 / 未判定来源 / 合成）
EXCLUDED_TYPE_CODES = (
    "UNRESOLVED",
    "FOOD-UNRESOLVED",
    "SYNTHETIC",
    "NON-FOOD-PROTEIN",
    "NON-FOOD-SPECIES",
)

# 单字母氨基酸序列（O = 羟脯氨酸 Hyp，规范 v2.0 §2）
SEQUENCE_REGEX = r"^[ACDEFGHIKLMNPQRSTVWYO]{2,}$"

# 水产来源家族码：ANIMAL 下除水产外归 animal，这两个归 aquatic
AQUATIC_CODES = frozenset({"MOLLUSK", "FISH-ROE"})

# 定量活性仅在这两类度量来源下可信（parsed_regex = 正则解析原文，derived = 派生）
TRUSTED_MEASURE_SOURCES = frozenset({"parsed_regex", "derived"})

# 链长四档：键 / 中文类名 / 下限 / 上限（None = 无上限）
CHAIN_CLASSES: tuple[tuple[str, str, int, int | None], ...] = (
    ("2-3", "二/三肽", 2, 3),
    ("4-10", "短肽", 4, 10),
    ("11-30", "中肽", 11, 30),
    ("31+", "长肽", 31, None),
)

# 链长过滤入参别名（键 / 中文名 / 英文短名均可）
CHAIN_ALIASES: dict[str, int] = {}
for _idx, (_key, _cn, _lo, _hi) in enumerate(CHAIN_CLASSES):
    CHAIN_ALIASES[_key.lower()] = _idx
    CHAIN_ALIASES[_cn.lower()] = _idx
for _alias, _idx in (("short", 1), ("medium", 2), ("long", 3), ("di", 0), ("tri", 0)):
    CHAIN_ALIASES[_alias] = _idx

CACHE_CONTROL = "public, max-age=300"

# 规范化序列（COALESCE(sequence_canonical, sequence)）
_SEQ = func.coalesce(BioactivePeptide.sequence_canonical, BioactivePeptide.sequence)


def _sha6(sequence: str) -> str:
    """序列 sha1 前 6 位大写（稳定 code 的哈希段）。"""
    return hashlib.sha1(sequence.encode("utf-8")).hexdigest()[:6].upper()


def _code(family: str, sequence: str) -> str:
    """稳定业务 code：``PT-{家族码}-{sha1前6}``，不含 DB id。"""
    return f"PT-{family}-{_sha6(sequence)}"


def _l2_conditions() -> list[Any]:
    """L2 公开集的全部 SQL 条件（列表/计数/详情共用同一口径）。"""
    return [
        BioactivePeptide.provenance == PROVENANCE_LITERATURE,
        BioactivePeptide.peptide_type_code.isnot(None),
        BioactivePeptide.peptide_type_code.notin_(EXCLUDED_TYPE_CODES),
        _SEQ.op("~")(SEQUENCE_REGEX),
        BioactivePeptide.source_protein.isnot(None),
        ~BioactivePeptide.source_protein.ilike("%APD%"),
    ]


def _safe_source_protein(value: str | None) -> str | None:
    """占位串兜底：SQL 已过滤，这里再按值守卫一次（含 APD 一律置 null）。"""
    if not value:
        return None
    if "APD" in value.upper():
        return None
    return value


def _chain_class(length: int) -> tuple[str, str]:
    """按残基数返回 (键, 中文类名)。"""
    for key, name, lo, hi in CHAIN_CLASSES:
        if length >= lo and (hi is None or length <= hi):
            return key, name
    return CHAIN_CLASSES[0][0], CHAIN_CLASSES[0][1]


def _partition(code: str, parent_code: str | None) -> str:
    """家族分区映射：MILK*→milk；PLANT/ALGAE→plant；ANIMAL 除水产外→animal；
    MOLLUSK/FISH-ROE→aquatic；其余→other。"""
    if code.startswith("MILK") or parent_code == "MILK":
        return "milk"
    if code in AQUATIC_CODES:
        return "aquatic"
    if parent_code in ("PLANT", "ALGAE"):
        return "plant"
    if parent_code == "ANIMAL":
        return "animal"
    return "other"


def _format_measure(
    measure_type: str | None,
    value_numeric: Any,
    value_unit: str | None,
    measure_source: str | None,
    provenance: str | None,
) -> str | None:
    """定量活性字符串（如 ``IC50 1.02 mM``），不满足可信条件则返回 None。

    可信条件（硬性）：``measure_type <> 'UNSPECIFIED'``
    AND ``measure_source IN ('parsed_regex','derived')``
    AND ``provenance <> 'synthetic_unverified'``。
    """
    if not measure_type or measure_type == "UNSPECIFIED":
        return None
    if measure_source not in TRUSTED_MEASURE_SOURCES:
        return None
    if provenance == PROVENANCE_SYNTHETIC:
        return None
    if value_numeric is None:
        return None
    try:
        num = float(value_numeric)
    except (TypeError, ValueError):
        return None
    text = f"{num:g}"
    return f"{measure_type} {text} {value_unit or ''}".strip()


def _traceability(literature_doi: str | None, evidence_note: str | None) -> str:
    """溯源等级派生：逐条 DOI → database（仅证据说明）→ none。"""
    if literature_doi:
        return "doi"
    if evidence_note:
        return "database"
    return "none"


def _build_item(row: Any, vocab: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """把一行 ORM 结果投影成白名单字段（字段名 camelCase）。"""
    family = row.peptide_type_code or ""
    sequence = (row.sequence or "").strip().upper()
    length = len(sequence)
    _chain_key, chain_name = _chain_class(length)

    category = vocab.get(family, {})
    function_type = row.function_type
    activity = [function_type] if function_type else []
    activity_name_cn = [category.get("activityNameCn", {}).get(function_type)] if function_type else []
    activity_name_cn = [x for x in activity_name_cn if x]

    return {
        "code": _code(family, sequence),
        "sequence": sequence,
        "length": length,
        "chainClass": chain_name,
        "molecularWeight": row.molecular_weight,
        "netCharge": row.net_charge,
        "isoelectricPoint": row.isoelectric_point,
        "hydrophobicity": row.hydrophobicity,
        "sourceProtein": _safe_source_protein(row.source_protein),
        "sourceOrganism": row.source_organism,
        "peptideTypeCode": family,
        "peptideTypeNameCn": category.get("nameCn"),
        "activity": activity,
        "activityNameCn": activity_name_cn,
        "measure": _format_measure(
            row.measure_type, row.value_numeric, row.value_unit,
            row.measure_source, row.provenance,
        ),
        "doi": row.literature_doi,
        "provenance": row.provenance,
        "traceability": _traceability(row.literature_doi, row.evidence_note),
        "mechanismEvidenceLevel": row.mechanism_evidence_level,
    }


# 白名单列清单：SQL 层就只取这些列（不含任何内部列/主键以外的敏感列）
_ITEM_COLUMNS = (
    BioactivePeptide.peptide_type_code,
    _SEQ.label("sequence"),
    BioactivePeptide.source_protein,
    BioactivePeptide.source_organism,
    BioactivePeptide.molecular_weight,
    BioactivePeptide.net_charge,
    BioactivePeptide.isoelectric_point,
    BioactivePeptide.hydrophobicity,
    BioactivePeptide.literature_doi,
    BioactivePeptide.evidence_note,
    BioactivePeptide.provenance,
    BioactivePeptide.mechanism_evidence_level,
    BioactivePeptide.function_type,
    BioactivePeptide.measure_type,
    BioactivePeptide.measure_source,
    BioactivePeptide.value_numeric,
    BioactivePeptide.value_unit,
    # id 仅用于确定性排序（不投影、不出网）
    BioactivePeptide.id,
)


async def _load_vocab(db: AsyncSession) -> tuple[list[Any], dict[str, dict[str, Any]]]:
    """一次查询载入肽类型词表 + 活性词表，构造家族元数据映射。"""
    rows = (
        await db.execute(
            select(PeptideTypeCategory)
            .where(PeptideTypeCategory.dimension == "peptide_type")
            .order_by(PeptideTypeCategory.sort_order, PeptideTypeCategory.code)
        )
    ).scalars().all()
    activity_rows = (
        await db.execute(
            select(PeptideTypeCategory.code, PeptideTypeCategory.name_cn)
            .where(PeptideTypeCategory.dimension == "activity_type")
        )
    ).all()
    activity_cn = {code: name_cn for code, name_cn in activity_rows}

    vocab: dict[str, dict[str, Any]] = {}
    for cat in rows:
        vocab[cat.code] = {
            "code": cat.code,
            "nameCn": cat.name_cn,
            "nameEn": cat.name_en,
            "parentCode": cat.parent_code,
            "definition": cat.definition,
            "examples": cat.examples,
            "sortOrder": cat.sort_order,
            "isActive": cat.is_active,
            "activityNameCn": activity_cn,
        }
    return rows, vocab


@router.get(
    "/peptide-catalog/categories",
    summary="公开肽目录：家族目录与分层计数（只读）",
)
async def get_public_peptide_categories(
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """家族目录 + 分层计数（``l1`` / ``l2`` / ``l2Published`` / ``unverifiedHidden``）。

    计数口径（单条 SQL，``FILTER`` 聚合，无 N+1）：
    - ``countConfirmed``：该家族命中 **L2 公开集**（与 ``/items`` 完全同口径）的行数，
      因此 ``sum(countConfirmed) == counts.l2``，且 ``family=CODE`` 的 ``total``
      必然等于该家族的 ``countConfirmed``（验收 ⑥）；
    - ``countUnverified``：该家族 ``provenance='synthetic_unverified'`` 的行数。

    ``counts``：
    - ``l1``：食源相关家族数（词表 27 码减去 SYNTHETIC / NON-FOOD 父码的 3 个
      非食源码 = 24），用于前端分层标注；
    - ``l2`` / ``l2Published``：L2 公开集条数（实测 291，canonical 序列口径）；
    - ``unverifiedHidden``：全表 ``synthetic_unverified`` 条数（公开层不展示）。

    ``catalogVersion``：``{asOf 日期}.{l2 条数}.{家族计数指纹 sha1 前 8 位}``，
    计数变化时版本自动变化，供前端缓存失效。
    """
    response.headers["Cache-Control"] = CACHE_CONTROL

    l2_filter = and_(*_l2_conditions())
    group_rows = (
        await db.execute(
            select(
                BioactivePeptide.peptide_type_code,
                func.count().filter(l2_filter).label("count_confirmed"),
                func.count()
                .filter(BioactivePeptide.provenance == PROVENANCE_SYNTHETIC)
                .label("count_unverified"),
            )
            .where(BioactivePeptide.peptide_type_code.isnot(None))
            .group_by(BioactivePeptide.peptide_type_code)
        )
    ).all()
    confirmed_by_code = {code: int(n) for code, n, _u in group_rows}
    unverified_by_code = {code: int(u) for code, _n, u in group_rows}

    vocab_rows, vocab = await _load_vocab(db)

    categories: list[dict[str, Any]] = []
    for code, meta in vocab.items():
        if not meta["isActive"]:
            continue
        categories.append(
            {
                "code": code,
                "nameCn": meta["nameCn"],
                "nameEn": meta["nameEn"],
                "parentCode": meta["parentCode"],
                "definition": meta["definition"],
                "examples": meta["examples"],
                "countConfirmed": confirmed_by_code.get(code, 0),
                "countUnverified": unverified_by_code.get(code, 0),
                "partition": _partition(code, meta["parentCode"]),
            }
        )

    l2_total = sum(confirmed_by_code.values())
    l1_total = sum(
        1
        for code, meta in vocab.items()
        if meta["isActive"] and meta["parentCode"] not in ("SYNTHETIC", "NON-FOOD")
    )
    unverified_hidden = sum(unverified_by_code.values())

    fingerprint = hashlib.sha1(
        "|".join(f"{c['code']}:{c['countConfirmed']}" for c in categories).encode("utf-8")
    ).hexdigest()[:8]
    as_of = datetime.now(timezone.utc)
    catalog_version = f"{as_of.date().isoformat()}.{l2_total}.{fingerprint}"

    return {
        "catalogVersion": catalog_version,
        "asOf": as_of.isoformat(),
        "counts": {
            "l1": l1_total,
            "l2": l2_total,
            "l2Published": l2_total,
            "unverifiedHidden": unverified_hidden,
        },
        "categories": categories,
    }


def _item_filters(
    family: str | None,
    activity: str | None,
    chain: str | None,
    q: str | None,
) -> list[Any]:
    """在 L2 口径之上叠加可选过滤条件。"""
    conditions: list[Any] = _l2_conditions()

    if family:
        conditions.append(func.upper(BioactivePeptide.peptide_type_code) == family.strip().upper())

    if activity:
        conditions.append(func.upper(BioactivePeptide.function_type) == activity.strip().upper())

    if chain:
        key = chain.strip().lower()
        if key not in CHAIN_ALIASES:
            raise HTTPException(
                status_code=422,
                detail=f"chain 仅支持 {[c[0] for c in CHAIN_CLASSES]} 或对应中文类名",
            )
        _k, _name, lo, hi = CHAIN_CLASSES[CHAIN_ALIASES[key]]
        length_expr = func.char_length(_SEQ)
        conditions.append(length_expr >= lo)
        if hi is not None:
            conditions.append(length_expr <= hi)

    if q:
        like = f"%{q.strip()}%"
        conditions.append(
            or_(
                _SEQ.ilike(like),
                BioactivePeptide.source_protein.ilike(like),
                BioactivePeptide.source_organism.ilike(like),
            )
        )
    return conditions


@router.get(
    "/peptide-catalog/items",
    summary="公开肽目录：L2 公开集分页列表（只读）",
)
async def list_public_peptide_items(
    response: Response,
    page: int = Query(1, ge=1, description="页码，从 1 开始"),
    page_size: int = Query(20, ge=1, le=100, description="每页条数，上限 100"),
    family: str | None = Query(None, description="家族码过滤，如 COL / SOY"),
    activity: str | None = Query(None, description="活性受控码过滤，如 ACE-INH"),
    chain: str | None = Query(None, description="链长档：2-3 / 4-10 / 11-30 / 31+"),
    q: str | None = Query(None, description="关键词（序列 / 来源蛋白 / 来源物种）"),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """L2 公开集分页列表。

    ``page_size`` 超过 100 或非正整数由 FastAPI 的 ``Query`` 校验直接返回 422。
    排序固定为 (序列, 家族码, DB id)，保证同一查询两页之间无重复、无漏项。
    """
    response.headers["Cache-Control"] = CACHE_CONTROL

    conditions = _item_filters(family, activity, chain, q)
    total = int(
        (
            await db.execute(
                select(func.count()).select_from(BioactivePeptide).where(*conditions)
            )
        ).scalar()
        or 0
    )

    rows = (
        await db.execute(
            select(*_ITEM_COLUMNS)
            .where(*conditions)
            .order_by(_SEQ.asc(), BioactivePeptide.peptide_type_code.asc(), BioactivePeptide.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    _vocab_rows, vocab = await _load_vocab(db)

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [_build_item(row, vocab) for row in rows],
    }


@router.get(
    "/peptide-catalog/items/{code}",
    summary="公开肽目录：单条详情（只读）",
)
async def get_public_peptide_item(
    code: str,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """按稳定 code 取单条详情；不在 L2 公开集内一律 404（不区分「不存在」与「不公开」）。"""
    response.headers["Cache-Control"] = CACHE_CONTROL

    # code 形如 PT-{家族码}-{sha1前6}；家族码本身可含 '-'，故从右侧切分
    m = re.match(r"^PT-(.+)-([0-9A-F]{6})$", code.strip().upper())
    if not m:
        raise HTTPException(status_code=404, detail="肽目录条目不存在")
    family, digest = m.group(1), m.group(2)

    conditions = _l2_conditions()
    conditions.append(func.upper(BioactivePeptide.peptide_type_code) == family)

    # sha1 在 Python 侧计算（不依赖 pgcrypto 扩展）；单家族 L2 行数有界（≤63），
    # 因此把该家族 L2 行取回后按 code 精确匹配，确定性排序后取首行。
    candidates = (
        await db.execute(
            select(*_ITEM_COLUMNS)
            .where(*conditions)
            .order_by(
                case((BioactivePeptide.literature_doi.isnot(None), 0), else_=1),
                BioactivePeptide.id.asc(),
            )
        )
    ).all()
    row = next(
        (
            r
            for r in candidates
            if _sha6((r.sequence or "").strip().upper()) == digest
        ),
        None,
    )

    if row is None:
        raise HTTPException(status_code=404, detail="肽目录条目不存在")

    _vocab_rows, vocab = await _load_vocab(db)
    item = _build_item(row, vocab)
    item["familyDefinition"] = vocab.get(item["peptideTypeCode"], {}).get("definition")
    return item
