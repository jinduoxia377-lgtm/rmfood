"""SymMap 关系边存储（方案 B：靶点保持 SymMap 原生标识，不 FK tcm_targets）

两表（与档A 的 tcm_compound_targets/tcm_target_diseases 同构，但靶点用 SymMap 原生标识）：
- symmap_compound_targets：compound→target 边（compound FK tcm_compounds；target 存 SMTT/UniProt/gene_symbol 原生属性）
- symmap_compound_diseases：materialize 的 compound→(via_target)→disease 三元组（compound FK tcm_compounds；disease 锚 tcm_diseases）

合规：每边带 evidence_source='SymMap' + confidence(score 归一化) + evidence_tier(自建分级)；
      靶点不强行 FK tcm_targets（两者无忠实 join 键），只在 SymMap 标识空间内闭合链路。
      统一"SymMap 计算预测/文献关联，非临床验证疗效"。
"""

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    PrimaryKeyConstraint,
    String,
    Text,
    UniqueConstraint,
)

from app.models.utils import now_utc_mapped

from .base import Base


class SymMapCompoundTarget(Base):
    """SymMap compound→target 边（靶点存 SymMap 原生标识，不 FK tcm_targets）。

    compound 端 FK tcm_compounds（经 TCMSP_id 锚定，97% 通）；
    target 端存 SymMap 原生 smtt_id/UniProt_id/gene_symbol/protein_name 作为属性。
    """
    __tablename__ = "symmap_compound_targets"

    id = Column(Integer, primary_key=True, autoincrement=True)
    compound_id = Column(Integer, ForeignKey("tcm_compounds.id", ondelete="CASCADE"),
                         nullable=False, index=True, comment="tcm_compounds.id")
    smtt_id = Column(String(20), nullable=False, comment="SymMap 靶点 SMTTxxxxx")
    gene_symbol = Column(String(50), nullable=True, comment="SymMap Gene_symbol")
    uniprot_id = Column(String(20), nullable=True, comment="SymMap UniProt_id")
    protein_name = Column(String(300), nullable=True, comment="SymMap Protein_name")
    score = Column(Float, nullable=True, comment="SymMap score(IES 关联强度,非概率)")
    confidence = Column(Float, default=0.0, comment="score 归一化 0-1")
    evidence = Column(Text, nullable=True, comment="SymMap evidence 自由文本(剥HTML)")
    evidence_tier = Column(String(30), nullable=True, comment="自建分级:none/predicted-docking/in-vitro-in-vivo/clinical/other")
    evidence_source = Column(String(20), default="SymMap", comment="证据来源")
    created_at = Column(DateTime(timezone=True), default=now_utc_mapped)

    __table_args__ = (
        UniqueConstraint("compound_id", "smtt_id", name="uq_symmap_ct_compound_smtt"),
    )


class SymMapCompoundDisease(Base):
    """materialize 的 SymMap compound→(via_target)→disease 三元组。

    PK=(compound_id, smtt_id, disease_id)：同一 compound-target-disease 组合幂等去重。
    disease 端锚 tcm_diseases（经 MeSH/name，锚不上丢弃记数，不硬塞）。
    """
    __tablename__ = "symmap_compound_diseases"

    compound_id = Column(Integer, ForeignKey("tcm_compounds.id", ondelete="CASCADE"),
                         nullable=False, index=True, comment="tcm_compounds.id")
    smtt_id = Column(String(20), nullable=False, comment="链路中间靶点 SMTTxxxxx")
    disease_id = Column(Integer, ForeignKey("tcm_diseases.id", ondelete="CASCADE"),
                        nullable=False, index=True, comment="tcm_diseases.id")
    gene_symbol = Column(String(50), nullable=True, comment="链路靶点 Gene_symbol")
    confidence = Column(Float, default=0.0, comment="链路 compound→target 的 score 归一化")
    evidence_tier = Column(String(30), nullable=True, comment="自建证据分级")
    evidence_source = Column(String(20), default="SymMap", comment="证据来源")
    created_at = Column(DateTime(timezone=True), default=now_utc_mapped)

    __table_args__ = (
        PrimaryKeyConstraint("compound_id", "smtt_id", "disease_id", name="pk_symmap_cd"),
    )
