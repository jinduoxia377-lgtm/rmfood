"""配方内容多语言本地化（方案 B 翻译表）

中文（zh-CN）为源语言不存翻译行；en-US / de-DE 各存一行。
field_path 寻址约定（详见 docs/superpowers/specs/2026-11-30-formula-content-localization.md）:
  - 标量字段: 'description' / 'processing_method'
  - JSON 标量键: 'ai_recommendations.mechanism.explanation'
  - JSON 数组元素: 'ai_recommendations.mechanism.mechanisms[0].note'（按下标，
    回填后源数组顺序不得变更，否则需重算路径）
  - 逐味 role: 'composition.ingredients[2].role'
"""
from typing import Optional

from sqlalchemy import BigInteger, Boolean, Float, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .base import BaseModel


class Translation(BaseModel):
    """实体字段本地化译文（方案 B 翻译表）"""

    __tablename__ = "translations"

    entity: Mapped[str] = mapped_column(
        String(50), nullable=False, index=True, comment="寻址实体类型，如 formulas"
    )
    entity_id: Mapped[int] = mapped_column(
        BigInteger, nullable=False, index=True, comment="寻址实体 ID"
    )
    locale: Mapped[str] = mapped_column(
        String(10), nullable=False, index=True,
        comment="目标语言，如 en-US / de-DE（中文为源不存）",
    )
    field_path: Mapped[str] = mapped_column(
        String(200), nullable=False, index=True,
        comment="寻址字段，标量用列名，JSON 用点路径/数组下标",
    )
    value: Mapped[str] = mapped_column(Text, nullable=False, comment="本地化文本")
    is_assisted: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True,
        comment="true=MT 生成待审校，false=人工确认",
    )
    term_confidence: Mapped[Optional[float]] = mapped_column(
        Float, nullable=True,
        comment="复用 terminology 匹配置信度，NULL 表示无术语映射",
    )

    __table_args__ = (
        UniqueConstraint(
            "entity", "entity_id", "locale", "field_path",
            name="uq_translations_entity_locale_field",
        ),
    )
