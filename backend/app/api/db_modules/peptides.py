"""
活性肽与知识图谱检索 API
"""
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, HTTPException, Query, Response
from sqlalchemy import Float, and_, asc, case, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...models import (
    BioactivePeptide,
    PeptideMeasureType,
    PeptideTypeCategory,
    User,
)
from ...services.peptide_analyzer.activity_resolver import (
    HIGHER_IS_STRONGER,
    LOWER_IS_STRONGER,
    UNSPECIFIED,
    resolve_activity,
)
from ...services.search.ttl_cache import search_result_cache
from ..deps import get_current_user, get_db_session, require_user

# Shared router for peptides module.
from . import router
from ._redaction import ENZYME_RE, ENZYME_TOKENS, redact_enzyme_text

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
VALID_POTENCY_DIRECTIONS = {LOWER_IS_STRONGER, HIGHER_IS_STRONGER, UNSPECIFIED}

# 未分类哨兵：peptide_type=__unclassified__ → peptide_type_code IS NULL
UNCLASSIFIED_SENTINEL = "__unclassified__"

# 导出安全上限（防滥用/内存爆掉；当前库 ~1.2 万行，远低于此）
EXPORT_MAX_ROWS = 100_000

# 逐条文献 DOI 溯源的 provenance 值（区分「逐条 DOI 确证」vs「数据库级 APD 背书」）
PROVENANCE_LITERATURE = "literature_confirmed"

# ── P0 泄漏收口：内部/机密字段的对外可见性 ─────────────────────────────
# hydrolysis_enzyme（酶种）属企业机密（方案 S1/S3 已拍板：一律隐藏，含泛称），
# **任何身份都不下发**，故列表/详情构造响应时根本不写入该键。
#
# food_material_id（内部食材关联 ID）与 needs_review（内部审核态）是内部字段：
# - 匿名：不下发（采用「删除键」而非置 None——不向匿名响应暴露字段名，
#   也避免前端把 null 误读为「该肽没有酶/无需复核」）；
# - 登录：保留（内部数据库页需要「待复核」标记与食材关联）。
_ANON_HIDDEN_FIELDS = ("food_material_id", "needs_review")


def _strip_confidential(item: dict) -> dict:
    """从单条响应中移除机密字段（hydrolysis_enzyme 绝不下发）。

    防御性兜底：正常路径已不写入该键，此处再兜一次，防止未来有人把
    p.hydrolysis_enzyme 加回构造处而绕过收口。
    """
    return {k: v for k, v in item.items() if k != "hydrolysis_enzyme"}


# 匿名视角下 evidence_note 的酶种打码：复用共享投影工具（单一词表，避免多处漂移）。
# 背景：evidence_note 是**公开 PubMed 文献原文片段**，但其中会带出酶种名
# （实测全库仅 16 行命中：3 lit + 13 pubmed_audited，如「…papain/ficin 酶解…」）。
# 对外发布口径要求「任何酶名值不外露」，故匿名视角统一替换为占位符，
# 不删除原句（保留文献可读性），也不影响登录用户的内部视图。
_ANON_ENZYME_TOKENS = ENZYME_TOKENS
_ANON_ENZYME_RE = ENZYME_RE
_redact_enzyme_terms = redact_enzyme_text


def _project_for_viewer(items: list[dict], *, is_authenticated: bool) -> list[dict]:
    """按查看者身份投影列表响应（不修改入参，避免污染进程内 TTL 缓存）。

    匿名：删除 _ANON_HIDDEN_FIELDS 中的内部字段，并对 evidence_note 的酶种打码；
    登录：保留内部字段（needs_review / food_material_id），但水解酶一律不下发。
    """
    if is_authenticated:
        return [_strip_confidential(i) for i in items]
    projected = []
    for i in items:
        out = {
            k: v for k, v in i.items()
            if k not in _ANON_HIDDEN_FIELDS and k != "hydrolysis_enzyme"
        }
        if "evidence_note" in out:
            out["evidence_note"] = _redact_enzyme_terms(out["evidence_note"])
        projected.append(out)
    return projected


def _derive_traceability(provenance, literature_doi) -> str:
    """由 (provenance, literature_doi) 派生可溯源性子档（P1-2 方案B·纯函数）。

    诚实派生，不猜，无第四种取值：
    - ``"doi"``      : literature_doi 非空 → 逐条 DOI 确证（最强证据，可直接点链接核对）；
    - ``"database"`` : provenance=='literature_confirmed' 且 literature_doi 空
                       → 数据库级确证（APD 背书：库导入时已确证为真食源肽，但本行无逐条 DOI）；
    - ``"none"``     : 其余（synthetic_unverified / pubmed_audited 等无逐条 DOI 溯源）。

    纯增量：不改动任何 provenance 值/列，仅按上表派生响应字段，向后兼容。
    """
    if literature_doi:
        return "doi"
    if provenance == PROVENANCE_LITERATURE:
        return "database"
    return "none"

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

def _has_metric_columns() -> bool:
    """S0 是否已在 ORM 上加好新度量列（value_numeric/potency_direction）。

    用于排序路径的优雅降级：列未就绪时 sort=activity_value 回退旧 activity_value 排序，
    而不是在执行期抛列不存在错误（也不污染 DB 会话）。
    """
    return hasattr(BioactivePeptide, "value_numeric") and hasattr(
        BioactivePeptide, "potency_direction"
    )


def _is_synthetic_row(row) -> bool:
    """判断一行是否为合成未验证肽（provenance='synthetic_unverified'）。

    合成行的 activity_value/value_numeric 是 generate_peptides.py 用 random 编造的
    假定量值（仅贴 measure_source='none' 标签，数值本身仍假）。这些数字绝不外泄，
    否则用户会看到貌似精确的假 IC50/μM（违反"诚实>好看"红线）。
    """
    prov = getattr(row, "provenance", None)
    if prov is None and isinstance(row, dict):
        prov = row.get("provenance")
    return prov == "synthetic_unverified"


def _suppress_synthetic_quant(row, activity_value, activity_unit, act):
    """合成行定量值抑制：返回置空后的 (activity_value, activity_unit, act)。

    对 provenance='synthetic_unverified' 行，把编造的定量字段全部置 None，
    使列表/详情/导出永不外泄假 IC50/μM。非合成行原样返回（真实肽定量不受影响）。
    act 是 resolve_activity 的结果 dict，抑制其 value_numeric/value_unit/activity_display。
    """
    if not _is_synthetic_row(row):
        return activity_value, activity_unit, act
    suppressed_act = dict(act)
    suppressed_act["value_numeric"] = None
    suppressed_act["value_unit"] = None
    suppressed_act["activity_display"] = "合成未验证数据·无实测活性值"
    return None, None, suppressed_act


def _legacy_activity_value_order() -> tuple:
    """旧 activity_value 排序（纯数值行升序在前，非数值/NULL 沉底）。

    activity_value 是自由文本（可能含 "10.54±1.38"），先 regexp 只保留纯数字行再 CAST，
    避免 InvalidTextRepresentationError。value_numeric 全 NULL 时回退到此。
    """
    av = BioactivePeptide.activity_value
    numeric = case(
        (av.regexp_match(r"^-?[0-9]+(\.[0-9]+)?$"), func.cast(av, Float)),
        else_=None,
    )
    return (numeric.asc().nulls_last(),)


def _activity_value_order_clause() -> tuple:
    """新字段方向归一化排序（强→弱），供 sort=activity_value 使用。

    - potency_direction LOWER_IS_STRONGER：value_numeric 升序（值小=强，排前）。
    - HIGHER_IS_STRONGER：value_numeric 取负升序（值大=强，排前）。
    - UNSPECIFIED：归入 group 1，沉到有方向数据之后。
    - value_numeric 为 NULL 时回退解析 activity_value 纯数字（COALESCE），
      保证 value_numeric 未回填前排序仍可用；两者皆不可用则该行 nulls_last 沉底。
    """
    pd = BioactivePeptide.potency_direction
    vn = BioactivePeptide.value_numeric
    av = BioactivePeptide.activity_value
    numeric_fb = case(
        (av.regexp_match(r"^-?[0-9]+(\.[0-9]+)?$"), func.cast(av, Float)),
        else_=None,
    )
    effective = func.coalesce(vn, numeric_fb)
    normalized = case(
        (pd == LOWER_IS_STRONGER, effective),
        (pd == HIGHER_IS_STRONGER, -effective),
        else_=None,
    )
    group = case((pd.in_([LOWER_IS_STRONGER, HIGHER_IS_STRONGER]), 0), else_=1)
    return (group.asc(), normalized.asc().nulls_last())


async def _peptide_filter_conditions(
    db: AsyncSession,
    *,
    keyword: str,
    activity_type: str | None,
    source_protein: str | None,
    peptide_type: str | None,
    provenance: str | None,
    chain_length_class: str | None,
    function_type: str | None,
    origin_kingdom: str | None,
    measure_type: str | None,
    potency_direction: str | None,
    food_material_id: int | None,
    mechanism_evidence_level: str | None = None,
    min_molecular_weight: float | None,
    max_molecular_weight: float | None,
    min_net_charge: float | None,
    max_net_charge: float | None,
    min_isoelectric_point: float | None,
    max_isoelectric_point: float | None,
    min_hydrophobicity: float | None,
    max_hydrophobicity: float | None,
    min_length: int | None = None,
    max_length: int | None = None,
) -> tuple[list, set[str]]:
    """共享筛选构造：校验 + 构造 WHERE 条件（search 与 export 复用，避免重复造轮子）。

    返回 (conditions, activity_freetext_targets)。conditions 是 SQLAlchemy 条件列表，
    由调用方 .where(*conditions)；activity_freetext_targets 供内存 fallback（export 不用）。
    非法值抛 400（与 search_peptides 同策略：非法值明确报错而非静默空集）。
    """
    if chain_length_class and chain_length_class not in VALID_CHAIN_LENGTH_CLASSES:
        raise HTTPException(
            400,
            detail=f"非法 chain_length_class='{chain_length_class}'，"
            f"可选值: {sorted(VALID_CHAIN_LENGTH_CLASSES)}",
        )
    if potency_direction and potency_direction not in VALID_POTENCY_DIRECTIONS:
        raise HTTPException(
            400,
            detail=f"非法 potency_direction='{potency_direction}'，"
            f"可选值: {sorted(VALID_POTENCY_DIRECTIONS)}",
        )
    for lo, hi, label in (
        (min_molecular_weight, max_molecular_weight, "molecular_weight"),
        (min_net_charge, max_net_charge, "net_charge"),
        (min_isoelectric_point, max_isoelectric_point, "isoelectric_point"),
        (min_hydrophobicity, max_hydrophobicity, "hydrophobicity"),
        (min_length, max_length, "length"),
    ):
        if lo is not None and hi is not None and lo > hi:
            raise HTTPException(
                400,
                detail=f"理化范围非法：{label} 的 min({lo}) > max({hi})；请传 min<=max 的范围",
            )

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
    if function_type:
        valid_ft = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "activity_type",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        if function_type not in valid_ft:
            raise HTTPException(
                400,
                detail=f"非法 function_type='{function_type}'，未在受控词表"
                f"(dimension=activity_type)中；可用 code: {sorted(valid_ft)}",
            )
    if measure_type:
        valid_mt = set((await db.execute(
            select(PeptideMeasureType.code).where(
                PeptideMeasureType.is_active.is_(True),
            )
        )).scalars().all())
        if measure_type not in valid_mt:
            raise HTTPException(
                400,
                detail=f"非法 measure_type='{measure_type}'，未在受控词表"
                f"(peptide_measure_types)中；可用 code: {sorted(valid_mt)}",
            )
    if origin_kingdom:
        valid_ok = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "origin_kingdom",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        if origin_kingdom not in valid_ok:
            raise HTTPException(
                400,
                detail=f"非法 origin_kingdom='{origin_kingdom}'，未在受控词表"
                f"(dimension=origin_kingdom)中；可用 code: {sorted(valid_ok)}",
            )

    activity_condition = None
    activity_freetext_targets: set[str] = set()
    if activity_type:
        code_map = _load_activity_code_map()
        vocab_codes = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "activity_type",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        known_codes = set(code_map) | vocab_codes
        if activity_type in known_codes:
            activity_freetext_targets = code_map.get(activity_type, set())
            if activity_freetext_targets:
                lowers = [t.lower() for t in activity_freetext_targets]
                activity_condition = func.lower(BioactivePeptide.activity_type).in_(lowers)
            else:
                raise HTTPException(
                    400,
                    detail=f"activity_type code='{activity_type}' 已在词表注册，"
                    "但缺少自由文本同义词映射(activity_type_synonyms.json)，暂无法过滤",
                )
        else:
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

    conditions: list = []
    if keyword:
        like_pattern = f"%{keyword}%"
        conditions.append(
            (BioactivePeptide.sequence.ilike(like_pattern))
            | (BioactivePeptide.source_protein.ilike(like_pattern))
            | (BioactivePeptide.source_organism.ilike(like_pattern))
            | (BioactivePeptide.activity_type.ilike(like_pattern))
        )
    if source_protein:
        conditions.append(BioactivePeptide.source_protein == source_protein)
    if peptide_type:
        if peptide_type == UNCLASSIFIED_SENTINEL:
            conditions.append(BioactivePeptide.peptide_type_code.is_(None))
        else:
            conditions.append(BioactivePeptide.peptide_type_code == peptide_type)
    if chain_length_class:
        conditions.append(_chain_length_condition(chain_length_class))
    if activity_condition is not None:
        conditions.append(activity_condition)
    if function_type:
        conditions.append(BioactivePeptide.function_type == function_type)
    if origin_kingdom:
        conditions.append(BioactivePeptide.origin_kingdom == origin_kingdom)
    if measure_type:
        conditions.append(BioactivePeptide.measure_type == measure_type)
    if potency_direction:
        conditions.append(BioactivePeptide.potency_direction == potency_direction)
    if mechanism_evidence_level:
        if mechanism_evidence_level not in ("LIT_MECHANISM", "FUNCTION_ONLY", "UNKNOWN"):
            raise HTTPException(
                400,
                detail=f"非法 mechanism_evidence_level='{mechanism_evidence_level}'，"
                "未在受控三档（LIT_MECHANISM/FUNCTION_ONLY/UNKNOWN）",
            )
        conditions.append(
            BioactivePeptide.mechanism_evidence_level == mechanism_evidence_level
        )
    # C1：export 同步支持逗号分隔多值 provenance（与 search 一致）
    if provenance and provenance != "all":
        prov_values = [v.strip() for v in provenance.split(",") if v.strip()]
        if len(prov_values) == 1:
            conditions.append(BioactivePeptide.provenance == prov_values[0])
        elif prov_values:
            conditions.append(BioactivePeptide.provenance.in_(prov_values))
    if food_material_id is not None:
        conditions.append(BioactivePeptide.food_material_id == food_material_id)
    # 理化范围（NULL 行自然排除）
    if min_molecular_weight is not None:
        conditions.append(BioactivePeptide.molecular_weight >= min_molecular_weight)
    if max_molecular_weight is not None:
        conditions.append(BioactivePeptide.molecular_weight <= max_molecular_weight)
    if min_net_charge is not None:
        conditions.append(BioactivePeptide.net_charge >= min_net_charge)
    if max_net_charge is not None:
        conditions.append(BioactivePeptide.net_charge <= max_net_charge)
    if min_isoelectric_point is not None:
        conditions.append(BioactivePeptide.isoelectric_point >= min_isoelectric_point)
    if max_isoelectric_point is not None:
        conditions.append(BioactivePeptide.isoelectric_point <= max_isoelectric_point)
    if min_hydrophobicity is not None:
        conditions.append(BioactivePeptide.hydrophobicity >= min_hydrophobicity)
    if max_hydrophobicity is not None:
        conditions.append(BioactivePeptide.hydrophobicity <= max_hydrophobicity)
    # 残基数范围（bioactive_peptides.length 列=残基数；NULL 行在范围过滤下自然排除，不补不猜）
    if min_length is not None:
        conditions.append(BioactivePeptide.length >= min_length)
    if max_length is not None:
        conditions.append(BioactivePeptide.length <= max_length)

    return conditions, activity_freetext_targets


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
    function_type: str | None = Query(
        None,
        description="D7 受控功能码过滤（受控词表 dimension=activity_type，如 "
        "ACE-INH/ANTIOX/DPP4-INH）；非法值返回 400",
    ),
    origin_kingdom: str | None = Query(
        None,
        description="D2 来源界过滤（受控词表 dimension=origin_kingdom）："
        "ANIMALIA/PLANTAE/FUNGI/BACTERIA/VIRUS；非法值返回 400",
    ),
    measure_type: str | None = Query(
        None,
        description="P0 度量类型过滤（受控词表 peptide_measure_types，如 IC50/EC50/MIC）；"
        "非法值返回 400",
    ),
    potency_direction: str | None = Query(
        None,
        description="P0 效价方向过滤: LOWER_IS_STRONGER | HIGHER_IS_STRONGER | "
        "UNSPECIFIED；非法值返回 400。用于只看方向已知的肽",
    ),
    mechanism_evidence_level: str | None = Query(
        None,
        description="机理证据等级过滤: LIT_MECHANISM(机理已有文献记载) | "
        "FUNCTION_ONLY(仅确认功能类别,机理待验证) | UNKNOWN(功能与机理均未记录)；"
        "非法值返回 400",
    ),
    food_material_id: int | None = Query(
        None, description="按关联食品原料 ID 过滤（查某食材下的肽）"
    ),
    # ── 理化属性范围过滤（数据 ~100% 完整：MW/net_charge/isoelectric_point/hydrophobicity）──
    # 范围边界不预设上下限（值域因列而异：MW 132-5025、charge -6.2-8.0、pI 2.66-13.18、
    # hydrophobicity -4.5-4.5），只校验 min<=max；NULL 值行（各 10 行）在范围过滤下自然排除。
    min_molecular_weight: float | None = Query(
        None, ge=0, description="分子量下限 (Da)，如 132；与 max 组成范围"
    ),
    max_molecular_weight: float | None = Query(
        None, ge=0, description="分子量上限 (Da)，如 1000（<1kDa 利于吸收）"
    ),
    min_net_charge: float | None = Query(
        None, description="净电荷下限，如 0（阳离子肽抗菌特征）；可为负"
    ),
    max_net_charge: float | None = Query(
        None, description="净电荷上限；可为负"
    ),
    min_isoelectric_point: float | None = Query(
        None, ge=0, le=14, description="等电点下限 (pI)，如 7"
    ),
    max_isoelectric_point: float | None = Query(
        None, ge=0, le=14, description="等电点上限 (pI)"
    ),
    min_hydrophobicity: float | None = Query(
        None, description="疏水性下限（Kyte-Doolittle 标度，负=亲水/正=疏水）"
    ),
    max_hydrophobicity: float | None = Query(
        None, description="疏水性上限"
    ),
    # ── 残基数范围过滤（bioactive_peptides.length 列=残基数；与 D4 分级互补，可精确到具体范围）──
    min_length: int | None = Query(
        None, ge=1, description="残基数下限（对应 length 列，>=1）；如 5；与 max_length 组成范围"
    ),
    max_length: int | None = Query(
        None, ge=1, description="残基数上限（对应 length 列，>=1）；如 30；NULL 残基数行不落入范围"
    ),
    sort: str = Query(
        "sequence",
        description="排序字段: sequence | activity_type | molecular_weight | activity_value "
        "(activity_value=按新度量 potency_direction/value_numeric 方向归一化，强→弱) | "
        "net_charge | isoelectric_point | hydrophobicity (理化排序，NULL 排最后；默认 sequence)",
    ),
    order: str = Query(
        "asc",
        pattern="^(asc|desc)$",
        description="排序方向: asc | desc（默认 asc，NULL 恒排最后；非法值 400）。"
        "仅对简单列排序(sequence/activity_type/molecular_weight/理化四列)生效；"
        "activity_value 走效力归一化排序，方向由 potency_direction 决定，本参数不作用",
    ),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """搜索 DFBP 生物活性肽数据库（数据库优先，内存 fallback）

    溯源分层（provenance）：库内 literature_confirmed=3595（文献确证肽，但其中仅 287 条有
    逐条 DOI 溯源、3308 条为 APD 数据库级背书无逐条 DOI）、synthetic_unverified=7560（合成/
    未溯源）、pubmed_audited=505（PubMed 摘要审计）。前端传 provenance=literature_confirmed
    可只看文献确证肽；默认 all 保持向后兼容（不破坏既有调用）。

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

    # P0 效价方向合法性（纯枚举，无需 DB）
    if potency_direction and potency_direction not in VALID_POTENCY_DIRECTIONS:
        raise HTTPException(
            400,
            detail=f"非法 potency_direction='{potency_direction}'，"
            f"可选值: {sorted(VALID_POTENCY_DIRECTIONS)}",
        )

    # P0 稳定性：短 TTL 缓存。key 含全部影响结果的参数，避免脏读。
    cache_key = (
        f"pep|kw={keyword}|at={activity_type}|sp={source_protein}|"
        f"pt={peptide_type}|pv={provenance}|cl={chain_length_class}|"
        f"ft={function_type}|mt={measure_type}|pd={potency_direction}|"
        f"ok={origin_kingdom}|mel={mechanism_evidence_level}|"
        f"fm={food_material_id}|sort={sort}|order={order}|p{page}n{page_size}|"
        f"mw={min_molecular_weight}-{max_molecular_weight}|"
        f"nc={min_net_charge}-{max_net_charge}|"
        f"pi={min_isoelectric_point}-{max_isoelectric_point}|"
        f"hy={min_hydrophobicity}-{max_hydrophobicity}|"
        f"len={min_length}-{max_length}"
    )
    cached = search_result_cache.get(cache_key)
    if cached is not None:
        # P0 泄漏收口：缓存里存的是「登录可见的完整内部视图」，按当前查看者再投影，
        # 保证匿名请求永远拿不到 needs_review / food_material_id（缓存 key 不含身份，
        # 故投影必须发生在缓存读取之后，而不是缓存写入之前）。
        return {
            **cached,
            "items": _project_for_viewer(
                cached["items"], is_authenticated=current_user is not None
            ),
        }

    # ── 理化范围参数合法性校验（min<=max；非法 400 而非静默空集）──
    for lo, hi, label in (
        (min_molecular_weight, max_molecular_weight, "molecular_weight"),
        (min_net_charge, max_net_charge, "net_charge"),
        (min_isoelectric_point, max_isoelectric_point, "isoelectric_point"),
        (min_hydrophobicity, max_hydrophobicity, "hydrophobicity"),
        (min_length, max_length, "length"),
    ):
        if lo is not None and hi is not None and lo > hi:
            raise HTTPException(
                400,
                detail=f"理化范围非法：{label} 的 min({lo}) > max({hi})；"
                "请传 min<=max 的范围",
            )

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

    # ── function_type / measure_type 合法性校验（受控词表；与 peptide_type 同策略：
    #    非法值 400 而非静默返回空集）──
    if function_type:
        valid_ft = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "activity_type",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        if function_type not in valid_ft:
            raise HTTPException(
                400,
                detail=f"非法 function_type='{function_type}'，未在受控词表"
                f"(dimension=activity_type)中；可用 code: {sorted(valid_ft)}",
            )

    if measure_type:
        valid_mt = set((await db.execute(
            select(PeptideMeasureType.code).where(
                PeptideMeasureType.is_active.is_(True),
            )
        )).scalars().all())
        if measure_type not in valid_mt:
            raise HTTPException(
                400,
                detail=f"非法 measure_type='{measure_type}'，未在受控词表"
                f"(peptide_measure_types)中；可用 code: {sorted(valid_mt)}",
            )

    if origin_kingdom:
        valid_ok = set((await db.execute(
            select(PeptideTypeCategory.code).where(
                PeptideTypeCategory.dimension == "origin_kingdom",
                PeptideTypeCategory.is_active.is_(True),
            )
        )).scalars().all())
        if origin_kingdom not in valid_ok:
            raise HTTPException(
                400,
                detail=f"非法 origin_kingdom='{origin_kingdom}'，未在受控词表"
                f"(dimension=origin_kingdom)中；可用 code: {sorted(valid_ok)}",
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

    # D7 受控功能码过滤（function_type 已在 8451 行全量回填，可直接精确等值）
    if function_type:
        conditions.append(BioactivePeptide.function_type == function_type)

    # D2 来源界过滤（origin_kingdom 已回填 90.9%，可直接精确等值）
    if origin_kingdom:
        conditions.append(BioactivePeptide.origin_kingdom == origin_kingdom)

    # P0 度量类型过滤（measure_type 受控词表 code）
    if measure_type:
        conditions.append(BioactivePeptide.measure_type == measure_type)

    # P0 效价方向过滤（区分"方向已知" vs UNSPECIFIED，用于只看可比较的活性值）
    if potency_direction:
        conditions.append(BioactivePeptide.potency_direction == potency_direction)

    # 机理证据等级过滤（三档受控码；已在 11660 行全量标注，可直接精确等值）
    if mechanism_evidence_level:
        if mechanism_evidence_level not in ("LIT_MECHANISM", "FUNCTION_ONLY", "UNKNOWN"):
            raise HTTPException(
                400,
                detail=f"非法 mechanism_evidence_level='{mechanism_evidence_level}'，"
                "未在受控三档（LIT_MECHANISM/FUNCTION_ONLY/UNKNOWN）",
            )
        conditions.append(
            BioactivePeptide.mechanism_evidence_level == mechanism_evidence_level
        )

    # 溯源过滤（默认 all 不加 where，向后兼容）
    # C1：支持逗号分隔多值（如 "literature_confirmed,pubmed_audited"），
    # 让"仅看已确证食源肽"开关能同时纳入 DOI 与 PMID 两类可溯源真肽。
    if provenance and provenance != "all":
        prov_values = [v.strip() for v in provenance.split(",") if v.strip()]
        if len(prov_values) == 1:
            conditions.append(BioactivePeptide.provenance == prov_values[0])
        elif prov_values:
            conditions.append(BioactivePeptide.provenance.in_(prov_values))

    # 按关联食品原料过滤（查"某食品原料下的肽"）
    if food_material_id is not None:
        conditions.append(BioactivePeptide.food_material_id == food_material_id)

    # ── 理化属性范围过滤（MW/净电荷/pI/疏水性；数据 ~100% 完整；NULL 行自然排除）──
    # 用 >= / <= 闭区间；列已有索引时范围查询可走索引。仅在有值时追加条件，向后兼容。
    if min_molecular_weight is not None:
        conditions.append(BioactivePeptide.molecular_weight >= min_molecular_weight)
    if max_molecular_weight is not None:
        conditions.append(BioactivePeptide.molecular_weight <= max_molecular_weight)
    if min_net_charge is not None:
        conditions.append(BioactivePeptide.net_charge >= min_net_charge)
    if max_net_charge is not None:
        conditions.append(BioactivePeptide.net_charge <= max_net_charge)
    if min_isoelectric_point is not None:
        conditions.append(BioactivePeptide.isoelectric_point >= min_isoelectric_point)
    if max_isoelectric_point is not None:
        conditions.append(BioactivePeptide.isoelectric_point <= max_isoelectric_point)
    if min_hydrophobicity is not None:
        conditions.append(BioactivePeptide.hydrophobicity >= min_hydrophobicity)
    if max_hydrophobicity is not None:
        conditions.append(BioactivePeptide.hydrophobicity <= max_hydrophobicity)

    # ── 残基数范围过滤（length 列=残基数；NULL 行自然排除；min>max 由 helper 校验，此处 DB 路径兜底）──
    if min_length is not None:
        conditions.append(BioactivePeptide.length >= min_length)
    if max_length is not None:
        conditions.append(BioactivePeptide.length <= max_length)

    for cond in conditions:
        query = query.where(cond)
        count_query = count_query.where(cond)

    # 排序（白名单映射，默认 sequence 保持兼容；NULL 值排最后）
    # sort=activity_value 走新度量方向归一化排序（强→弱）；S0 未就绪时优雅回退旧排序。
    if sort == "activity_value":
        if _has_metric_columns():
            query = query.order_by(*_activity_value_order_clause())
        else:
            logger.warning(
                "value_numeric/potency_direction 列尚未就绪(S0 未完成)，"
                "sort=activity_value 回退旧 activity_value 排序"
            )
            query = query.order_by(*_legacy_activity_value_order())
    else:
        sort_column = {
            "sequence": BioactivePeptide.sequence,
            "activity_type": BioactivePeptide.activity_type,
            "molecular_weight": BioactivePeptide.molecular_weight,
            # 理化排序（与理化范围过滤配套；NULL 值排最后，沿用 is_(None) 前置）
            "net_charge": BioactivePeptide.net_charge,
            "isoelectric_point": BioactivePeptide.isoelectric_point,
            "hydrophobicity": BioactivePeptide.hydrophobicity,
        }.get(sort, BioactivePeptide.sequence)
        # 按方向排序；NULL 恒排最后（is_(None) 始终升序前置，非 NULL 部分按 asc/desc）
        _dir = desc if order == "desc" else asc
        query = query.order_by(sort_column.is_(None), _dir(sort_column))

    total = (await db.execute(count_query)).scalar() or 0
    items = (await db.execute(
        query.offset((page - 1) * page_size).limit(page_size)
    )).scalars().all()

    # 数据库有结果直接返回
    if total > 0:
        out_items = []
        for p in items:
            # 单点读适配：返回新度量字段（value_numeric 未回填前由 resolver 回退 activity_value）
            act = resolve_activity(p)
            # 合成行定量抑制：synthetic_unverified 行编造的 activity_value/value_numeric
            # 绝不外泄（否则用户看到貌似精确的假 IC50/μM）
            act_value, act_unit, act = _suppress_synthetic_quant(
                p, p.activity_value, p.activity_unit, act
            )
            out_items.append({
                "id": p.id,
                "sequence": p.sequence,
                "source_protein": p.source_protein,
                "source_organism": p.source_organism,
                # 多肽类型码（受控词表 code，如 COL/SOY/PEA；NULL=未分类）
                "peptide_type_code": p.peptide_type_code,
                "activity_type": p.activity_type,
                # D7 受控功能码（由 activity_type 确定性映射回填；NULL=未映射）
                "function_type": getattr(p, "function_type", None),
                # D2 来源界受控码（由 source_organism 学名确定性派生；NULL=未知/非生物）
                "origin_kingdom": getattr(p, "origin_kingdom", None),
                "activity_value": act_value,
                "activity_unit": act_unit,
                # P0 新度量字段（读适配回显；未回填时 value_numeric 可能为 None）
                "measure_type": act["measure_type"],
                "value_numeric": act["value_numeric"],
                "value_unit": act["value_unit"],
                "potency_direction": act["potency_direction"],
                "activity_display": act["activity_display"],
                "needs_review": getattr(p, "needs_review", None),
                "molecular_weight": p.molecular_weight,
                # 理化属性回显（与范围过滤配套，便于前端展示/核对；NULL=未计算）
                "net_charge": getattr(p, "net_charge", None),
                "isoelectric_point": getattr(p, "isoelectric_point", None),
                "hydrophobicity": getattr(p, "hydrophobicity", None),
                # P0 泄漏收口：不写入 hydrolysis_enzyme（酶种属企业机密，任何身份都不下发）
                # D4 肽链长度分级（派生回显，便于前端展示/核对；NULL=未知残基数）
                "chain_length_class": _classify_chain_length(p.length),
                "length": p.length,
                # 溯源分层 + 食材关联 + 溯源说明（前端区分真食源肽 vs 合成肽）
                "provenance": p.provenance,
                "food_material_id": p.food_material_id,
                "evidence_note": p.evidence_note,
                # P1-2 子档：逐条 DOI 确证 vs 数据库级(APD)确证（派生字段，纯增量）
                "literature_doi": p.literature_doi,
                "traceability": _derive_traceability(p.provenance, p.literature_doi),
                # 机理证据等级（方案A·第C部分：诚实置信标注）
                "mechanism_evidence_level": getattr(p, "mechanism_evidence_level", None),
            })
        result = {
            "items": out_items,
            "total": total,
            "page": page,
            "page_size": page_size,
        }
        # 缓存存「登录可见的完整内部视图」（不含水解酶），匿名读取时再投影剥离内部字段
        search_result_cache.put(cache_key, result)
        return {
            **result,
            "items": _project_for_viewer(
                result["items"], is_authenticated=current_user is not None
            ),
        }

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
        # 残基数范围过滤（内存库同样生效，避免 DB 0 命中时 fallback 泄漏范围外行；NULL 排除）
        _res = pep.get("length")
        if min_length is not None and (_res is None or _res < min_length):
            match = False
        if max_length is not None and (_res is None or _res > max_length):
            match = False
        # D7/P0 过滤在内存库一样生效，避免 DB 0 命中时 fallback 泄漏全量
        if function_type and pep.get("function_type") != function_type:
            match = False
        if origin_kingdom and pep.get("origin_kingdom") != origin_kingdom:
            match = False
        if measure_type:
            _act = resolve_activity(pep)
            if _act["measure_type"] != measure_type:
                match = False
        if potency_direction:
            _act = resolve_activity(pep)
            if _act["potency_direction"] != potency_direction:
                match = False
        if match:
            seq = pep.get("sequence", "")
            # 内存库无新度量列，resolve_activity 回退解析 activity_value/activity_unit
            act = resolve_activity(pep)
            # 合成行定量抑制：内存库 synthetic 行同样不外泄编造定量值
            mem_value, mem_unit, act = _suppress_synthetic_quant(
                pep, pep.get("activity_value"), pep.get("activity_unit", ""), act
            )
            results.append({
                "id": -(idx + 1),
                "sequence": seq,
                "source_protein": pep.get("source_protein", ""),
                "source_organism": pep.get("source_organism", ""),
                "peptide_type_code": pep.get("peptide_type_code"),
                "activity_type": pep.get("activity_type", ""),
                "function_type": pep.get("function_type"),
                "origin_kingdom": pep.get("origin_kingdom"),
                "activity_value": mem_value,
                "activity_unit": mem_unit,
                # P0 新度量字段（内存库从 unit/value 文本派生；无结构化列）
                "measure_type": act["measure_type"],
                "value_numeric": act["value_numeric"],
                "value_unit": act["value_unit"],
                "potency_direction": act["potency_direction"],
                "activity_display": act["activity_display"],
                "needs_review": pep.get("needs_review"),
                "molecular_weight": pep.get("molecular_weight"),
                # P0 泄漏收口：不写入 hydrolysis_enzyme（酶种属企业机密，任何身份都不下发）
                "chain_length_class": _classify_chain_length(pep.get("length")),
                "length": pep.get("length"),
                # 内存库无溯源/食材关联列，填默认值保持响应结构一致
                "provenance": pep.get("provenance", "synthetic_unverified"),
                "food_material_id": pep.get("food_material_id"),
                "evidence_note": pep.get("evidence_note"),
                # P1-2 子档：内存库多为合成行（无逐条 DOI），诚实落 none/database
                "literature_doi": pep.get("literature_doi"),
                "traceability": _derive_traceability(
                    pep.get("provenance", "synthetic_unverified"),
                    pep.get("literature_doi"),
                ),
                # 机理证据等级（内存库无此列，回退填 None 保持响应结构一致）
                "mechanism_evidence_level": pep.get("mechanism_evidence_level"),
            })

    total_fb = len(results)
    paginated = results[(page - 1) * page_size : page * page_size]
    return {
        "items": _project_for_viewer(paginated, is_authenticated=current_user is not None),
        "total": total_fb,
        "page": page,
        "page_size": page_size,
    }


@router.get("/peptides/export", summary="按当前筛选导出全库 CSV")
async def export_peptides_csv(
    # 与 search_peptides 相同的筛选参数（复用 _peptide_filter_conditions）
    keyword: str = Query("", description="搜索关键词"),
    activity_type: str | None = Query(None),
    source_protein: str | None = Query(None),
    peptide_type: str | None = Query(None),
    provenance: str | None = Query(None),
    chain_length_class: str | None = Query(None),
    function_type: str | None = Query(None),
    origin_kingdom: str | None = Query(None),
    measure_type: str | None = Query(None),
    potency_direction: str | None = Query(None),
    mechanism_evidence_level: str | None = Query(None),
    food_material_id: int | None = Query(None),
    min_molecular_weight: float | None = Query(None, ge=0),
    max_molecular_weight: float | None = Query(None, ge=0),
    min_net_charge: float | None = Query(None),
    max_net_charge: float | None = Query(None),
    min_isoelectric_point: float | None = Query(None, ge=0, le=14),
    max_isoelectric_point: float | None = Query(None, ge=0, le=14),
    min_hydrophobicity: float | None = Query(None),
    max_hydrophobicity: float | None = Query(None),
    min_length: int | None = Query(None, ge=1),
    max_length: int | None = Query(None, ge=1),
    sort: str = Query("sequence"),
    order: str = Query("asc", pattern="^(asc|desc)$"),
    db: AsyncSession = Depends(get_db_session),
    # P0 泄漏收口：必须登录（严格依赖 → 匿名 401）。注意不能复用 get_current_user：
    # 它是 auto_error=False 的可选认证，匿名只会返回 None，等于假鉴权。
    current_user: User = Depends(require_user),
):
    """按当前筛选导出全部匹配行 CSV（无分页；安全上限 EXPORT_MAX_ROWS）。

    鉴权（P0 收口）：必须登录，匿名/无效令牌 → 401（WWW-Authenticate: Bearer）。
    列与前端 PeptidesTab 导出 CSV 一致；理化 NULL 导空串（不导 0，与列表诚实一致）。
    值多为受控码/原文（诚实导出库内实值）；链长分级用中文标签（有后端常量）。

    列数变更（P0，21 列，原 22 列）：已**移除「水解酶」列**——酶种（含商品酶名与
    通用蛋白酶名）属企业机密，方案 S1/S3 已拍板「一律隐藏」，故即使登录用户也不导出。
    """
    conditions, _ = await _peptide_filter_conditions(
        db,
        keyword=keyword, activity_type=activity_type, source_protein=source_protein,
        peptide_type=peptide_type, provenance=provenance,
        chain_length_class=chain_length_class, function_type=function_type,
        origin_kingdom=origin_kingdom, measure_type=measure_type,
        potency_direction=potency_direction, food_material_id=food_material_id,
        mechanism_evidence_level=mechanism_evidence_level,
        min_molecular_weight=min_molecular_weight, max_molecular_weight=max_molecular_weight,
        min_net_charge=min_net_charge, max_net_charge=max_net_charge,
        min_isoelectric_point=min_isoelectric_point, max_isoelectric_point=max_isoelectric_point,
        min_hydrophobicity=min_hydrophobicity, max_hydrophobicity=max_hydrophobicity,
        min_length=min_length, max_length=max_length,
    )
    query = select(BioactivePeptide).where(*conditions)
    # 排序（与 search 同白名单 + 方向；activity_value 走效力归一化，导出统一用简单列）
    sort_column = {
        "sequence": BioactivePeptide.sequence,
        "activity_type": BioactivePeptide.activity_type,
        "molecular_weight": BioactivePeptide.molecular_weight,
        "net_charge": BioactivePeptide.net_charge,
        "isoelectric_point": BioactivePeptide.isoelectric_point,
        "hydrophobicity": BioactivePeptide.hydrophobicity,
    }.get(sort, BioactivePeptide.sequence)
    _dir = desc if order == "desc" else asc
    query = query.order_by(sort_column.is_(None), _dir(sort_column))

    rows = (await db.execute(query.limit(EXPORT_MAX_ROWS))).scalars().all()

    def _cell(v) -> str:
        return "" if v is None else str(v)

    def _physico(v, digits: int) -> str:
        return "" if v is None else f"{float(v):.{digits}f}"

    # P0 泄漏收口：列数 22 → 21，移除「水解酶」（企业机密，任何身份都不导出）。
    # 前端 PeptidesTab 只把响应当二进制 blob 下载，不解析列，故列数变化不影响调用方。
    headers = [
        "序列", "长度", "链长分级", "来源蛋白", "来源生物", "来源界",
        "来源类型", "活性类型", "功能码", "活性值", "单位",
        "效价方向", "分子量(Da)", "净电荷", "等电点(pI)", "疏水性(KD)", "溯源分层",
        "文献DOI", "可溯源性", "待复核",
        "机理证据等级",
    ]
    lines = [",".join(f'"{h}"' for h in headers)]
    for p in rows:
        clc = _classify_chain_length(p.length)
        # 合成行定量抑制：CSV 导出同样不外泄 synthetic 行编造的活性值
        exp_value, exp_unit, _ = _suppress_synthetic_quant(
            p, p.activity_value, p.activity_unit, {}
        )
        lines.append(",".join(f'"{c}"' for c in [
            _cell(p.sequence),
            _cell(p.length),
            CHAIN_LENGTH_CLASSES[clc][0] if clc else "",
            _cell(p.source_protein),
            _cell(p.source_organism),
            _cell(p.origin_kingdom),
            _cell(p.peptide_type_code),
            _cell(p.activity_type),
            _cell(getattr(p, "function_type", None)),
            _cell(exp_value),
            _cell(exp_unit),
            _cell(p.potency_direction),
            _cell(p.molecular_weight),
            _physico(getattr(p, "net_charge", None), 2),
            _physico(getattr(p, "isoelectric_point", None), 2),
            _physico(getattr(p, "hydrophobicity", None), 3),
            # P0 泄漏收口：不导出 p.hydrolysis_enzyme（酶种属企业机密）
            _cell(p.provenance),
            _cell(p.literature_doi),
            _derive_traceability(p.provenance, p.literature_doi),
            "是" if getattr(p, "needs_review", False) else "",
            _cell(getattr(p, "mechanism_evidence_level", None)),
        ]))

    csv = "\ufeff" + "\n".join(lines)
    filename = f"peptides_export_{datetime.now(timezone.utc).date().isoformat()}.csv"
    return Response(
        content=csv.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _classify_chain_length(residues: int | None) -> str | None:
    """把残基数映射为 D4 分级 code（用于响应回显）。

    residues 可为 None：bioactive_peptides.length 有 10 行为 NULL（非标准/命名肽）。
    此前签名标注 int 但调用方直接传 p.length，NULL 行会触发
    TypeError: '<=' not supported between NoneType and int → 整页 500。
    这里显式短路返回 None（=未知残基数，前端不显示链长徽章）。
    """
    if residues is None or residues <= 0:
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
    口径说明（P1-2）：此 count 的 lit_confirmed 桶**不区分**「逐条 DOI 确证」与
    「数据库级 APD 背书（literature_confirmed 且无 DOI）」两个子档，保持既有窄口径
    不变（向后兼容）；子档区分由 /peptides 与 /peptides/type-stats 端点的
    traceability / count_lit_doi / count_lit_apd 字段承载。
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


def _project_detail_for_viewer(payload: dict, *, is_authenticated: bool) -> dict:
    """详情端点按查看者身份投影（列表投影的单条版本）。

    匿名：删除 needs_review / food_material_id；水解酶任何身份都不下发。
    """
    return _project_for_viewer([payload], is_authenticated=is_authenticated)[0]


@router.get("/peptides/{peptide_id}", summary="活性肽详情")
async def get_peptide_detail(
    peptide_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """获取活性肽完整信息（支持内存数据负数 ID）。

    P0 泄漏收口：匿名不下发 needs_review / food_material_id（删键，不置 None）；
    hydrolysis_enzyme 对任何身份都不下发（酶种属企业机密）。
    """
    is_authenticated = current_user is not None
    # 负数 ID：从内存知识库获取
    if peptide_id < 0:
        from ...services.data_sources.dfbp_client import DFBP_PEPTIDE_DATABASE
        idx = -(peptide_id) - 1
        if 0 <= idx < len(DFBP_PEPTIDE_DATABASE):
            pep = DFBP_PEPTIDE_DATABASE[idx]
            _act = resolve_activity(pep)
            # 合成行定量抑制：内存库 detail 同样不外泄编造定量值
            _val, _unit, _act = _suppress_synthetic_quant(
                pep, pep.get("activity_value"), pep.get("activity_unit", ""), _act
            )
            payload = {
                "id": peptide_id,
                "sequence": pep.get("sequence", ""),
                "source_protein": pep.get("source_protein", ""),
                "source_organism": pep.get("source_organism", ""),
                "peptide_type_code": pep.get("peptide_type_code"),
                "activity_type": pep.get("activity_type", ""),
                "function_type": pep.get("function_type"),
                "activity_value": _val,
                "activity_unit": _unit,
                "measure_type": _act["measure_type"],
                "value_numeric": _act["value_numeric"],
                "value_unit": _act["value_unit"],
                "potency_direction": _act["potency_direction"],
                "activity_display": _act["activity_display"],
                "needs_review": pep.get("needs_review"),
                "molecular_weight": pep.get("molecular_weight"),
                # P0 泄漏收口：不写入 hydrolysis_enzyme（酶种属企业机密，任何身份都不下发）
                "chain_length_class": _classify_chain_length(pep.get("length")),
                "length": pep.get("length"),
                "provenance": pep.get("provenance"),
                "dfbp_id": pep.get("dfbp_id"),
                "literature_doi": pep.get("literature_doi"),
            }
            return _project_detail_for_viewer(
                payload, is_authenticated=is_authenticated
            )
        raise HTTPException(404, detail="活性肽不存在")

    peptide = (await db.execute(
        select(BioactivePeptide).where(BioactivePeptide.id == peptide_id)
    )).scalar_one_or_none()
    if not peptide:
        raise HTTPException(404, detail="活性肽不存在")
    # 与列表端点同一读适配：诚实回显 measure/value/方向/display 与 needs_review
    act = resolve_activity(peptide)
    # 合成行定量抑制：synthetic_unverified 行编造的定量值绝不外泄
    act_value, act_unit, act = _suppress_synthetic_quant(
        peptide, peptide.activity_value, peptide.activity_unit, act
    )
    return _project_detail_for_viewer({
        "id": peptide.id,
        "name": getattr(peptide, "name", None),
        "sequence": peptide.sequence,
        "source_protein": peptide.source_protein,
        "source_organism": peptide.source_organism,
        # 类型 / 功能维度（D1 / D7 受控码）
        "peptide_type_code": peptide.peptide_type_code,
        "activity_type": peptide.activity_type,
        "function_type": getattr(peptide, "function_type", None),
        "origin_kingdom": getattr(peptide, "origin_kingdom", None),
        "activity_types": getattr(peptide, "activity_types", None),
        "activity_value": act_value,
        "activity_unit": act_unit,
        # P0 新度量（方向归一化 + 诚实展示串）
        "measure_type": act["measure_type"],
        "value_numeric": act["value_numeric"],
        "value_unit": act["value_unit"],
        "potency_direction": act["potency_direction"],
        "activity_display": act["activity_display"],
        # 度量上下文与不确定性（诚实度审计线索）
        "assay_dose": getattr(peptide, "assay_dose", None),
        "assay_dose_unit": getattr(peptide, "assay_dose_unit", None),
        "assay_substrate": getattr(peptide, "assay_substrate", None),
        "uncertainty": getattr(peptide, "uncertainty", None),
        "uncertainty_type": getattr(peptide, "uncertainty_type", None),
        "measure_source": getattr(peptide, "measure_source", None),
        "measure_evidence": getattr(peptide, "measure_evidence", None),
        "needs_review": getattr(peptide, "needs_review", None),
        "mechanism_of_action": getattr(peptide, "mechanism_of_action", None),
        # 机理证据等级（方案A·第C部分：诚实置信标注，区分"机理已有文献记载"vs"仅确认功能类别"）
        "mechanism_evidence_level": getattr(peptide, "mechanism_evidence_level", None),
        "molecular_weight": peptide.molecular_weight,
        # 理化属性（与列表 GET /peptides 回显一致：列表能看理化，详情也应能看；NULL=未计算）
        "net_charge": getattr(peptide, "net_charge", None),
        "isoelectric_point": getattr(peptide, "isoelectric_point", None),
        "hydrophobicity": getattr(peptide, "hydrophobicity", None),
        # P0 泄漏收口：不写入 hydrolysis_enzyme（酶种属企业机密，任何身份都不下发）
        # D4 派生分级 + 残基数
        "chain_length_class": _classify_chain_length(peptide.length),
        "length": peptide.length,
        # 溯源分层 + 食材关联
        "provenance": peptide.provenance,
        "food_material_id": peptide.food_material_id,
        "evidence_note": peptide.evidence_note,
        "dfbp_id": peptide.dfbp_id,
        "dfbp_version": getattr(peptide, "dfbp_version", None),
        "source_version": getattr(peptide, "source_version", None),
        "literature_doi": peptide.literature_doi,
        # P1-2 子档：逐条 DOI 确证 vs 数据库级(APD)确证（派生字段，纯增量）
        "traceability": _derive_traceability(
            peptide.provenance, peptide.literature_doi
        ),
    }, is_authenticated=is_authenticated)


# ═══════════════════════════════════════════
# 知识图谱
# ═══════════════════════════════════════════


import logging  # noqa: E402

logger = logging.getLogger(__name__)
logger.info("peptides module loaded")
