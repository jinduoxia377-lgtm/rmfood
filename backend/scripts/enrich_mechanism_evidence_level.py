# -*- coding: utf-8 -*-
"""
机理证据等级回填（方案A·第C部分：诚实标注，非填充，零幻觉）
========================================================
为 bioactive_peptides.mechanism_evidence_level 确定性派生三档置信标注。
纯派生自有列，不引入外部来源，不补任何新机理/疾病值。

派生规则（确定性、可复现）：
- LIT_MECHANISM : mechanism_of_action 非空 —— 机理已有文献记载
                  （现有 765 行；多为功能性机理标签串如 "ACE inhibitory,
                    antihypertensive"，非序列特异分子机理句；764/765 带 DOI）
- FUNCTION_ONLY : 机理空但 function_type 有值 —— 仅确认功能类别，
                  具体分子机理待序列特异文献验证
- UNKNOWN       : 机理与功能皆无 —— 功能与机理均未记录

诚实边界：不反推、不生成、不为产出编造。mechanism_of_action 仍 NULL 的
（B 类泛化名/短序列）保持 NULL，本列只如实标注其证据等级。

用法（工作目录 backend）：
    venv/Scripts/python.exe scripts/enrich_mechanism_evidence_level.py              # dry-run
    venv/Scripts/python.exe scripts/enrich_mechanism_evidence_level.py --apply --yes-i-know
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
sys.path.insert(0, BACKEND)

DB = "postgresql://postgres:password@localhost:5432/rmfood"

LIT = "LIT_MECHANISM"
FUNC = "FUNCTION_ONLY"
UNK = "UNKNOWN"


async def run(apply: bool):
    import asyncpg
    conn = await asyncpg.connect(DB)
    rows = await conn.fetch("""
        SELECT id, mechanism_of_action, function_type
        FROM bioactive_peptides ORDER BY id""")
    print(f"[{'APPLY' if apply else 'DRY-RUN'}] 扫描 {len(rows)} 行")

    s_lit = s_func = s_unk = s_change = 0
    for r in rows:
        mech = (r["mechanism_of_action"] or "").strip()
        func = (r["function_type"] or "").strip()
        if mech:
            level = LIT
            s_lit += 1
        elif func:
            level = FUNC
            s_func += 1
        else:
            level = UNK
            s_unk += 1
        if apply:
            await conn.execute(
                "UPDATE bioactive_peptides SET mechanism_evidence_level=$1 WHERE id=$2",
                level, r["id"])
            s_change += 1

    print(f"\n派生分布: {LIT}={s_lit}  {FUNC}={s_func}  {UNK}={s_unk}")
    if not apply:
        print("\n[dry-run] 未写库。加 --apply --yes-i-know 执行写入。")
    else:
        print(f"\n[APPLY] 已写 {s_change} 行 mechanism_evidence_level（确定性派生）。")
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
