# -*- coding: utf-8 -*-
"""
肽 bioactive_peptides name 字段补全（接入 BIOPEP-UWM 外部库，零伪造）
====================================================================
背景：name 0%（11660 行全空），是知识型字段需外部源。本脚本接入 BIOPEP-UWM
（同行评审的食源生物活性肽权威数据库）补全 name。

【数据源】BIOPEP-UWM
  新域名 https://biochemia.uwm.edu.pl/biopep/peptide_data.php
  （旧 www.biopep.uwm.edu.pl 已失效）
  翻页 GET ?pageNum_result1=N&totalRows_result1=5898（15 行/页，395 页）
  列：ID / Name / Sequence / Chem.mass / Monois.mass / Activity
  已全量抓取 4631 唯一序列+权威肽名 → biopep_map.json（见 harvest 逻辑）

【匹配】按 sequence_canonical 规范化（去非字母、大写）**精确相等**匹配
  BIOPEP Sequence → 取其权威 Name 写入 name。精确匹配，无模糊推测。

【诚实边界】BIOPEP 的 Activity 列是活性分类（alpha-amylase/ACE inhibitor 等），
  **不是详细机理**，故本脚本**只补 name，不补 mechanism_of_action**。

铁律：BIOPEP 权威名非编造；精确序列匹配；only-fill 绝不覆盖已有非空 name。

用法（工作目录 backend）：
    venv/Scripts/python.exe scripts/enrich_name_biopep.py              # dry-run
    venv/Scripts/python.exe scripts/enrich_name_biopep.py --apply --yes-i-know
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
MAP_PATH = os.path.join(BACKEND, "biopep_map.json")
DB = "postgresql://postgres:password@localhost:5432/rmfood"


def norm_seq(s: str) -> str:
    """序列规范化：去所有非字母、大写（用于精确匹配）。"""
    return re.sub(r"[^A-Z]", "", (s or "").upper())


async def run(apply: bool):
    import asyncpg
    with open(MAP_PATH, encoding="utf-8") as f:
        biopep = json.load(f)   # seq(norm) -> [biopep_id, name]
    print(f"BIOPEP-UWM 映射加载: {len(biopep)} 唯一序列")

    conn = await asyncpg.connect(DB)
    rows = await conn.fetch(
        "SELECT id, sequence_canonical, name FROM bioactive_peptides "
        "WHERE name IS NULL AND sequence_canonical ~ '^[A-Z]+$' "
        "ORDER BY id")
    print(f"[{'APPLY' if apply else 'DRY-RUN'}] name 为空且有 canonical 序列的行: {len(rows)}")

    s_fill = 0
    s_nomatch = 0
    samples = []
    for r in rows:
        key = norm_seq(r["sequence_canonical"])
        entry = biopep.get(key)
        if not entry:
            s_nomatch += 1
            continue
        biopep_name = (entry[1] or "").strip()
        if not biopep_name:
            s_nomatch += 1
            continue
        s_fill += 1
        if len(samples) < 8:
            samples.append((r["id"], biopep_name, r["sequence_canonical"]))
        if apply:
            await conn.execute(
                "UPDATE bioactive_peptides SET name=$1 WHERE id=$2",
                biopep_name, r["id"])

    print(f"\n将填充 name: {s_fill} 行（无 BIOPEP 匹配 {s_nomatch} 行留空）")
    if samples:
        print("\n样本(前8):")
        for rid, nm, seq in samples:
            print(f"  id={rid} name={nm!r} seq={seq!r}")
    if not apply:
        print("\n[dry-run] 未写库。加 --apply --yes-i-know 执行写入。")
    else:
        print("\n[APPLY] 已写本地库（来源=BIOPEP-UWM 序列匹配）。")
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
