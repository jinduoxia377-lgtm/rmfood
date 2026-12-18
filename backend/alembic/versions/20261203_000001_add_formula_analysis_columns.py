"""配方深度分析结果持久化列（补齐 4 个缺失的分析 JSON 列）

背景：POST /formulas/{id}/analysis/save 端点（app/api/formulas.py）支持保存 6 类
深度分析结果：synergy / stability / taste / safety / compatibility / effect。

但 Formula 模型（app/models/formula.py）此前只有两个分析列：
  - synergy_analysis (JSON)
  - safety_check     (JSON，复用为 safety 分析)
save handler 对 stability / taste / compatibility / effect 四类写入
formula.stability_analysis 等属性，而这些列在模型与 DB 中都不存在 →
SQLAlchemy 将其当作普通 Python 属性（非映射列），commit 时不入库，
**静默丢弃数据**（返回 200 但 analysis/history 读回为空）。

本迁移补齐这 4 个 JSON 列，使全部 6 类分析结果真实持久化：
  - stability_analysis      稳定性预测
  - taste_analysis          风味预测
  - compatibility_analysis  兼容性检测
  - effect_prediction       效果曲线预测

全部 nullable JSON，默认 NULL（历史配方无分析数据时诚实降级为空，
读取端 analysis/history 已做 getattr(..., None) 防御）。

revision: 20261203_000001
down_revision: 20261130_000001
"""
import sqlalchemy as sa

from alembic import op

revision = "20261203_000001"
down_revision = "20261202_000000"
branch_labels = None
depends_on = None

# (列名, 中文注释) —— 与 Formula 模型字段一一对应
NEW_COLUMNS = [
    ("stability_analysis", "稳定性预测分析结果"),
    ("taste_analysis", "风味预测分析结果"),
    ("compatibility_analysis", "兼容性检测分析结果"),
    ("effect_prediction", "效果曲线预测结果"),
]


def upgrade() -> None:
    for col, comment in NEW_COLUMNS:
        op.add_column(
            "formulas",
            sa.Column(col, sa.JSON(), nullable=True, comment=comment),
        )


def downgrade() -> None:
    for col, _comment in reversed(NEW_COLUMNS):
        op.drop_column("formulas", col)
