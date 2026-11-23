"""
活性肽与知识图谱检索 API
"""
import json
import logging
from pathlib import Path

from fastapi import Depends, HTTPException, Query
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...models import (
    BioactivePeptide,
    PeptideTypeCategory,
    User,
)
from ...services.search.ttl_cache import search_result_cache
from ..deps import get_current_user, get_db_session

# Shared router for peptides module.
from . import router

logger = logging.getLogger(__name__)

# ═══════════════════════════════════════════
# D4 肽链长度分级（审计定稿阈值，查询时派生，不改表结构）
#   2-3 二三肽 / 4-10 短肽 / 11-30 中肽 / >30 长肽
# ═══════════════════════════════════════════
CHAIN_LENGTH_CLASSES: dict[str, tuple[str, int, int | None]] = {
    "DI_TRI_PEPTIDE": ("二三肽", 2, 3),
    "SHORT_PEPTIDE": ("短肽", 4, 10),
    "MEDIUM_PEPTIDE": ("中肽", 11, 30),
    "LONG_PEPTIDE": ("长肽", 31, None),  # 无上界
}
VALID_CHAIN_LENGTH_CLASSES = set(CHAIN_LENGTH_CLASSES)

# 未分类哨兵：peptide_type=__unclassified__ → peptide_type_code IS NULL
UNCLASSIFIED_SENTINEL = "__unclassified__"

# activity_type 同义词表路径（由并行「词表流」产出，可能尚未存在；缺省时回退自由文本）
_ACTIVITY_SYNONYMS_PATH = (
    Path(__file__).resolve().parents[3] / "scripts" / "activity_type_synonyms.json"
)


def _residue_count_expr():
    """残基数 SQL 表达式：直接用 length 列（curated 残基数）。

    注意：不能用 length(sequence) 兜底——合成肽 sequence 是三字母连字符串
    （如 'Trp-Tyr-Val-Val'），length(sequence)=15 是字符串长度而非残基数(=4)。
    实测 length 与 length(sequence) 在 7242 行上不等，故 D4 必须用 length 列。
    仅 length IS NULL（全库 10 行，均 synthetic_unverified）不落入任何分级。
    """
    return BioactivePeptide.length


def _chain_length_condition(cls_code: str):
    """D4 分级 WHERE 条件（闭区间，长肽无上界）。"""
    _, lo, hi = CHAIN_LENGTH_CLASSES[cls_code]
    residues = _residue_count_expr()
    cond = residues >= lo
    if hi is not None:
        cond = and_(cond, residues <= hi)
    return cond


def _load_activity_code_map() -> dict[str, set[str]]:
    """规范 activity code → 覆盖的自由文本 activity_type 集合。

    数据源：backend/scripts/activity_type_synonyms.json（并行词表流产出，可缺省）。
    兼容两种结构：{自由文本: code} 与 {code: [自由文本...]}。
    文件不存在/解析失败时返回空 dict（此时仅支持自由文本过滤，向前兼容）。
    """
    try:
        raw = _ACTIVITY_SYNONYMS_PATH.read_text(encoding="utf-8")
        data = json.loads(raw)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as e:
        logger.warning("activity_type_synonyms.json 解析失败，回退自由文本过滤: %s", e)
        return {}

    code_to_texts: dict[str, set[str]] = {}
    if isinstance(data, dict):
        values = list(data.values())
        if any(isinstance(v, str) for v in values):
            # {自由文本: code}
            for text_val, code in data.items():
                if isinstance(code, str) and isinstance(text_val, str):
                    code_to_texts.setdefault(code, set()).add(text_val)
        else:
            # {code: [自由文本...]}
            for code, texts in data.items():
                if isinstance(code, str) and isinstance(texts, list):
                    code_to_texts.setdefault(code, set()).update(
                        t for t in texts if isinstance(t, str)
                    )
    elif isinstance(data, list):
        # [{code/canonical, synonyms/variants}]
        for item in data:
            if not isinstance(item, dict):
                continue
            code = item.get("code") or item.get("canonical")
            texts = item.get("synonyms") or item.get("variants") or item.get("values") or []
            if isinstance(code, str):
                code_to_texts.setdefault(code, set()).update(
                    t for t in texts if isinstance(t, str)
                )
    return code_to_texts

@router.get("/peptides", summary="DFBP 活性肽检索")
async def search_peptides(
    keyword: str = Query("", description="搜索关键词（序列/来源蛋白/活性类型）"),
    activity_type: str | None = Query(
        None,
        description="活性类型过滤：受控 code（如 ACE_INHIBITORY，需词表流已 seed 同义词表）"
        "或自由文本（如 ACE inhibitory）；非法值返回 400",
    ),
    source_protein: str | None = Query(
        None, description="来源蛋白品类精确过滤（如 Collagen/Casein/Soy protein）"
    ),
    peptide_type: str | None = Query(
        None,
        description="多肽类型码精确过滤(受控词表 code,如 COL=胶原/SOY=大豆/PEA=豌豆)；"
        "传 __unclassified__ 定位未分类(type IS NULL)；非法值返回 400",
    ),
    provenance: str | None = Query(
        None,
        description="溯源过滤: literature_confirmed(真食源肽,逐条PMID/DOI) | synthetic_unverified(合成未确证) | all(默认,向后兼容)",
    ),
    chain_length_class: str | None = Query(
        None,
        description="D4 肽链长度分级过滤: DI_TRI_PEPTIDE(2-3) | SHORT_PEPTIDE(4-10) | "
        "MEDIUM_PEPTIDE(11-30) | LONG_PEPTIDE(>30)；非法值返回 400",
    ),
    food_material_id: int | None = Query(
        None, description="按关联食品原料 ID 过滤（查某食材下的肽）"
    ),
    sort: str = Query(
        "sequence",
        description="排序字段: sequence | activity_type | molecular_weight (默认 sequence)",
    ),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """搜索 DFBP 生物活性肽数据库（数据库优先，内存 fallback）

    溯源分层：库内仅少量为 literature_confirmed（真食源肽，逐条 PMID/DOI 溯源），
    其余多为 synthetic_unverified（合成/未溯源）。前端传 provenance=literature_confirmed
    可只看真食源肽；默认 all 保持向后兼容（不破坏既有调用）。

    新增过滤：
    - chain_length_class：D4 肽链长度分级（查询时派生，不改表）。
    - peptide_type=__unclassified__：定位 type IS NULL 的未分类肽（如 Walnut 那 1 条）。
    - activity_type：兼容受控 code 与自由文本；非法值 400 而非静默空。
    """
    # ── 参数校验（链长分级无需 DB；类型/活性需 DB 词表，缓存命中则跳过）──
    if chain_length_class and chain_length_class not in VALID_CHAIN_LENGTH_CLASSES:
        raise HTTPException(
            400,
            detail=f"非法 chain_length_class='{chain_length_class}'，"
            f"可选值: {sorted(VALID_CHAIN_LENGTH_CLASSES)}",
        )

    # P0 稳定性：短 TTL 缓存。key 含全部影响结果的参数，避免脏读。
    cache_key = (
        f"pep|kw={keyword}|at={activity_type}|sp={source_protein}|"
        f"pt={peptide_type}|pv={provenance}|cl={chain_length_class}|"
        f"fm={food_material_id}|sort={sort}|p{page}n{page_size}"
    )
    cached = search_result_cache.get(cache_key)
    if cached is not None:
        return cached

    # ── peptide_type 合法性校验（受控词表 + 未分类哨兵）──
    if peptide_type and peptide_type != UNCLASSIFIED_SENTINEL:
        valid_pt = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "peptide_type",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        if peptide_type not in valid_pt:
            raise HTTPException(
                400,
                detail=f"非法 peptide_type='{peptide_type}'，未在受控词表(dimension=peptide_type)中；"
                f"可用 code: {sorted(valid_pt)}，或传 '__unclassified__' 查未分类",
            )

    # ── activity_type 解析 + 合法性校验（受控 code 优先，回退自由文本）──
    activity_condition = None
    activity_freetext_targets: set[str] = set()  # 内存 fallback 用
    if activity_type:
        code_map = _load_activity_code_map()
        vocab_codes = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "activity_type",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        # 词表已注册的 code 也算合法（即使同义词表尚未产出其自由文本展开）
        known_codes = set(code_map) | vocab_codes
        if activity_type in known_codes:
            activity_freetext_targets = code_map.get(activity_type, set())
            if activity_freetext_targets:
                lowers = [t.lower() for t in activity_freetext_targets]
                activity_condition = func.lower(BioactivePeptide.activity_type).in_(lowers)
            else:
                # code 合法但同义词表未产出自由文本映射 → 无法展开，明确报错而非静默空
                raise HTTPException(
                    400,
                    detail=f"activity_type code='{activity_type}' 已在词表注册，"
                    "但缺少自由文本同义词映射(activity_type_synonyms.json)，暂无法过滤",
                )
        else:
            # 非受控 code → 当自由文本，校验是否存在于库内实际值（防静默空）
            valid_ft = set((await db.execute(
                select(func.lower(BioactivePeptide.activity_type))
                .where(BioactivePeptide.activity_type.isnot(None))
                .distinct()
            )).scalars().all())
            if activity_type.lower() not in valid_ft:
                raise HTTPException(
                    400,
                    detail=f"非法 activity_type='{activity_type}'，既非受控 code 也非库内实际活性类型；"
                    f"库内可用(前若干): {sorted(valid_ft)[:20]}",
                )
            activity_freetext_targets = {activity_type}
            activity_condition = func.lower(BioactivePeptide.activity_type) == activity_type.lower()

    query = select(BioactivePeptide)
    count_query = select(func.count()).select_from(BioactivePeptide)
    conditions = []

    if keyword:
        like_pattern = f"%{keyword}%"
        conditions.append(
            (BioactivePeptide.sequence.ilike(like_pattern))
            | (BioactivePeptide.source_protein.ilike(like_pattern))
            | (BioactivePeptide.source_organism.ilike(like_pattern))
            | (BioactivePeptide.activity_type.ilike(like_pattern))
        )

    # 来源蛋白品类精确过滤（默认 None 不加 where，向后兼容；与 provenance 等可叠加）
    if source_protein:
        conditions.append(BioactivePeptide.source_protein == source_protein)

    # 多肽类型码精确过滤（受控词表 code / 未分类哨兵；默认 None 不加 where，向后兼容）
    if peptide_type:
        if peptide_type == UNCLASSIFIED_SENTINEL:
            conditions.append(BioactivePeptide.peptide_type_code.is_(None))
        else:
            conditions.append(BioactivePeptide.peptide_type_code == peptide_type)

    # D4 肽链长度分级过滤（查询时派生，不改表结构）
    if chain_length_class:
        conditions.append(_chain_length_condition(chain_length_class))

    # activity_type 过滤（受控 code 已展开为自由文本集合，或自由文本等值）
    if activity_condition is not None:
        conditions.append(activity_condition)

    # 溯源过滤（默认 all 不加 where，向后兼容）
    if provenance and provenance != "all":
        conditions.append(BioactivePeptide.provenance == provenance)

    # 按关联食品原料过滤（查"某食品原料下的肽"）
    if food_material_id is not None:
        conditions.append(BioactivePeptide.food_material_id == food_material_id)

    for cond in conditions:
        query = query.where(cond)
        count_query = count_query.where(cond)

    # 排序（白名单映射，默认 sequence 保持兼容；NULL 值排最后）
    sort_column = {
        "sequence": BioactivePeptide.sequence,
        "activity_type": BioactivePeptide.activity_type,
        "molecular_weight": BioactivePeptide.molecular_weight,
    }.get(sort, BioactivePeptide.sequence)
    query = query.order_by(sort_column.is_(None), sort_column)

    total = (await db.execute(count_query)).scalar() or 0
    items = (await db.execute(
        query.offset((page - 1) * page_size).limit(page_size)
    )).scalars().all()

    # 数据库有结果直接返回
    if total > 0:
        result = {
            "items": [
                {
                    "id": p.id,
                    "sequence": p.sequence,
                    "source_protein": p.source_protein,
                    "source_organism": p.source_organism,
                    # 多肽类型码（受控词表 code，如 COL/SOY/PEA；NULL=未分类）
                    "peptide_type_code": p.peptide_type_code,
                    "activity_type": p.activity_type,
                    "activity_value": p.activity_value,
                    "activity_unit": p.activity_unit,
                    "molecular_weight": p.molecular_weight,
                    "hydrolysis_enzyme": p.hydrolysis_enzyme,
                    # D4 肽链长度分级（派生回显，便于前端展示/核对；NULL=未知残基数）
                    "chain_length_class": _classify_chain_length(p.length),
                    "length": p.length,
                    # 溯源分层 + 食材关联 + 溯源说明（前端区分真食源肽 vs 合成肽）
                    "provenance": p.provenance,
                    "food_material_id": p.food_material_id,
                    "evidence_note": p.evidence_note,
                }
                for p in items
            ],
            "total": total,
            "page": page,
            "page_size": page_size,
        }
        search_result_cache.put(cache_key, result)
        return result

    # Fallback: 从内存知识库搜索
    from ...services.data_sources.dfbp_client import DFBP_PEPTIDE_DATABASE
    results = []
    for idx, pep in enumerate(DFBP_PEPTIDE_DATABASE):
        kw = keyword.lower() if keyword else ""
        match = True
        if kw:
            match = (
                kw in (pep.get("sequence") or "").lower()
                or kw in (pep.get("source_protein") or "").lower()
                or kw in (pep.get("source_organism") or "").lower()
                or kw in (pep.get("activity_type") or "").lower()
            )
        if activity_freetext_targets:
            if (pep.get("activity_type") or "") not in activity_freetext_targets:
                match = False
        # 多肽类型码过滤（内存库多为 NULL=未分类；支持未分类哨兵）
        if peptide_type == UNCLASSIFIED_SENTINEL:
            if pep.get("peptide_type_code"):
                match = False
        elif peptide_type and pep.get("peptide_type_code") != peptide_type:
            match = False
        # D4 肽链长度分级（内存库用 curated length 字段；缺失则无法分级，排除）
        if chain_length_class:
            _, lo, hi = CHAIN_LENGTH_CLASSES[chain_length_class]
            residues = pep.get("length")
            if residues is None or residues < lo or (hi is not None and residues > hi):
                match = False
        if match:
            seq = pep.get("sequence", "")
            results.append({
                "id": -(idx + 1),
                "sequence": seq,
                "source_protein": pep.get("source_protein", ""),
                "source_organism": pep.get("source_organism", ""),
                "peptide_type_code": pep.get("peptide_type_code"),
                "activity_type": pep.get("activity_type", ""),
                "activity_value": pep.get("activity_value"),
                "activity_unit": pep.get("activity_unit", ""),
                "molecular_weight": pep.get("molecular_weight"),
                "hydrolysis_enzyme": pep.get("hydrolysis_enzyme"),
                "chain_length_class": _classify_chain_length(pep.get("length")),
                "length": pep.get("length"),
                # 内存库无溯源/食材关联列，填默认值保持响应结构一致
                "provenance": pep.get("provenance", "synthetic_unverified"),
                "food_material_id": pep.get("food_material_id"),
                "evidence_note": pep.get("evidence_note"),
            })

    total_fb = len(results)
    paginated = results[(page - 1) * page_size : page * page_size]
    return {
        "items": paginated,
        "total": total_fb,
        "page": page,
        "page_size": page_size,
    }


def _classify_chain_length(residues: int) -> str | None:
    """把残基数映射为 D4 分级 code（用于响应回显）。"""
    if residues <= 0:
        return None
    for code, (_, lo, hi) in CHAIN_LENGTH_CLASSES.items():
        if residues >= lo and (hi is None or residues <= hi):
            return code
    return None


@router.get("/peptides/activity-types", summary="活性肽类型列表")
async def get_peptide_activity_types(
    db: AsyncSession = Depends(get_db_session),
):
    """获取所有活性类型及其数量 — 从 PostgreSQL 实时查询"""
    from ...services.data_sources.dfbp_client import ACTIVITY_TYPE_MAP
    result = await db.execute(
        select(BioactivePeptide.activity_type, func.count().label('cnt'))
        .where(BioactivePeptide.activity_type.isnot(None))
        .group_by(BioactivePeptide.activity_type)
        .order_by(func.count().desc())
    )
    rows = result.fetchall()
    return {
        "activity_types": [
            {
                "type_en": row[0],
                "type_cn": ACTIVITY_TYPE_MAP.get(row[0], row[0]),
                "count": row[1],
            }
            for row in rows
        ]
    }


@router.get("/peptides/types", summary="多肽类型下拉列表")
async def get_peptide_types(
    db: AsyncSession = Depends(get_db_session),
):
    """获取多肽类型受控词表（dimension='peptide_type' 且启用），供前端下拉。

    必须注册在 /peptides/{peptide_id} 之前，否则 "types" 被当 id 解析（照 activity-types 现状）。

    每个类型附 count = 该 code 下 provenance='literature_confirmed' 的肽条数
    （类型维度只对确证肽有意义，故默认带 lit_confirmed 守卫），实查非编造。
    另附 unclassified_count = lit_confirmed 且 type IS NULL 的条数（预期 1，Walnut），
    并在列表末尾追加 __unclassified__ 哨兵项供前端「未分类」下拉。前端用 count 显示
    name_cn (count) 并置灰 count=0 的空类型。
    """
    rows = (await db.execute(
        select(PeptideTypeCategory)
        .where(
            PeptideTypeCategory.dimension == "peptide_type",
            PeptideTypeCategory.is_active.is_(True),
        )
        .order_by(PeptideTypeCategory.sort_order, PeptideTypeCategory.code)
    )).scalars().all()

    # 路由层实查 count（LEFT-JOIN 语义：按 peptide_type_code 分组计数，含 NULL 组）
    count_rows = (await db.execute(
        select(BioactivePeptide.peptide_type_code, func.count())
        .where(BioactivePeptide.provenance == "literature_confirmed")
        .group_by(BioactivePeptide.peptide_type_code)
    )).all()
    count_map: dict[str | None, int] = {row[0]: row[1] for row in count_rows}
    unclassified_count = count_map.get(None, 0)

    peptide_types = []
    for r in rows:
        d = r.to_dict()
        d["count"] = count_map.get(r.code, 0)
        peptide_types.append(d)

    # 追加未分类哨兵项（置灰依据：count 可能 >0，如 Walnut 那 1 条）
    peptide_types.append({
        "id": None,
        "code": UNCLASSIFIED_SENTINEL,
        "name_cn": "未分类",
        "name_en": "Unclassified",
        "parent_code": None,
        "dimension": "peptide_type",
        "definition": "已确证但尚未归入任何类型码的肽（peptide_type_code IS NULL）",
        "examples": None,
        "sort_order": 1_000_000,
        "is_active": True,
        "count": unclassified_count,
    })

    return {
        "peptide_types": peptide_types,
        "unclassified_count": unclassified_count,
    }


@router.get("/peptides/{peptide_id}", summary="活性肽详情")
async def get_peptide_detail(
    peptide_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """获取活性肽完整信息（支持内存数据负数 ID）"""
    # 负数 ID：从内存知识库获取
    if peptide_id < 0:
        from ...services.data_sources.dfbp_client import DFBP_PEPTIDE_DATABASE
        idx = -(peptide_id) - 1
        if 0 <= idx < len(DFBP_PEPTIDE_DATABASE):
            pep = DFBP_PEPTIDE_DATABASE[idx]
            return {
                "id": peptide_id,
                "sequence": pep.get("sequence", ""),
                "source_protein": pep.get("source_protein", ""),
                "source_organism": pep.get("source_organism", ""),
                "activity_type": pep.get("activity_type", ""),
                "activity_value": pep.get("activity_value"),
                "activity_unit": pep.get("activity_unit", ""),
                "molecular_weight": pep.get("molecular_weight"),
                "hydrolysis_enzyme": pep.get("hydrolysis_enzyme"),
                "dfbp_id": pep.get("dfbp_id"),
                "literature_doi": pep.get("literature_doi"),
            }
        raise HTTPException(404, detail="活性肽不存在")

    peptide = (await db.execute(
        select(BioactivePeptide).where(BioactivePeptide.id == peptide_id)
    )).scalar_one_or_none()
    if not peptide:
        raise HTTPException(404, detail="活性肽不存在")
    return {
        "id": peptide.id,
        "sequence": peptide.sequence,
        "source_protein": peptide.source_protein,
        "source_organism": peptide.source_organism,
        "activity_type": peptide.activity_type,
        "activity_value": peptide.activity_value,
        "activity_unit": peptide.activity_unit,
        "molecular_weight": peptide.molecular_weight,
        "hydrolysis_enzyme": peptide.hydrolysis_enzyme,
        "dfbp_id": peptide.dfbp_id,
        "literature_doi": peptide.literature_doi,
    }


# ═══════════════════════════════════════════
# 知识图谱
# ═══════════════════════════════════════════


import logging  # noqa: E402

logger = logging.getLogger(__name__)
logger.info("peptides module loaded")
