# -*- coding: utf-8 -*-
"""本草古籍 RAG 导入脚本（维护窗口执行）

将 backend/data/ancient_books_md/ 下清洗好的 42 部本草古籍 Markdown 导入
ChromaDB `rag_documents` collection，user_id="system"（与平台三大种子文档同权限，
对所有租户可见）。每本书一个独立 source：``ancient/{书名-朝代-作者}.md``。

⚠️⚠️⚠️  重要：ChromaDB 0.5.0 多进程写锁/WAL 风险  ⚠️⚠️⚠️
- 本脚本通过 rag_service 直接操作 data/chromadb_v2（PersistentClient + SQLite + HNSW）。
- 若后端 uvicorn 仍在运行并持有同一目录，会出现 SQLite 写锁 / HNSW 段并发写损坏，
  项目历史已实测出现过 "unable to open database file"（WAL consumer 失败）与
  "Add of existing embedding ID" 段残留问题。
- **必须在后端停止的维护窗口执行**。运行前请确认：
    1. 停止 uvicorn 后端进程（及任何占用 backend/data/chromadb_v2 的进程）；
    2. 备份 backend/data/chromadb_v2（可选但推荐）；
    3. 执行本脚本（--yes 确认）。
- 幂等设计：已存在同名 source 则跳过，可重复运行。

用法（backend 目录，后端已停止）：
    venv/Scripts/python.exe scripts/rag_import_ancient_books.py --yes
    # 仅预览将导入哪些书（不写库）：
    venv/Scripts/python.exe scripts/rag_import_ancient_books.py --dry-run
    # 只导入前 2 本（连通性测试）：
    venv/Scripts/python.exe scripts/rag_import_ancient_books.py --yes --limit 2

导入完成后，运行验证脚本：
    venv/Scripts/python.exe scripts/rag_verify_ancient.py
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

# 必须在导入 rag_service 之前设置，确保使用 data/chromadb_v2 与本地 bge 模型
os.environ.setdefault("CHROMA_PERSIST_DIR", "data/chromadb_v2")
os.environ.setdefault("EMBEDDING_PROVIDER", "local")
os.environ.setdefault("EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

from dotenv import load_dotenv  # noqa: E402

load_dotenv(BACKEND_DIR / ".env", override=False)


def _print_warning() -> None:
    print("=" * 78)
    print("⚠️  ChromaDB 0.5.0 并发写锁风险提示")
    print("=" * 78)
    print("本脚本会直接写入 backend/data/chromadb_v2（与运行中后端共用 SQLite/HNSW）。")
    print("若后端 uvicorn 仍在运行，写入可能导致：")
    print("  - SQLite 'database is locked' / WAL consumer 失败")
    print("  - HNSW 段文件并发写损坏，后续 add 报 'Add of existing embedding ID'")
    print("因此必须在【后端停止的维护窗口】执行。")
    print("确认步骤：")
    print("  1. 停止 uvicorn 后端进程（及占用 data/chromadb_v2 的其他进程）；")
    print("  2. 可选：备份 backend/data/chromadb_v2；")
    print("  3. 加 --yes 参数确认后执行。")
    print("=" * 78)


async def main() -> int:
    ap = argparse.ArgumentParser(description="本草古籍 RAG 导入（维护窗口）")
    ap.add_argument("--md-dir", type=str,
                    default=str(BACKEND_DIR / "data" / "ancient_books_md"),
                    help="清洗后的 Markdown 目录（默认 backend/data/ancient_books_md）")
    ap.add_argument("--user-id", type=str, default="system",
                    help="注入 user_id（默认 system，与平台种子同权限）")
    ap.add_argument("--limit", type=int, default=0,
                    help="仅导入前 N 本（0=全部，用于连通性测试）")
    ap.add_argument("--dry-run", action="store_true",
                    help="仅列出将导入的书，不写 ChromaDB")
    ap.add_argument("--yes", action="store_true",
                    help="确认后端已停止，允许写入")
    args = ap.parse_args()

    if not args.dry_run and not args.yes:
        _print_warning()
        print("\n[ABORT] 未加 --yes 确认。若已停止后端，请加 --yes 重新运行。")
        return 2

    md_dir = Path(args.md_dir)
    manifest_path = md_dir / "ancient_books_manifest.json"
    if not manifest_path.exists():
        print(f"[FAIL] 未找到清单 {manifest_path}，请先运行清洗脚本 import_ancient_books.py")
        return 2
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    books = manifest["books"]

    from app.services.ai.rag.rag_service import rag_service

    if args.dry_run:
        print("=== [DRY-RUN] 以下书籍将被导入 ===")
        existing = set(rag_service.list_documents(user_id=args.user_id))
        for b in books:
            status = "已存在(跳过)" if b["source"] in existing else "待导入"
            print(f"  [{status}] {b['source']}  {b['display_name']}")
        return 0

    _print_warning()
    print("\n=== 1. 导入前状态 ===")
    before = rag_service.get_stats(user_id=args.user_id)
    print(f"现有 sources: {before['documents']}")
    print(f"现有 total_chunks: {before['total_chunks']}")

    existing_sources = set(before["documents"])
    to_import = [b for b in books if b["source"] not in existing_sources]
    if args.limit > 0:
        to_import = to_import[: args.limit]

    skipped = [b for b in books if b["source"] in existing_sources]
    print(f"\n待导入: {len(to_import)} 本；已存在跳过: {len(skipped)} 本")

    imported = []
    errors = []
    for i, b in enumerate(to_import, 1):
        md_path = md_dir / b["md_file"]
        if not md_path.exists():
            errors.append(f"{b['source']}: Markdown 文件缺失 {md_path}")
            continue
        try:
            content = md_path.read_bytes()
            info = await rag_service.ingest_document(content, b["source"], user_id=args.user_id)
            imported.append(b["source"])
            print(f"  [{i:2d}/{len(to_import)}] ✓ {b['source']} ({info.chunk_count} 块) {b['display_name']}")
        except Exception as e:  # noqa: BLE001
            errors.append(f"{b['source']}: {e}")
            print(f"  [{i:2d}/{len(to_import)}] ✗ {b['source']}: {e}")
            # 写入失败（锁冲突/WAL 损坏）时立即中止，避免继续写坏
            print("[ABORT] 检测到写入失败，立即中止后续导入。请停止后端后重试。")
            break

    print("\n=== 2. 导入后状态 ===")
    after = rag_service.get_stats(user_id=args.user_id)
    print(f"现有 sources: {after['documents']}")
    print(f"现有 total_chunks: {after['total_chunks']}")

    print("\n=== 3. 汇总 ===")
    print(f"成功导入: {len(imported)} 本")
    print(f"跳过(已存在): {len(skipped)} 本")
    if errors:
        print(f"错误: {len(errors)} 条")
        for e in errors:
            print(f"  - {e}")
        return 1

    # 断言：42 本古籍 source 全部存在
    all_ancient_sources = {b["source"] for b in books}
    missing = all_ancient_sources - set(after["documents"])
    if missing:
        print(f"[WARN] 以下古籍 source 未全部就位: {sorted(missing)}")
        return 1
    print("[OK] 42 部本草古籍全部导入完成")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
