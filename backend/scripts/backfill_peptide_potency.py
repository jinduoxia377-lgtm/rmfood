# -*- coding: utf-8 -*-
"""回填 literature_confirmed 确证肽的【定量效力】activity_value / activity_unit（绝不伪造）。

背景（2026-11-11 数据审计）：
  bioactive_peptides.activity_value 是已知短板——多数确证肽有 sequence+activity_type
  但无定量 IC50/EC50。而文献摘要常明确报告。回填真实、逐字核对的 IC50/EC50，
  可把肽从「有活性」升级为「有可量化效力」，对配方设计真正可操作。

数据源（铁律：仅回填【该特定序列】在可访问文本中逐字报告的效力）：
  PRIMARY = evidence_note（播种时已逐字核对并留痕的 verbatim IC50/EC50）。
  本批全部取自 evidence_note 中已逐字记录、且明确归属该序列的效力值：
    芝麻 171 — Du 2024 Food Chem (PMID 37944395) 8 条 ACE 抑制肽各自的 IC50(μM/mM)
    螺旋藻 174 — Safitri 2025 ILLYR ACE IC50；Ebato 2026 SPSPN/VPSV/IPIGG DPP-IV IC50
    绿豆 175 — Sonklin 2021 CTN/HC/CGN/CSGD DPPH EC50(mg/mL)；Chunkao 2020
               PAIDL/LLGIL/AIVIL 羟基/超氧阴离子 EC50(mM)
  本轮未启用 DOI 重新核验通道（evidence_note 已含 verbatim 值，无需再猜）。

诚实铁律：
  - 只回填 evidence_note 中逐字报告、且明确属于该序列的数值；保留文献原报形态
    （如 "10.54±1.38"、"0.28-0.30" 区间、混合单位不换算——绝不臆造换算）。
  - 论文只报告【别的肽/混合组分】效力的一律不赋给本序列 → 跳过。
  - 无可核实力效 → 跳过（保持 NULL）。绝不伪造/估算。
  - 效力的具体测定体系（DPPH·/羟基/超氧/ACE/DPP-IV）已在 evidence_note 留痕，
    activity_unit 只存文献报告的单位；不删改 evidence_note。

ONLY-FILL（只填不覆盖）：
  - activity_value 已非空的行一律跳过（不覆盖任何既有值，含 715/716 的 'IC50=2.88 uM'
    等历史脏格式行——它们非空，本脚本不碰）。
  - 幂等：重跑时所有候选已非空 → 0 更新。

可逆：
  - 不改 source_version/其它列。仅 UPDATE activity_value/activity_unit。
  - apply 前把「本批将填的 (id -> 原 value/unit)」写入 backup JSON；--rollback 读备份，
    仅把本批填过的行（且原本为 NULL）置回 NULL。绝不触碰原本非空的行。

硬约束（沿用 seed_confirmed_peptides_thin_rows.py 模式）：
  dry-run 默认；--apply 必须同时带 --yes-i-know，否则 [REFUSING] sys.exit(3)；
  --rollback 必须同时带 --yes-i-know。

用法:
  python scripts/backfill_peptide_potency.py                        # dry-run
  python scripts/backfill_peptide_potency.py --apply --yes-i-know   # 写本地库
  python scripts/backfill_peptide_potency.py --rollback --yes-i-know# 回滚本批
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

PROVENANCE = "literature_confirmed"
BATCH_TAG = "pep_potency_b1"
BACKUP_PATH = Path(__file__).resolve().parent / f"backfill_peptide_potency_backup_{BATCH_TAG}.json"

# 范围：food_material_id 161-175 的 literature_confirmed 确证肽
FM_MIN, FM_MAX = 161, 175

# ── 待回填数据（每条 value/unit 均逐字取自该行 evidence_note，明确归属该序列）──
# 字段：id(数据库主键), expect_sequence(写前校验,防 id 漂移), value, unit, source, assay
POTENCY = [
    # ── 芝麻肽 171 — Du 2024, PMID 37944395, ACE 抑制 IC50 ──
    dict(id=1242, expect_sequence="ITAPHW",     value="51.69",   unit="μM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    dict(id=1243, expect_sequence="SLPNYHPSPR", value="146.67",  unit="μM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    dict(id=1244, expect_sequence="QYLPR",      value="655.02",  unit="μM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    dict(id=1245, expect_sequence="IRPNGL",     value="752.60",  unit="μM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    dict(id=1246, expect_sequence="YHNAPIL",    value="1.02",    unit="mM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    dict(id=1247, expect_sequence="LSYPR",      value="2.01",    unit="mM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    dict(id=1248, expect_sequence="LDPNPRSF",   value="3.43",    unit="mM", assay="ACE IC50",
         source="evidence_note:PMID 37944395"),
    # ── 螺旋藻肽 174 — ACE/DPP-IV 抑制 IC50 ──
    dict(id=1250, expect_sequence="ILLYR",      value="10.54±1.38", unit="μM", assay="ACE IC50",
         source="evidence_note:PMID 40067533"),
    dict(id=1252, expect_sequence="SPSPN",      value="144.1±2.2",  unit="μM", assay="DPP-IV IC50",
         source="evidence_note:PMID 42650533"),
    dict(id=1253, expect_sequence="VPSV",       value="93.6±5.8",   unit="μM", assay="DPP-IV IC50",
         source="evidence_note:PMID 42650533"),
    dict(id=1254, expect_sequence="IPIGG",      value="13.4±2.3",   unit="μM", assay="DPP-IV IC50",
         source="evidence_note:PMID 42650533"),
    # ── 绿豆肽 175 — Sonklin 2021, PMID 33802127, DPPH· EC50 (mg/mL) ──
    dict(id=1231, expect_sequence="CTN",        value="0.30",    unit="mg/mL", assay="DPPH· EC50",
         source="evidence_note:PMID 33802127"),
    dict(id=1232, expect_sequence="HC",         value="0.29",    unit="mg/mL", assay="DPPH· EC50",
         source="evidence_note:PMID 33802127"),
    dict(id=1233, expect_sequence="CGN",        value="0.28",    unit="mg/mL", assay="DPPH· EC50",
         source="evidence_note:PMID 33802127"),
    dict(id=1234, expect_sequence="CSGD",       value="0.30",    unit="mg/mL", assay="DPPH· EC50",
         source="evidence_note:PMID 33802127"),
    # ── 绿豆肽 175 — Chunkao 2020, PMID 33022976, 羟基/超氧阴离子 EC50 (mM) ──
    dict(id=1238, expect_sequence="PAIDL",      value="0.09",    unit="mM", assay="羟基自由基 EC50",
         source="evidence_note:PMID 33022976"),
    dict(id=1240, expect_sequence="LLGIL",      value="0.37",    unit="mM", assay="羟基自由基 EC50",
         source="evidence_note:PMID 33022976"),
    dict(id=1241, expect_sequence="AIVIL",      value="0.07",    unit="mM", assay="超氧阴离子 EC50",
         source="evidence_note:PMID 33022976"),
    # 注：本轮未回填（evidence_note 无 verbatim 序列级效力，诚实留 NULL）：
    #   1249 FSESSAPEQHY(174, 仅 m/z 无 IC50)、1226 APQLGR / 1227 APWLR(171, 仅定性)、
    #   1235 MMGW / 1236 FLQL / 1237 QFAW / 1239 LLLL(175, 仅「鉴定肽之一」无值)、
    #   1228-1230(172 扁豆, 仅「组分具活性」非序列级)、161/163/164/165/166/167/168/169/173 全部。
]


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def snapshot(conn):
    return await conn.fetch(
        "SELECT food_material_id, count(*) AS total, "
        "count(*) FILTER (WHERE activity_value IS NOT NULL) AS with_potency "
        "FROM bioactive_peptides WHERE food_material_id BETWEEN $1 AND $2 "
        "AND provenance=$3 GROUP BY food_material_id ORDER BY food_material_id",
        FM_MIN, FM_MAX, PROVENANCE)


def print_cov(title, rows):
    print(f"\n── {title} ──")
    tot = wp = 0
    for r in rows:
        print(f"  fm={r['food_material_id']:>3} with_potency={r['with_potency']:>2}/{r['total']:<2}")
        tot += r["total"]
        wp += r["with_potency"]
    print("  ──────────────────────")
    print(f"  TOTAL potency {wp}/{tot}")


async def run(dry_run: bool):
    conn = await _conn()
    try:
        mode = "dry-run" if dry_run else "APPLY"
        print(f"=== 回填确证肽定量效力 activity_value/unit（{mode}）batch={BATCH_TAG} ===")
        print(f"范围 fm {FM_MIN}-{FM_MAX} provenance={PROVENANCE}；ONLY-FILL（activity_value 已非空则跳过）\n")

        to_fill, skipped_nonnull, mismatch = [], [], []
        for p in POTENCY:
            row = await conn.fetchrow(
                "SELECT id, sequence, food_material_id, activity_value, activity_unit "
                "FROM bioactive_peptides WHERE id=$1 AND provenance=$2", p["id"], PROVENANCE)
            if row is None:
                mismatch.append((p["id"], "row_not_found"))
                continue
            if row["sequence"] != p["expect_sequence"]:
                mismatch.append((p["id"], f"seq_drift:{row['sequence']}!={p['expect_sequence']}"))
                continue
            if row["activity_value"] is not None:
                skipped_nonnull.append((p["id"], row["sequence"], row["activity_value"]))
                continue
            to_fill.append((row, p))

        print("── 统计 ──")
        print(f"  将回填(UPDATE)      : {len(to_fill)}")
        print(f"  已非空(ONLY-FILL跳过): {len(skipped_nonnull)}")
        print(f"  校验失败(拒写)      : {len(mismatch)}")

        print("\n── 将 UPDATE 明细 (id, sequence, fm, value, unit, assay, source) ──")
        for row, p in to_fill:
            print(f"  id={row['id']:<5} fm={row['food_material_id']:<4} {row['sequence']:<12} "
                  f"→ value={p['value']:<12} unit={p['unit']:<7} [{p['assay']}] src={p['source']}")
        for pid, seq, val in skipped_nonnull:
            print(f"  [跳过-已非空] id={pid} seq={seq} 现值={val!r}")
        for pid, reason in mismatch:
            print(f"  [拒写] id={pid} 原因={reason}")

        print_cov("现状(before) 161-175 literature_confirmed", await snapshot(conn))

        if dry_run:
            print("\n[dry-run] 未写库。核对无误后执行 --apply --yes-i-know 写本地库。")
            return

        # 写备份（原 value/unit，供 rollback 精确还原）。
        # 仅在本批确有将填行时才写；杜绝幂等重跑（to_fill 为空）用空备份覆盖真实备份。
        if to_fill:
            backup = {
                "batch_tag": BATCH_TAG,
                "backed_up_rows": [
                    {"id": row["id"], "sequence": row["sequence"],
                     "food_material_id": row["food_material_id"],
                     "old_activity_value": row["activity_value"],   # 恒为 None（ONLY-FILL 保证）
                     "old_activity_unit": row["activity_unit"]}
                    for row, _ in to_fill
                ],
            }
            BACKUP_PATH.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        else:
            print(f"[APPLY] 本批无新增可填行，保留既有备份 {BACKUP_PATH.name} 不覆盖。")

        upd = 0
        for row, p in to_fill:
            # ONLY-FILL 写前再 re-check，杜绝并发覆盖既有非空值
            res = await conn.execute(
                "UPDATE bioactive_peptides SET activity_value=$1, activity_unit=$2, updated_at=NOW() "
                "WHERE id=$3 AND activity_value IS NULL",
                p["value"], p["unit"], row["id"])
            if res.endswith("1"):
                upd += 1
        print(f"\n[APPLY] 回填 {upd} 行 (backup → {BACKUP_PATH.name})。")

        print_cov("VERIFY(after) 161-175 literature_confirmed", await snapshot(conn))
    finally:
        await conn.close()


async def rollback():
    conn = await _conn()
    try:
        if not BACKUP_PATH.exists():
            print(f"[ROLLBACK] 备份文件不存在：{BACKUP_PATH}。无操作。")
            return
        backup = json.loads(BACKUP_PATH.read_text(encoding="utf-8"))
        restored = 0
        print(f"[ROLLBACK] 还原本批(batch={BATCH_TAG})回填的 activity_value/unit：")
        for r in backup["backed_up_rows"]:
            # 只把「原本为 NULL」的行置回 NULL；原本非空的绝不触碰
            res = await conn.execute(
                "UPDATE bioactive_peptides SET activity_value=$1, activity_unit=$2, updated_at=NOW() "
                "WHERE id=$3 AND activity_value IS NOT NULL",
                r["old_activity_value"], r["old_activity_unit"], r["id"])
            if res.endswith("1"):
                restored += 1
                print(f"  id={r['id']} seq={r['sequence']} → 还原为 {r['old_activity_value']!r}")
        print(f"[ROLLBACK] 还原 {restored} 行。")
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写本地库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="回滚本批回填的 activity_value/unit")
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
