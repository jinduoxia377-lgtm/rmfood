"""
audit_measure_coverage.py — P0 活性度量 4 轴「诚实补全覆盖度」只读审计 + 合成层诚实性复核。

用途:
  盘点 bioactive_peptides 全表 4 个 measure 轴
    (measure_type / value_numeric / value_unit / potency_direction)
  按 provenance 分组的「已填 / UNSPECIFIED / NULL」诚实覆盖度；
  并复核并行流回填的合成层是否「诚实」(没编造实验语义)。

铁律:
  * 只读 —— 全程仅 SELECT，绝不 UPDATE/INSERT/DDL。绝不写库。
  * 审计结论基于实跑 SQL，不臆测。
  * 「编造」判定给证据(具体 id + activity_unit 原文 + 被填的 measure_type)，
    不泛泛而谈；不下结论者(如 potency_direction 冲突)仅列证据供人工判断。

用法:
  backend/venv/Scripts/python.exe scripts/audit_measure_coverage.py            # 全量报告
  backend/venv/Scripts/python.exe scripts/audit_measure_coverage.py --sample 20 # 红旗抽样条数
"""

from __future__ import annotations

import argparse
import asyncio
import re
import sys
from collections import defaultdict

import asyncpg

# Windows 控制台默认 GBK,强制 UTF-8 以正确打印中文/符号(不影响数据库)。
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"

# provenance 分组顺序(全表应恰为这三类；脚本实测，不假设)
PROVENANCE_ORDER = [
    "literature_confirmed",
    "pubmed_audited",
    "synthetic_unverified",
]

# ---------------------------------------------------------------------------
# measure_type -> activity_unit 里必须逐字出现的度量关键词(词边界,忽略大小写)
# 用于合成层诚实性校验: measure_type 非空 ⇒ unit 必须含对应度量词,否则疑似编造。
# 浓度型(IC50/EC50/MIC/…)关键词是实验语义断言,绝不静默猜。
# ---------------------------------------------------------------------------
MEASURE_KEYWORD = {
    "IC50": r"\yIC50\y",
    "IC90": r"\yIC90\y",
    "EC50": r"\yEC50\y",
    "EC90": r"\yEC90\y",
    "KI": r"\yK[iI]\y",           # Ki
    "MIC": r"\yMIC\y",
    "MBC": r"\yMBC\y",
    "PERCENT_INHIBITION": r"%|\ypercent\y|\yinhibition\y|\y抑制率\y",
    "PERCENT_SCAVENGING": r"%|\ypercent\y|\yscavenging\y|\y清除率\y",
    "PERCENT_PROLIFERATION": r"%|\ypercent\y|\yproliferation\y|\y增殖\y",
    "PERCENT": r"%|\ypercent\y",
    "SPECIFIC_ACTIVITY": r"\yU/mg\y|\yIU/mg\y|\y比活\y|\yspecific activity\y",
    "FOLD_CHANGE": r"\yfold\y|\y倍\y",
}
# 未在上面列出的 code 视为「无强关键词」,跳过逐字校验(如 UNSPECIFIED)。


# ---------------------------------------------------------------------------
# value_unit -> 原 activity_unit 里应能看到的合理原始形态(归一来源)
# 用于校验 value_unit=uM 等合成行是否确由 μM/μmol/L 类原文归一而来。
# ---------------------------------------------------------------------------
VALUE_UNIT_EXPECT = {
    "uM": r"μM|µM|uM|μmol|µmol|umol|micromolar|\yum\b",
    "mM": r"mM|mmol|millimolar",
    "nM": r"nM|nmol|nanomolar",
    "ug/mL": r"ug/mL|μg/mL|µg/mL|ug/ml|μg/ml|µg/ml|microgram",
    "mg/mL": r"mg/mL|mg/ml|milligram",
    "%": r"%|percent|％",
    "IU/mg": r"IU",
    "fold": r"fold|倍",
}


def _fmt(n) -> str:
    return f"{n:,}" if isinstance(n, int) else str(n)


# ---------------------------------------------------------------------------
# 1) 4 轴覆盖度矩阵
# ---------------------------------------------------------------------------
async def coverage_matrix(conn: asyncpg.Connection) -> None:
    print("=" * 78)
    print("【1】4 轴诚实覆盖度矩阵(按 provenance 分组 + 全表汇总)")
    print("      「已填有据」定义: measure_type∈非空且≠UNSPECIFIED；value_numeric/value_unit 非空；")
    print("      potency_direction≠UNSPECIFIED(该列 NOT NULL,无 NULL 态)。")
    print("=" * 78)

    total = await conn.fetchval("SELECT COUNT(*) FROM bioactive_peptides")
    print(f"\n全表行数: {_fmt(total)}")

    provs = await conn.fetch(
        "SELECT COALESCE(provenance,'(NULL)') AS p, COUNT(*) AS n "
        "FROM bioactive_peptides GROUP BY 1 ORDER BY 2 DESC"
    )
    print("provenance 分布: " + "  ".join(f"{r['p']}={_fmt(r['n'])}" for r in provs))

    # 一次性按 provenance 聚合各轴状态
    rows = await conn.fetch(
        """
        SELECT
          COALESCE(provenance,'(NULL)') AS prov,
          COUNT(*) AS n,
          -- measure_type
          COUNT(*) FILTER (WHERE measure_type IS NOT NULL AND measure_type <> 'UNSPECIFIED') AS mt_filled,
          COUNT(*) FILTER (WHERE measure_type = 'UNSPECIFIED') AS mt_unspec,
          COUNT(*) FILTER (WHERE measure_type IS NULL) AS mt_null,
          -- value_numeric
          COUNT(*) FILTER (WHERE value_numeric IS NOT NULL) AS vn_filled,
          COUNT(*) FILTER (WHERE value_numeric IS NULL) AS vn_null,
          -- value_unit
          COUNT(*) FILTER (WHERE value_unit IS NOT NULL) AS vu_filled,
          COUNT(*) FILTER (WHERE value_unit IS NULL) AS vu_null,
          -- potency_direction
          COUNT(*) FILTER (WHERE potency_direction = 'HIGHER_IS_STRONGER') AS pd_higher,
          COUNT(*) FILTER (WHERE potency_direction = 'LOWER_IS_STRONGER') AS pd_lower,
          COUNT(*) FILTER (WHERE potency_direction = 'UNSPECIFIED') AS pd_unspec
        FROM bioactive_peptides
        GROUP BY 1
        """
    )
    by_prov = {r["prov"]: r for r in rows}

    def _line(label: str, r) -> None:
        n = r["n"]
        print(f"\n  {label}  (n={_fmt(n)})")
        print(f"    measure_type     已填={_fmt(r['mt_filled'])}  UNSPECIFIED={_fmt(r['mt_unspec'])}  NULL={_fmt(r['mt_null'])}"
              f"   诚实覆盖={r['mt_filled']/n*100:5.1f}%")
        print(f"    value_numeric    已填={_fmt(r['vn_filled'])}  NULL={_fmt(r['vn_null'])}"
              f"   诚实覆盖={r['vn_filled']/n*100:5.1f}%")
        print(f"    value_unit       已填={_fmt(r['vu_filled'])}  NULL={_fmt(r['vu_null'])}"
              f"   诚实覆盖={r['vu_filled']/n*100:5.1f}%")
        print(f"    potency_direction HIGHER={_fmt(r['pd_higher'])}  LOWER={_fmt(r['pd_lower'])}  UNSPECIFIED={_fmt(r['pd_unspec'])}"
              f"   诚实覆盖={(r['pd_higher']+r['pd_lower'])/n*100:5.1f}%")

    for p in PROVENANCE_ORDER:
        if p in by_prov:
            _line(p, by_prov[p])
    # 其余未预期分组也打出，避免漏统计
    for p, r in by_prov.items():
        if p not in PROVENANCE_ORDER:
            _line(p, r)

    # 全表汇总
    agg = {
        "n": total,
        "mt_filled": sum(r["mt_filled"] for r in rows),
        "mt_unspec": sum(r["mt_unspec"] for r in rows),
        "mt_null": sum(r["mt_null"] for r in rows),
        "vn_filled": sum(r["vn_filled"] for r in rows),
        "vn_null": sum(r["vn_null"] for r in rows),
        "vu_filled": sum(r["vu_filled"] for r in rows),
        "vu_null": sum(r["vu_null"] for r in rows),
        "pd_higher": sum(r["pd_higher"] for r in rows),
        "pd_lower": sum(r["pd_lower"] for r in rows),
        "pd_unspec": sum(r["pd_unspec"] for r in rows),
    }
    _line("全表 TOTAL", agg)

    # measure_type 明细分布(有据行按 code)
    print("\n  measure_type 有据行 code 分布(全表, 非空且≠UNSPECIFIED):")
    dist = await conn.fetch(
        """
        SELECT COALESCE(provenance,'(NULL)') AS prov, measure_type AS mt, COUNT(*) AS n
        FROM bioactive_peptides
        WHERE measure_type IS NOT NULL AND measure_type <> 'UNSPECIFIED'
        GROUP BY 1,2 ORDER BY 1,3 DESC
        """
    )
    grouped: dict[str, list] = defaultdict(list)
    for r in dist:
        grouped[r["prov"]].append(f"{r['mt']}={_fmt(r['n'])}")
    if not grouped:
        print("    (无有据 measure_type 行)")
    for p in list(PROVENANCE_ORDER) + [k for k in grouped if k not in PROVENANCE_ORDER]:
        if p in grouped:
            print(f"    {p}: " + "  ".join(grouped[p]))


# ---------------------------------------------------------------------------
# 2) 合成层诚实性复核
# ---------------------------------------------------------------------------
async def honesty_review(conn: asyncpg.Connection, sample: int) -> None:
    print("\n" + "=" * 78)
    print("【2】合成层(synthetic_unverified)诚实性复核 —— 有无编造实验语义")
    print("=" * 78)

    # 2a) measure_type 非空的合成行: activity_unit 是否逐字含对应度量关键词
    print("\n--- 2a) measure_type 非空合成行 ⇒ activity_unit 须逐字含对应度量关键词 ---")
    filled = await conn.fetch(
        """
        SELECT id, measure_type, value_numeric, value_unit, activity_unit,
               reported_activity, evidence_note
        FROM bioactive_peptides
        WHERE provenance = 'synthetic_unverified'
          AND measure_type IS NOT NULL AND measure_type <> 'UNSPECIFIED'
        """
    )
    print(f"合成层 measure_type 非空行数: {_fmt(len(filled))}")
    red_flags: list[dict] = []
    by_mt: dict[str, int] = defaultdict(int)
    for r in filled:
        mt = r["measure_type"]
        by_mt[mt] += 1
        pat = MEASURE_KEYWORD.get(mt)
        if pat is None:
            continue  # 无强关键词 code,不逐字判
        unit = r["activity_unit"] or ""
        # 也在 reported_activity / evidence_note 里兜底找(原文可能写在别处)
        hay = " ".join(filter(None, [unit, r["reported_activity"], r["evidence_note"]]))
        if not re.search(pat, hay, re.IGNORECASE):
            red_flags.append(r)
    print("  按 measure_type 分布: " + "  ".join(f"{k}={_fmt(v)}" for k, v in sorted(by_mt.items())))
    print(f"  逐字校验红旗(measure_type 非空但 unit/原文无对应度量词): {_fmt(len(red_flags))}")
    for r in red_flags[:sample]:
        print(f"    [RED] id={r['id']} measure_type={r['measure_type']!r} "
              f"activity_unit={r['activity_unit']!r} reported={r['reported_activity']!r}")
    if len(red_flags) > sample:
        print(f"    … 另有 {len(red_flags)-sample} 条未列。")
    if not red_flags:
        print("    ✅ 无红旗: 所有 measure_type 非空的合成行,其 unit/原文均逐字含对应度量关键词。")

    # 2b) value_unit 非空的合成行: value_unit 是否是 activity_unit 的合理归一
    print("\n--- 2b) value_unit 非空合成行 ⇒ 须由 activity_unit 合理归一而来 ---")
    vrows = await conn.fetch(
        """
        SELECT id, value_unit, activity_unit, value_numeric
        FROM bioactive_peptides
        WHERE provenance = 'synthetic_unverified' AND value_unit IS NOT NULL
        """
    )
    print(f"合成层 value_unit 非空行数: {_fmt(len(vrows))}")
    norm_bad: list[dict] = []
    by_vu: dict[str, int] = defaultdict(int)
    for r in vrows:
        vu = r["value_unit"]
        by_vu[vu] += 1
        expect = VALUE_UNIT_EXPECT.get(vu)
        if expect is None:
            continue
        unit = r["activity_unit"] or ""
        if not re.search(expect, unit, re.IGNORECASE):
            norm_bad.append(r)
    print("  按 value_unit 分布: " + "  ".join(f"{k}={_fmt(v)}" for k, v in sorted(by_vu.items())))
    print(f"  归一可疑(value_unit 与原 unit 形态不符): {_fmt(len(norm_bad))}")
    for r in norm_bad[:sample]:
        print(f"    [NORM?] id={r['id']} value_unit={r['value_unit']!r} activity_unit={r['activity_unit']!r}")
    if len(norm_bad) > sample:
        print(f"    … 另有 {len(norm_bad)-sample} 条未列。")
    if not norm_bad:
        print("    ✅ 抽查/全量: value_unit 非空的合成行均可由原 activity_unit 形态归一(如 uM←μM/μmol/L)。")
    # uM 专项抽查
    um = [r for r in vrows if r["value_unit"] == "uM"][:sample]
    if um:
        print("  value_unit=uM 抽查(原 activity_unit):")
        for r in um:
            print(f"    id={r['id']} value_unit=uM ← activity_unit={r['activity_unit']!r}")

    # 2c) 被填 measure_type 但 activity_unit 是裸浓度(无度量词) —— 那会是编造
    print("\n--- 2c) 合成行填了 measure_type 但 activity_unit 是裸浓度(无度量词) ---")
    bare = [r for r in filled if re.search(r"^(uM|mM|nM|ug/mL|mg/mL|%)$", (r["activity_unit"] or "").strip(), re.IGNORECASE)]
    print(f"  activity_unit 为纯裸单位(无度量词)却被填 measure_type 的合成行: {_fmt(len(bare))}")
    for r in bare[:sample]:
        print(f"    [BARE] id={r['id']} measure_type={r['measure_type']!r} activity_unit={r['activity_unit']!r}")
    if not bare:
        print("    ✅ 无: 凡被填 measure_type 的合成行,activity_unit 均非纯裸浓度单位。")


# ---------------------------------------------------------------------------
# 3) 一致性交叉核验: measure_type 的 default_potency_direction vs 行 potency_direction
# ---------------------------------------------------------------------------
async def consistency_crosscheck(conn: asyncpg.Connection, sample: int) -> None:
    print("\n" + "=" * 78)
    print("【3】一致性交叉核验 —— measure_type 默认方向 vs 行 potency_direction(仅列证据,不下结论)")
    print("=" * 78)

    rows = await conn.fetch(
        """
        SELECT bp.id, bp.measure_type, bp.potency_direction AS actual,
               vmt.default_potency_direction AS default_dir, bp.provenance
        FROM bioactive_peptides bp
        JOIN peptide_measure_types vmt ON vmt.code = bp.measure_type
        WHERE bp.measure_type IS NOT NULL AND bp.measure_type <> 'UNSPECIFIED'
        """
    )
    print(f"有据 measure_type 行(全表, 可与词表 join): {_fmt(len(rows))}")
    agree = conflict = row_unspec = 0
    conflicts: list = []
    for r in rows:
        d, a = r["default_dir"], r["actual"]
        if a == d:
            agree += 1
        elif a == "UNSPECIFIED":
            row_unspec += 1
        else:
            conflict += 1
            conflicts.append(r)
    print(f"  一致(actual==default): {_fmt(agree)}")
    print(f"  行为 UNSPECIFIED(default 有方向,行未派生): {_fmt(row_unspec)}  ← 非冲突,可作后续诚实可补项")
    print(f"  方向冲突(actual≠default 且≠UNSPECIFIED): {_fmt(conflict)}")
    for r in conflicts[:sample]:
        print(f"    [CONFLICT] id={r['id']} measure_type={r['measure_type']} "
              f"default={r['default_dir']} actual={r['actual']} prov={r['provenance']}")
    if len(conflicts) > sample:
        print(f"    … 另有 {len(conflicts)-sample} 条未列。")
    if not conflicts:
        print("    ✅ 无方向冲突行。")
    # 词表方向参考
    vocab = await conn.fetch("SELECT code, default_potency_direction FROM peptide_measure_types ORDER BY sort_order")
    print("  词表 peptide_measure_types 默认方向参考:")
    print("    " + "  ".join(f"{r['code']}→{r['default_potency_direction']}" for r in vocab))


# ---------------------------------------------------------------------------
# 4) 诚实可补项建议
# ---------------------------------------------------------------------------
async def honest_gaps(conn: asyncpg.Connection) -> None:
    print("\n" + "=" * 78)
    print("【4】剩余诚实可补项(基于实跑,仅建议,不写库)")
    print("=" * 78)
    # 文献层 UNSPECIFIED measure_type 但原文点名度量词 → 可诚实补
    lit = await conn.fetchval(
        r"""
        SELECT COUNT(*) FROM bioactive_peptides
        WHERE provenance IN ('literature_confirmed','pubmed_audited')
          AND (measure_type IS NULL OR measure_type = 'UNSPECIFIED')
          AND (
            activity_unit ~* '\yIC50\y|\yEC50\y|\yMIC\y|\yMBC\y|\yKi\y'
            OR reported_activity ~* '\yIC50\y|\yEC50\y|\yMIC\y|\yMBC\y|\yKi\y'
            OR evidence_note ~* '\yIC50\y|\yEC50\y|\yMIC\y|\yMBC\y|\yKi\y'
          )
        """
    )
    print(f"  文献层 measure_type 仍 UNSPECIFIED/NULL 但原文(unit/reported/evidence)逐字点名 IC50/EC50/MIC/MBC/Ki: {_fmt(lit)} 行")
    print("    → 可诚实补 measure_type(有原文证据),建议走 sidecar 专家核对或确定性提取。")
    # 全表 value_numeric 仍空但有 activity_value 数字
    vn = await conn.fetchval(
        r"""
        SELECT COUNT(*) FROM bioactive_peptides
        WHERE value_numeric IS NULL AND activity_value ~* '^\s*[0-9]+(\.[0-9]+)?'
        """
    )
    print(f"  全表 value_numeric 仍 NULL 但 activity_value 有前导数字(可确定性归一): {_fmt(vn)} 行")


async def main() -> int:
    ap = argparse.ArgumentParser(description="P0 measure 轴诚实覆盖度只读审计")
    ap.add_argument("--sample", type=int, default=15, help="红旗/冲突抽样打印条数")
    args = ap.parse_args()

    print("[只读审计] audit_measure_coverage.py — 全程仅 SELECT,绝不写库。")
    conn = await asyncpg.connect(DB_DSN)
    try:
        # 守卫: 确认连接为只读意图(不设 default_transaction_read_only 以免影响会话外,但本脚本无任何写语句)
        await coverage_matrix(conn)
        await honesty_review(conn, args.sample)
        await consistency_crosscheck(conn, args.sample)
        await honest_gaps(conn)
        print("\n[完成] 审计为只读,未对数据库做任何写入。")
        return 0
    finally:
        await conn.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
