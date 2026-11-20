# -*- coding: utf-8 -*-
"""本草古籍 RAG 检索验证脚本

验证内容：
1. 古籍是否已导入 ChromaDB（检查 user_id="system" 下是否存在 ancient/* source）。
2. 若已导入，执行检索验证：
   - 「本草纲目 黄芪」→ 应命中 ancient/本草纲目-明-李时珍.md
   - 「神农本草经 人参 功效」→ 应命中 ancient/神农本草经-*.md
   - 「滇南本草 三七」→ 应命中 ancient/滇南本草-明-兰茂.md
   并校验返回 source 经 get_display_name 映射为专有名称（《本草纲目》（明·李时珍）等）。
3. 若未导入，输出「未导入」提示与导入步骤（维护窗口执行 rag_import_ancient_books.py）。

用法（backend 目录，后端运行或停止均可——本脚本只读）：
    venv/Scripts/python.exe scripts/rag_verify_ancient.py

退出码：
    0 = 古籍已导入且检索验证全部通过
    1 = 已导入但检索验证存在 FAIL
    2 = 古籍尚未导入（输出未导入提示）
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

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

# 检索用例：(查询, 预期命中的古籍 source 前缀)
RETRIEVAL_CASES = [
    ("本草纲目 黄芪", ("ancient/本草纲目-明-李时珍.md",)),
    ("神农本草经 人参 功效", ("ancient/神农本草经-汉-佚名.md", "ancient/神农本草经-清-孙星衍.md")),
    ("滇南本草 三七", ("ancient/滇南本草-明-兰茂.md",)),
]


def load_manifest() -> list[dict]:
    manifest_path = BACKEND_DIR / "data" / "ancient_books_md" / "ancient_books_manifest.json"
    if not manifest_path.exists():
        return []
    return json.loads(manifest_path.read_text(encoding="utf-8")).get("books", [])


def print_import_steps() -> None:
    print("""
【未导入提示】
本草古籍尚未导入 ChromaDB。请在后端停止的维护窗口执行以下步骤：

  1. 停止后端 uvicorn 进程（以及任何占用 backend/data/chromadb_v2 的进程）；
     Windows 示例：
       netstat -ano | findstr :8000
       taskkill /PID <后端PID> /T /F
  2. （可选）备份向量库：
       copy backend\\data\\chromadb_v2 backend\\data\\chromadb_v2_bak_YYYYMMDD
  3. 执行导入脚本（backend 目录下）：
       venv\\Scripts\\python.exe scripts\\rag_import_ancient_books.py --yes
  4. 重启后端，再运行本验证脚本：
       venv\\Scripts\\python.exe scripts\\rag_verify_ancient.py

导入脚本特性：
  - user_id="system"（与平台种子同权限，所有租户可见）
  - source 命名：ancient/{书名-朝代-作者}.md（已同步 source_display 映射）
  - 幂等：已存在同名 source 自动跳过，可重复运行
""")


async def run_retrieval_tests(rag_service) -> list[str]:
    from app.services.ai.rag.source_display import get_display_name

    problems = []
    for question, expected_prefixes in RETRIEVAL_CASES:
        print(f"\n### 查询：{question}")
        result = await rag_service.augment_query(question, top_k=5, user_id="system")
        if not result.chunks:
            print("  [无结果]")
            problems.append(f"查询「{question}」无结果")
            continue

        hit_ancient = False
        hit_expected = False
        for i, cr in enumerate(result.chunks, 1):
            source = cr.chunk.metadata.get("source", "unknown")
            display = get_display_name(source)
            content = cr.chunk.content.replace("\n", " ")
            if len(content) > 160:
                content = content[:160] + "…"
            print(f"  [{i}] score={cr.score:.4f} source={source}")
            print(f"       display_name={display}")
            print(f"       content={content}")

            if source.startswith("ancient/"):
                hit_ancient = True
                if any(source.startswith(p) for p in expected_prefixes):
                    hit_expected = True
                # 校验映射为专有名称：不应再是「ancient/...」原始串
                if display.startswith("ancient/") or not display:
                    problems.append(
                        f"「{question}」命中 {source} 但 display_name 未映射为专有名称: {display!r}"
                    )

        if not hit_ancient:
            problems.append(f"查询「{question}」Top5 未命中任何古籍(ancient/*)文档")
        elif not hit_expected:
            problems.append(
                f"查询「{question}」命中的古籍非预期文档（预期前缀 {expected_prefixes}）"
            )

    return problems


async def main() -> int:
    from app.services.ai.rag.rag_service import rag_service

    manifest = load_manifest()
    expected_sources = {b["source"] for b in manifest}
    print("=== 本草古籍 RAG 检索验证 ===\n")

    print("=== A. 导入状态检查 ===")
    existing = set(rag_service.list_documents(user_id="system"))
    ancient_present = sorted(expected_sources & existing)
    missing = sorted(expected_sources - existing)
    print(f"古籍清单总数: {len(expected_sources)}")
    print(f"已导入: {len(ancient_present)}")
    print(f"未导入: {len(missing)}")

    if not ancient_present:
        print_import_steps()
        return 2

    if missing:
        print("[WARN] 以下古籍 source 尚未导入：")
        for s in missing:
            print(f"  - {s}")

    print("\n=== B. 来源映射抽查 ===")
    from app.services.ai.rag.source_display import get_display_name

    for s in sorted(ancient_present)[:5]:
        print(f"  {s} → {get_display_name(s)}")

    print("\n=== C. 检索级校验 ===")
    problems = await run_retrieval_tests(rag_service)

    print("\n=== 汇总 ===")
    if problems:
        print(f"[FAIL] 共 {len(problems)} 个问题：")
        for p in problems:
            print(f"  - {p}")
        return 1
    print("[OK] 本草古籍检索验证全部通过")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
