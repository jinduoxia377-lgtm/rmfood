# -*- coding: utf-8 -*-
"""修复 bioactive_peptides 数据诚实性缺陷（food_material_id 161-175, provenance='literature_confirmed'）。

背景（2026-11-23 只读审计确认）：确证肽表存在 4 类诚实性缺陷。
本脚本【只】通过自身写库，修复指定 9 行的指定列，绝不触碰其它列/行，绝不伪造数值。

缺陷分组：
  F1（诚实红线）id 662/685/127 — activity_value 有值但 evidence_note 无逐字依据 → 置空(NULL)
      并在 evidence_note 追加溯源标记，保证「诚实>好看」（绝不猜测填补）。
      662: 78.5 μg/mL，note 仅「表格抽取+全文核验」无 78.5
      685: 58.9 % activity，note 无 58.9，且 % activity(残余活性%) 对效力列语义错误
      127: 3.5 mM，note 只述功能(促胶原合成)+PMID，无 IC50/EC50（"3" 来自 PMID/年份，伪匹配）
  F2  id 715/716 — activity_value 存成脏串 'IC50=2.88 uM'/'IC50=66.83 uM'，unit=NULL
      → 清洗为 value='2.88'/'66.83'，unit='μM'（值确在 note 逐字存在，仅存储脏）
  F3  id 129/130 — activity_unit 被测定体系名污染 'mg/mL ABTS IC50'/'mg/mL DPPH IC50'
      → 清洗为 unit='mg/mL'（assay 已在 evidence_note 留痕；value 归属正确，仅清 unit）
  F4  id 1251 — evidence_note 分子量声明错误：谎称「587.32 Da(文献 587.31，舍入一致)」
      实际 calc_mw('ALGPVM')=586.31（与分子量列一致），与文献 587.31 差 1 Da，绝非舍入
      → 改正该 false 声明为「单同质量和校验 586.31 Da（与文献报告的 587.31 Da 存在 1 Da
         差异，以序列计算值为准）」，只改 note 文本，不动 molecular_weight 列(已正确)。

诚实铁律：
  - F1 一律置空(NULL)=诚实留白，绝不臆造/估算数值填补。
  - F2/F3/F4 只做「如实清洗/纠错」，值均逐字可溯（note 内 verbatim / calc_mw 复核）。
  - 幂等：已处于目标态的行一律跳过（重跑 → 0 更新）。
  - 不改 source_version/sequence/food_material_id/molecular_weight 等其它列；
    仅 UPDATE activity_value / activity_unit / evidence_note（+ 标准审计列 updated_at）。

可逆：
  - apply 前把本批将改行的「原 activity_value/activity_unit/evidence_note」写入 backup JSON；
    --rollback 按 batch tag 读备份，仅还原本批真正改过的行。绝不触碰未改的行。

硬约束（沿用 backfill_peptide_potency.py 模式）：
  dry-run 默认；--apply 必须同时带 --yes-i-know，否则 [REFUSING] sys.exit(3)；
  --rollback 必须同时带 --yes-i-know。

用法:
  python scripts/fix_peptide_data_honesty.py                        # dry-run
  python scripts/fix_peptide_data_honesty.py --apply --yes-i-know   # 写本地库
  python scripts/fix_peptide_data_honesty.py --rollback --yes-i-know# 按本批 tag 回滚
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

PROVENANCE = "literature_confirmed"
BATCH_TAG = "pep_honesty_f1"
BACKUP_PATH = Path(__file__).resolve().parent / f"fix_peptide_data_honesty_backup_{BATCH_TAG}.json"

# F1 追加到 evidence_note 的诚实性溯源标记（幂等判据：note 已含此串即视为已修）
HONESTY_NOTE = "（数据诚实性修正：原效力值无逐字文献依据，已置空待补）"

# F4 纠错用的项目 calc_mw util（仅用于写前复核 586.31，绝不改动 molecular_weight 列）
sys.path.insert(0, str(Path(__file__).resolve().parent))
from enrich_peptide_fields import calc_mw  # noqa: E402

MW_CORRECT = 586.31
# 待纠错的 false 片段（含前缀「单同质量和校验 」，替换后不会重复该短语）
MW_WRONG_OLD = "单同质量和校验 587.32 Da(文献 587.31，舍入一致)"
MW_NOTE_NEW = "单同质量和校验 586.31 Da（与文献报告的 587.31 Da 存在 1 Da 差异，以序列计算值为准）"


# ── F1：置空无逐字依据的效力值 ───────────────────────────────────────────
# 字段：id, expect_sequence, bad_value(写前校验原脏值, 防 id 漂移/误伤已修行)
NULL_OUT = [
    dict(id=662, expect_sequence="LLF",         bad_value="78.5", why="note 无 78.5 逐字依据"),
    dict(id=685, expect_sequence="APN",         bad_value="58.9", why="note 无 58.9；% activity 语义错误"),
    dict(id=127, expect_sequence="Gly-Pro-Hyp", bad_value="3.5",  why="note 只述功能+PMID，无 IC50/EC50"),
]

# ── F2：脏串清洗为数值+单位（值在 note 逐字存在）────────────────────────
# clean_value/clean_unit 为目标态；note_contains 为写前 verbatim 佐证
CLEAN_VALUE = [
    dict(id=715, expect_sequence="TVLYEH",  dirty_value="IC50=2.88 uM",  clean_value="2.88",
         clean_unit="μM", note_contains="IC50=2.88 uM"),
    dict(id=716, expect_sequence="LQAGGLF", dirty_value="IC50=66.83 uM", clean_value="66.83",
         clean_unit="μM", note_contains="IC50=66.83 uM"),
]

# ── F3：unit 去测定体系名污染（value 不动，assay 已在 note）──────────────
CLEAN_UNIT = [
    dict(id=129, expect_sequence="YLVN",    dirty_unit="mg/mL ABTS IC50", clean_unit="mg/mL"),
    dict(id=130, expect_sequence="EEHLCFR", dirty_unit="mg/mL DPPH IC50", clean_unit="mg/mL"),
]

# ── F4：note 分子量纠错（不动 molecular_weight 列）──────────────────────
FIX_MW_NOTE = [dict(id=1251, expect_sequence="ALGPVM")]


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def fetch_row(conn, pid):
    return await conn.fetchrow(
        "SELECT id, sequence, food_material_id, activity_value, activity_unit, "
        "molecular_weight, evidence_note FROM bioactive_peptides "
        "WHERE id=$1 AND provenance=$2", pid, PROVENANCE)


async def run(dry_run: bool):
    conn = await _conn()
    try:
        mode = "dry-run" if dry_run else "APPLY"
        print(f"=== 修复确证肽数据诚实性缺陷（{mode}）batch={BATCH_TAG} ===")
        print(f"范围 fm 161-175 provenance={PROVENANCE}；幂等（已达标态跳过）；绝不伪造，F1 置空留白\n")

        # 写前复核 F4 calc_mw
        mw_calc = calc_mw("ALGPVM")
        print(f"[F4 复核] calc_mw('ALGPVM')={mw_calc}（目标 {MW_CORRECT}）"
              f"{'  ✅一致' if abs((mw_calc or 0) - MW_CORRECT) < 0.005 else '  ❌不一致，拒改 F4'}")
        f4_ok = abs((mw_calc or 0) - MW_CORRECT) < 0.005

        changes, already, mismatch = [], [], []
        touched_ids = set()

        # ---- F1 ----
        print("\n── F1 置空无逐字依据效力值 (662/685/127) ──")
        for d in NULL_OUT:
            row = await fetch_row(conn, d["id"])
            if row is None:
                mismatch.append((d["id"], "row_not_found")); continue
            if row["sequence"] != d["expect_sequence"]:
                mismatch.append((d["id"], f"seq_drift:{row['sequence']}!={d['expect_sequence']}")); continue
            val, unit, note = row["activity_value"], row["activity_unit"], row["evidence_note"] or ""
            if val is None and unit is None and HONESTY_NOTE in note:
                already.append((d["id"], "F1", "已置空且已留痕")); continue
            if str(val) != d["bad_value"]:
                mismatch.append((d["id"], f"F1 原值漂移:{val!r}!={d['bad_value']!r}")); continue
            if HONESTY_NOTE in note:
                mismatch.append((d["id"], "F1 note 已含标记但值未空,需人工")); continue
            changes.append(dict(id=d["id"], group="F1", seq=row["sequence"],
                                fm=row["food_material_id"], why=d["why"],
                                col_changes={"activity_value": (val, None),
                                             "activity_unit": (unit, None),
                                             "evidence_note": (note, note + HONESTY_NOTE)},
                                orig={"activity_value": val, "activity_unit": unit,
                                      "evidence_note": note}))
            touched_ids.add(d["id"])

        # ---- F2 ----
        print("── F2 脏串清洗 value+unit (715/716) ──")
        for d in CLEAN_VALUE:
            row = await fetch_row(conn, d["id"])
            if row is None:
                mismatch.append((d["id"], "row_not_found")); continue
            if row["sequence"] != d["expect_sequence"]:
                mismatch.append((d["id"], f"seq_drift:{row['sequence']}!={d['expect_sequence']}")); continue
            val, unit, note = row["activity_value"], row["activity_unit"], row["evidence_note"] or ""
            if val == d["clean_value"] and unit == d["clean_unit"]:
                already.append((d["id"], "F2", f"已清洗 value={val!r} unit={unit!r}")); continue
            if str(val) != d["dirty_value"]:
                mismatch.append((d["id"], f"F2 原值漂移:{val!r}!={d['dirty_value']!r}")); continue
            if d["note_contains"] not in note:
                mismatch.append((d["id"], f"F2 note 无 verbatim {d['note_contains']!r},拒清洗")); continue
            changes.append(dict(id=d["id"], group="F2", seq=row["sequence"],
                                fm=row["food_material_id"], why="值在 note 逐字存在,仅存储脏",
                                col_changes={"activity_value": (val, d["clean_value"]),
                                             "activity_unit": (unit, d["clean_unit"])},
                                orig={"activity_value": val, "activity_unit": unit,
                                      "evidence_note": note}))
            touched_ids.add(d["id"])

        # ---- F3 ----
        print("── F3 清洗被污染 unit (129/130) ──")
        for d in CLEAN_UNIT:
            row = await fetch_row(conn, d["id"])
            if row is None:
                mismatch.append((d["id"], "row_not_found")); continue
            if row["sequence"] != d["expect_sequence"]:
                mismatch.append((d["id"], f"seq_drift:{row['sequence']}!={d['expect_sequence']}")); continue
            unit = row["activity_unit"]
            if unit == d["clean_unit"]:
                already.append((d["id"], "F3", f"unit 已={unit!r}")); continue
            if unit != d["dirty_unit"]:
                mismatch.append((d["id"], f"F3 unit 漂移:{unit!r}!={d['dirty_unit']!r}")); continue
            changes.append(dict(id=d["id"], group="F3", seq=row["sequence"],
                                fm=row["food_material_id"], why="assay 已在 note,仅清 unit",
                                col_changes={"activity_unit": (unit, d["clean_unit"])},
                                orig={"activity_value": row["activity_value"],
                                      "activity_unit": unit, "evidence_note": row["evidence_note"]}))
            touched_ids.add(d["id"])

        # ---- F4 ----
        print("── F4 纠正 note 分子量声明 (1251) ──")
        if not f4_ok:
            mismatch.append((1251, f"F4 calc_mw 复核 {mw_calc}!={MW_CORRECT},拒改"))
        else:
            for d in FIX_MW_NOTE:
                row = await fetch_row(conn, d["id"])
                if row is None:
                    mismatch.append((d["id"], "row_not_found")); continue
                if row["sequence"] != d["expect_sequence"]:
                    mismatch.append((d["id"], f"seq_drift:{row['sequence']}!={d['expect_sequence']}")); continue
                note = row["evidence_note"] or ""
                # 规范化：① 修正原始 false 片段；② 折叠可能的历史重复短语（防御）
                new_note = note.replace(MW_WRONG_OLD, MW_NOTE_NEW)
                new_note = new_note.replace("单同质量和校验 单同质量和校验 ", "单同质量和校验 ")
                if new_note == note:
                    # 已处于干净目标态
                    if MW_NOTE_NEW in note and "舍入一致" not in note and "587.32" not in note \
                            and "单同质量和校验 单同质量和校验" not in note:
                        already.append((d["id"], "F4", "note 已纠正")); continue
                    mismatch.append((d["id"], "F4 note 非预期形态,需人工核对")); continue
                if MW_WRONG_OLD not in note and "单同质量和校验 单同质量和校验" not in note:
                    mismatch.append((d["id"], f"F4 未找到待纠错片段 {MW_WRONG_OLD!r}")); continue
                changes.append(dict(id=d["id"], group="F4", seq=row["sequence"],
                                    fm=row["food_material_id"], why="分子量声明错误,以计算值为准",
                                    col_changes={"evidence_note": (note, new_note)},
                                    orig={"activity_value": row["activity_value"],
                                          "activity_unit": row["activity_unit"],
                                          "evidence_note": note}))
                touched_ids.add(d["id"])

        # ---- 打印计划 ----
        print("\n── 统计 ──")
        print(f"  将修(UPDATE)   : {len(changes)}")
        print(f"  已达标(幂等跳过): {len(already)}")
        print(f"  校验失败(拒写) : {len(mismatch)}")

        print("\n── 将 UPDATE 明细（id, 列, before → after）──")
        cur_group = None
        for c in changes:
            if c["group"] != cur_group:
                cur_group = c["group"]
                print(f"  【{cur_group}】")
            print(f"  id={c['id']:<5} fm={c['fm']:<4} {c['seq']:<12} — {c['why']}")
            for col, (b, a) in c["col_changes"].items():
                bs = repr(b) if not isinstance(b, str) or len(b) < 60 else repr(b[:57]) + "..."
                as_ = repr(a) if not isinstance(a, str) or len(a) < 60 else repr(a[:57]) + "..."
                print(f"        {col:<15}: {bs}  →  {as_}")
        for pid, g, msg in already:
            print(f"  [已达标-跳过] id={pid} {g}: {msg}")
        for pid, reason in mismatch:
            print(f"  [拒写] id={pid} 原因={reason}")

        if mismatch:
            print(f"\n[!] 存在 {len(mismatch)} 处校验失败，为安全起见【本批不写库】。请人工核对。")
            if not dry_run:
                print("[APPLY-ABORT] 因校验失败，未执行任何写入。")
                return

        if dry_run:
            print("\n[dry-run] 未写库。核对无误后执行 --apply --yes-i-know 写本地库。")
            return

        # ---- 写备份（原值，供 rollback 精确还原；仅在本批确有变更时写）----
        if changes:
            backup = {
                "batch_tag": BATCH_TAG,
                "backed_up_rows": [
                    {"id": c["id"], "sequence": c["seq"], "food_material_id": c["fm"],
                     "old_activity_value": c["orig"]["activity_value"],
                     "old_activity_unit": c["orig"]["activity_unit"],
                     "old_evidence_note": c["orig"]["evidence_note"]}
                    for c in changes
                ],
            }
            BACKUP_PATH.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        else:
            print(f"[APPLY] 本批无变更行，保留既有备份 {BACKUP_PATH.name} 不覆盖。")

        # ---- 执行写入（逐行、逐列、写前再 re-check 防并发）----
        upd = 0
        for c in changes:
            sets, vals = [], []
            i = 1
            colmap = {"activity_value": "activity_value", "activity_unit": "activity_unit",
                      "evidence_note": "evidence_note"}
            for col, (_b, a) in c["col_changes"].items():
                sets.append(f"{colmap[col]}=${i}")
                vals.append(a)
                i += 1
            sets.append("updated_at=NOW()")
            sql = (f"UPDATE bioactive_peptides SET {', '.join(sets)} WHERE id=${i} AND provenance=${i+1}")
            res = await conn.execute(sql, *vals, c["id"], PROVENANCE)
            if res.endswith("1"):
                upd += 1
                for col, (b, a) in c["col_changes"].items():
                    bs = b if not isinstance(b, str) or len(b) < 50 else b[:47] + "..."
                    as_ = a if not isinstance(a, str) or len(a) < 50 else a[:47] + "..."
                    print(f"  [OK] id={c['id']} {col}: {bs!r} → {as_!r}")
        print(f"\n[APPLY] 已修 {upd} 行 (backup → {BACKUP_PATH.name})。")

        # ---- post-verify ----
        print("\n── VERIFY(after) ──")
        await verify(conn)
    finally:
        await conn.close()


async def verify(conn):
    """应用后核验：F1 置空、F2 数值+μM、F3 mg/mL、F4 note 纠正。"""
    ok = True
    for pid in (662, 685, 127):
        r = await fetch_row(conn, pid)
        null_ok = r["activity_value"] is None and r["activity_unit"] is None
        note_ok = HONESTY_NOTE in (r["evidence_note"] or "")
        flag = "✅" if (null_ok and note_ok) else "❌"
        if not (null_ok and note_ok): ok = False
        print(f"  [F1] id={pid} {r['sequence']:<12} value={r['activity_value']!r} unit={r['activity_unit']!r} "
              f"note含标记={note_ok} {flag}")
    for pid, ev, eu in ((715, "2.88", "μM"), (716, "66.83", "μM")):
        r = await fetch_row(conn, pid)
        good = r["activity_value"] == ev and r["activity_unit"] == eu
        if not good: ok = False
        print(f"  [F2] id={pid} {r['sequence']:<12} value={r['activity_value']!r}(期望 {ev!r}) "
              f"unit={r['activity_unit']!r}(期望 {eu!r}) {'✅' if good else '❌'}")
    for pid in (129, 130):
        r = await fetch_row(conn, pid)
        good = r["activity_unit"] == "mg/mL"
        if not good: ok = False
        print(f"  [F3] id={pid} {r['sequence']:<12} unit={r['activity_unit']!r}(期望 'mg/mL') "
              f"value={r['activity_value']!r}(不动) {'✅' if good else '❌'}")
    r = await fetch_row(conn, 1251)
    note = r["evidence_note"] or ""
    good = (MW_NOTE_NEW in note) and ("舍入一致" not in note) and ("587.32" not in note) \
        and (r["molecular_weight"] == MW_CORRECT)
    if not good: ok = False
    print(f"  [F4] id=1251 {r['sequence']:<12} mw列={r['molecular_weight']}(期望 {MW_CORRECT}, 不动) "
          f"note含新句={MW_NOTE_NEW in note} 无'舍入一致'={'舍入一致' not in note} "
          f"无'587.32'={'587.32' not in note} {'✅' if good else '❌'}")
    print(f"\n  === VERIFY {'全部通过 ✅' if ok else '存在失败 ❌'} ===")
    return ok


async def rollback():
    conn = await _conn()
    try:
        if not BACKUP_PATH.exists():
            print(f"[ROLLBACK] 备份文件不存在：{BACKUP_PATH}。无操作。")
            return
        backup = json.loads(BACKUP_PATH.read_text(encoding="utf-8"))
        if backup.get("batch_tag") != BATCH_TAG:
            print(f"[ROLLBACK] batch_tag 不匹配（{backup.get('batch_tag')}!={BATCH_TAG}）。无操作。")
            return
        restored = 0
        print(f"[ROLLBACK] 还原本批(batch={BATCH_TAG})改动行的 activity_value/unit/evidence_note：")
        for r in backup["backed_up_rows"]:
            res = await conn.execute(
                "UPDATE bioactive_peptides SET activity_value=$1, activity_unit=$2, "
                "evidence_note=$3, updated_at=NOW() WHERE id=$4",
                r["old_activity_value"], r["old_activity_unit"],
                r["old_evidence_note"], r["id"])
            if res.endswith("1"):
                restored += 1
                note_head = (r["old_evidence_note"] or "")[:30]
                print(f"  id={r['id']} seq={r['sequence']} → 还原 value={r['old_activity_value']!r} "
                      f"unit={r['old_activity_unit']!r} note={note_head!r}...")
        print(f"[ROLLBACK] 还原 {restored} 行。")
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写本地库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="按本批 tag 回滚本批改动")
    ap.add_argument("--yes-i-know", action="store_true", help="--apply/--rollback 二次确认硬守卫")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(rollback())
        return
    asyncio.run(run(dry_run=not args.apply))


if __name__ == "__main__":
    main()
