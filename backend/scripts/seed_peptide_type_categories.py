# -*- coding: utf-8 -*-
"""食源性多肽类型规范 v1.0 —— D1 来源蛋白分类 + D7 功能(activity_type) 受控词表 seeding。

背景（见 docs/食源性多肽类型规范-v1.md §2 D1/D7 / §5.4）：
    活性肽库 peptide_type_categories 受控词表播种两个维度的规范行，供主表/前端引用：
      - D1「来源蛋白分类」dimension='peptide_type'，18 个 code（COL/SOY/.../LENTIL），
        含 parent_code 软层级大类（ANIMAL/PLANT/ALGAE/MILK，MILK-CAS/MILK-WHEY 共父 MILK）
        与 D1 审计定义修正（MEAT 拓宽为肌源性蛋白、ALB 注明仅限食品级血液蛋白）。
      - D7「功能」dimension='activity_type'，16 个规范 code（ACE-INH/.../OTHER-BIOACTIVE），
        把现状 activity_type 自由文本 28 个 distinct 值归并到这 16 个规范 code。
    两维度复用同一张词表表，靠 dimension 区分；code 列全局唯一，两维度 code 无冲突。
数据源：
    - peptide_type_code_whitelist.json：categories(D1) + activity_type_categories(D7)。
    - activity_type_synonyms.json：D7 自由文本→规范 code 归并映射（校验 + 覆盖率报告）。

绝不伪造:
    - definition/examples 只写分类学描述（蛋白家族/来源/氨基酸特征/功能定义），
      sidecar 不含任何具体肽序列/活性值/PMID/DOI/『某 code 有 N 条肽』统计，本脚本不编造。

硬约束（照抄 seed_peptide_categories.py 守卫范式）:
    dry-run 默认；--apply 需 --yes-i-know（缺则 [REFUSING] exit=3）；
    按 code 幂等去重（重跑 0 新增）；
    --rollback 按 code+dimension 删本脚本管理的两个维度行；不 commit（Lead 做）。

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
SYNONYMS = Path(__file__).resolve().parent / "activity_type_synonyms.json"
DIMENSIONS = ("peptide_type", "activity_type")  # rollback 只删这两个维度的受管 code


def load_sidecar():
    with open(SIDECAR, encoding="utf-8") as f:
        return json.load(f)


def load_synonyms():
    with open(SYNONYMS, encoding="utf-8") as f:
        return json.load(f)


async def seed(conn, categories, dimension, dry_run):
    """按 code 幂等播种某维度受控词表行。返回 (inserted, skipped)。"""
    inserted, skipped = 0, 0
    for c in categories:
        existing = await conn.fetchrow(
            "SELECT id FROM peptide_type_categories WHERE code=$1", c["code"])
        if existing:
            print(f"  [{dimension}] {c['code']} ({c['name_cn']}) 已存在 id={existing['id']}，跳过")
            skipped += 1
            continue
        if dry_run:
            print(f"  [{dimension}] 将插入 {c['code']} ({c['name_cn']} / {c['name_en']}) "
                  f"parent={c.get('parent_code')} sort_order={c['sort_order']}")
            inserted += 1
            continue
        new_id = await conn.fetchval(
            "INSERT INTO peptide_type_categories "
            "(code,name_cn,name_en,dimension,parent_code,definition,examples,sort_order,"
            "is_active,source) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,'curated') RETURNING id",
            c["code"], c["name_cn"], c["name_en"], dimension, c.get("parent_code"),
            c.get("definition"), c.get("examples"), c.get("sort_order", 0))
        print(f"  [{dimension}] 插入 {c['code']} ({c['name_cn']}) id={new_id}")
        inserted += 1
    return inserted, skipped


async def rollback(conn):
    """按 code+dimension 删本脚本管理的两个维度受控词表行（只删受管 code，保守）。"""
    data = load_sidecar()
    total = 0
    for dim in DIMENSIONS:
        cats = data["categories"] if dim == "peptide_type" else data.get(
            "activity_type_categories", [])
        codes = [c["code"] for c in cats]
        if not codes:
            continue
        deleted = await conn.fetch(
            "DELETE FROM peptide_type_categories "
            "WHERE code = ANY($1) AND dimension=$2 RETURNING id, code",
            codes, dim)
        for r in deleted:
            print(f"  [ROLLBACK] 删除 {dim} {r['code']} id={r['id']}")
        print(f"[ROLLBACK] 删除 dimension={dim} 受管词表行 {len(deleted)} 条。")
        total += len(deleted)
    print(f"[ROLLBACK] 两个维度共删除受管词表行 {total} 条。")


async def run(dry_run):
    import asyncpg
    data = load_sidecar()
    syn = load_synonyms()
    pep_cats = data["categories"]
    act_cats = data.get("activity_type_categories", [])
    conn = await asyncpg.connect(DB_DSN)
    try:
        print(f"=== 食源多肽类型受控词表 seeding（{'dry-run' if dry_run else 'APPLY'}）===")
        print(f"D1 sidecar: {len(pep_cats)} 个来源蛋白分类 code (dimension=peptide_type)")
        print(f"D7 sidecar: {len(act_cats)} 个功能 code (dimension=activity_type)\n")

        ins_p, skip_p = await seed(conn, pep_cats, "peptide_type", dry_run)
        ins_a, skip_a = await seed(conn, act_cats, "activity_type", dry_run)

        print(f"\n汇总: D1 插入/将插入={ins_p} 跳过={skip_p}；"
              f"D7 插入/将插入={ins_a} 跳过={skip_a}")

        # 校验1：source_protein_to_code 映射里的 code 都必须在 D1 词表里
        valid_pep = {c["code"] for c in pep_cats}
        missing_sp = sorted({v for v in data.get("source_protein_to_code", {}).values()
                             if v not in valid_pep})
        if missing_sp:
            print(f"[警告] source_protein_to_code 映射引用了 D1 词表未定义的 code: {missing_sp}")
        else:
            print("[校验] source_protein_to_code 映射全部指向已定义 D1 code。")

        # 校验2：activity_type_synonyms 映射里的 code 都必须在 D7 词表里
        valid_act = {c["code"] for c in act_cats}
        mapping = syn.get("mapping", {})
        missing_act = sorted({v for v in mapping.values() if v not in valid_act})
        if missing_act:
            print(f"[警告] activity_type_synonyms 映射引用了 D7 词表未定义的 code: {missing_act}")
        else:
            print("[校验] activity_type_synonyms 映射全部指向已定义 D7 code。")

        # 覆盖率报告（仅分类学/映射统计，非『某 code 有 N 条肽』）
        n_raw = len(mapping)
        per_code = {}
        for v in mapping.values():
            per_code[v] = per_code.get(v, 0) + 1
        print(f"[覆盖率] D7 自由文本 distinct 值={n_raw} -> 规范 code="
              f"{len(per_code)}（归并 {n_raw - len(per_code)} 个同义漂移）；"
              f"每 code 收纳自由文本数: {dict(sorted(per_code.items(), key=lambda kv: -kv[1]))}")
        if n_raw != syn.get("actual_distinct"):
            print(f"[警告] synonyms.actual_distinct={syn.get('actual_distinct')} 与 "
                  f"mapping 键数={n_raw} 不一致，请核对。")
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
