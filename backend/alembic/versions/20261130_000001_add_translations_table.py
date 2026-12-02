"""配方内容多语言本地化翻译表（方案 B 翻译表）

新建 translations 表：实体字段级本地化译文，中文（zh-CN）为源语言不存翻译行，
en-US / de-DE 各存一行。

寻址模型：
- entity + entity_id 定位实体（首期仅 formulas）
- locale 定位目标语言（en-US / de-DE）
- field_path 定位字段：标量用列名（description / processing_method）；
  JSON 用点路径（ai_recommendations.mechanism.explanation）或数组下标
  （ai_recommendations.mechanism.mechanisms[0].note / composition.ingredients[2].role）。
  数组按下标寻址——回填后源数组顺序不得变更，否则需重算路径（写入读取端 adapter 注释）。

唯一约束 uq_translations_entity_locale_field 保证 (entity, entity_id, locale, field_path)
唯一，缺失行诚实降级中文（读取端不臆造空译文），与 frontend i18n 降级约定一致。

首期字段范围：description / processing_method / ai_recommendations.mechanism.* /
composition.ingredients[].role / composition.process_steps[].description。

revision: 20261130_000001
down_revision: 20261124_000009
"""
import sqlalchemy as sa

from alembic import op

revision = "20261130_000001"
down_revision = "20261124_000009"
branch_labels = None
depends_on = None


def _has_table(table: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return table in insp.get_table_names()


def upgrade() -> None:
    if not _has_table("translations"):
        op.create_table(
            "translations",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("entity", sa.String(50), nullable=False, index=True,
                      comment="寻址实体类型，如 formulas"),
            sa.Column("entity_id", sa.BigInteger(), nullable=False, index=True,
                      comment="寻址实体 ID"),
            sa.Column("locale", sa.String(10), nullable=False, index=True,
                      comment="目标语言，如 en-US / de-DE（中文为源不存）"),
            sa.Column("field_path", sa.String(200), nullable=False, index=True,
                      comment="寻址字段，标量用列名，JSON 用点路径/数组下标"),
            sa.Column("value", sa.Text(), nullable=False, comment="本地化文本"),
            sa.Column("is_assisted", sa.Boolean(), nullable=False, server_default=sa.true(),
                      comment="true=MT 生成待审校，false=人工确认"),
            sa.Column("term_confidence", sa.Float(), nullable=True,
                      comment="复用 terminology 匹配置信度，NULL 表示无术语映射"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                      server_default=sa.text("now()")),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                      server_default=sa.text("now()")),
            sa.UniqueConstraint("entity", "entity_id", "locale", "field_path",
                                name="uq_translations_entity_locale_field"),
        )


def downgrade() -> None:
    if _has_table("translations"):
        op.drop_table("translations")
