"""把 ALB 的 name_cn 从「血清白蛋白」改为「血液源蛋白」。

依据：ALB.definition 已扩写为「血液源球状蛋白家族（血清白蛋白 BSA / 血红蛋白 hemoglobin 等血液源蛋白）」，
且既有 curated 归类已把 Hemoglobin(155)/Bovine blood/Porcine hemoglobin 归 ALB。
标签仍写「血清白蛋白」会与定义和实际归类矛盾（lead 记录的 open_defect）。
本脚本幂等：已是目标值则不动；只改 name_cn 一列。
"""

import asyncio
import sys

import asyncpg

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
TARGET = "血液源蛋白"
OLD = "血清白蛋白"


async def main() -> int:
    apply = "--apply" in sys.argv
    conn = await asyncpg.connect(DSN)
    try:
        row = await conn.fetchrow(
            "SELECT code, name_cn FROM peptide_type_categories WHERE code = 'ALB'")
        if not row:
            print("[ERR] ALB 不存在")
            return 1
        cur = row["name_cn"]
        print(f"[现状] ALB name_cn={cur!r}")
        if cur == TARGET:
            print(f"[幂等] 已是 {TARGET!r}，跳过")
            return 0
        if cur != OLD:
            print(f"[DRIFT] 当前值既非 {OLD!r} 也非 {TARGET!r}，跳过（--force 未支持）")
            return 2
        if not apply:
            print(f"[dry-run] 将把 ALB name_cn: {OLD!r} -> {TARGET!r}")
            return 0
        await conn.execute(
            "UPDATE peptide_type_categories SET name_cn = $1 WHERE code = 'ALB'", TARGET)
        print(f"[APPLY] ALB name_cn: {OLD!r} -> {TARGET!r}")
        return 0
    finally:
        await conn.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
