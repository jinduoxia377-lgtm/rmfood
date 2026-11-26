"""RMFOOD Phase 2 外部数据模型"""
from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, Float, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.utils import now_utc_mapped

from .base import Base


class TCMHerb(Base):
    """TCMSP 中药材数据库

    存储 TCMSP 药学数据：口服生物利用度、类药性、化合物、靶点、疾病关联等。
    与 MMID 传统中药数据源独立，不混用。
    """
    __tablename__ = "tcm_herbs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name_cn: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    name_latin: Mapped[str | None] = mapped_column(String(200))
    name_pinyin: Mapped[str | None] = mapped_column(String(100))
    category: Mapped[str | None] = mapped_column(String(100))
    compounds: Mapped[list | None] = mapped_column(JSON, default=list)
    targets: Mapped[list | None] = mapped_column(JSON, default=list)
    diseases: Mapped[list | None] = mapped_column(JSON, default=list)
    ob_percent: Mapped[float | None] = mapped_column(Float)
    dl_value: Mapped[float | None] = mapped_column(Float)
    effects: Mapped[str | None] = mapped_column(Text)
    is_food_homology: Mapped[bool] = mapped_column(Boolean, default=False)
    tcmsp_id: Mapped[str | None] = mapped_column(String(50))
    source: Mapped[str | None] = mapped_column(String(50), default="tcsp")  # 数据来源: tcsp/mmid/seed
    source_version: Mapped[str | None] = mapped_column(String(50))
    extra_knowledge: Mapped[str | None] = mapped_column(Text)  # JSON: 扩展知识（dosage/pairing/meridian/contraindication）
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)


class MMIDHerb(Base):
    """MMID 中药材数据库（HKBU 药用植物图像数据库）

    独立于 TCMSP 的传统中药数据源，包含四气、五味、归经、功效原文等传统属性。
    """
    __tablename__ = "mmid_herbs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    pid: Mapped[str] = mapped_column(String(20), nullable=False, index=True, comment="HKBU MMID药品编号")
    name_cn: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    name_latin: Mapped[str | None] = mapped_column(String(200))
    name_pinyin: Mapped[str | None] = mapped_column(String(100))
    name_eng: Mapped[str | None] = mapped_column(String(300), comment="英文名称")
    botanical_type: Mapped[str | None] = mapped_column(String(50), comment="植物部位分类")
    category: Mapped[str | None] = mapped_column(String(100))
    nature: Mapped[str | None] = mapped_column(String(20), comment="四气: cold/warm/neutral/cool/hot")
    flavor: Mapped[list | None] = mapped_column(JSON, default=list, comment="五味列表")
    toxicity: Mapped[str | None] = mapped_column(String(20), comment="毒性: toxic/slightly_toxic/very_toxic")
    efficacy_raw: Mapped[str | None] = mapped_column(Text, comment="功效原文（繁体中文）")
    origin: Mapped[str | None] = mapped_column(Text, comment="产地信息")
    processing: Mapped[str | None] = mapped_column(Text, comment="炮制方法")
    botanical_source: Mapped[str | None] = mapped_column(Text, comment="植物来源（科属、学名）")
    characteristics: Mapped[str | None] = mapped_column(Text, comment="性状描述")
    quality: Mapped[str | None] = mapped_column(Text, comment="品质评价")
    notes: Mapped[str | None] = mapped_column(Text, comment="注解")
    meridians: Mapped[list | None] = mapped_column(JSON, default=list, comment="归经列表")
    nature_flavor_raw: Mapped[str | None] = mapped_column(String(200), comment="性味原文")
    source_version: Mapped[str | None] = mapped_column(String(50))
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)


class SymMapHerb(Base):
    """SymMap 中药材知识图谱数据库

    北京中医药大学、中国科学院计算技术研究所、北京交通大学联合构建的
    中药-化合物-靶点-疾病对称图谱数据库。

    与 TCMSP/MMID 独立存储，通过 TCMSP_id 等字段建立交叉引用。
    """
    __tablename__ = "symmap_herbs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    symmap_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True, index=True, comment="SymMap 内部ID")
    name_cn: Mapped[str] = mapped_column(String(100), nullable=False, index=True, comment="中文名")
    name_pinyin: Mapped[str | None] = mapped_column(String(100), comment="拼音")
    name_latin: Mapped[str | None] = mapped_column(String(500), comment="拉丁名")
    name_eng: Mapped[str | None] = mapped_column(String(300), comment="英文名")
    nature_cn: Mapped[str | None] = mapped_column(String(500), comment="性味（中文）")
    nature_eng: Mapped[str | None] = mapped_column(String(500), comment="性味（英文）")
    meridians_cn: Mapped[str | None] = mapped_column(String(500), comment="归经（中文）")
    meridians_eng: Mapped[str | None] = mapped_column(String(500), comment="归经（英文）")
    category_cn: Mapped[str | None] = mapped_column(String(200), comment="分类（中文）")
    category_eng: Mapped[str | None] = mapped_column(String(200), comment="分类（英文）")
    use_part: Mapped[str | None] = mapped_column(String(200), comment="药用部位")

    # 交叉引用
    tcmsp_id: Mapped[int | None] = mapped_column(Integer, index=True, comment="TCMSP ID")
    tcmid_id: Mapped[int | None] = mapped_column(Integer, comment="TCMID ID")
    tcmid2_id: Mapped[int | None] = mapped_column(Integer, comment="TCM-ID ID")
    herbdb_id: Mapped[str | None] = mapped_column(String(100), comment="HERBDB ID")

    # 元数据
    alias: Mapped[str | None] = mapped_column(String(500), comment="别名")
    function_cn: Mapped[str | None] = mapped_column(String(1000), comment="功效（中文）")
    function_en: Mapped[str | None] = mapped_column(String(1000), comment="功效（英文）")
    source_version: Mapped[str | None] = mapped_column(String(50))
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)


class HFEHerb(Base):
    """国家卫健委官方药食同源目录（hf_enriched_herbs 增强表）

    对应迁移 20260910_000000_add_cfam_tables 中的 hf_enriched_herbs 表，
    保存 106 种（实际 111 行）官方药食同源目录及公告批次信息。
    """

    __tablename__ = "hf_enriched_herbs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    source_id: Mapped[str | None] = mapped_column(String(50), unique=True, index=True)
    name_cn: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    name_en: Mapped[str | None] = mapped_column(String(200))
    latin_name: Mapped[str | None] = mapped_column(String(200))
    nature_cn: Mapped[str | None] = mapped_column(String(200))
    flavor_cn: Mapped[str | None] = mapped_column(String(200))
    meridians_cn: Mapped[str | None] = mapped_column(String(500))
    category: Mapped[str | None] = mapped_column(String(100), index=True)
    ob_percent: Mapped[float | None] = mapped_column(Float)
    dl_value: Mapped[float | None] = mapped_column(Float)
    is_food_homology: Mapped[bool] = mapped_column(Boolean, server_default="true")
    is_toxic: Mapped[bool] = mapped_column(Boolean, server_default="false")
    compounds: Mapped[list | None] = mapped_column(JSON, server_default="[]")
    targets: Mapped[list | None] = mapped_column(JSON, server_default="[]")
    diseases: Mapped[list | None] = mapped_column(JSON, server_default="[]")
    compound_count: Mapped[int | None] = mapped_column(Integer, server_default="0")
    target_count: Mapped[int | None] = mapped_column(Integer, server_default="0")
    disease_count: Mapped[int | None] = mapped_column(Integer, server_default="0")
    approval_date: Mapped[datetime | None] = mapped_column(DateTime())
    status: Mapped[str | None] = mapped_column(String(100))
    max_dosage: Mapped[str | None] = mapped_column(String(100))
    restrictions: Mapped[list | None] = mapped_column(JSON, server_default="[]")
    usage_forms: Mapped[list | None] = mapped_column(JSON, server_default="[]")
    notes: Mapped[str | None] = mapped_column(Text)
    image_path: Mapped[str | None] = mapped_column(String(500))
    image_source: Mapped[str | None] = mapped_column(String(50))
    tcmsp_id: Mapped[str | None] = mapped_column(String(50), index=True)
    symmap_id: Mapped[int | None] = mapped_column(Integer, index=True)
    mmid_pid: Mapped[str | None] = mapped_column(String(20))
    data_quality_score: Mapped[float | None] = mapped_column(Float)
    source_version: Mapped[str | None] = mapped_column(String(50))
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped)


class BioactivePeptide(Base):
    __tablename__ = "bioactive_peptides"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    sequence: Mapped[str] = mapped_column(String(500), nullable=False, index=True)
    # sequence_canonical: 规范化单字母大写序列（规范 v2.0 §2，迁移 20261124_000007）
    # 三字母→单字母(Hyp→O)；商品名/修饰肽(GHK-Cu/Matrixyl/Ser(P)等)不可规范化=NULL；原 sequence 保留
    sequence_canonical: Mapped[str | None] = mapped_column(
        String(500), index=True,
        comment="规范化单字母大写序列(可空,NULL=商品名/修饰肽不可规范化)；原 sequence 保留",
    )
    name: Mapped[str | None] = mapped_column(String(200), comment="肽名称（多为 NULL，展示时回退 sequence）")
    source_protein: Mapped[str | None] = mapped_column(String(200))
    source_organism: Mapped[str | None] = mapped_column(String(200))
    length: Mapped[int | None] = mapped_column(Integer, comment="残基数（多为 NULL；三字母串 len≠残基数）")
    activity_type: Mapped[str | None] = mapped_column(String(100))
    activity_value: Mapped[str | None] = mapped_column(String(100))
    activity_unit: Mapped[str | None] = mapped_column(String(50))
    mechanism_of_action: Mapped[str | None] = mapped_column(Text, comment="作用机理")
    # mechanism_evidence_level: 机理证据等级三档（方案A·第C部分，迁移 20261124_000008）
    # 纯派生自有列(mechanism_of_action/function_type)，零幻觉诚实标注：
    # LIT_MECHANISM(机理已有文献记载,765行)/FUNCTION_ONLY(仅确认功能类别,机理待验证,10895行)/UNKNOWN(皆无,0行)
    mechanism_evidence_level: Mapped[str | None] = mapped_column(
        String(24), index=True,
        comment="机理证据等级(可空)：LIT_MECHANISM/FUNCTION_ONLY/UNKNOWN；"
                "纯派生诚实标注,不补新机理值",
    )
    molecular_weight: Mapped[float | None] = mapped_column(Float)
    # net_charge / isoelectric_point / hydrophobicity: 理化属性列（迁移外 DB 已存在，此前 ORM
    # 未声明 -> ORM/DB 漂移）。这里补齐声明以便 ORM 理化范围过滤读路径可取到
    # （无需新建迁移，列已在库；同 activity_types 先例）。NULL=未计算（各约 10 行）。
    net_charge: Mapped[float | None] = mapped_column(
        Float, comment="净电荷(可空,迁移外列,ORM 补声明)；阳离子肽抗菌特征"
    )
    isoelectric_point: Mapped[float | None] = mapped_column(
        Float, comment="等电点 pI(可空,迁移外列,ORM 补声明)"
    )
    hydrophobicity: Mapped[float | None] = mapped_column(
        Float, comment="疏水性 Kyte-Doolittle 标度(可空,迁移外列,ORM 补声明)"
    )
    hydrolysis_enzyme: Mapped[str | None] = mapped_column(String(200))
    dfbp_id: Mapped[str | None] = mapped_column(String(50))
    dfbp_version: Mapped[str | None] = mapped_column(String(20))
    literature_doi: Mapped[str | None] = mapped_column(String(200))
    source_version: Mapped[str | None] = mapped_column(String(50))
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)

    # ── 暴露/质量分层 + 食材关联 + 诚实溯源（迁移 20261109_000002 / 000003）──
    # provenance: literature_confirmed(文献确证，逐条 PMID/DOI 溯源)
    #           / pubmed_audited(PubMed 审计，按 PMID 级核验的真肽，无逐条 DOI)
    #           / synthetic_unverified(合成未确证，默认降权)
    # P1-2 子档：literature_confirmed 内部再按 literature_doi 是否非空区分
    #   「逐条 DOI 确证」vs「数据库级 APD 背书」—— 该区分**不落库**，由
    #   _derive_traceability() 在响应时派生为 traceability='doi'|'database'|'none'，
    #   纯增量、不改本列任何既有值（向后兼容）。
    provenance: Mapped[str | None] = mapped_column(
        String(40), index=True,
        comment="数据来源：literature_confirmed/pubmed_audited/synthetic_unverified",
    )
    # food_material_id: 关联食材载体行（可空）；DB 侧 FK ON DELETE SET NULL
    food_material_id: Mapped[int | None] = mapped_column(
        BigInteger, index=True,
        comment="关联食材载体行(可空)；DB 侧 FK→food_materials.id ON DELETE SET NULL",
    )
    # evidence_note: 无 DOI 的老文献用此存 PMID / 原文出处 / 序列 accession
    evidence_note: Mapped[str | None] = mapped_column(
        Text, comment="溯源说明：来源 PMID / 原文出处 / 序列 accession",
    )
    # peptide_type_code: L2 序列级肽的类型维度（食源性多肽类型规范 v1 §5.2）
    # 以 String 业务码作 FK→peptide_type_categories.code，ON DELETE SET NULL；可空 NULL=未分类
    peptide_type_code: Mapped[str | None] = mapped_column(
        String(64), index=True,
        comment="多肽类型业务码(可空,NULL=未分类)；FK→peptide_type_categories.code ON DELETE SET NULL",
    )
    # 来源蛋白分类维度即本列（规范 v2.0 §4.0：G3 已由 peptide_type_code 承载，勿另建列）
    # 曾误建 source_protein_code 列，已由迁移 20261124_000006 回滚（与 peptide_type_code 重复）。

    # ── 活性度量轴（活性肽活性度量数据模型重构 P0 · S0 加列不删列；迁移 20261124_000003）──
    # 全部可空(NULL=未拆解/不适用)，零风险；唯一二带 DEFAULT 见 potency_direction/needs_review。
    # 命名统一 measure_* 前缀：列即未来子表 peptide_activities 行的投影，可无损搬迁。
    measure_type: Mapped[str | None] = mapped_column(
        String(40),
        comment="度量类型业务码(可空,NULL=未判定)：IC50/Ki/EC50/MIC/MBC/…；FK→peptide_measure_types.code ON DELETE SET NULL",
    )
    value_numeric: Mapped[float | None] = mapped_column(
        Numeric(14, 6),
        comment="归一数值(可空)；取代 activity_value(String) 的数值语义；DB CHECK >=0",
    )
    value_unit: Mapped[str | None] = mapped_column(
        String(24),
        comment="归一单位业务码(可空,NULL=未判定)：uM/mM/nM/…/PERCENT；FK→peptide_value_units.code ON DELETE SET NULL",
    )
    assay_dose: Mapped[float | None] = mapped_column(
        Numeric(14, 6),
        comment="实验剂量数值(可空，从 '@0.5mg/mL' 解析出 0.5)",
    )
    assay_dose_unit: Mapped[str | None] = mapped_column(
        String(24),
        comment="剂量单位业务码(可空，多为质量浓度)；FK→peptide_value_units.code ON DELETE SET NULL",
    )
    assay_substrate: Mapped[str | None] = mapped_column(
        String(80),
        comment="底物/体系名(可空)：DPPH/ABTS/…（从 '%DPPH@…' 抽出）",
    )
    uncertainty: Mapped[float | None] = mapped_column(
        Numeric(14, 6),
        comment="不确定度数值(可空)：SD/SE/CI95 半宽",
    )
    uncertainty_type: Mapped[str | None] = mapped_column(
        String(8),
        comment="不确定度类型(可空)：SD/SE/CI95；DB CHECK IN",
    )
    function_type: Mapped[str | None] = mapped_column(
        String(40),
        comment="功能轴受控码(可空)：由 activity_type 文本确定性映射到 "
                "peptide_type_categories(dimension=activity_type) 的 16 码；"
                "2026-11 已全量回填 8451/8451",
    )
    # activity_types: 多值自由文本活性列表（JSON 数组文本，如 '["ACE inhibitory"]'）
    # 注意：DB 侧本列已存在(迁移外手工加列)，此前 ORM 未声明 -> ORM/DB 漂移；
    # 这里补齐声明以便 ORM 读路径可取到（无需新建迁移，列已在库）。
    activity_types: Mapped[str | None] = mapped_column(
        Text,
        comment="多值活性自由文本列表(JSON 数组文本)；与单值受控 function_type 互补",
    )
    # origin_kingdom: D2「来源界」受控码（食源性多肽类型规范 v1 §2 D2；迁移 20261124_000004）
    # 由 source_organism 拉丁学名确定性派生；NULL = 未知 / 非生物来源(合成、人工)
    origin_kingdom: Mapped[str | None] = mapped_column(
        String(64), index=True,
        comment="来源界受控码(可空)：ANIMALIA/PLANTAE/FUNGI/BACTERIA/VIRUS；"
                "FK→peptide_type_categories.code ON DELETE SET NULL",
    )
    measure_source: Mapped[str | None] = mapped_column(
        String(24),
        comment="度量来源(可空)：literature/parsed_regex/derived/none；DB CHECK IN",
    )
    needs_review: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False,
        comment="待审标记(true=需专家/文献核对)；NOT NULL DEFAULT false",
    )
    measure_evidence: Mapped[str | None] = mapped_column(
        Text,
        comment="拆解依据留痕(可空)：原文片段/PMID/正则规则 id",
    )
    potency_direction: Mapped[str] = mapped_column(
        String(20), nullable=False, default="UNSPECIFIED",
        comment="功效方向(排序开关,必填)：LOWER_IS_STRONGER/HIGHER_IS_STRONGER/UNSPECIFIED；DEFAULT UNSPECIFIED",
    )


class KnowledgeGraphNode(Base):
    __tablename__ = "knowledge_graph_nodes"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    node_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    name: Mapped[str] = mapped_column("name", String(200), nullable=False, index=True)
    properties: Mapped[dict | None] = mapped_column(JSON, default=dict)
    source_database: Mapped[str | None] = mapped_column(String(50))
    source_id: Mapped[str | None] = mapped_column(String(50))
    confidence_score: Mapped[float | None] = mapped_column(Float)
    last_validated: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped)
