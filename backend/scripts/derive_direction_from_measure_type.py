# -*- coding: utf-8 -*-
"""从受控词表 peptide_measure_types.default_potency_direction 确定性派生 potency_direction。

背景（实测有据）：
    bioactive_peptides 中**已有明确 measure_type**（非 NULL 非 'UNSPECIFIED'）的行，
    其 potency_direction 仍有部分停留为 'UNSPECIFIED'（未派生方向）。
    受控词表 peptide_measure_types 为每个度量类型编码了**规范方向语义**：
    IC50/EC50/MIC 天然「越低越强(LOWER_IS_STRONGER)」、
    PERCENT_SCAVENGING 天然「越高越强(HIGHER_IS_STRONGER)」。

派生规则（**确定性规范映射，非猜**）：
    对满足以下条件的行，设 potency_direction = mt.default_potency_direction：
      1) bp.measure_type IS NOT NULL AND bp.measure_type <> 'UNSPECIFIED'（有明确度量类型）
      2) bp.potency_direction = 'UNSPECIFIED'（当前未派生方向）
    词表 join：peptide_measure_types.code = bp.measure_type，取其 default_potency_direction。
    这是把词表已编码的规范语义（IC50/EC50/MIC→越低越强、PERCENT_*→越高越强）
    映射到对应行——**不是凭空编造**。

冲突保护（守卫，实测冲突=0）：
    若某行 potency_direction 已非 'UNSPECIFIED' 且与词表 default 不同 → **绝不覆盖**，
    单独报告为冲突供人工判断。本脚本的目标集本就只含 UNSPECIFIED 行，
    故冲突行天然不在写入集，仅报告。

诚实口径 / 非破坏 / 幂等 / 可回滚 / 控范围：
    - **只 UPDATE potency_direction 一列**。
    - 绝不 UPDATE measure_type / value_numeric / value_unit / measure_source /
      measure_evidence / needs_review / activity_value / activity_unit / sequence /
      provenance 等任何其它列；不改表结构（不加列/不加表）。
    - 幂等：目标值是 (measure_type → 词表 default) 的纯函数（本脚本从不改 measure_type），
      已等于目标的行重跑 0 变化（apply 前逐行 re-check，相同则跳过）。
    - --apply 前把将改动的行(id + 旧 potency_direction)备份到 derive_direction_backup.json。
    - --rollback：读本备份，把本批行的 potency_direction 精确还原为备份旧值（仅本批 id 集合）。

SQL 注意（实测踩过的坑）：
    measure_type 在 bioactive_peptides 与 peptide_measure_types 两表语义不同——
    词表的关键列是 **code**（非 measure_type）。所有 SQL 的 measure_type 列**必须加表前缀**
    （bp.measure_type），join 写作 `peptide_measure_types.code = bp.measure_type`，避免歧义。

依赖前置：
    需 potency_direction 列已存在。本脚本**绝不建列**。若 --apply/--rollback 时列缺失，
    直接拒绝退出。

用法:
  python scripts/derive_direction_from_measure_type.py                        # dry-run（默认）
  python scripts/derive_direction_from_measure_type.py --apply --yes-i-know   # 写库（先备份）
  python scripts/derive_direction_from_measure_type.py --rollback --yes-i-know # 按备份还原本批
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import asyncpg  # noqa: E402

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
BACKUP = Path(__file__).resolve().parent / "derive_direction_backup.json"
TABLE = "bioactive_peptides"
VOCAB = "peptide_measure_types"
TARGET_COL = "potency_direction"
UNSPEC = "UNSPECIFIED"

# 派生候选（join 词表取规范方向）——所有 measure_type 列加 bp. 前缀防歧义，join 在 mt.code
CANDIDATE_SQL = f"""
    SELECT bp.id, bp.measure_type AS mt, mt.default_potency_direction AS dpd
    FROM {TABLE} bp
    JOIN {VOCAB} mt ON mt.code = bp.measure_type
    WHERE bp.measure_type IS NOT NULL
      AND bp.measure_type <> 'UNSPECIFIED'
      AND bp.potency_direction = 'UNSPECIFIED'
      AND mt.default_potency_direction IS NOT NULL
    ORDER BY bp.id
"""

# 冲突：已有明确方向但与词表 default 不同（不覆盖，仅报告）——bp. 前缀防歧义
CONFLICT_SQL = f"""
    SELECT bp.id, bp.measure_type AS mt,
           bp.potency_direction AS cur, mt.default_potency_direction AS dpd
    FROM {TABLE} bp
    JOIN {VOCAB} mt ON mt.code = bp.measure_type
    WHERE bp.measure_type IS NOT NULL
      AND bp.measure_type <> 'UNSPECIFIED'
      AND bp.potency_direction <> 'UNSPECIFIED'
      AND bp.potency_direction <> mt.default_potency_direction
    ORDER BY bp.id
"""


async def columns_exist(conn):
    """检查目标列是否已存在。返回缺失列名列表。"""
    rows = await conn.fetch(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name=$1 AND column_name=$2",
        TABLE, TARGET_COL)
    return [] if rows else [TARGET_COL]


async def scan(conn):
    """只读扫描：返回 (候选计划列表, 冲突列表, 显式measure_type总行数)。"""
    candidates = await conn.fetch(CANDIDATE_SQL)
    conflicts = await conn.fetch(CONFLICT_SQL)
    explicit = await conn.fetchval(
        f"SELECT count(*) FROM {TABLE} bp "
        "WHERE bp.measure_type IS NOT NULL AND bp.measure_type <> 'UNSPECIFIED'")
    plans = [{
        "id": r["id"],
        "measure_type": r["mt"],
        "current": UNSPEC,  # 候选行当前必为 UNSPECIFIED（apply 前 re-check 用）
        "new": r["dpd"],    # 目标 = 词表规范方向
    } for r in candidates]
    return plans, [dict(r) for r in conflicts], explicit


def print_report(total_explicit, plans, conflicts, current_map, dry_run):
    """打印候选计数 + 按 measure_type→方向 分组 + 冲突 + 抽样 + 列保护确认。"""
    mode = "dry-run" if dry_run else "APPLY"
    print(f"=== 派生 potency_direction（从词表 default，{mode}）===")
    print(f"[范围] {TABLE} 有明确 measure_type(非NULL非UNSPECIFIED) 的行 = {total_explicit}。")

    # 派生候选：按 measure_type → 目标方向 分组
    print(f"\n[可派生候选] 当前 potency_direction=UNSPECIFIED 且有明确 measure_type: "
          f"{len(plans)} 行")
    groups = {}
    for p in plans:
        groups.setdefault((p["measure_type"], p["new"]), []).append(p)
    for (mt, dpd), items in sorted(groups.items(), key=lambda kv: (-len(kv[1]), kv[0][0])):
        print(f"    measure_type={mt} -> {dpd} : {len(items)} 行")

    # 冲突（不覆盖，供人工判断）
    print(f"\n[冲突] 已有非 UNSPECIFIED 方向但与词表 default 不同: {len(conflicts)} 行")
    if not conflicts:
        print("    （无）—— 已填方向行均与词表 default 一致，无冲突。")
    else:
        for c in conflicts[:20]:
            print(f"    id={c['id']} measure_type={c['mt']} cur={c['cur']}"
                  f" vocab_default={c['dpd']}  ← 不覆盖，需人工判断")

    # 抽样
    print("\n[抽样] 候选行 (id, measure_type -> 目标方向)：")
    for p in plans[:15]:
        print(f"    id={p['id']} {p['measure_type']} -> {p['new']}")

    # 写入计划 / 幂等
    if current_map is not None:
        to_write = [p for p in plans if current_map.get(p["id"]) != p["new"]]
        print(f"\n[写入计划] 目标列已存在：将 UPDATE {len(to_write)} 行"
              f"（其余 {len(plans)-len(to_write)} 行已等于目标，幂等跳过）。")
    else:
        to_write = plans
        print("\n[写入计划] 目标列当前不存在：dry-run 仅做只读预分类，不写目标列。")

    print("\n[列保护确认] 只 UPDATE potency_direction 一列；")
    print("  measure_type / value_numeric / value_unit / measure_source / measure_evidence /")
    print("  needs_review / activity_value / activity_unit / sequence / provenance 等一律不触碰；")
    print("  不改表结构（不加列/不加表）。方向来自受控词表 default 的确定性规范映射，非猜。")
    print("  冲突行绝不覆盖，仅报告。")
    return to_write


async def backup(plans):
    data = {
        "note": "derive_direction_from_measure_type.py apply 前备份（供 --rollback 精确还原 potency_direction）",
        "derived": [{"id": p["id"], "old_potency_direction": UNSPEC} for p in plans],
    }
    BACKUP.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[BACKUP] 将改动行的旧 potency_direction -> {BACKUP.name}（{len(plans)} 行）")


async def apply(conn, plans):
    applied = 0
    for p in plans:
        cur = await conn.fetchrow(
            f"SELECT {TARGET_COL} FROM {TABLE} WHERE id=$1", p["id"])
        if cur is None:
            continue
        cur_dir = cur[TARGET_COL]
        # 幂等 re-check：当前仍为规划时旧值(UNSPECIFIED)才写（防并发漂移）
        if cur_dir == p["current"]:
            await conn.execute(
                f"UPDATE {TABLE} SET {TARGET_COL}=$2 WHERE id=$1",
                p["id"], p["new"])
            applied += 1
            if applied <= 20:
                print(f"  [APPLY] id={p['id']} {p['measure_type']}: "
                      f"{UNSPEC} -> {p['new']}")
        else:
            print(f"  [SKIP-DRIFT] id={p['id']} 当前 potency_direction 已变，跳过（幂等/防误改）")
    print(f"\n[APPLY] 实际改动 {applied}/{len(plans)} 行；备份 -> {BACKUP.name}")
    print(f"[APPLY] 只 UPDATE {TARGET_COL} 一列，其余列未触碰。")


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("derived", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    missing = await columns_exist(conn)
    if missing:
        print(f"[ROLLBACK] 拒绝：目标列缺失 {missing}。绝不建列。")
        sys.exit(4)
    n = 0
    for e in entries:
        res = await conn.fetchval(
            f"UPDATE {TABLE} SET {TARGET_COL}=$2 WHERE id=$1 RETURNING id",
            e["id"], e["old_potency_direction"])
        if res is not None:
            n += 1
    print(f"[ROLLBACK] 已还原本批 {n}/{len(entries)} 行的 {TARGET_COL} "
          f"为备份旧值（仅本批 id）。")


async def _run(dry_run):
    conn = await asyncpg.connect(DB_DSN)
    try:
        missing = await columns_exist(conn)
        plans, conflicts, total_explicit = await scan(conn)
        if missing:
            print(f"[前置缺失] 目标列尚未创建：{missing}。本脚本绝不自己建列。")
            if not dry_run:
                print("[REFUSING] 目标列不存在，--apply 已拒绝。")
                sys.exit(4)
            current_map = None
        else:
            rows = await conn.fetch(
                f"SELECT id, {TARGET_COL} FROM {TABLE}")
            current_map = {r["id"]: r[TARGET_COL] for r in rows}

        to_write = print_report(total_explicit, plans, conflicts, current_map, dry_run)

        if dry_run:
            print("\n[dry-run] 未写库、未落盘备份。lead 审核确认后执行：")
            print("  python scripts/derive_direction_from_measure_type.py --apply --yes-i-know")
            return
        await backup(to_write)
        await apply(conn, to_write)
    finally:
        await conn.close()


async def _rollback():
    conn = await asyncpg.connect(DB_DSN)
    try:
        await rollback(conn)
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批 potency_direction")
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚 二次确认硬守卫")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(_rollback())
        return
    asyncio.run(_run(dry_run=not args.apply))


if __name__ == "__main__":
    main()
