# -*- coding: utf-8 -*-
"""S3b 待复核队列导出（只读）——把需专家文献核对 measure_type 的行导出为 CSV + sidecar 骨架。

方案 §S3b（活性度量重构）。本脚本**只读**：只 SELECT，绝不 UPDATE/INSERT 任何表，
绝不建列、绝不动表结构、绝不预填/猜测 measure_type（sidecar 值全 null/空）。

判定逻辑（**独立于并行 S3a 流是否已 apply**）：
    候选 = 文献层（provenance ∈ {literature_confirmed, pubmed_audited}）
           且 activity_unit「无度量关键词」：
             - activity_unit IS NULL，或
             - activity_unit 是**裸浓度**（μM/mM/μg·mL⁻¹ 等摩尔/质量-体积浓度，
               不含 IC50/Ki/EC50/MIC/MBC/'%' 等度量语义关键词）。
    这类行的 activity_value 只有一个浓度数值，缺「度量类型」——究竟是 IC50/Ki/EC50/MIC
    还是百分比抑制/清除/增殖，必须由专家回查 reported_activity / literature_doi / evidence_note
    原文逐条判 measure_type。**本脚本不猜，只把待判行 + 原文字段导给专家。**

    有度量关键词的文献层行（如 'μg/mL MIC'、'%DPPH@0.5mg/mL'）已自带度量语义，**不是候选**
    （它们由并行 S3a 确定性流处理）。合成行（synthetic_unverified）整组**跳过**——其单位是
    合成时写定的，measure_type 留 NULL（方案 §S3a/T3），不进专家队列。

为什么独立于 S3a：S3a 若已 apply 会把本批行置 measure_type=UNSPECIFIED + needs_review=true；
若未 apply 则这些列仍为 NULL。两种状态下「应被专家核对的行」的判定都只看
(文献层 + unit 无度量关键词)，故本导出结果一致。报告里另报当前 DB 实际 needs_review=true 行数。

导出产物（均落在 backend/scripts/needs_review_queue/）：
    - needs_review.csv          ：专家逐行判 measure_type 的工作表（含 reported_activity/
                                  literature_doi/evidence_note 原文，suggested_measure_type 留空）
    - measure_type_sidecar.json ：sidecar 骨架（rows.<id>.measure_type/value_unit 全 null，
                                  附 _instructions 说明可填枚举），供专家填写后回填

用法:
    backend\\venv\\Scripts\\python.exe backend\\scripts\\export_needs_review_queue.py
（无任何写库分支；无 --apply。只读导出。）
"""
import asyncio
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

import asyncpg

# 控制台可能非 UTF-8（Windows GBK），强制 stdout/stderr 走 UTF-8 防中文/特殊字符崩溃
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
TABLE = "bioactive_peptides"
OUT_DIR = Path(__file__).resolve().parent / "needs_review_queue"
CSV_PATH = OUT_DIR / "needs_review.csv"
SIDECAR_PATH = OUT_DIR / "measure_type_sidecar.json"

LIT_PROVENANCE = ("literature_confirmed", "pubmed_audited")

# 专家可填的 measure_type 枚举（仅作说明，本脚本绝不据此预填）
MEASURE_TYPE_ENUM = [
    "IC50", "Ki", "EC50", "MIC", "MBC",
    "PERCENT_INHIBITION", "PERCENT_SCAVENGING", "PERCENT_PROLIFERATION",
    "SPECIFIC_ACTIVITY", "FOLD_CHANGE", "UNSPECIFIED",
]

# ---- unit 归一化与「裸浓度 / 度量关键词」判定（复用 S1 已核实的家族正则）----
# 归一化：μ(U+03BC)/µ(U+00B5) → u，转小写。故 μM→um、μg→ug、μmol/L→umol/l。
# 度量关键词：unit 自带度量语义 → 已确定 measure_type，**不是候选**。
RE_METRIC_KEYWORD = re.compile(r"ic50|ec50|\bmbc\b|\bmic\b|\bki\b|%")
# 裸浓度家族：unit 只有摩尔/质量-体积浓度、无度量语义 → 候选（缺 measure_type）。
RE_CONCENTRATION = re.compile(
    r"\b(?:um|mm|nm|pm|fm)\b"            # μM/mM/nM/pM/fM（归一后 um/mm/...）
    r"|\b(?:umol|mmol|nmol|pmol)/l\b"    # μmol/L 等
    r"|\b(?:ug|ng|mg|g)/(?:ml|l)\b"      # μg/mL、ng/mL、mg/mL、g/mL
    r"|\b(?:ug|ng|mg)/l\b"               # μg/L 等
)


def normalize_unit(unit):
    """归一化 unit 用于匹配：μ/µ→u，转小写。None → ''。"""
    if unit is None:
        return ""
    return unit.replace("\u03bc", "u").replace("\u00b5", "u").lower()


def unit_category(unit):
    """把文献层行的 activity_unit 归类为候选判定用的模式。

    返回：
      "NULL"          —— unit 为空（无单位，肯定缺度量语义）
      "BARE_CONC"     —— 裸浓度（匹配浓度家族且无度量关键词）
      "HAS_METRIC"    —— unit 自带度量关键词（MIC/IC50/%…）→ 非候选
      "OTHER"         —— 其它非空、非浓度、无度量关键词的 unit（少见，归 OTHER 供报告）
    """
    if unit is None:
        return "NULL"
    norm = normalize_unit(unit)
    if not norm:
        return "NULL"
    if RE_METRIC_KEYWORD.search(norm):
        return "HAS_METRIC"
    if RE_CONCENTRATION.search(norm):
        return "BARE_CONC"
    return "OTHER"


def is_candidate(provenance, unit):
    """候选判定：文献层 且 unit 无度量关键词（NULL 或 裸浓度）。"""
    if provenance not in LIT_PROVENANCE:
        return False, None
    cat = unit_category(unit)
    is_cand = cat in ("NULL", "BARE_CONC")
    return is_cand, cat


CSV_COLUMNS = [
    "id", "sequence", "source_protein", "activity_type", "activity_value",
    "activity_unit", "reported_activity", "literature_doi", "evidence_note",
    "provenance", "suggested_measure_type",
]


async def fetch_candidates(conn):
    """只读 SELECT 文献层行，在 Python 侧按 unit 模式筛候选。返回 (rows, stats)。"""
    rows = await conn.fetch(
        f"SELECT id, sequence, source_protein, activity_type, activity_value, "
        f"activity_unit, reported_activity, literature_doi, evidence_note, "
        f"provenance, measure_type, needs_review "
        f"FROM {TABLE} WHERE provenance = ANY($1) ORDER BY id",
        list(LIT_PROVENANCE))
    cands, lit_unit_cat, prov_counter, mt_state = [], Counter(), Counter(), Counter()
    for r in rows:
        prov_counter[r["provenance"]] += 1
        is_cand, cat = is_candidate(r["provenance"], r["activity_unit"])
        lit_unit_cat[cat] += 1
        # 当前 DB measure_type/needs_review 状态（说明 S3a 是否已 apply）
        mt_state[(r["measure_type"], bool(r["needs_review"]))] += 1
        if is_cand:
            cands.append(r)
    stats = {
        "total_table": None,
        "literature_layer_total": len(rows),
        "literature_by_provenance": dict(prov_counter),
        "literature_unit_category": dict(lit_unit_cat),
        "literature_measure_type_state": {
            f"measure_type={k[0]!r}, needs_review={k[1]}": v for k, v in mt_state.items()},
        "candidates": len(cands),
    }
    return cands, stats


async def fetch_db_state(conn):
    """只读取全表总数 + 当前 needs_review=true 行数（供报告说明 S3a 现状）。"""
    total = await conn.fetchval(f"SELECT COUNT(*) FROM {TABLE}")
    nr = await conn.fetchval(f"SELECT COUNT(*) FROM {TABLE} WHERE needs_review=true")
    return int(total), int(nr)


def write_csv(cands):
    """写专家工作表 CSV。suggested_measure_type 列**留空**（绝不预填）。"""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with CSV_PATH.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        w.writeheader()
        for r in cands:
            w.writerow({
                "id": r["id"],
                "sequence": r["sequence"] or "",
                "source_protein": r["source_protein"] or "",
                "activity_type": r["activity_type"] or "",
                "activity_value": r["activity_value"] or "",
                "activity_unit": r["activity_unit"] or "",
                "reported_activity": r["reported_activity"] or "",
                "literature_doi": r["literature_doi"] or "",
                "evidence_note": r["evidence_note"] or "",
                "provenance": r["provenance"] or "",
                "suggested_measure_type": "",  # 待专家填，绝不预填
            })


def write_sidecar(cands):
    """写 sidecar 骨架 JSON（对齐 peptide_type whitelist 的 sidecar 风格）。

    rows.<id>.measure_type / value_unit 全 null，note 空 —— 绝不预填猜测。
    """
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rows = {
        str(r["id"]): {"measure_type": None, "value_unit": None, "note": ""}
        for r in cands
    }
    sidecar = {
        "_comment": (
            "S3b measure_type 待复核 sidecar 骨架（方案 §S3b）。本文件为**骨架**，"
            "所有 measure_type/value_unit 值均为 null、note 为空 —— 供专家逐条依据原文"
            "（reported_activity / literature_doi / evidence_note）核对后填写，"
            "**绝不预填/猜测**。结构对齐 peptide_type_code_whitelist.json 的 sidecar 风格。"),
        "dimension": "measure_type",
        "_instructions": {
            "how_to_fill": (
                "对每行回查该行 reported_activity / literature_doi / evidence_note 的文献原文，"
                "判定该 activity_value 究竟是什么度量，把 measure_type 填成下方 allowed_values 之一；"
                "value_unit 填该度量的规范单位（如 IC50→μM/mM、MIC→μg/mL、百分比→'%'）；"
                "note 可写判定依据或存疑说明。填完由并行回填流消费（本导出脚本不回填、不写库）。"),
            "allowed_values": MEASURE_TYPE_ENUM,
            "meaning": {
                "IC50": "半数抑制浓度（浓度越低越强）",
                "Ki": "抑制常数（浓度越低越强）",
                "EC50": "半数有效浓度（浓度越低越强）",
                "MIC": "最小抑菌浓度（浓度越低越强）",
                "MBC": "最小杀菌浓度（浓度越低越强）",
                "PERCENT_INHIBITION": "抑制率（%）",
                "PERCENT_SCAVENGING": "自由基清除率（%）",
                "PERCENT_PROLIFERATION": "增殖率（%）",
                "SPECIFIC_ACTIVITY": "比活性（如 IU/mg）",
                "FOLD_CHANGE": "倍数变化（fold）",
                "UNSPECIFIED": "原文确实无法判定度量类型时的诚实兜底",
            },
            "decision_basis": (
                "优先级：reported_activity 原文措辞 > literature_doi 可溯源原文 > evidence_note。"
                "unit 为裸 μM/mM 多对应 IC50/EC50/Ki（抑制/活性浓度），但**必须**由原文确认，"
                "不可因 unit 是浓度就默认填 IC50。原文只给百分比→PERCENT_*；"
                "抗菌原文→MIC/MBC。原文无从判断才填 UNSPECIFIED。"),
            "scope": (
                "本 sidecar 仅覆盖文献层（provenance∈{literature_confirmed,pubmed_audited}）"
                "且 activity_unit 无度量关键词（NULL/裸浓度）的候选行；"
                "unit 自带度量关键词的文献行与全部合成行不在此队列。"),
        },
        "rows": rows,
    }
    SIDECAR_PATH.write_text(json.dumps(sidecar, ensure_ascii=False, indent=2),
                            encoding="utf-8")


def print_report(total, nr_true, cands, stats):
    """打印统计报告：候选数 / 按 provenance / 按 unit 模式 / 可溯源数 / S3a 现状。"""
    print("=" * 68)
    print("S3b 待复核队列导出（只读）—— 统计报告")
    print("=" * 68)
    print(f"[全表] {TABLE} 总行 = {total}；当前 needs_review=true = {nr_true} 行")
    print("       （needs_review 现状反映 potency/S3a 是否已跑；本导出判定不依赖它）")

    print(f"\n[文献层] provenance∈{{literature_confirmed,pubmed_audited}} 共 "
          f"{stats['literature_layer_total']} 行")
    print("  按 provenance：")
    for prov, n in sorted(stats["literature_by_provenance"].items(),
                          key=lambda kv: (-kv[1], kv[0])):
        print(f"    {prov}: {n}")
    print("  文献层按 activity_unit 模式：")
    cat_map = {"NULL": "unit IS NULL（无单位，缺度量语义）",
               "BARE_CONC": "裸浓度 μM/mM/μg·mL-1 等（无度量关键词）",
               "HAS_METRIC": "unit 自带度量关键词（MIC/IC50/%…，非候选）",
               "OTHER": "其它非浓度/无度量关键词（少见）"}
    for cat, n in sorted(stats["literature_unit_category"].items(),
                         key=lambda kv: (-kv[1], kv[0])):
        print(f"    {cat} — {cat_map.get(cat, cat)}: {n}")
    print("  文献层当前 (measure_type, needs_review) 状态（判断 S3a 是否已 apply）：")
    for k, n in stats["literature_measure_type_state"].items():
        print(f"    {k}: {n}")

    print(f"\n[候选队列] 应交专家核对 = {stats['candidates']} 行"
          f"（文献层 + unit 无度量关键词）")
    # 候选内细分
    c_prov = Counter(r["provenance"] for r in cands)
    print("  按 provenance：")
    for prov, n in sorted(c_prov.items(), key=lambda kv: (-kv[1], kv[0])):
        print(f"    {prov}: {n}")
    c_cat = Counter(unit_category(r["activity_unit"]) for r in cands)
    print("  按 activity_unit 模式：")
    for cat in ("NULL", "BARE_CONC", "OTHER"):
        if c_cat.get(cat):
            print(f"    {cat} — {cat_map.get(cat, cat)}: {c_cat[cat]}")
    # 裸浓度细分子模式
    conc_units = Counter(
        (r["activity_unit"] or "") for r in cands
        if unit_category(r["activity_unit"]) == "BARE_CONC")
    if conc_units:
        print("    裸浓度 unit 细分：")
        for u, n in sorted(conc_units.items(), key=lambda kv: (-kv[1], kv[0])):
            print(f"      {u!r}: {n}")
    # 可溯源（有 literature_doi）
    traceable = sum(1 for r in cands if (r["literature_doi"] or "").strip())
    print(f"\n[可溯源] 候选中 literature_doi 非空 = {traceable}/{len(cands)} 行"
          f"（其余需靠 reported_activity/evidence_note 原文核对）")
    return traceable


async def main():
    conn = await asyncpg.connect(DB_DSN)
    try:
        total, nr_true = await fetch_db_state(conn)
        cands, stats = await fetch_candidates(conn)
        stats["total_table"] = total
        write_csv(cands)
        write_sidecar(cands)
        traceable = print_report(total, nr_true, cands, stats)
        print("\n[导出产物]")
        print(f"  CSV     -> {CSV_PATH}（{len(cands)} 数据行 + 表头，"
              f"suggested_measure_type 列留空待专家填）")
        print(f"  sidecar -> {SIDECAR_PATH}（{len(cands)} 个 id，measure_type/value_unit 全 null）")
        print("\n[只读声明] 本脚本仅 SELECT，未 UPDATE/INSERT 任何表，未建列/改表结构，"
              "未预填 measure_type。")
        return len(cands), traceable
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
