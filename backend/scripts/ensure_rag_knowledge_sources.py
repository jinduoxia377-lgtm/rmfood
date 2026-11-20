"""幂等创建 rag_knowledge_sources（本草古籍书目元数据表）并校验

为什么需要本脚本:
    生产库历史上出现过 alembic stamp 已到 head、但 DDL 并未真正执行的漂移；
    仅凭 alembic_version 无法证明表存在。本脚本用
    Base.metadata.create_all(tables=[...]) 直接建表/补建，并从
    information_schema / pg_indexes 读回结构做实证校验。

用法:
    cd backend
    venv\\Scripts\\python.exe scripts\\ensure_rag_knowledge_sources.py

行为:
    - 表已存在 → 不重建（create_all 本身幂等），仍执行结构校验；
    - 表缺失 → 创建表 + 3 个索引；
    - 校验失败 → 打印差异并以退出码 1 结束。
    - 只建表，不写入任何书目数据（回填由独立脚本负责）。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sqlalchemy import create_engine, inspect, text  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.models.rag_knowledge_source import RagKnowledgeSource  # noqa: E402

TABLE = RagKnowledgeSource.__table__
EXPECTED_COLUMNS = {
    # name: (data_type, is_nullable)
    "id": ("bigint", "NO"),
    "source": ("character varying", "NO"),
    "title": ("character varying", "NO"),
    "dynasty": ("character varying", "YES"),
    "author": ("character varying", "YES"),
    "category": ("character varying", "NO"),
    "display_name": ("character varying", "YES"),
    "chunk_count": ("integer", "NO"),
    "char_count": ("integer", "NO"),
    "checksum": ("character varying", "YES"),
    "user_id": ("character varying", "NO"),
    "metadata": ("jsonb", "YES"),
    "imported_at": ("timestamp with time zone", "NO"),
    "created_at": ("timestamp with time zone", "NO"),
    "updated_at": ("timestamp with time zone", "NO"),
}
EXPECTED_INDEXES = {
    "ix_rag_knowledge_sources_source": True,   # unique
    "ix_rag_knowledge_sources_category": False,
    "ix_rag_knowledge_sources_dynasty": False,
}


def build_sync_url() -> str:
    """把应用的 asyncpg URL 转成 psycopg2 同步 URL（其他驱动原样保留）"""
    url = settings.database_url
    if "+asyncpg" in url:
        return url.replace("+asyncpg", "+psycopg2")
    if "+aiosqlite" in url:
        return url.replace("+aiosqlite", "")
    return url


def ensure_table(engine) -> None:
    existed = inspect(engine).has_table(TABLE.name)
    print(f"[1/3] 表 {TABLE.name} 建表前存在: {existed}")
    # create_all 对已存在的表是 no-op；tables 限定为单表，不触碰其他表
    TABLE.metadata.create_all(bind=engine, tables=[TABLE])
    print(f"[2/3] Base.metadata.create_all 完成（tables=[{TABLE.name}]）")


def verify(engine) -> bool:
    insp = inspect(engine)
    ok = True

    existing = set(insp.get_table_names())
    if TABLE.name not in existing:
        print(f"[FAIL] 表 {TABLE.name} 不存在（to_regclass = NULL）")
        return False

    with engine.connect() as conn:
        regclass = conn.execute(
            text("SELECT to_regclass('public.rag_knowledge_sources')")
        ).scalar()
        print(f"[3/3] to_regclass('public.rag_knowledge_sources') = {regclass!r}")

        rows = conn.execute(
            text(
                "SELECT column_name, data_type, is_nullable, column_default "
                "FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = 'rag_knowledge_sources' "
                "ORDER BY ordinal_position"
            )
        ).all()
        print("\n列结构 (information_schema.columns):")
        print(f"  {'column':<16}{'type':<28}{'null':<6}default")
        for name, dtype, nullable, default in rows:
            print(f"  {name:<16}{dtype:<28}{nullable:<6}{default}")

        cols = {name: (dtype, nullable) for name, dtype, nullable, _ in rows}
        for name, expected in EXPECTED_COLUMNS.items():
            if name not in cols:
                print(f"[FAIL] 缺列: {name}")
                ok = False
            elif cols[name] != expected:
                print(f"[FAIL] 列 {name} 期望 {expected}，实际 {cols[name]}")
                ok = False
        extra = set(cols) - set(EXPECTED_COLUMNS)
        if extra:
            print(f"[WARN] 存在多余列: {sorted(extra)}")
            ok = False

        idx_rows = conn.execute(
            text(
                "SELECT indexname, indexdef FROM pg_indexes "
                "WHERE schemaname = 'public' AND tablename = 'rag_knowledge_sources' "
                "ORDER BY indexname"
            )
        ).all()
        print("\n索引 (pg_indexes):")
        for indexname, indexdef in idx_rows:
            print(f"  {indexname}\n    {indexdef}")

        idx_map = {
            name: ("UNIQUE INDEX" in definition)
            for name, definition in idx_rows
            if name != "pk_rag_knowledge_sources"
        }
        for name, is_unique in EXPECTED_INDEXES.items():
            if name not in idx_map:
                print(f"[FAIL] 缺索引: {name}")
                ok = False
            elif idx_map[name] != is_unique:
                print(f"[FAIL] 索引 {name} unique={idx_map[name]}，期望 {is_unique}")
                ok = False

        pk = insp.get_pk_constraint("rag_knowledge_sources")
        print(f"\n主键: {pk.get('name')} -> {pk.get('constrained_columns')}")
        if pk.get("constrained_columns") != ["id"]:
            print("[FAIL] 主键不是 id")
            ok = False

        count = conn.execute(text("SELECT COUNT(*) FROM rag_knowledge_sources")).scalar()
        print(f"SELECT COUNT(*) FROM rag_knowledge_sources = {count}（回填前应为 0）")

    print("\n[OK] 表存在且结构校验通过" if ok else "\n[FAIL] 结构校验未通过")
    return ok


def main() -> int:
    url = build_sync_url()
    print(f"数据库: {url.split('@')[-1]}")
    engine = create_engine(url, pool_pre_ping=True)
    try:
        ensure_table(engine)
        return 0 if verify(engine) else 1
    finally:
        engine.dispose()


if __name__ == "__main__":
    sys.exit(main())
