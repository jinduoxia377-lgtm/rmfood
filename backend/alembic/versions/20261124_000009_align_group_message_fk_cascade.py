"""ai_bot_group_messages.group_id 外键补 ON DELETE CASCADE（对齐模型声明）

背景（schema drift 修复）：
- 模型 backend/app/models/bot.py:313 已声明
    group_id ... ForeignKey("ai_bot_group_sessions.id", ondelete="CASCADE")
  但部分环境的实际 DB 外键缺少 ON DELETE CASCADE（早期 create_all/旧迁移建表遗留），
  表现为「删群后写消息报 FK 违规」。
- 防御纵深：应用层 recover_stale_tasks 已兜底校验群存在性；本迁移把 DB 约束补齐，
  使「删群 → 级联删该群消息」成为确定行为（群删了消息理应删，符合预期）。

幂等性（关键）：
- 先用 pg_constraint 反射 group_id 上现有 FK 的真实约束名与定义；
- 若已带 ON DELETE CASCADE → 视为已对齐，**不做事**（安全，可在已修复的库上重复执行）；
- 若存在 FK 但缺 CASCADE → DROP 旧约束 + ADD 带 CASCADE 的新约束（沿用原约束名）；
- 若 group_id 上无 FK（极端）→ 直接 ADD 带 CASCADE 的约束。
- 表/列不存在 → 直接跳过，不报错。

约束名对齐 PostgreSQL 默认 <table>_<column>_fkey：
  ai_bot_group_messages_group_id_fkey
（已实证 dev 库当前即此名且已带 CASCADE。）

不引入数据清理：已实证 dev 库孤儿消息行数为 0（group_id 均指向存在的群）。
若某环境的库存在孤儿行，ADD 约束会失败——本迁移不擅自删数据，交由执行者先清理
（见报告）。孤儿行清理参考（执行前需 lead 确认，会删数据）：
  DELETE FROM ai_bot_group_messages m
  WHERE NOT EXISTS (SELECT 1 FROM ai_bot_group_sessions s WHERE s.id = m.group_id);

revision: 20261124_000009
down_revision: 20261124_000008
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000009"
down_revision = "20261124_000008"
branch_labels = None
depends_on = None

_TABLE = "ai_bot_group_messages"
_REFERRED = "ai_bot_group_sessions"
_COLUMN = "group_id"
_FK_NAME = "ai_bot_group_messages_group_id_fkey"


def _table_exists(bind, table: str) -> bool:
    insp = sa.inspect(bind)
    return table in insp.get_table_names()


def _column_exists(bind, table: str, col: str) -> bool:
    insp = sa.inspect(bind)
    return col in [c["name"] for c in insp.get_columns(table)]


def upgrade() -> None:
    bind = op.get_bind()

    # 1) 表/列不存在则跳过（例如全新库尚未建群聊表时，避免误报）
    if not _table_exists(bind, _TABLE) or not _table_exists(bind, _REFERRED):
        return
    if not _column_exists(bind, _TABLE, _COLUMN):
        return

    # 2) 反射 group_id 上现有 FK 的真实约束名 + 定义
    existing_name = None
    existing_def = ""
    for fk in sa.inspect(bind).get_foreign_keys(_TABLE):
        if fk.get("constrained_columns") == [_COLUMN] or _COLUMN in (
            fk.get("constrained_columns") or []
        ):
            existing_name = fk.get("name")
            existing_def = (fk.get("options") or {}).get("ondelete") or ""
            break

    # 3) 已带 CASCADE → 已对齐，幂等跳过
    if existing_name and existing_def.upper() == "CASCADE":
        return

    # 4) 存在 FK 但缺 CASCADE → 换成带 CASCADE 的（沿用原名，缺名则用默认名）
    target_name = existing_name or _FK_NAME
    if existing_name:
        op.execute(f'ALTER TABLE {_TABLE} DROP CONSTRAINT IF EXISTS "{existing_name}"')
    op.execute(
        f'ALTER TABLE {_TABLE} '
        f'ADD CONSTRAINT "{target_name}" '
        f'FOREIGN KEY ({_COLUMN}) REFERENCES {_REFERRED}(id) ON DELETE CASCADE'
    )


def downgrade() -> None:
    # 回滚：移除 CASCADE，恢复为不带级联的普通 FK（与修复前 drift 状态一致）
    bind = op.get_bind()
    if not _table_exists(bind, _TABLE):
        return
    for fk in sa.inspect(bind).get_foreign_keys(_TABLE):
        cols = fk.get("constrained_columns") or []
        if _COLUMN in cols:
            name = fk.get("name") or _FK_NAME
            op.execute(f'ALTER TABLE {_TABLE} DROP CONSTRAINT IF EXISTS "{name}"')
            op.execute(
                f'ALTER TABLE {_TABLE} '
                f'ADD CONSTRAINT "{name}" '
                f'FOREIGN KEY ({_COLUMN}) REFERENCES {_REFERRED}(id)'
            )
            return
