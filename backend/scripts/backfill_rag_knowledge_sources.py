# -*- coding: utf-8 -*-
"""本草古籍书目元数据回填脚本（rag_knowledge_sources）

把 backend/data/ancient_books_md/ancient_books_manifest.json 中的 42 部古籍书目
写入 PostgreSQL 表 ``rag_knowledge_sources``，其中 ``chunk_count`` 不是清单里的
``estimated_chunks``，而是从 ChromaDB ``rag_documents`` 集合中**实际统计**得到的
块数（按 metadata["source"] 分组）。

为什么不用单次 collection.get():
    ChromaDB 0.5.0 存在已知缺陷：不带 id/where 的 ``collection.get(limit>=1000)``
    在本项目库上会抛 sqlite "unable to open database file"（大 LIMIT 查询触发了
    该版本 sqlite 后端的临时库/游标路径）。因此本脚本按 ``PAGE_SIZE=400`` 分页，
    offset 递增，逐页累计，并对每页做 id 去重，避免 offset 分页重叠导致重复计数。
    读取异常不中止：异常页降级重试；仍失败则停止读取并把未统计到的 source 记
    chunk_count=0，打印 [WARN]；脚本结束提示可幂等重跑。

写入方式:
    幂等 upsert（psycopg2 直连 ``INSERT ... ON CONFLICT (source) DO UPDATE``），
    重复执行仍是 42 行、不产生重复 source；``imported_at`` 保留首次写入时间，
    仅刷新 ``updated_at``。

用法（backend 目录，后端运行中也可以——本脚本对 ChromaDB 只读、对 PG 只写新表）:
    venv\\Scripts\\python.exe scripts\\backfill_rag_knowledge_sources.py --dry-run
    venv\\Scripts\\python.exe scripts\\backfill_rag_knowledge_sources.py --verify-only
    venv\\Scripts\\python.exe scripts\\backfill_rag_knowledge_sources.py

退出码:
    0 = 成功（回填/校验通过）
    1 = 校验失败（行数、重复、缺失、总和异常等）
    2 = 前置条件失败（清单缺失、ChromaDB 完全打不开、PG 连接失败等）
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

from dotenv import load_dotenv  # noqa: E402

# 先加载 .env，再决定 ChromaDB 目录与数据库连接参数
load_dotenv(BACKEND_DIR / ".env", override=False)

# ---------------------------------------------------------------------------
# 常量
# ---------------------------------------------------------------------------
TABLE = "rag_knowledge_sources"
COLLECTION = "rag_documents"
CATEGORY = "ancient_book"
USER_ID = "system"

# ChromaDB 0.5.0 大 LIMIT 缺陷：单页 400 稳定；降级页 100 用于异常重试
PAGE_SIZE = 400
FALLBACK_PAGE = 100
EXPECTED_BOOKS = 42
# 已知基准（2026-11-05 导入结果），用于核对 chunk_count 总和
EXPECTED_ANCIENT_CHUNKS = 15658

MANIFEST_PATH = BACKEND_DIR / "data" / "ancient_books_md" / "ancient_books_manifest.json"
MD_DIR = BACKEND_DIR / "data" / "ancient_books_md"

_chroma_env = os.environ.get("CHROMA_PERSIST_DIR", "data/chromadb_v2").strip()
CHROMA_DIR = Path(_chroma_env)
if not CHROMA_DIR.is_absolute():
    CHROMA_DIR = (BACKEND_DIR / CHROMA_DIR).resolve()

WARNINGS: list[str] = []

# chromadb 0.5.0 与新版 posthog 不兼容：即使 telemetry 关闭，_direct_capture 仍会
# 抛 "capture() takes 1 positional argument but 3 were given" 并以 ERROR 级日志刷屏。
# 这里只压制该 logger，不影响 ChromaDB 功能，避免把无关噪声混进回填输出。
logging.getLogger("chromadb.telemetry").setLevel(logging.CRITICAL)

# ---------------------------------------------------------------------------
# 输出 / 告警
# ---------------------------------------------------------------------------
def warn(message: str) -> None:
    """记录并立即打印 [WARN]（不中止流程）"""
    WARNINGS.append(message)
    print(f"[WARN] {message}")


def hr(title: str = "") -> None:
    print("\n" + "=" * 78)
    if title:
        print(title)
        print("=" * 78)


# ---------------------------------------------------------------------------
# 清单
# ---------------------------------------------------------------------------
def load_manifest() -> list[dict[str, Any]]:
    """读取书目清单（JSON: {total_books, books: [...]}）"""
    if not MANIFEST_PATH.exists():
        raise SystemExit(f"[FAIL] 清单不存在: {MANIFEST_PATH}")
    data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    books = data.get("books") if isinstance(data, dict) else data
    if not isinstance(books, list) or not books:
        raise SystemExit(f"[FAIL] 清单格式异常（无 books 数组）: {MANIFEST_PATH}")
    required = ("source", "title", "dynasty", "author", "display_name", "characters")
    for idx, book in enumerate(books):
        missing = [k for k in required if k not in book]
        if missing:
            raise SystemExit(f"[FAIL] 清单第 {idx + 1} 条缺字段 {missing}: {book}")
    print(f"清单: {MANIFEST_PATH}")
    print(f"书目: {len(books)} 条（期望 {EXPECTED_BOOKS}）")
    if len(books) != EXPECTED_BOOKS:
        warn(f"清单条数为 {len(books)}，与期望的 {EXPECTED_BOOKS} 不一致")
    return books


# ---------------------------------------------------------------------------
# ChromaDB 实际块数统计（分页 + 去重 + 降级重试）
# ---------------------------------------------------------------------------
def _open_collection():
    """打开 ChromaDB PersistentClient 并取 rag_documents 集合"""
    import chromadb

    try:
        from chromadb.config import Settings

        client = chromadb.PersistentClient(
            path=str(CHROMA_DIR),
            settings=Settings(anonymized_telemetry=False),
        )
    except Exception:  # noqa: BLE001 - Settings 不可用时退回最小构造
        client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    return client.get_collection(COLLECTION)


def count_chunks() -> tuple[Counter, dict[str, Any]]:
    """分页统计每个 metadata["source"] 的块数

    返回 (counts, stats)，counts 仅包含成功读到的 source。
    任何读取异常只记 [WARN] 并继续/停止读取，不抛出。
    """
    counts: Counter = Counter()
    seen_ids: set[str] = set()
    stats: dict[str, Any] = {
        "opened": False,
        "collection_count": None,
        "raw_seen": 0,
        "unique_seen": 0,
        "page_errors": 0,
        "fallback_pages": 0,
    }

    print(f"ChromaDB: {CHROMA_DIR} (collection={COLLECTION})")
    try:
        collection = _open_collection()
        stats["opened"] = True
        stats["collection_count"] = collection.count()
        print(f"collection.count() = {stats['collection_count']}")
    except Exception as exc:  # noqa: BLE001
        warn(f"无法打开 ChromaDB 集合 {COLLECTION}: {exc}（全部 source 将记 chunk_count=0）")
        return counts, stats

    limit = PAGE_SIZE
    offset = 0
    total = int(stats["collection_count"] or 0)
    while True:
        try:
            batch = collection.get(limit=limit, offset=offset, include=["metadatas"])
        except Exception as exc:  # noqa: BLE001
            stats["page_errors"] += 1
            if limit > FALLBACK_PAGE:
                warn(f"第 {offset} 页读取失败（limit={limit}）: {exc}；降级 limit={FALLBACK_PAGE} 重试")
                limit = FALLBACK_PAGE
                continue
            warn(f"第 {offset} 页降级重试仍失败: {exc}；停止读取，未统计到的 source 记 chunk_count=0")
            break

        ids = batch.get("ids") or []
        metadatas = batch.get("metadatas") or []
        page_len = len(ids)
        if page_len == 0:
            break

        stats["raw_seen"] += page_len
        for cid, metadata in zip(ids, metadatas):
            if cid in seen_ids:  # offset 分页可能重叠：按 id 去重，避免重复计数
                continue
            seen_ids.add(cid)
            source = (metadata or {}).get("source")
            if source:
                counts[source] += 1

        offset += page_len
        if page_len < limit:
            break
        # 防御：库被并发写入时 offset 可能越界；留一页余量即停
        if total and offset > total + PAGE_SIZE:
            warn(f"offset={offset} 超出 collection.count()={total}，提前结束分页")
            break

    stats["unique_seen"] = len(seen_ids)
    print(
        f"分页读取: page_size={PAGE_SIZE}, 原始 {stats['raw_seen']} 条, "
        f"去重后 {stats['unique_seen']} 条, 来源 {len(counts)} 个"
    )
    if stats["unique_seen"] != int(stats["collection_count"] or 0):
        warn(
            f"去重后条数 {stats['unique_seen']} 与 collection.count()="
            f"{stats['collection_count']} 不一致（可能有并发写入或分页缺口）"
        )
    return counts, stats


# ---------------------------------------------------------------------------
# 行数据组装
# ---------------------------------------------------------------------------
def build_rows(
    books: list[dict[str, Any]], counts: Counter
) -> list[dict[str, Any]]:
    """组装 42 条 upsert 行：checksum/char_count/metadata/chunk_count"""
    rows: list[dict[str, Any]] = []
    for book in books:
        source = book["source"]
        md_path = MD_DIR / book["md_file"]

        if md_path.exists():
            checksum = hashlib.sha256(md_path.read_bytes()).hexdigest()[:32]
        else:
            checksum = None
            warn(f"Markdown 文件缺失，checksum 置 NULL: {md_path}")

        metadata = {
            "original_file": book.get("original_file"),
            "md_file": book.get("md_file"),
            "lines": book.get("lines"),
            "estimated_chunks": book.get("estimated_chunks"),
        }

        chunk_count = int(counts.get(source, 0))
        if chunk_count == 0:
            warn(f"ChromaDB 未统计到该 source 的块数（记 0，可重跑）: {source}")

        rows.append(
            {
                "source": source,
                "title": book["title"],
                "dynasty": book.get("dynasty"),
                "author": book.get("author"),
                "category": CATEGORY,
                "display_name": book.get("display_name"),
                "chunk_count": chunk_count,
                "char_count": int(book.get("characters") or 0),
                "checksum": checksum,
                "user_id": USER_ID,
                "metadata": metadata,
            }
        )
    return rows


# ---------------------------------------------------------------------------
# PostgreSQL 连接 / upsert
# ---------------------------------------------------------------------------
SQL_UPSERT = """
INSERT INTO rag_knowledge_sources (
    source, title, dynasty, author, category, display_name,
    chunk_count, char_count, checksum, user_id, "metadata"
) VALUES (
    %(source)s, %(title)s, %(dynasty)s, %(author)s, %(category)s, %(display_name)s,
    %(chunk_count)s, %(char_count)s, %(checksum)s, %(user_id)s, %(metadata)s::jsonb
)
ON CONFLICT (source) DO UPDATE SET
    title        = EXCLUDED.title,
    dynasty      = EXCLUDED.dynasty,
    author       = EXCLUDED.author,
    category     = EXCLUDED.category,
    display_name = EXCLUDED.display_name,
    chunk_count  = EXCLUDED.chunk_count,
    char_count   = EXCLUDED.char_count,
    checksum     = EXCLUDED.checksum,
    user_id      = EXCLUDED.user_id,
    "metadata"   = EXCLUDED."metadata",
    updated_at   = now()
-- imported_at / created_at 保留首次写入值，重复回填不漂移
"""


def db_params() -> dict[str, Any]:
    """从 DATABASE_URL 解析 psycopg2 连接参数（缺省回落到本地 rmfood）"""
    from sqlalchemy.engine import make_url

    url = make_url(
        os.environ.get("DATABASE_URL")
        or "postgresql+asyncpg://postgres:password@localhost:5432/rmfood"
    )
    return {
        "host": url.host or "localhost",
        "port": url.port or 5432,
        "user": url.username or "postgres",
        "password": url.password or "password",
        "dbname": url.database or "rmfood",
        "connect_timeout": 10,
        "application_name": "backfill_rag_knowledge_sources",
    }


def connect_db():
    """建立 psycopg2 连接（server 端表中 metadata 列名不冲突）"""
    import psycopg2

    params = db_params()
    print(
        f"数据库: {params['user']}@{params['host']}:{params['port']}/{params['dbname']}"
    )
    conn = psycopg2.connect(**params)
    conn.autocommit = False
    return conn


def upsert_rows(conn, rows: list[dict[str, Any]]) -> int:
    """单事务 upsert，返回提交后的总行数"""
    from psycopg2.extras import Json

    with conn.cursor() as cur:
        for row in rows:
            payload = dict(row)
            payload["metadata"] = Json(row["metadata"])
            cur.execute(SQL_UPSERT, payload)
        conn.commit()
        cur.execute(f"SELECT COUNT(*) FROM {TABLE}")
        total = cur.fetchone()[0]
    return int(total)


# ---------------------------------------------------------------------------
# 校验
# ---------------------------------------------------------------------------
SAMPLES = [
    # 大名气 + 大块数，便于人工核对
    "ancient/本草纲目-明-李时珍.md",
    "ancient/神农本草经-汉-佚名.md",
    "ancient/滇南本草-明-兰茂.md",
]


def verify_db(conn, expected_sources: set[str], chroma_total: int | None) -> bool:
    """校验行数 / 唯一性 / dynasty / category / 总和 / 抽查 / 清单覆盖"""

    ok = True
    with conn.cursor() as cur:
        hr("校验 1/6：行数")
        cur.execute(f"SELECT COUNT(*) FROM {TABLE}")
        count = int(cur.fetchone()[0])
        print(f"SELECT COUNT(*) = {count}（期望 {EXPECTED_BOOKS}）")
        if count != EXPECTED_BOOKS:
            print("[FAIL] 行数不等于 42")
            ok = False
        else:
            print("[OK] 行数 = 42")

        hr("校验 2/6：source 唯一 / 无重复")
        cur.execute(
            f"SELECT source, COUNT(*) FROM {TABLE} GROUP BY source HAVING COUNT(*) > 1"
        )
        duplicates = cur.fetchall()
        print(f"重复 source: {len(duplicates)} 个")
        if duplicates:
            for source, n in duplicates:
                print(f"  [FAIL] {source} x{n}")
            ok = False
        else:
            print("[OK] 无重复 source")
        cur.execute(f"SELECT MIN(id), MAX(id) FROM {TABLE}")
        min_id, max_id = cur.fetchone()
        print(f"id 区间: {min_id} ~ {max_id}（当前 {count} 行；幂等重跑不新增 id）")

        hr("校验 3/6：按 dynasty 分组")
        cur.execute(
            f"SELECT COALESCE(NULLIF(dynasty, ''), '(未知)') AS dynasty, COUNT(*) AS books, "
            f'SUM(chunk_count) AS chunks, SUM(char_count) AS chars '
            f"FROM {TABLE} GROUP BY 1 ORDER BY books DESC, dynasty"
        )
        dynasty_rows = cur.fetchall()
        print(f"  {'dynasty':<10}{'books':>6}{'chunks':>9}{'chars':>12}")
        for dynasty, books, chunks, chars in dynasty_rows:
            print(f"  {dynasty:<10}{books:>6}{chunks:>9}{chars:>12}")
        if sum(r[1] for r in dynasty_rows) != count:
            print("[FAIL] dynasty 分组书本数之和 != COUNT(*)")
            ok = False

        hr("校验 4/6：按 category 分组")
        cur.execute(
            f"SELECT category, COUNT(*), SUM(chunk_count) FROM {TABLE} GROUP BY 1 ORDER BY 1"
        )
        for category, books, chunks in cur.fetchall():
            print(f"  {category:<14} books={books:<3} chunks={chunks}")

        hr("校验 5/6：chunk_count 总和")
        cur.execute(f"SELECT SUM(chunk_count), SUM(char_count) FROM {TABLE}")
        chunk_sum, char_sum = cur.fetchone()
        chunk_sum = int(chunk_sum or 0)
        char_sum = int(char_sum or 0)
        print(f"SUM(chunk_count) = {chunk_sum}")
        print(f"SUM(char_count)  = {char_sum}")
        print(f"基准（2026-11-05 导入）= {EXPECTED_ANCIENT_CHUNKS}，差 = {chunk_sum - EXPECTED_ANCIENT_CHUNKS}")
        if chunk_sum == EXPECTED_ANCIENT_CHUNKS:
            print("[OK] chunk_count 总和与 ChromaDB 实际基准一致")
        else:
            print("[WARN] chunk_count 总和与基准不一致（若本次 Chroma 统计完整且等于 DB 总和则视为库内容真实变化）")
            if chroma_total is not None and chunk_sum != chroma_total:
                print(f"[FAIL] DB 总和 {chunk_sum} != 本次 ChromaDB 实计 {chroma_total}")
                ok = False
        if chroma_total is not None:
            print(f"本次 ChromaDB 实计 = {chroma_total}，DB 差 = {chunk_sum - chroma_total}")

        hr("校验 6/6：抽查 3 条完整记录")
        cur.execute(
            f"SELECT source, title, dynasty, author, display_name, chunk_count, "
            f'char_count, checksum, category, user_id, "metadata" '
            f"FROM {TABLE} ORDER BY chunk_count DESC, source LIMIT 3"
        )
        sample_rows = cur.fetchall()
        fields = [
            "source", "title", "dynasty", "author", "display_name", "chunk_count",
            "char_count", "checksum", "category", "user_id", "metadata",
        ]
        for row in sample_rows:
            print("  " + "-" * 74)
            for key, value in zip(fields, row):
                print(f"  {key:<12}= {value}")

    # 清单覆盖：42 个 manifest source 是否都在表里
    with conn.cursor() as cur:
        cur.execute(f"SELECT source FROM {TABLE}")
        db_sources = {r[0] for r in cur.fetchall()}
    missing = sorted(expected_sources - db_sources)
    extra = sorted(db_sources - expected_sources)
    print("\n清单覆盖：")
    print(f"  manifest source 命中: {len(expected_sources) - len(missing)}/{len(expected_sources)}")
    if missing:
        print(f"  [FAIL] 缺失 {len(missing)} 个:")
        for source in missing[:10]:
            print(f"    - {source}")
        ok = False
    if extra:
        print(f"  [WARN] 表内多余 {len(extra)} 个非清单 source（不阻断）:")
        for source in extra[:10]:
            print(f"    + {source}")

    # 固定抽查 source 是否存在
    with conn.cursor() as cur:
        cur.execute(
            f"SELECT COUNT(*) FROM {TABLE} WHERE source = ANY(%s)", (SAMPLES,)
        )
        hit = int(cur.fetchone()[0])
    print(f"  固定抽查 source 命中: {hit}/{len(SAMPLES)}")

    return ok


def print_summary() -> None:
    hr("汇总")
    if WARNINGS:
        print(f"[WARN] 共 {len(WARNINGS)} 条告警（回填可幂等重跑）:")
        for idx, message in enumerate(WARNINGS, 1):
            print(f"  {idx}. {message}")
    else:
        print("[OK] 无 [WARN]")


# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser(
        description="回填 42 部本草古籍书目元数据到 rag_knowledge_sources（幂等）"
    )
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="只读清单/文件/ChromaDB 并打印，不写库")
    mode.add_argument("--verify-only", action="store_true", help="只校验数据库现状，不做任何写入")
    args = ap.parse_args()

    hr("本草古籍书目元数据回填 rag_knowledge_sources")
    books = load_manifest()
    expected_sources = {book["source"] for book in books}

    # --verify-only：完全不碰 ChromaDB，只查 PG
    if args.verify_only:
        try:
            conn = connect_db()
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] 数据库连接失败: {exc}")
            return 2
        try:
            ok = verify_db(conn, expected_sources, chroma_total=None)
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] 校验查询异常: {exc}")
            return 1
        finally:
            conn.close()
        print_summary()
        return 0 if ok else 1

    # 1) ChromaDB 实计
    hr("1. ChromaDB 分页统计实际块数")
    counts, stats = count_chunks()
    chroma_total = (
        sum(counts.get(source, 0) for source in expected_sources)
        if stats["page_errors"] == 0 and stats["opened"]
        else None
    )
    if chroma_total is not None:
        print(f"42 部古籍实计块数合计 = {chroma_total}（基准 {EXPECTED_ANCIENT_CHUNKS}）")
        if chroma_total != EXPECTED_ANCIENT_CHUNKS:
            warn(f"ChromaDB 实计 {chroma_total} != 基准 {EXPECTED_ANCIENT_CHUNKS}")

    # 2) 组装行
    hr("2. 组装 upsert 行（checksum / char_count / metadata）")
    rows = build_rows(books, counts)
    print(
        f"待写入 {len(rows)} 行；char_count 合计 = "
        f"{sum(r['char_count'] for r in rows):,}；chunk_count 合计 = "
        f"{sum(r['chunk_count'] for r in rows):,}"
    )

    # 3) dry-run 打印
    if args.dry_run:
        hr("3. [DRY-RUN] 计划写入（未连接数据库，未写入）")
        print(
            f"  {'#':>2}  {'source':<46}{'chunk':>7}{'chars':>10}  {'checksum':<12} title/dynasty"
        )
        for idx, row in enumerate(rows, 1):
            checksum = (row["checksum"] or "-")[:12]
            print(
                f"  {idx:>2}  {row['source']:<46}{row['chunk_count']:>7}"
                f"{row['char_count']:>10}  {checksum:<12} {row['title']} / {row['dynasty']}"
            )
        print(f"\n[DRY-RUN] 共 {len(rows)} 行；未写入数据库。")
        print_summary()
        return 0

    # 4) 写入
    hr("3. 幂等 upsert（ON CONFLICT (source) DO UPDATE）")
    try:
        conn = connect_db()
    except Exception as exc:  # noqa: BLE001
        print(f"[FAIL] 数据库连接失败: {exc}")
        print_summary()
        return 2
    try:
        total = upsert_rows(conn, rows)
        print(f"已提交 {len(rows)} 行；当前表内总行数 = {total}")

        # 5) 校验
        try:
            ok = verify_db(conn, expected_sources, chroma_total=chroma_total)
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] 校验查询异常: {exc}")
            ok = False
    except Exception as exc:  # noqa: BLE001
        conn.rollback()
        print(f"[FAIL] 写入失败（已回滚）: {exc}")
        print_summary()
        return 1
    finally:
        conn.close()

    print_summary()
    if not ok:
        return 1
    print("\n[OK] 回填完成；重复执行本脚本幂等（行数仍为 42，无重复 source）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
