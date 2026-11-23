"""DFBP 活性肽数据库规范化模型

将原来的单一表拆分为规范化结构，支持：
- 多种活性类型的高效查询
- 来源蛋白和水解酶的独立管理
- 活性数据的详细记录

表结构:
- bioactive_peptides (已有) — 肽主表
- peptide_activities — 肽活性数据表
- peptide_source_proteins — 来源蛋白表
- peptide_enzymes — 水解酶表
- peptide_enzyme_links — 肽-酶关联表
"""
from datetime import datetime
from typing import TYPE_CHECKING, Optional

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Table,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.utils import now_utc_mapped

from .base import Base

if TYPE_CHECKING:
    from .external_data import BioactivePeptide

# ═══════════════════════════════════════════
# 关联表（多对多）
# ═══════════════════════════════════════════

# 肽-酶关联
peptide_enzyme_links = Table(
    "peptide_enzyme_links",
    Base.metadata,
    Column("peptide_id", BigInteger, ForeignKey("bioactive_peptides.id", ondelete="CASCADE"), primary_key=True),
    Column("enzyme_id", BigInteger, ForeignKey("peptide_enzymes.id", ondelete="CASCADE"), primary_key=True),
    Column("hydrolysis_yield", Float, nullable=True, comment="水解产率 (%)"),
    Column("conditions", JSON, nullable=True, comment="水解条件 (pH, 温度, 时间)"),
    Column("created_at", DateTime(timezone=True), default=now_utc_mapped),
)


# ═══════════════════════════════════════════
# 肽活性数据表
# ═══════════════════════════════════════════

class PeptideActivity(Base):
    """
    肽活性数据表

    存储肽的多种生物活性数据，支持一对多关系。
    一个肽可以有多种活性（如同时具有 ACE 抑制和抗氧化活性）。
    """
    __tablename__ = "peptide_activities"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    # 关联肽
    peptide_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("bioactive_peptides.id", ondelete="CASCADE"),
        nullable=False, index=True, comment="关联肽ID"
    )

    # 活性信息
    activity_type: Mapped[str] = mapped_column(
        String(100), nullable=False, index=True,
        comment="活性类型: ACE inhibitory/Antioxidant/Antimicrobial/DPP-IV inhibitory/..."
    )
    activity_value: Mapped[Optional[float]] = mapped_column(Float, nullable=True, comment="活性值")
    activity_unit: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, comment="活性单位")
    activity_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True, comment="活性描述")

    # 实验条件
    assay_method: Mapped[Optional[str]] = mapped_column(String(200), nullable=True, comment="检测方法")
    assay_conditions: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True, comment="检测条件 (pH, 温度等)")
    cell_line: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, comment="细胞系（如果是细胞实验）")

    # 文献引用
    reference_doi: Mapped[Optional[str]] = mapped_column(String(200), nullable=True, comment="文献 DOI")
    reference_title: Mapped[Optional[str]] = mapped_column(Text, nullable=True, comment="文献标题")
    reference_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, comment="发表年份")

    # 元数据
    source: Mapped[str] = mapped_column(String(50), default="dfbp", comment="数据来源")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False)

    # 关系
    peptide: Mapped["BioactivePeptide"] = relationship(
        "BioactivePeptide", back_populates="activities"
    )

    __table_args__ = (
        # (performance indexes omitted — add via Alembic)
    )

    def __repr__(self) -> str:
        return f"<PeptideActivity(id={self.id}, peptide_id={self.peptide_id}, type={self.activity_type})>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "activity_type": self.activity_type,
            "activity_value": self.activity_value,
            "activity_unit": self.activity_unit,
            "assay_method": self.assay_method,
            "reference_doi": self.reference_doi,
        }


# ═══════════════════════════════════════════
# 来源蛋白表
# ═══════════════════════════════════════════

class PeptideSourceProtein(Base):
    """
    肽来源蛋白表

    存储肽的来源蛋白质信息。
    """
    __tablename__ = "peptide_source_proteins"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    # 蛋白标识
    protein_name: Mapped[str] = mapped_column(
        String(200), nullable=False, index=True, comment="蛋白名称"
    )
    uniprot_id: Mapped[Optional[str]] = mapped_column(
        String(20), nullable=True, unique=True, comment="UniProt ID"
    )
    organism: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True, comment="物种"
    )
    organism_taxid: Mapped[Optional[int]] = mapped_column(
        Integer, nullable=True, comment="物种分类ID"
    )

    # 蛋白信息
    protein_family: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True, comment="蛋白家族"
    )
    description: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True, comment="蛋白描述"
    )
    sequence_length: Mapped[Optional[int]] = mapped_column(
        Integer, nullable=True, comment="序列长度"
    )
    molecular_weight: Mapped[Optional[float]] = mapped_column(
        Float, nullable=True, comment="分子量 (Da)"
    )

    # 来源
    source: Mapped[str] = mapped_column(String(50), default="dfbp", comment="数据来源")

    # 元数据
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False)

    def __repr__(self) -> str:
        return f"<PeptideSourceProtein(id={self.id}, name={self.protein_name})>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "protein_name": self.protein_name,
            "uniprot_id": self.uniprot_id,
            "organism": self.organism,
            "protein_family": self.protein_family,
        }


# ═══════════════════════════════════════════
# 水解酶表
# ═══════════════════════════════════════════

class PeptideEnzyme(Base):
    """
    肽水解酶表

    存储用于制备肽的水解酶信息。
    """
    __tablename__ = "peptide_enzymes"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    # 酶标识
    enzyme_name: Mapped[str] = mapped_column(
        String(200), nullable=False, index=True, comment="酶名称"
    )
    enzyme_type: Mapped[Optional[str]] = mapped_column(
        String(50), nullable=True, comment="酶类型: protease/peptidase/collagenase"
    )
    ec_number: Mapped[Optional[str]] = mapped_column(
        String(20), nullable=True, comment="EC 编号"
    )
    organism: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True, comment="来源生物"
    )

    # 酶学参数
    optimal_ph: Mapped[Optional[float]] = mapped_column(Float, nullable=True, comment="最适 pH")
    optimal_temperature: Mapped[Optional[float]] = mapped_column(Float, nullable=True, comment="最适温度 (°C)")
    cleavage_sites: Mapped[Optional[list]] = mapped_column(JSON, nullable=True, comment="切割位点特异性")

    # 来源
    source: Mapped[str] = mapped_column(String(50), default="dfbp", comment="数据来源")

    # 元数据
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False)

    # 关系
    peptides: Mapped[list] = relationship(
        "BioactivePeptide",
        secondary=peptide_enzyme_links,
        back_populates="enzymes",
        lazy="selectin",
    )

    def __repr__(self) -> str:
        return f"<PeptideEnzyme(id={self.id}, name={self.enzyme_name})>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "enzyme_name": self.enzyme_name,
            "enzyme_type": self.enzyme_type,
            "ec_number": self.ec_number,
            "organism": self.organism,
            "optimal_ph": self.optimal_ph,
            "optimal_temperature": self.optimal_temperature,
        }


# ═══════════════════════════════════════════
# 多肽类型受控词表（食源性多肽类型规范 v1 §5.2）
# ═══════════════════════════════════════════

class PeptideTypeCategory(Base):
    """
    多肽类型受控词表

    承载 L2 序列级肽的正交分类维度（本期落地 D1 来源蛋白分类）。
    主表 bioactive_peptides.peptide_type_code 以 String 业务码作 FK 指向本表 code，
    ON DELETE SET NULL —— 删词不级联删肽，配合 is_active 软停用保护 FK 引用。

    词表内容由 seed 脚本（data-curation）填充，本模型只定义结构，不编造任何分类数据。
    """
    __tablename__ = "peptide_type_categories"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    # 稳定业务码（'collagen_peptide'/'soy_peptide'），作 FK 目标
    code: Mapped[str] = mapped_column(
        String(64), nullable=False, unique=True, index=True, comment="稳定业务码，作 FK 目标"
    )
    name_cn: Mapped[str] = mapped_column(String(120), nullable=False, comment="中文名：胶原蛋白肽")
    name_en: Mapped[Optional[str]] = mapped_column(String(120), comment="英文名：Collagen-derived peptide")
    parent_code: Mapped[Optional[str]] = mapped_column(
        String(64), comment="层级父码（本期全 NULL，留扩展）"
    )
    dimension: Mapped[str] = mapped_column(
        String(40), nullable=False, default="peptide_type",
        comment="正交维度标识：peptide_type/chain_length/origin_kingdom/structural_feature",
    )
    definition: Mapped[Optional[str]] = mapped_column(Text, comment="分类学描述（不含化学断言）")
    examples: Mapped[Optional[str]] = mapped_column(Text, comment="描述性示例（非序列数据）")
    uniprot_accession: Mapped[Optional[str]] = mapped_column(
        String(32), comment="代表性 UniProt accession（如 β-Casein 牛=P02666）；不确定为 NULL 待核"
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, comment="排序权重")
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, comment="软停用，保护 FK 引用"
    )
    source: Mapped[str] = mapped_column(String(50), nullable=False, default="curated", comment="数据来源")

    # 元数据
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False)

    __table_args__ = (
        # (performance indexes omitted — add via Alembic)
    )

    def __repr__(self) -> str:
        return f"<PeptideTypeCategory(id={self.id}, code={self.code}, name_cn={self.name_cn})>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "code": self.code,
            "name_cn": self.name_cn,
            "name_en": self.name_en,
            "parent_code": self.parent_code,
            "dimension": self.dimension,
            "definition": self.definition,
            "examples": self.examples,
            "sort_order": self.sort_order,
            "is_active": self.is_active,
        }


class PeptideMeasureType(Base):
    """
    度量类型受控词表

    承载活性度量轴的类型维度（IC50/Ki/EC50/MIC/MBC/PERCENT_INHIBITION/…）。
    主表 bioactive_peptides.measure_type 以 String 业务码作 FK 指向本表 code，
    ON DELETE SET NULL —— 删词不级联删肽，配合 is_active 软停用保护 FK 引用。
    附 default_potency_direction 作为功效方向派生源（§4.3）。

    词表内容由 seed 脚本（data-curation）填充，本模型只定义结构，不编造任何度量数据。
    """
    __tablename__ = "peptide_measure_types"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    # 稳定业务码（'IC50'/'Ki'/'PERCENT_INHIBITION'），作 FK 目标
    code: Mapped[str] = mapped_column(
        String(40), nullable=False, unique=True, index=True, comment="稳定业务码：IC50/Ki/EC50/MIC/MBC/PERCENT_INHIBITION/…，作 FK 目标"
    )
    name_cn: Mapped[str] = mapped_column(String(120), nullable=False, comment="中文名：半数抑制浓度")
    name_en: Mapped[Optional[str]] = mapped_column(String(120), comment="英文名：Half-maximal inhibitory concentration")
    definition: Mapped[Optional[str]] = mapped_column(Text, comment="度量学定义（不含活性断言）")
    examples: Mapped[Optional[str]] = mapped_column(Text, comment="描述性示例（非实验数据）")
    default_potency_direction: Mapped[str] = mapped_column(
        String(20), nullable=False, default="UNSPECIFIED",
        comment="功效方向派生源：LOWER_IS_STRONGER/HIGHER_IS_STRONGER/UNSPECIFIED",
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, comment="排序权重")
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, comment="软停用，保护 FK 引用"
    )
    source: Mapped[str] = mapped_column(String(50), nullable=False, default="curated", comment="数据来源")

    # 元数据
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False)

    __table_args__ = (
        # (performance indexes omitted — add via Alembic)
    )

    def __repr__(self) -> str:
        return f"<PeptideMeasureType(id={self.id}, code={self.code}, name_cn={self.name_cn})>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "code": self.code,
            "name_cn": self.name_cn,
            "name_en": self.name_en,
            "definition": self.definition,
            "examples": self.examples,
            "default_potency_direction": self.default_potency_direction,
            "sort_order": self.sort_order,
            "is_active": self.is_active,
        }


class PeptideValueUnit(Base):
    """
    归一单位受控词表

    承载活性度量轴的单位维度（uM/mM/nM/ug.mL-1/mg.mL-1/PERCENT/IU.mg-1/FOLD）。
    主表 bioactive_peptides.value_unit / assay_dose_unit 以 String 业务码作 FK 指向本表 code，
    ON DELETE SET NULL —— 删词不级联删肽，配合 is_active 软停用保护 FK 引用。
    附 unit_family（CONCENTRATION/PERCENT/ENZYME/FOLD/OTHER）与 to_si_factor（同族换算）。

    词表内容由 seed 脚本（data-curation）填充，本模型只定义结构，不编造任何单位数据。
    """
    __tablename__ = "peptide_value_units"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)

    # 稳定业务码（'uM'/'PERCENT'/'IU.mg-1'），作 FK 目标
    code: Mapped[str] = mapped_column(
        String(24), nullable=False, unique=True, index=True, comment="稳定业务码：uM/mM/nM/ug.mL-1/mg.mL-1/PERCENT/IU.mg-1/FOLD，作 FK 目标"
    )
    name_cn: Mapped[str] = mapped_column(String(120), nullable=False, comment="中文名：微摩尔每升")
    unit_family: Mapped[str] = mapped_column(
        String(20), nullable=False, default="OTHER",
        comment="单位族：CONCENTRATION/PERCENT/ENZYME/FOLD/OTHER",
    )
    to_si_factor: Mapped[Optional[float]] = mapped_column(
        Numeric(20, 10), comment="到 SI 的换算因子（同族可比，可空）"
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, comment="排序权重")
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, comment="软停用，保护 FK 引用"
    )
    source: Mapped[str] = mapped_column(String(50), nullable=False, default="curated", comment="数据来源")

    # 元数据
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False)

    __table_args__ = (
        # (performance indexes omitted — add via Alembic)
    )

    def __repr__(self) -> str:
        return f"<PeptideValueUnit(id={self.id}, code={self.code}, name_cn={self.name_cn})>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "code": self.code,
            "name_cn": self.name_cn,
            "unit_family": self.unit_family,
            "to_si_factor": self.to_si_factor,
            "sort_order": self.sort_order,
            "is_active": self.is_active,
        }


# ═══════════════════════════════════════════
# 扩展 bioactive_peptides 表的关系
# ═══════════════════════════════════════════

def _patch_peptide_relationships():
    """为 bioactive_peptides 表添加规范化关系"""
    from sqlalchemy.orm import relationship

    from .external_data import BioactivePeptide

    # 添加活性数据关系（一对多）
    if not hasattr(BioactivePeptide, 'activities'):
        BioactivePeptide.activities = relationship(
            "PeptideActivity",
            back_populates="peptide",
            cascade="all, delete-orphan",
            lazy="selectin",
        )

    # 添加酶关系（多对多）
    if not hasattr(BioactivePeptide, 'enzymes'):
        BioactivePeptide.enzymes = relationship(
            "PeptideEnzyme",
            secondary=peptide_enzyme_links,
            back_populates="peptides",
            lazy="selectin",
        )

    # 添加来源蛋白关系（多对一）
    if not hasattr(BioactivePeptide, 'source_protein_rel'):
        BioactivePeptide.source_protein_id = None  # 占位，实际需要迁移添加字段
        # BioactivePeptide.source_protein_rel = relationship(
        #     "PeptideSourceProtein",
        #     foreign_keys="BioactivePeptide.source_protein_id",
        #     lazy="selectin",
        # )

# 在模块加载时执行
_patch_peptide_relationships()
