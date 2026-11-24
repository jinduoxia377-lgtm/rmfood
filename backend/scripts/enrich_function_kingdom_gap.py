# -*- coding: utf-8 -*-
"""
肽 bioactive_peptides function_type + origin_kingdom 缺口补全（权威映射，零伪造）
================================================================================
背景：并行流新增 ~3200 行（APD 抗菌肽等）缺 function_type / origin_kingdom。
本脚本用**权威映射**（受控词表 peptide_type_categories）确定性补全，非编造。

【function_type 权威映射】
  activity_type dimension 的码自带 name_en（如 ANTIMICROB.name_en='Antimicrobial'）。
  映射 = bioactive_peptides.activity_type（自由文本）精确匹配 activity_type dimension
  的 name_en → 取其 code → 写入 function_type。
  这是用受控词表自己的 name_en 做键的权威映射（非从数据反推）。
  缺口 3304 行全为 activity_type='Antimicrobial' → 权威映射 ANTIMICROB。

【origin_kingdom】
  缺口 3406 行 source_organism 是泛化值（非物种名）。仅显式 plant 子集可补：
  source_organism 精确 = 'Plant (APD plantAMPs)' → PLANTAE。
  'Natural AMP (APD, multi-species)' 多物种歧义 → 诚实留空；
  'Synthetic' / 'Artificial' 非生物界 → 诚实留空。

铁律：权威映射非编造；only-fill 绝不覆盖已有非空值；歧义/非生物诚实留空。

用法（工作目录 backend）：
    venv/Scripts/python.exe scripts/enrich_function_kingdom_gap.py              # dry-run
    venv/Scripts/python.exe scripts/enrich_function_kingdom_gap.py --apply --yes-i-know
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

DB = "postgresql://postgres:password@localhost:5432/rmfood"

# origin_kingdom 显式可补子集（source_organism 精确值 → 界码）
PLANT_SOURCE = "Plant (APD plantAMPs)"
PLANT_KINGDOM = "PLANTAE"


async def run(apply: bool):
    import asyncpg
    conn = await asyncpg.connect(DB)

    # ① 从 activity_type dimension 建 name_en→code 权威映射
    vocab = await conn.fetch(
        "SELECT code, name_en FROM peptide_type_categories WHERE dimension='activity_type'")
    name2code = {r["name_en"]: r["code"] for r in vocab if r["name_en"]}
    print(f"activity_type dimension 权威映射（name_en→code）: {len(name2code)} 条")

    # ② 取缺口行
    rows = await conn.fetch(
        "SELECT id, activity_type, source_organism, function_type, origin_kingdom "
        "FROM bioactive_peptides "
        "WHERE function_type IS NULL OR origin_kingdom IS NULL "
        "ORDER BY id")

    s_ft = s_ok = 0
    s_ft_nomatch = 0
    unmatched_at = {}
    samples = []
    for r in rows:
        sets, vals, i = [], [], 1
        # function_type：activity_type 精确匹配 name_en → code
        if r["function_type"] is None and r["activity_type"]:
            code = name2code.get(r["activity_type"])
            if code:
                sets.append(f"function_type=${i}")
                vals.append(code)
                i += 1
                s_ft += 1
                if len(samples) < 5:
                    samples.append((r["id"], r["activity_type"], code))
            else:
                s_ft_nomatch += 1
                unmatched_at[r["activity_type"]] = unmatched_at.get(r["activity_type"], 0) + 1
        # origin_kingdom：仅显式 Plant 子集
        if r["origin_kingdom"] is None and r["source_organism"] == PLANT_SOURCE:
            sets.append(f"origin_kingdom=${i}")
            vals.append(PLANT_KINGDOM)
            i += 1
            s_ok += 1
        if not sets:
            continue
        if apply:
            await conn.execute(
                f"UPDATE bioactive_peptides SET {', '.join(sets)} WHERE id=${i}",
                *vals, r["id"])

    print(f"\n将填充: function_type={s_ft} 行, origin_kingdom(Plant)={s_ok} 行")
    print(f"function_type 无匹配(activity_type 不在词表)={s_ft_nomatch} 行")
    if unmatched_at:
        print("  无匹配 activity_type 值:", dict(list(unmatched_at.items())[:8]))
    if samples:
        print("\nfunction_type 样本(前5):")
        for sid, at, code in samples:
            print(f"  id={sid} activity_type={at!r} -> function_type={code}")
    if not apply:
        print("\n[dry-run] 未写库。加 --apply --yes-i-know 执行写入。")
    else:
        print("\n[APPLY] 已写本地库。")
    await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--yes-i-know", action="store_true")
    a = ap.parse_args()
    if a.apply and not a.yes_i_know:
        print("写入需同时加 --yes-i-know（防误触）。")
        return
    asyncio.run(run(apply=a.apply))


if __name__ == "__main__":
    main()
