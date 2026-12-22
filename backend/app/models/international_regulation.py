"""国际监管资料只读参考表（FDA GRAS / EFSA / JFSA）。

定位
----
本表是**只读参考资料**的落点：来源、编号、物质、结论、原文链接与采集方式
可审计可追溯。它**不参与配方合规判定**，也不得被 compliance / formula 代码导入。

字段口径
--------
- ``source`` / ``external_id``：来源标识与来源侧编号，二者构成唯一键
  （``uq_intl_reg_records_source_extid``），同步按 ON CONFLICT 幂等写入；
- ``record_type``：文档类型（gras_notice / efsa_opinion / jfsa_risk_assessment /
  regulation_instrument）；
- ``topic``：适用品类（peptide 食源活性多肽 / homology 药食同源 / general 通用框架）；
- ``substance_synonyms``：物质同义词（JSON 数组）；
- ``details``：来源侧原始结构化细节（JSON 对象），不参与检索；
- ``retrieval_method``：``live``（实时抓取）或 ``bundled_snapshot``（内置快照）；
- ``content_hash``：实质内容 SHA-256，用于判断记录是否发生变化。
"""
from datetime import date, datetime

from sqlalchemy import JSON, BigInteger, Date, DateTime, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.utils import now_utc_mapped


class InternationalRegulatoryRecord(Base):
    """一条国际监管参考资料记录。"""

    __tablename__ = "international_regulatory_records"
    __table_args__ = (
        UniqueConstraint(
            "source",
            "external_id",
            name="uq_intl_reg_records_source_extid",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    source: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        index=True,
        comment="来源标识 fda_gras / efsa / jfsa",
    )
    external_id: Mapped[str] = mapped_column(
        String(512),
        nullable=False,
        index=True,
        comment="来源侧编号",
    )
    record_type: Mapped[str] = mapped_column(
        String(48),
        nullable=False,
        comment="文档类型 gras_notice / efsa_opinion / jfsa_risk_assessment / regulation_instrument",
    )
    topic: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="general",
        server_default="general",
        index=True,
        comment="适用品类 peptide / homology / general",
    )
    title: Mapped[str] = mapped_column(Text, nullable=False, comment="标题")
    substance: Mapped[str | None] = mapped_column(
        String(512),
        nullable=True,
        index=True,
        comment="主要物质名",
    )
    substance_synonyms: Mapped[list] = mapped_column(
        JSON,
        nullable=False,
        default=list,
        comment="物质同义词列表",
    )
    cas_number: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
        comment="CAS 登记号",
    )
    status: Mapped[str] = mapped_column(String(128), nullable=False, comment="监管状态")
    decision_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True,
        comment="决定/发布日期",
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False, comment="结论摘要")
    details: Mapped[dict] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
        comment="来源侧原始结构化细节",
    )
    source_url: Mapped[str] = mapped_column(Text, nullable=False, comment="原文链接")
    retrieval_method: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        comment="采集方式 live / bundled_snapshot",
    )
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        comment="采集时间",
    )
    source_version: Mapped[str | None] = mapped_column(
        String(128),
        nullable=True,
        comment="来源版本号",
    )
    license_note: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
        comment="许可/引用备注",
    )
    content_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        comment="实质内容 SHA-256",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now_utc_mapped,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=now_utc_mapped,
        onupdate=now_utc_mapped,
        nullable=False,
    )


__all__ = ["InternationalRegulatoryRecord"]
