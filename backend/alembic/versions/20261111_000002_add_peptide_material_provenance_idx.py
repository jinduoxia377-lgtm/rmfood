"""composite index on bioactive_peptides (food_material_id, provenance, id)

Revision ID: 20261111_000002
Revises: 20261111_000001
Create Date: 2026-11-21

背景（食材详情肽查询性能硬化）:
    食材详情端点 get_food_material 附带「已确证活性肽」列表，查询为
    _fetch_confirmed_peptides：
        WHERE food_material_id = :id
          AND provenance = 'literature_confirmed'
        ORDER BY id
    此前 bioactive_peptides 上只有两个【独立】btree 索引：
        - idx_bioactive_peptides_food_material_id (food_material_id)
        - idx_bioactive_peptides_provenance (provenance)
    两个等值条件 + ORDER BY id 用单个复合索引可一次性满足：先按 food_material_id
    定位、再按 provenance 过滤、索引序天然按 id 排序（省掉排序步骤）。
    本迁移补一个复合索引 (food_material_id, provenance, id)，原两个单列索引保留
    （其它查询/回填脚本仍可能只按 provenance 或只按 food_material_id 命中）。

CONCURRENTLY 权衡（重要，需 lead 知悉）:
    CREATE INDEX CONCURRENTLY 不能在事务块内执行。Alembic 默认把每个迁移包在
    事务里；要让 CONCURRENTLY 生效必须用 op.get_context().autocommit_block()，
    且要求迁移连接本身未处于显式事务（本项目 env.py 的事务包装下并不可靠）。
    项目内虽有 20260630_020000_add_json_gin_indexes.py 直接 op.execute("...CONCURRENTLY...")
    的先例，但那在默认事务包装下通常会被 PG 以 "CREATE INDEX CONCURRENTLY cannot
    run inside a transaction block" 拒绝（其 try/except 把该错误静默吞掉）。
    而**创建本表现有两个单列索引的兄弟迁移 20261109_000002** 用的就是普通
    op.execute("CREATE INDEX IF NOT EXISTS ...")（事务内）。

    bioactive_peptides 仅 ~7660 行，普通 CREATE INDEX 的写锁时间极短（毫秒级），
    对只读食材详情站几乎无影响。故本迁移**沿用兄弟迁移风格，用普通
    CREATE INDEX IF NOT EXISTS**，换取确定性（绝不因事务/CONCURRENTLY 冲突而失败）。
    代价：建索引瞬间持有该表写锁（SHARE 锁，阻塞写入不阻塞读）；表小，可接受。

幂等性（ADR-007）:
    - 索引：pg_indexes 判定 + CREATE INDEX IF NOT EXISTS 双保险，已存在则跳过。

可回滚:
    downgrade DROP INDEX IF EXISTS（删索引不损任何数据）。

锁表风险:
    普通 CREATE INDEX 持 SHARE 锁（阻塞写、不阻塞读），表小锁窗极短；
    不影响运行中后端的现有读查询。
"""
import sqlalchemy as sa

from alembic import op

revision = "20261111_000002"
down_revision = "20261111_000001"
branch_labels = None
depends_on = None

_TARGET_INDEX = "idx_bioactive_peptides_material_provenance_id"


def _index_exists(bind, index_name: str) -> bool:
    """按名判定索引是否已存在（pg 端 sa.inspect(...).get_indexes() 返回 name）。"""
    insp = sa.inspect(bind)
    return index_name in [i["name"] for i in insp.get_indexes("bioactive_peptides")]


def upgrade() -> None:
    bind = op.get_bind()
    # 幂等：pg_indexes 名判定命中即跳过；IF NOT EXISTS 兜底（防 inspect 误差）。
    if not _index_exists(bind, _TARGET_INDEX):
        op.execute(
            f"CREATE INDEX IF NOT EXISTS {_TARGET_INDEX} "
            "ON bioactive_peptides (food_material_id, provenance, id)"
        )


def downgrade() -> None:
    op.execute(f"DROP INDEX IF EXISTS {_TARGET_INDEX}")
