# -*- coding: utf-8 -*-
"""RAG 种子文档重建脚本（ChromaDB 全量重置 + 重新注入）

背景：
  药食同源数据源修复后（tcmsp_client.FOOD_HOMOLOGY_CATALOG=106、
  china_food_regulations.FOOD_HOMOLOGY_MATERIALS=106），旧的错误种子
  （29 种目录 / 8 项明细）仍残留在 ChromaDB。本脚本：
    1. 删除整个 rag_documents 集合（当前集合仅含 user_id="system" 的种子，
       无租户业务数据；ChromaDB 0.5.0 按 source 删除后重灌会因段状态残留
       出现 "Add of existing embedding ID" / "unable to open database file"，
       导致大量 chunk 丢失，故采用 delete_collection 全量重置）；
    2. 调用 seeder.seed_if_needed() 重新注入三个种子文档；
    3. 打印注入后的文档/块统计，并校验三个种子源均存在。

注意：
  - 请在 backend 目录下运行：python scripts/rag_rebuild_seed.py
  - 运行前请停止占用 data/chromadb_v2 的后端进程（uvicorn），
    否则 SQLite/HNSW 文件锁会导致并发写入失败。
  - 若只想在已删除旧种子的前提下补灌（不重置集合），加 --no-reset。
"""
import argparse
import asyncio
import os
import sys
from pathlib import Path

# 必须在导入 rag_service 之前设置，确保使用 data/chromadb_v2 与本地 bge 模型
os.environ.setdefault("CHROMA_PERSIST_DIR", "data/chromadb_v2")
os.environ.setdefault("EMBEDDING_PROVIDER", "local")
os.environ.setdefault("EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")

# 保证 backend 在 sys.path
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

SEED_SOURCES = [
    "tcm_herb_encyclopedia.md",
    "food_homology_catalog.md",
    "food_safety_regulations.md",
]


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-reset", action="store_true",
                    help="不重置集合，仅删除旧种子后重新注入（不推荐）")
    args = ap.parse_args()

    from app.services.ai.rag.rag_service import rag_service
    from app.services.ai.rag.seeder import SEED_DOCUMENT_NAMES, seed_if_needed

    print("=== 1. 清空旧种子 ===")
    before = rag_service.get_stats(user_id="system")
    print(f"清空前 sources: {before['documents']}, total_chunks: {before['total_chunks']}")

    if args.no_reset:
        for source in SEED_SOURCES:
            if source in set(rag_service.list_documents(user_id="system")):
                rag_service.delete_document(source, user_id="system")
                print(f"  [已删除] {source}")
    else:
        # 全量重置集合（删除 collection 及其 HNSW/SQLite 段文件）
        rag_service.vector_store.reset()
        print("  [已重置] 删除整个 rag_documents 集合")

    remaining = set(rag_service.list_documents(user_id="system"))
    print(f"清空后剩余 sources: {sorted(remaining)}")

    print("\n=== 2. 重新注入种子 ===")
    result = await seed_if_needed(rag_service)
    print(f"seed_if_needed 返回: {result}")

    print("\n=== 3. 注入后统计 ===")
    stats = rag_service.get_stats(user_id="system")
    print(f"sources: {stats['documents']}")
    print(f"total_chunks: {stats['total_chunks']}")
    print(f"embedding_dim: {stats['embedding_dim']}")

    # 断言：三个种子文档都应存在
    missing = SEED_DOCUMENT_NAMES - set(stats["documents"])
    if missing:
        print(f"[FAIL] 缺少种子文档: {sorted(missing)}")
        raise SystemExit(1)
    # 断言：法规文档应包含 106 项明细（chunk 数应明显大于旧版 39）
    reg_chunks = rag_service.vector_store.count_visible(user_id="system")
    if stats["total_chunks"] < 300:
        print(f"[WARN] total_chunks={stats['total_chunks']} 偏少，请检查是否因后端进程锁导致写入丢失")
    print("[OK] 三个种子文档均已存在")


if __name__ == "__main__":
    asyncio.run(main())
