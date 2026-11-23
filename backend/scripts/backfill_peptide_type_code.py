# -*- coding: utf-8 -*-
"""回填 bioactive_peptides.peptide_type_code（食源性多肽类型规范 v1.0，§5.4）。

背景：
    按专家审核的 sidecar 映射表（peptide_type_code_whitelist.json:
    source_protein_to_code），把确证肽（provenance='literature_confirmed'）的
    source_protein 精确映射为 D1 来源蛋白分类 code，写入 peptide_type_code。

绝不猜（诚实边界）：
    - 只按 sidecar 的 source_protein_to_code 精确 == 匹配回填。
    - source_protein 为 NULL 或不在映射表 → 留 NULL（未分类），打印 [unmapped] 清单
      供专家补映射，绝不强行归类。
    - 7826 行 synthetic_unverified 默认完全不碰（保持 NULL=未分类）：按不可信
      source_protein 推断类型=猜，违背诚实边界。

非破坏 / 幂等 / 控范围：
    - 只 UPDATE peptide_type_code 一列，且 WHERE 带 AND provenance='literature_confirmed'
      守卫防误改合成行。
    - 绝不 UPDATE sequence / activity_type / activity_value / literature_doi /
      evidence_note 任何列。
    - 幂等：按 id 重跑覆盖同值 0 变化（apply 前先查当前值，相同则跳过）。
    - --rollback：把本批改过的 literature_confirmed 行 peptide_type_code 重置 NULL
      （仅本批 id 集合，读 apply 落盘的批次清单 peptide_type_code_backfill_batch.json）。

用法:
  python scripts/backfill_peptide_type_code.py                       # dry-run
  python scripts/backfill_peptide_type_code.py --apply --yes-i-know  # 写库
  python scripts/backfill_peptide_type_code.py --rollback --yes-i-know # 重置本批
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
SIDECAR = Path(__file__).resolve().parent / "peptide_type_code_whitelist.json"
BATCH_MANIFEST = Path(__file__).resolve().parent / "peptide_type_code_backfill_batch.json"
PROVENANCE = "literature_confirmed"  # 严格范围：只动确证肽


def load_sidecar():
    with open(SIDECAR, encoding="utf-8") as f:
        return json.load(f)


async def plan_and_report(conn, mapping, dry_run):
    """扫描 literature_confirmed 行，按映射规划，打印 mapped/unmapped 分布。"""
    rows = await conn.fetch(
        "SELECT id, source_protein, peptide_type_code FROM bioactive_peptides "
        "WHERE provenance=$1 ORDER BY id", PROVENANCE)
    total = len(rows)
    mapped_plan = []   # (id, source_protein, new_code, cur_code)
    unmapped = {}      # source_protein -> count（含 NULL 用 '<NULL>'）
    for r in rows:
        sp = r["source_protein"]
        code = mapping.get(sp) if sp is not None else None
        if code is None:
            key = "<NULL>" if sp is None else sp
            unmapped[key] = unmapped.get(key, 0) + 1
            continue
        # 幂等：当前值已等于目标值则跳过（重跑 0 变化）
        if r["peptide_type_code"] == code:
            continue
        mapped_plan.append((r["id"], sp, code, r["peptide_type_code"]))

    print(f"=== 回填 peptide_type_code（{'dry-run' if dry_run else 'APPLY'}，"
          f"仅 provenance={PROVENANCE}）===")
    print(f"[范围] literature_confirmed 行={total}；将回填={len(mapped_plan)} 行；"
          f"unmapped(留 NULL)={sum(unmapped.values())} 行")

    # mapped 分布
    dist = {}
    for _id, sp, code, _cur in mapped_plan:
        dist[code] = dist.get(code, 0) + 1
    print(f"[mapped] 按 code 分布: {dict(sorted(dist.items()))}")
    for code in sorted(dist):
        sps = sorted({sp for _i, sp, c, _cu in mapped_plan if c == code})
        print(f"    {code} <- source_protein: {sps}")

    # unmapped 清单（绝不强行归类，交专家补映射）
    if unmapped:
        print(f"[unmapped] {len(unmapped)} 个 source_protein 值未在映射表（留 NULL，"
              f"交专家补映射，绝不猜）：")
        for sp, n in sorted(unmapped.items(), key=lambda kv: (-kv[1], str(kv[0]))):
            print(f"    [unmapped] {sp!r}: {n} 行")
    else:
        print("[unmapped] 无（全部确证行均已映射）。")
    return mapped_plan


async def apply(conn, mapped_plan):
    """只 UPDATE peptide_type_code 一列，带 provenance 守卫；落盘本批 id 供 rollback。"""
    applied = []
    for pid, sp, code, cur in mapped_plan:
        # 行内 re-check + provenance 守卫：仅当 provenance 仍为 lit_confirmed 才写
        res = await conn.fetchval(
            "UPDATE bioactive_peptides SET peptide_type_code=$2, updated_at=NOW() "
            "WHERE id=$1 AND provenance=$3 "
            "RETURNING id",
            pid, code, PROVENANCE)
        if res is not None:
            applied.append({"id": pid, "source_protein": sp, "code": code,
                            "previous": cur})
            print(f"  [APPLY] id={pid} source_protein={sp!r} -> {code} (prev={cur})")
    # 落盘本批清单（供 --rollback 仅重置本批 id）
    BATCH_MANIFEST.write_text(
        json.dumps({"provenance": PROVENANCE, "applied": applied},
                   ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[APPLY] 实际回填 {len(applied)} 行 peptide_type_code；"
          f"批次清单 -> {BATCH_MANIFEST.name}")
    print("[APPLY] 只 UPDATE peptide_type_code 一列；sequence/activity/doi/note 未触碰。")


async def rollback(conn):
    """把本批改过的 literature_confirmed 行 peptide_type_code 重置 NULL（仅本批 id 集合）。"""
    if not BATCH_MANIFEST.exists():
        print(f"[ROLLBACK] 未找到批次清单 {BATCH_MANIFEST.name}，无本批记录可回滚。")
        return
    data = json.loads(BATCH_MANIFEST.read_text(encoding="utf-8"))
    ids = [a["id"] for a in data.get("applied", [])]
    if not ids:
        print("[ROLLBACK] 批次清单为空，无需回滚。")
        return
    res = await conn.fetch(
        "UPDATE bioactive_peptides SET peptide_type_code=NULL, updated_at=NOW() "
        "WHERE id = ANY($1) AND provenance=$2 "
        "RETURNING id, source_protein",
        ids, PROVENANCE)
    for r in res:
        print(f"  [ROLLBACK] id={r['id']} source_protein={r['source_protein']!r} "
              f"-> NULL")
    print(f"[ROLLBACK] 重置本批 {len(res)}/{len(ids)} 行 peptide_type_code 为 NULL"
          f"（仅 literature_confirmed，仅本批 id）。")


async def _run(dry_run):
    import asyncpg
    mapping = load_sidecar().get("source_protein_to_code", {})
    conn = await asyncpg.connect(DB_DSN)
    try:
        mapped_plan = await plan_and_report(conn, mapping, dry_run)
        if dry_run:
            print("\n[dry-run] 未写库。确认后执行： "
                  "python scripts/backfill_peptide_type_code.py --apply --yes-i-know")
            return
        await apply(conn, mapped_plan)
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
    ap.add_argument("--rollback", action="store_true", help="重置本批改过的行为 NULL")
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
