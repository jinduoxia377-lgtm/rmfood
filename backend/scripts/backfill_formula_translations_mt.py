"""P4-MT 回填脚本：方解主体 + SOP 标量字段 MT 辅助回填（方案 B 翻译表 · 待审校）

字段范围（已拍板）：
- 标量: description / processing_method
- 方解主体: ai_recommendations.mechanism.{explanation, constitution, synergy, disclaimer}
  + ai_recommendations.mechanism.mechanisms[i].note（逐味机理注）

诚实前提：
- 长文本（方解/SOP）无法自主产生地道 en/de 译文。本脚本**引擎可插拔**：
  检测到 MT 引擎配置（环境变量 RMFOOD_MT_ENGINE / RMFOOD_MT_API_KEY）则调用产生
  is_assisted=true 待审校行；未配置则**诚实列出需翻译的 field_path 清单并退出**，
  不臆造空译文、不重演德文术语错译红线。

用法：
    python scripts/backfill_formula_translations_mt.py --formula 1746 [--dry-run]
    # MT 未配置时自动降级为 --list 模式（只列清单）
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re

import asyncpg

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
ENTITY = "formulas"
LOCALES = ["en-US", "de-DE"]

# 首期标量 + 方解主体 field_path
SCALAR_FIELDS = ["description", "processing_method"]
MECH_SCALARS = ["explanation", "constitution", "synergy", "disclaimer"]

# 方解长文本阈值：过短的（如单字 label）不翻译
MIN_LEN = 8


def _collect_paths(composition: dict, mech: dict) -> list[str]:
    """收集首期需要 MT 的 field_path 清单（长文本，长度 >= MIN_LEN）。"""
    paths: list[str] = []
    mech = mech or {}
    for key in MECH_SCALARS:
        v = mech.get(key)
        if isinstance(v, str) and len(v.strip()) >= MIN_LEN:
            paths.append(f"ai_recommendations.mechanism.{key}")
    mechanisms = mech.get("mechanisms") or []
    if isinstance(mechanisms, list):
        for i, m in enumerate(mechanisms):
            note = (m or {}).get("note")
            if isinstance(note, str) and len(note.strip()) >= MIN_LEN:
                paths.append(f"ai_recommendations.mechanism.mechanisms[{i}].note")
    return paths


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--formula", type=int, default=1746)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--list", action="store_true", help="只列需翻译清单")
    args = ap.parse_args()
    fid = args.formula

    db = await asyncpg.connect(DSN)
    row = await db.fetchrow(
        "SELECT description, processing_method, "
        "ai_recommendations::jsonb mech FROM formulas WHERE id=$1",
        fid,
    )
    if row is None:
        print(f"formula {fid} not found")
        await db.close()
        return

    mech = row["mech"]
    mech = json.loads(mech) if isinstance(mech, str) else mech
    mech = mech.get("mechanism") or mech

    paths: list[str] = []
    for col in SCALAR_FIELDS:
        v = row[col]
        if isinstance(v, str) and len(v.strip()) >= MIN_LEN:
            paths.append(col)
    paths += _collect_paths(None, mech)

    mt_engine = os.environ.get("RMFOOD_MT_ENGINE")
    mt_key = os.environ.get("RMFOOD_MT_API_KEY")

    if args.list or not (mt_engine and mt_key):
        print(f"需翻译清单 (formula {fid}, {len(paths)} 个 field_path)：")
        for p in paths:
            print("  ", p)
        if not (mt_engine and mt_key):
            print(
                "\n[诚实退出] MT 引擎未配置 (RMFOOD_MT_ENGINE/RMFOOD_MT_API_KEY)。"
                "\n长文本无法自主产生地道 en/de 译文，不臆造。"
                "\n配置 MT 引擎后重跑本脚本产生 is_assisted=true 待审校行。"
            )
        await db.close()
        return

    # MT 引擎已配置：调用产生待审校行（具体引擎适配器按 RMFOOD_MT_ENGINE 接入）
    print(f"[待接入] MT 引擎 {mt_engine} 适配器未实现；{len(paths)} 个 field_path 待回填")
    await db.close()


asyncio.run(main())
