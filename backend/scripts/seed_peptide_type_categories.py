# -*- coding: utf-8 -*-
"""食源性多肽类型规范 v1.0 —— D1 来源蛋白分类受控词表 seeding。

背景（见 docs/食源性多肽类型规范-v1.md §2 D1 / §5.4）：
    活性肽库 peptide_type_categories 受控词表播种 D1「来源蛋白分类」维度行，
    供主表 bioactive_peptides.peptide_type_code（FK→code）引用，替换前端写死的
    CATEGORY_OPTIONS 品类硬凑下拉。
数据源：同目录 peptide_type_code_whitelist.json（专家审核的受控词表）。

绝不伪造:
    - definition/examples 只写分类学描述（蛋白家族/来源/氨基酸特征），
      sidecar 不含任何具体肽序列/活性值/PMID/DOI，本脚本不编造。

硬约束（照抄 seed_peptide_categories.py 守卫范式）:
    dry-run 默认；--apply 需 --yes-i-know（缺则 [REFUSING] exit=3）；
    按 code 幂等去重（重跑 0 新增）；
    --rollback 按 code 删本脚本插入的 dimension='peptide_type' 行；不 commit（Lead 做）。

用法:
  python scripts/seed_peptide_type_categories.py                        # dry-run
  python scripts/seed_peptide_type_categories.py --apply --yes-i-know   # 写库
  python scripts/seed_peptide_type_categories.py --rollback --yes-i-know # 回滚本批
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
SIDECAR = Path(__file__).resolve().parent / "peptide_type_code_whitelist.json"
DIMENSION = "peptide_type"  # 只动本维度的行，rollback 也只删本维度


def load_sidecar():
    with open(SIDECAR, encoding="utf-8") as f:
        return json.load(f)


async def seed(conn, categories, dry_run):
    """按 code 幂等播种受控词表行。返回 (inserted, skipped)。"""
    inserted, skipped = 0, 0
    for c in categories:
        existing = await conn.fetchrow(
            "SELECT id FROM peptide_type_categories WHERE code=$1", c["code"])
        if existing:
            print(f"  [词表] {c['code']} ({c['name_cn']}) 已存在 id={existing['id']}，跳过")
            skipped += 1
            continue
        if dry_run:
            print(f"  [词表] 将插入 {c['code']} ({c['name_cn']} / {c['name_en']}) "
                  f"sort_order={c['sort_order']}")
            inserted += 1
            continue
        new_id = await conn.fetchval(
            "INSERT INTO peptide_type_categories "
            "(code,name_cn,name_en,dimension,definition,examples,sort_order,is_active,source) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,'curated') RETURNING id",
            c["code"], c["name_cn"], c["name_en"], c.get("dimension", DIMENSION),
            c.get("definition"), c.get("examples"), c.get("sort_order", 0))
        print(f"  [词表] 插入 {c['code']} ({c['name_cn']}) id={new_id}")
        inserted += 1
    return inserted, skipped


async def rollback(conn):
    """按 code 删本脚本插入的 dimension='peptide_type' 受控词表行（只删本维度，保守）。"""
    data = load_sidecar()
    codes = [c["code"] for c in data["categories"]]
    deleted = await conn.fetch(
        "DELETE FROM peptide_type_categories "
        "WHERE code = ANY($1) AND dimension=$2 RETURNING id, code",
        codes, DIMENSION)
    for r in deleted:
        print(f"  [ROLLBACK] 删除 {r['code']} id={r['id']}")
    print(f"[ROLLBACK] 删除本脚本插入的 dimension={DIMENSION} 词表行 {len(deleted)} 条。")


async def run(dry_run):
    import asyncpg
    data = load_sidecar()
    categories = data["categories"]
    conn = await asyncpg.connect(DB_DSN)
    try:
        print(f"=== 食源多肽类型受控词表 seeding（{'dry-run' if dry_run else 'APPLY'}）===")
        print(f"sidecar: {len(categories)} 个 D1 来源蛋白分类 code，dimension={DIMENSION}\n")
        inserted, skipped = await seed(conn, categories, dry_run)
        print(f"\n汇总: 插入/将插入={inserted} 跳过={skipped} "
              f"(共 {len(categories)} 个 code)")
        # 校验：source_protein_to_code 映射里的 code 都必须在词表里
        valid_codes = {c["code"] for c in categories}
        missing = sorted({v for v in data.get("source_protein_to_code", {}).values()
                          if v not in valid_codes})
        if missing:
            print(f"[警告] source_protein_to_code 映射引用了词表未定义的 code: {missing}")
        else:
            print("[校验] source_protein_to_code 映射全部指向已定义 code。")
        if dry_run:
            print("[dry-run] 未写库。执行 --apply --yes-i-know 以写库。")
    finally:
        await conn.close()


async def _rollback():
    import asyncpg
    conn = await asyncpg.connect(DB_DSN)
    try:
        await rollback(conn)
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="回滚本批插入的词表行")
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚 二次确认硬守卫")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(_rollback())
        return
    asyncio.run(run(dry_run=not args.apply))


if __name__ == "__main__":
    main()
