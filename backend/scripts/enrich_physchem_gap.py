# -*- coding: utf-8 -*-
"""
肽 bioactive_peptides 理化缺口补全（仅步骤1：确定性理化 + MW）
==============================================================
背景：并行流新增 ~3200 行（APD 抗菌肽等）缺理化三列 + MW。这些是**序列的
确定性函数**（Kyte-Doolittle 疏水 / Henderson-Hasselbalch pH7.4 净电荷 /
二分求 pI / 残基质量加和 MW），**非编造，是计算**——与 enrich_peptide_physchem_dfbp.py
步骤1 同源权威算法（该脚本之前补 535 行且对已填行逐位精确吻合）。

本脚本**只做理化/MW**（复用其确定性函数），**不碰 DFBP 步骤2**（外部匹配不在此范围）。

目标行：WHERE isoelectric_point IS NULL AND sequence_canonical ~ '^[A-Z]+$'
  - 从 sequence_canonical（单字母）计算，仅填 NULL 字段（only-fill，绝不覆盖已有非空值）。
  - canonical 为 NULL 的行（商品名/修饰肽，~8 行）**诚实保持 NULL**（不可计算）。

铁律：理化/MW 是序列确定性派生非编造；only-fill 绝不覆盖；不碰 DFBP/他人数据。

用法（工作目录 backend）：
    venv/Scripts/python.exe scripts/enrich_physchem_gap.py              # dry-run
    venv/Scripts/python.exe scripts/enrich_physchem_gap.py --apply --yes-i-know  # 写本地库
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, BACKEND)

DB = "postgresql://postgres:password@localhost:5432/rmfood"

# 复用权威确定性函数（与 enrich_peptide_physchem_dfbp.py 步骤1 同源）
from enrich_peptide_fields import calc_mw  # noqa: E402
from enrich_peptide_physchem_dfbp import (  # noqa: E402
    hydrophobicity,
    isoelectric_point,
    net_charge,
)


async def run(apply: bool):
    import asyncpg
    conn = await asyncpg.connect(DB)
    rows = await conn.fetch(
        "SELECT id, sequence_canonical, length, molecular_weight, "
        "isoelectric_point, net_charge, hydrophobicity "
        "FROM bioactive_peptides "
        "WHERE isoelectric_point IS NULL AND sequence_canonical ~ '^[A-Z]+$' "
        "ORDER BY id")
    print(f"[{'APPLY' if apply else 'DRY-RUN'}] 目标行（缺理化且有 canonical 单字母）: {len(rows)}")

    s_mw = s_pi = s_q = s_hyd = s_len = 0
    s_rows_touched = 0
    s_skip_mw = 0
    samples = []

    for r in rows:
        single = r["sequence_canonical"]  # 已是单字母大写（正则保证 ^[A-Z]+$）
        sets, vals, i = [], [], 1
        if r["length"] is None:
            sets.append(f"length=${i}")
            vals.append(len(single))
            i += 1
            s_len += 1
        if r["molecular_weight"] is None:
            mw = calc_mw(single)
            if mw:
                sets.append(f"molecular_weight=${i}")
                vals.append(mw)
                i += 1
                s_mw += 1
            else:
                s_skip_mw += 1
        if r["isoelectric_point"] is None:
            pi = isoelectric_point(single)
            if pi is not None:
                sets.append(f"isoelectric_point=${i}")
                vals.append(pi)
                i += 1
                s_pi += 1
        if r["net_charge"] is None:
            q = net_charge(single)
            sets.append(f"net_charge=${i}")
            vals.append(q)
            i += 1
            s_q += 1
        if r["hydrophobicity"] is None:
            hyd = hydrophobicity(single)
            if hyd is not None:
                sets.append(f"hydrophobicity=${i}")
                vals.append(hyd)
                i += 1
                s_hyd += 1

        if not sets:
            continue
        s_rows_touched += 1
        if len(samples) < 5:
            samples.append((r["id"], single[:20]))
        if apply:
            await conn.execute(
                f"UPDATE bioactive_peptides SET {', '.join(sets)} WHERE id=${i}",
                *vals, r["id"])

    print("\n将填充字段数统计:")
    print(f"  length            : {s_len}")
    print(f"  molecular_weight  : {s_mw}  (calc_mw 无法算跳过 {s_skip_mw})")
    print(f"  isoelectric_point : {s_pi}")
    print(f"  net_charge        : {s_q}")
    print(f"  hydrophobicity    : {s_hyd}")
    print(f"  涉及行数           : {s_rows_touched}")
    if samples:
        print("\n样本(前5):")
        for sid, seq, _ in samples:
            print(f"  id={sid} seq={seq}...")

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
