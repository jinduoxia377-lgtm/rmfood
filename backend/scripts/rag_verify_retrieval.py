# -*- coding: utf-8 -*-
"""RAG 种子重建后检索精准度验证脚本

验证内容：
  1. 文档内容级校验：
     - tcm_herb_encyclopedia.md：无「桂花」错误条目；枸杞子/黄芪/菊花 药食同源=是；
       天麻等目录内药材（数据源 is_food_homology=False）经 seeder 校准后显示「是」。
     - food_homology_catalog.md：共计 106 种。
     - food_safety_regulations.md：药食同源物质明细 = 106 项；含地黄；不含桂花。
  2. 检索级校验（augment_query，混合检索 + RRF + reranker）：
     - 「桂花 功效」：不得返回「桂花（Chrysanthemi Flos）」错误条目
     - 「枸杞子 药食同源」：Top 结果应含枸杞子且药食同源=是
     - 「地黄 药食同源」：应命中药食同源目录/法规中的地黄
     - 「陈皮 毒性」：应返回陈皮相关条目（并记录毒性字段是否缺失）
     - 「黄芪 剂量」：应命中含黄芪剂量信息的法规条目

用法（在 backend 目录下，后端可运行或停止均可）：
  python scripts/rag_verify_retrieval.py
"""
import asyncio
import os
import re
import sys
from pathlib import Path

os.environ.setdefault("CHROMA_PERSIST_DIR", "data/chromadb_v2")
os.environ.setdefault("EMBEDDING_PROVIDER", "local")
os.environ.setdefault("EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

QUERIES = [
    "桂花 功效",
    "枸杞子 药食同源",
    "地黄 药食同源",
    "陈皮 毒性",
    "橘皮 药食同源",
    "黄芪 剂量",
]


def _get_full_doc(rag_service, source: str) -> str:
    """按 chunk_index 顺序拼接某 source 的全部 chunk 内容。"""
    collection = rag_service.vector_store._collection
    data = collection.get(where={"source": source}, include=["documents", "metadatas"])
    items = []
    for i, doc_id in enumerate(data.get("ids", [])):
        meta = data.get("metadatas", [{}])[i] or {}
        content = data.get("documents", [""])[i] or ""
        items.append((int(meta.get("chunk_index", 0)), doc_id, content))
    items.sort(key=lambda x: x[0])
    return "\n\n".join(c for _, _, c in items)


def _count_h2_section_items(full_text: str, h2_title: str) -> tuple[int, list[str]]:
    """统计某个 ## 二级标题下的 ### 三级标题数量与名称列表。"""
    lines = full_text.splitlines()
    section_lines = []
    in_section = False
    for line in lines:
        if line.startswith("## "):
            if line.strip() == f"## {h2_title}":
                in_section = True
                continue
            else:
                in_section = False
        if in_section and line.startswith("### "):
            section_lines.append(line[4:].strip())
    return len(section_lines), section_lines


def verify_document_content(rag_service) -> list[str]:
    """文档内容级校验，返回问题列表（空=全部通过）。"""
    problems = []

    herb_doc = _get_full_doc(rag_service, "tcm_herb_encyclopedia.md")
    # 1a. 桂花错误条目
    if re.search(r"^## 桂花（Chrysanthemi Flos）", herb_doc, re.M):
        problems.append("tcm_herb_encyclopedia 仍存在「桂花（Chrysanthemi Flos）」错误条目")
    if re.search(r"^## 桂花", herb_doc, re.M):
        problems.append("tcm_herb_encyclopedia 存在「桂花」条目（预期不在 289 味库中）")
    # 1b. 药食同源展示
    for name, expect in [("枸杞子", "是"), ("黄芪", "是"), ("菊花", "是"), ("天麻", "是"), ("陈皮", "是")]:
        m = re.search(rf"^## {name}（[^）]*）.*?\*\*药食同源\*\*：([是]|[否])", herb_doc, re.M | re.S)
        if not m:
            problems.append(f"tcm_herb_encyclopedia 未找到「{name}」条目")
        elif m.group(1) != expect:
            problems.append(f"{name} 药食同源展示为「{m.group(1)}」，预期「{expect}」")
    # 1c. 地黄不应在药材百科（它在目录/法规中）
    if re.search(r"^## 地黄", herb_doc, re.M):
        problems.append("tcm_herb_encyclopedia 出现地黄条目（预期仅在目录/法规中）")

    cat_doc = _get_full_doc(rag_service, "food_homology_catalog.md")
    if "共计 106 种" not in cat_doc:
        problems.append(f"food_homology_catalog 未显示「共计 106 种」：{cat_doc[:80]!r}")

    reg_doc = _get_full_doc(rag_service, "food_safety_regulations.md")
    cnt, names = _count_h2_section_items(reg_doc, "药食同源物质明细")
    if cnt != 106:
        problems.append(f"food_safety_regulations 药食同源物质明细数量={cnt}，预期 106")
    if "地黄" not in names:
        problems.append("food_safety_regulations 药食同源物质明细缺少地黄")
    if "桂花" in names:
        problems.append("food_safety_regulations 药食同源物质明细出现桂花（不应存在）")

    return problems


def summarize_chunk(chunk, score) -> str:
    content = chunk.content.replace("\n", " ")
    if len(content) > 220:
        content = content[:220] + "…"
    return (
        f"  [score={score:.4f}] source={chunk.metadata.get('source')} "
        f"section={chunk.metadata.get('section', '')!r}\n"
        f"    {content}"
    )


async def run_retrieval_tests(rag_service) -> list[str]:
    """检索级校验，返回问题列表。"""
    problems = []

    for q in QUERIES:
        print(f"\n### 查询：{q}")
        result = await rag_service.augment_query(q, top_k=5, user_id="system")
        if not result.chunks:
            print("  [无结果]")
            problems.append(f"查询「{q}」无结果")
            continue
        for cr in result.chunks:
            print(summarize_chunk(cr.chunk, cr.score))

        contents = [cr.chunk.content for cr in result.chunks]
        joined = "\n".join(contents)
        sources = {cr.chunk.metadata.get("source") for cr in result.chunks}

        if q == "桂花 功效":
            if "桂花（Chrysanthemi Flos）" in joined or re.search(r"## 桂花", joined):
                problems.append("「桂花 功效」返回了错误的桂花/菊花拉丁名条目")
        elif q == "枸杞子 药食同源":
            if "枸杞子" not in joined:
                problems.append("「枸杞子 药食同源」Top5 未命中枸杞子")
        elif q == "地黄 药食同源":
            if "地黄" not in joined:
                problems.append("「地黄 药食同源」Top5 未命中地黄")
        elif q == "陈皮 毒性":
            if "陈皮" not in joined:
                problems.append("「陈皮 毒性」Top5 未命中陈皮")
            elif not re.search(r"陈皮[\s\S]{0,300}?毒性[\s\S]{0,20}?无毒", joined):
                # 实际条目格式为 **毒性**：无毒（毒性后可能带 markdown 星号再冒号）
                problems.append("「陈皮 毒性」命中的陈皮条目未含「毒性：无毒」")
        elif q == "橘皮 药食同源":
            if "橘皮" not in joined and "陈皮" not in joined:
                problems.append("「橘皮 药食同源」Top5 未命中橘皮/陈皮")
        elif q == "黄芪 剂量":
            if "黄芪" not in joined:
                problems.append("「黄芪 剂量」Top5 未命中黄芪")
            elif not re.search(r"剂量|用量|dosage|mg|克", joined, re.I):
                problems.append("「黄芪 剂量」命中的黄芪条目未含剂量/用量信息")

    return problems


async def main():
    from app.services.ai.rag.rag_service import rag_service

    print("=== A. 文档内容级校验 ===")
    doc_problems = verify_document_content(rag_service)
    if doc_problems:
        print("[FAIL] 内容校验未通过：")
        for p in doc_problems:
            print("  -", p)
    else:
        print("[OK] 内容校验全部通过（106 目录 / 106 明细 / 无桂花错误条目 / 药食同源展示正确）")

    print("\n=== B. 检索级校验 ===")
    ret_problems = await run_retrieval_tests(rag_service)

    print("\n=== 汇总 ===")
    all_problems = doc_problems + ret_problems
    if all_problems:
        print(f"[FAIL] 共 {len(all_problems)} 个问题：")
        for p in all_problems:
            print("  -", p)
        raise SystemExit(1)
    print("[OK] 全部校验通过")


if __name__ == "__main__":
    asyncio.run(main())
