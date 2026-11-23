# -*- coding: utf-8 -*-
"""S3a 确定性自动回填 measure_* 列（仅 activity_unit 逐字含度量关键词的文献层行）。

背景（实测有据，见 dry-run）：
    bioactive_peptides 共 8451 行，provenance 三层：
      literature_confirmed 291 / pubmed_audited 505 / synthetic_unverified 7655。
    文献层(796 行)的 activity_unit 仅 6 种 distinct：NULL(767)、μM(15)、mg/mL(6)、
    mM(6)、'μg/mL MIC'(1)、'%DPPH@0.5mg/mL'(1)。

分流规则（方案 §4.4，严格诚实铁律）——对每行按 provenance + activity_unit 处理：
    T1 确定性回填：provenance∈{literature_confirmed, pubmed_audited} 且 activity_unit
       逐字含度量关键词：
         - 含 IC50/IC90/Ki/EC50/EC90/MIC/MBC（大小写不敏感）→ 落对应 measure_type
           + measure_source='parsed_regex'；
         - 或含 '%' + 明确底物词（DPPH/ABTS/scavenging→PERCENT_SCAVENGING、
           inhibition→PERCENT_INHIBITION、proliferation→PERCENT_PROLIFERATION）。
       同时回填 value_numeric（从 activity_value 解析前导数）、value_unit（归一）、
       assay_dose/assay_dose_unit/assay_substrate（从 '@剂量'/'%底物' 解析，无则 NULL）、
       measure_evidence。needs_review=false（确定性，无需复核）。
    T2 兜底：文献层但 unit 是裸浓度(μM/mg/mL/mM)/NULL/吃不准 →
       measure_type='UNSPECIFIED' + needs_review=true + measure_source='none'，
       绝不猜成 IC50。value_numeric（纯数值确定）可填、value_unit 可归一。
    T3 合成行(synthetic_unverified)：**整组度量字段留 NULL**、measure_source='none'、
       **不动 needs_review**。绝不填 measure_type。脚本**显式跳过并计数**（不 UPDATE）。

复用共享解析逻辑（只读，不改 activity_resolver.py）：
    通过 sys.path 引入 backend/app/services/peptide_analyzer/activity_resolver.py，
    复用其 MEASURE_PATTERNS(detect_measure_type)/单位归一(normalize_unit)/
    assay 上下文解析(parse_assay_context)/数值提取(_parse_number_from_value)。
    唯一本地增强：detect_measure_type 对 '%' 只返回泛化 'PERCENT'，本脚本按底物词
    细分为 PERCENT_SCAVENGING/INHIBITION/PROLIFERATION（方案要求的三个子类）。

非破坏 / 幂等 / 可回滚 / 控范围：
    - 只 UPDATE measure_type/value_numeric/value_unit/assay_dose/assay_dose_unit/
      assay_substrate/measure_source/measure_evidence/needs_review 九列。
    - **绝不 UPDATE potency_direction（S1 已回填，本脚本只读它做报告）**；也绝不触碰
      activity_value/activity_unit/sequence/peptide_type_code/provenance 等既有列；
      不改表结构（列由 S0 迁移建好）。
    - 幂等：目标值是 (provenance, activity_unit, activity_value) 的纯函数；apply 前逐行
      re-check 当前九列，已等于目标则跳过（重跑 0 变化）。
    - --apply 前把将改动的行(id + 旧九列值)备份到 backfill_measures_backup.json。
    - --rollback：读本备份，把本批行的九列精确还原为备份旧值（仅本批 id 集合）。

用法:
  python scripts/backfill_activity_measures.py                        # dry-run（默认）
  python scripts/backfill_activity_measures.py --apply --yes-i-know   # 写库（先备份）
  python scripts/backfill_activity_measures.py --rollback --yes-i-know # 按备份还原本批
"""
import argparse
import asyncio
import json
import re
import sys
from decimal import Decimal
from pathlib import Path

_HERE = Path(__file__).resolve().parent
_BACKEND = _HERE.parent
sys.path.insert(0, str(_BACKEND))
sys.path.insert(0, str(_BACKEND / "app" / "services" / "peptide_analyzer"))

import asyncpg  # noqa: E402
from activity_resolver import (  # noqa: E402  只读复用，不改该文件
    _parse_number_from_value,
    detect_measure_type,
    normalize_unit,
    parse_assay_context,
)

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
BACKUP = _HERE / "backfill_measures_backup.json"
TABLE = "bioactive_peptides"

# 本脚本读 + 写的九列（potency_direction 只读做报告，不在写入列里）
WRITE_COLS = (
    "measure_type", "value_numeric", "value_unit",
    "assay_dose", "assay_dose_unit", "assay_substrate",
    "measure_source", "measure_evidence", "needs_review",
)

LIT_PROVENANCE = ("literature_confirmed", "pubmed_audited")
SYNTH_PROVENANCE = "synthetic_unverified"

MEASURE_SOURCE_PARSED = "parsed_regex"
MEASURE_SOURCE_NONE = "none"

# ---- 底物关键词 → percent 子类（大小写不敏感；底物来自 parse_assay_context）----
_SCAVENGING_KW = ("dpph", "abts", "scaveng", "radical", "hydroxyl", "oh·",
                  "o2", "frap", "orac", "trolox", "清除")
_INHIBITION_KW = ("inhibit", "抑制")
_PROLIFERATION_KW = ("prolifer", "增殖")

# ---- 扩展提取源（S3a 深化）：reported_activity / evidence_note 逐字度量关键词 ----
#   背景：S3a 原版只看 activity_unit，漏掉了「unit 无关键词、但文献原文
#   (reported_activity/evidence_note) 逐字点名 MIC/IC50/...」的文献层 UNSPECIFIED 行
#   （实测 794 个 UNSPECIFIED 中有 38 行 reported_activity 含 "MIC"）。
#   这是**确定性提取**（原文逐字点名，非猜测），应补为 T1。
#
#   词边界策略：每个关键词编译成「大小写不敏感 + \b 词边界」正则，避免子串瞎碰：
#     - \bMIC\b 不会误命中含 "mic" 的蛋白名/词（如 "Mico" "microsome" 不会被 \bmic\b 命中，
#       因为后者要求 mic 前后均为非词字符；"MIC" 独立成词才命中）。
#     - \bKI\b / \bki\b（→KI）：词边界保证 "King"/"skill" 不误命中 ki。
#       注：Ki 在文献里是抑制剂常数，库内实测 IC50/IC90/EC50/EC90/Ki/MBC 命中均 0，
#       仅 MIC 38 行，故此处正则的健壮性主要防误报（宁少勿滥）。
#     - IC50/IC90/EC50/EC90 形态固定，\b 包裹即可（\bic\s*-?\s*50\b 兼容 "IC 50"/"IC-50"）。
#   % 不在此表：'%' 太泛（可能是 scavenging/inhibition/proliferation 任一），
#   且方向已由 potency_direction=HIGHER_IS_STRONGER 覆盖——按铁律不猜子类，维持 UNSPECIFIED。
_EXT_MEASURE_KEYWORDS = (
    ("IC50", re.compile(r"\bic\s*-?\s*50\b", re.I)),
    ("IC90", re.compile(r"\bic\s*-?\s*90\b", re.I)),
    ("EC50", re.compile(r"\bec\s*-?\s*50\b|\bed\s*-?\s*50\b", re.I)),
    ("EC90", re.compile(r"\bec\s*-?\s*90\b", re.I)),
    ("KI", re.compile(r"\bki\b", re.I)),
    ("MIC", re.compile(r"\bmic\b", re.I)),
    ("MBC", re.compile(r"\bmbc\b", re.I)),
)


def detect_ext_measure_type(*texts):
    """从扩展源文本（reported_activity / evidence_note）逐字/词边界匹配度量关键词。

    按特异度顺序匹配（IC50>IC90>EC50>EC90>KI>MIC>MBC），命中返回 code，无则 None。
    不含 PERCENT/'%'（太泛，不猜子类，保持 UNSPECIFIED）。
    """
    blob = " ".join(t for t in (_as_str(x) for x in texts) if t)
    if not blob:
        return None
    for code, pat in _EXT_MEASURE_KEYWORDS:
        if pat.search(blob):
            return code
    return None


def _as_str(v):
    """本地安全取字符串（None→''，去首尾空白），避免依赖 resolver 私有函数。"""
    return v.strip() if isinstance(v, str) else ("" if v is None else str(v).strip())


def _snippet(text, keyword_code, width=90):
    """截取命中关键词附近的原文片段，供 measure_evidence 留痕 + dry-run 抽样审阅。"""
    s = _as_str(text)
    if not s:
        return ""
    pat = dict((c, p) for c, p in _EXT_MEASURE_KEYWORDS).get(keyword_code)
    m = pat.search(s) if pat else None
    if not m:
        return s[:width]
    lo = max(0, m.start() - 30)
    hi = min(len(s), m.end() + 40)
    frag = s[lo:hi].replace("\n", " ")
    prefix = "…" if lo > 0 else ""
    suffix = "…" if hi < len(s) else ""
    return f"{prefix}{frag}{suffix}"


def refine_percent(unit):
    """把 detect_measure_type 命中的泛化 PERCENT 按底物词细分为三个子类。

    返回具体 code；若 '%' 无明确底物词，返回 'PERCENT'（仍属 T1，因 unit 逐字含 '%'）。
    """
    ctx = parse_assay_context(unit)
    sub = (ctx.get("substrate") or "").lower()
    if not sub:
        # 底物也可能直接写在 unit 里（'%inhibition' 被 parse_assay_context 当 substrate）
        sub = unit.lower()
    if any(k in sub for k in _SCAVENGING_KW):
        return "PERCENT_SCAVENGING"
    if any(k in sub for k in _INHIBITION_KW):
        return "PERCENT_INHIBITION"
    if any(k in sub for k in _PROLIFERATION_KW):
        return "PERCENT_PROLIFERATION"
    return "PERCENT"


def classify_row(provenance, unit, value, reported_activity=None, evidence_note=None):
    """对一行做 T1/T2/T3 分流 + 计算九列目标值。

    T1 提取源优先级（unit 最权威，逐级降级，均要求「逐字/词边界含关键词」）：
        activity_unit > reported_activity > evidence_note。
      三者都无度量关键词 → T2 兜底 UNSPECIFIED+needs_review（绝不猜）。

    返回 (tier, target_dict)：
      tier ∈ {'T1','T2','T3'}；T3 返回 (tier, None)（跳过不写）。
    target_dict 的键 = WRITE_COLS。
    """
    # T3 合成行：整组留 NULL + measure_source='none' + 不动 needs_review → 跳过
    if provenance == SYNTH_PROVENANCE:
        return "T3", None

    unit_s = unit if isinstance(unit, str) else ("" if unit is None else str(unit))
    value_s = value if isinstance(value, str) else ("" if value is None else str(value))
    ra_s = _as_str(reported_activity)
    en_s = _as_str(evidence_note)

    # 文献层：先看 unit 是否逐字含度量关键词（T1，最权威源）
    mt = detect_measure_type(unit_s)  # 只喂 unit，保证"逐字含于 activity_unit"
    if mt == "PERCENT":
        mt = refine_percent(unit_s)

    if mt:
        # T1 确定性回填（源=activity_unit）
        ctx = parse_assay_context(unit_s)
        num = _parse_number_from_value(value_s)
        vunit = normalize_unit(unit_s)
        evidence = (f"parsed from activity_unit={unit_s!r} "
                    f"(provenance={provenance})")
        return "T1", {
            "measure_type": mt,
            "value_numeric": num,
            "value_unit": vunit,
            "assay_dose": ctx.get("assay_dose"),
            "assay_dose_unit": ctx.get("assay_dose_unit"),
            "assay_substrate": ctx.get("substrate"),
            "measure_source": MEASURE_SOURCE_PARSED,
            "measure_evidence": evidence,
            "needs_review": False,
        }

    # 扩展源（S3a 深化）：unit 无关键词，但 reported_activity / evidence_note
    # 原文逐字/词边界点名了度量（如 "MIC"）→ 仍属确定性 T1，补 measure_type。
    # 只接受固定形态度量词（IC50/IC90/EC50/EC90/KI/MIC/MBC），不含 '%'（太泛不猜子类）。
    ext_mt = detect_ext_measure_type(ra_s)  # 优先 reported_activity
    ext_field = "reported_activity"
    ext_raw = ra_s
    if not ext_mt:
        ext_mt = detect_ext_measure_type(en_s)  # 其次 evidence_note
        ext_field = "evidence_note"
        ext_raw = en_s

    if ext_mt:
        num = _parse_number_from_value(value_s)
        # unit 无度量关键词（多为 NULL/裸浓度），value_unit 诚实归一（NULL→None）；
        # assay_dose/substrate 不臆测（unit 无 '@剂量'/'%底物' 上下文 → None）。
        vunit = normalize_unit(unit_s) if unit_s.strip() else None
        snippet = _snippet(ext_raw, ext_mt)
        evidence = (f"parsed from {ext_field}={snippet!r} "
                    f"(word-boundary keyword {ext_mt}; provenance={provenance})")
        return "T1", {
            "measure_type": ext_mt,
            "value_numeric": num,
            "value_unit": vunit,
            "assay_dose": None,
            "assay_dose_unit": None,
            "assay_substrate": None,
            "measure_source": MEASURE_SOURCE_PARSED,
            "measure_evidence": evidence,
            "needs_review": False,
        }

    # 文献层但 unit/reported_activity/evidence_note 全无度量关键词 → T2 兜底（绝不猜）
    num = _parse_number_from_value(value_s)
    vunit = normalize_unit(unit_s) if unit_s.strip() else None
    evidence = (f"no determinable measure keyword in activity_unit={unit_s!r} "
                f"/ reported_activity / evidence_note "
                f"(provenance={provenance}); set UNSPECIFIED+needs_review")
    return "T2", {
        "measure_type": "UNSPECIFIED",
        "value_numeric": num,
        "value_unit": vunit,
        "assay_dose": None,
        "assay_dose_unit": None,
        "assay_substrate": None,
        "measure_source": MEASURE_SOURCE_NONE,
        "measure_evidence": evidence,
        "needs_review": True,
    }


async def columns_exist(conn):
    """检查目标九列是否已存在（S0 迁移负责建列）。返回缺失列名列表。"""
    rows = await conn.fetch(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name=$1 AND column_name=ANY($2)",
        TABLE, list(WRITE_COLS))
    have = {r["column_name"] for r in rows}
    return [c for c in WRITE_COLS if c not in have]


async def scan(conn):
    """只读扫描全表，产出每行 (id, provenance, unit, value, reported_activity,
    evidence_note, potency_direction, tier, target)。"""
    rows = await conn.fetch(
        f"SELECT id, provenance, activity_value, activity_unit, "
        f"reported_activity, evidence_note, potency_direction "
        f"FROM {TABLE} ORDER BY id")
    plans = []
    for r in rows:
        prov = r["provenance"]
        unit = r["activity_unit"]
        value = r["activity_value"]
        ra = r["reported_activity"]
        en = r["evidence_note"]
        tier, target = classify_row(
            prov, unit, value,
            reported_activity=ra, evidence_note=en)
        # 记录 T1 命中源，供 dry-run 报告拆分 unit vs 扩展源
        if tier == "T1":
            if "parsed from activity_unit=" in target["measure_evidence"]:
                src = "activity_unit"
            elif "parsed from reported_activity=" in target["measure_evidence"]:
                src = "reported_activity"
            else:
                src = "evidence_note"
        else:
            src = None
        plans.append({
            "id": r["id"],
            "provenance": prov,
            "unit": unit,
            "value": value,
            "reported_activity": ra,
            "evidence_note": en,
            "potency_direction": r["potency_direction"],
            "tier": tier,
            "t1_source": src,
            "target": target,
        })
    return len(rows), plans


def _fmt(v):
    """打印用：None→'NULL'，Decimal/float 去尾零。"""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, (Decimal, float)):
        s = f"{float(v):.6f}".rstrip("0").rstrip(".")
        return s
    return str(v)


def print_report(total, plans, current_map, dry_run):
    """打印 T1/T2/T3 计数 + 各 measure_type 分布 + 抽样 + 列保护确认。"""
    mode = "dry-run" if dry_run else "APPLY"
    print(f"=== S3a 回填 measure_* （{mode}）===")
    print(f"[范围] {TABLE} 总行={total}。")

    t1 = [p for p in plans if p["tier"] == "T1"]
    t2 = [p for p in plans if p["tier"] == "T2"]
    t3 = [p for p in plans if p["tier"] == "T3"]
    # T1 按命中源拆分：unit（原 S3a）vs 扩展源（reported_activity/evidence_note，本轮新增）
    t1_unit = [p for p in t1 if p.get("t1_source") == "activity_unit"]
    t1_ext = [p for p in t1 if p.get("t1_source") in ("reported_activity", "evidence_note")]
    t1_ext_ra = [p for p in t1 if p.get("t1_source") == "reported_activity"]
    t1_ext_en = [p for p in t1 if p.get("t1_source") == "evidence_note"]

    print("\n[T1/T2/T3 计数]")
    print(f"  T1 确定性回填(逐字/词边界含度量关键词) : {len(t1)} 行  (measure_source=parsed_regex)")
    print(f"    ├ 源=activity_unit（原 S3a，保留）      : {len(t1_unit)} 行")
    print(f"    └ 源=扩展(reported_activity/evidence_note，本轮新增): {len(t1_ext)} 行"
          f"  [reported_activity={len(t1_ext_ra)}, evidence_note={len(t1_ext_en)}]")
    print(f"  T2 兜底 UNSPECIFIED+needs_review     : {len(t2)} 行  (文献层三源均无度量关键词)")
    print(f"  T3 合成行跳过(留 NULL,不填,不动 nr)  : {len(t3)} 行  (synthetic_unverified)")
    print(f"  合计 = {len(t1)+len(t2)+len(t3)}")

    # provenance 校验（与已知事实核对）
    prov_count = {}
    for p in plans:
        prov_count[p["provenance"]] = prov_count.get(p["provenance"], 0) + 1
    print("\n[provenance 校验] 期望 lit=796 (literature291+pubmed505) / syn=7655：")
    for k in sorted(prov_count):
        print(f"    {k}: {prov_count[k]}")

    # T1 按 measure_type 分组
    print(f"\n[T1 各 measure_type 分布] （共 {len(t1)} 行）：")
    if not t1:
        print("  （无）—— 文献层无 unit 逐字含度量关键词的行。")
    mt_count = {}
    for p in t1:
        mt_count[p["target"]["measure_type"]] = mt_count.get(
            p["target"]["measure_type"], 0) + 1
    for mt, n in sorted(mt_count.items(), key=lambda kv: (-kv[1], kv[0])):
        print(f"    {mt}: {n} 行")

    # T1 全量明细（行数很少，逐行列出供审）
    if t1:
        print("\n[T1 全量明细] 每行 命中源→目标九列：")
        for p in t1:
            t = p["target"]
            src = p.get("t1_source")
            src_label = ("activity_unit(原S3a)" if src == "activity_unit"
                         else f"{src}(扩展新增)")
            print(f"  id={p['id']} prov={p['provenance']}  命中源={src_label}")
            print(f"    activity_unit={p['unit']!r}  activity_value={p['value']!r}")
            if src != "activity_unit":
                # 扩展源：额外打印命中的原文片段（matched 字段 + 原文）
                raw = (p.get("reported_activity") if src == "reported_activity"
                       else p.get("evidence_note"))
                print(f"    {src}原文={_fmt(raw)!r}")
            print(f"    -> measure_type={t['measure_type']}  "
                  f"value_numeric={_fmt(t['value_numeric'])}  "
                  f"value_unit={_fmt(t['value_unit'])}")
            print(f"       assay_dose={_fmt(t['assay_dose'])}  "
                  f"assay_dose_unit={_fmt(t['assay_dose_unit'])}  "
                  f"assay_substrate={_fmt(t['assay_substrate'])}")
            print(f"       measure_source={t['measure_source']}  "
                  f"needs_review={t['needs_review']}")
            print(f"       measure_evidence={t['measure_evidence']!r}")

    # T2 抽样 + 子分布
    print(f"\n[T2 抽样] 文献层裸浓度/NULL unit → UNSPECIFIED+needs_review"
          f"（共 {len(t2)} 行，列前 12）：")
    t2_with_num = [p for p in t2 if p["target"]["value_numeric"] is not None]
    t2_null_unit = [p for p in t2 if not (p["unit"] or "").strip()]
    print(f"  其中：value_numeric 可填(有前导数) {len(t2_with_num)} 行；"
          f"unit 为 NULL/空 {len(t2_null_unit)} 行。")
    shown = 0
    for p in t2:
        t = p["target"]
        print(f"  id={p['id']} prov={p['provenance'][:12]:12s} unit={p['unit']!r} "
              f"value={p['value']!r} -> mt=UNSPECIFIED num={_fmt(t['value_numeric'])} "
              f"vunit={_fmt(t['value_unit'])} needs_review=True")
        shown += 1
        if shown >= 12:
            break
    if len(t2) > 12:
        print(f"  …（其余 {len(t2)-12} 行同规则，略）")

    # T2 各 value_unit 分布（裸浓度归一结果）
    t2_vunit = {}
    for p in t2:
        vu = p["target"]["value_unit"] or "NULL"
        t2_vunit[vu] = t2_vunit.get(vu, 0) + 1
    print("\n[T2 value_unit 分布]（裸浓度归一，UNSPECIFIED 不猜度量）：")
    for vu, n in sorted(t2_vunit.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        print(f"    {vu}: {n} 行")

    # T3 校验：确认合成行当前 measure 字段确实干净（应全 NULL）
    print("\n[T3 合成行现状校验] 抽查 synthetic_unverified 的 measure_type/"
          "measure_source 当前值分布（应全 NULL/none，确认跳过安全）：")
    if current_map is not None:
        syn_ids = {p["id"] for p in t3}
        cur_mt = {}
        cur_src = {}
        for pid in syn_ids:
            cm = current_map.get(pid)
            if cm is None:
                continue
            cur_mt[cm["measure_type"]] = cur_mt.get(cm["measure_type"], 0) + 1
            cur_src[cm["measure_source"]] = cur_src.get(cm["measure_source"], 0) + 1
        print(f"    当前 measure_type 分布: {dict(sorted(cur_mt.items(), key=lambda x: str(x[0])))}")
        print(f"    当前 measure_source 分布: {dict(sorted(cur_src.items(), key=lambda x: str(x[0])))}")
    else:
        print("    （目标列未建，跳过现状校验）")

    # potency_direction 只读确认（不碰）
    print("\n[potency_direction 只读确认] 本脚本绝不 UPDATE 该列（S1 已回填），"
          "仅读取做交叉报告：")
    if current_map is not None and plans and "potency_direction" in plans[0]:
        pd_count = {}
        for p in plans:
            pd_count[p["potency_direction"]] = pd_count.get(p["potency_direction"], 0) + 1
        for k in sorted(pd_count, key=lambda x: str(x)):
            print(f"    {k}: {pd_count[k]} 行（现状，不改动）")

    # 写入计划
    if current_map is not None:
        to_write = []
        for p in plans:
            if p["tier"] == "T3":
                continue
            cur = current_map.get(p["id"], {})
            tgt = p["target"]
            if any(cur.get(c) != tgt[c] for c in WRITE_COLS):
                to_write.append(p)
        print(f"\n[写入计划] 将 UPDATE {len(to_write)} 行"
              f"（T1+T2 中尚未等于目标的；其余已幂等跳过）。T3 {len(t3)} 行不写。")
    else:
        to_write = [p for p in plans if p["tier"] in ("T1", "T2")]
        print("\n[写入计划] 目标列当前不存在（S0 未跑）：dry-run 仅只读预分类。")

    print("\n[列保护确认] 只 UPDATE 九列：measure_type/value_numeric/value_unit/")
    print("  assay_dose/assay_dose_unit/assay_substrate/measure_source/measure_evidence/")
    print("  needs_review。**不碰 potency_direction**（S1 已填，仅读）；不碰 activity_value/")
    print("  activity_unit/sequence/peptide_type_code/provenance 等既有列；不改表结构。")
    print("  合成行(T3)整组留 NULL、绝不填 measure_type；裸 μM/NULL 一律 UNSPECIFIED+")
    print("  needs_review，绝不猜成 IC50。")
    return to_write


async def backup(plans):
    """apply 前备份将改动行的旧九列值（供 --rollback 精确还原）。"""
    data = {
        "note": "backfill_activity_measures.py apply 前备份（供 --rollback 精确还原九列）",
        "updated": [
            {"id": p["id"], "old": {c: p["old"][c] for c in WRITE_COLS}}
            for p in plans
        ],
    }
    BACKUP.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str),
                      encoding="utf-8")
    print(f"\n[BACKUP] 将改动行的旧九列值 -> {BACKUP.name}（{len(plans)} 行）")


async def apply(conn, write_plans):
    """逐行幂等 re-check 后 UPDATE 九列。"""
    applied = 0
    for p in write_plans:
        cur = await conn.fetchrow(
            f"SELECT {', '.join(WRITE_COLS)} FROM {TABLE} WHERE id=$1", p["id"])
        if cur is None:
            continue
        # 幂等 re-check：当前九列仍等于规划时旧值才写（防并发漂移）
        drifted = any(cur[c] != p["old"][c] for c in WRITE_COLS)
        if drifted:
            print(f"  [SKIP-DRIFT] id={p['id']} 当前九列已变，跳过（幂等/防误改）")
            continue
        t = p["target"]
        await conn.execute(
            f"UPDATE {TABLE} SET "
            "measure_type=$2, value_numeric=$3, value_unit=$4, "
            "assay_dose=$5, assay_dose_unit=$6, assay_substrate=$7, "
            "measure_source=$8, measure_evidence=$9, needs_review=$10 "
            "WHERE id=$1",
            p["id"], t["measure_type"], t["value_numeric"], t["value_unit"],
            t["assay_dose"], t["assay_dose_unit"], t["assay_substrate"],
            t["measure_source"], t["measure_evidence"], t["needs_review"])
        applied += 1
        if applied <= 20:
            print(f"  [APPLY] id={p['id']} tier={p['tier']} -> measure_type="
                  f"{t['measure_type']}, needs_review={t['needs_review']}")
    print(f"\n[APPLY] 实际改动 {applied}/{len(write_plans)} 行；备份 -> {BACKUP.name}")
    print("[APPLY] 只 UPDATE 九列 measure_*，potency_direction 及其它列未触碰；"
          "合成行未写。")


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("updated", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    missing = await columns_exist(conn)
    if missing:
        print(f"[ROLLBACK] 拒绝：目标列缺失 {missing}，请先跑 S0 迁移。绝不建列。")
        sys.exit(4)
    n = 0
    for e in entries:
        old = e["old"]
        res = await conn.fetchval(
            f"UPDATE {TABLE} SET "
            "measure_type=$2, value_numeric=$3, value_unit=$4, "
            "assay_dose=$5, assay_dose_unit=$6, assay_substrate=$7, "
            "measure_source=$8, measure_evidence=$9, needs_review=$10 "
            "WHERE id=$1 RETURNING id",
            e["id"], old["measure_type"], old["value_numeric"], old["value_unit"],
            old["assay_dose"], old["assay_dose_unit"], old["assay_substrate"],
            old["measure_source"], old["measure_evidence"], old["needs_review"])
        if res is not None:
            n += 1
    print(f"[ROLLBACK] 已还原本批 {n}/{len(entries)} 行的九列为备份旧值（仅本批 id）。")


def _dec(v):
    """asyncpg 取出的 NUMERIC→Decimal/None，供备份/比较统一。"""
    return v


async def _run(dry_run):
    conn = await asyncpg.connect(DB_DSN)
    try:
        missing = await columns_exist(conn)
        total, plans = await scan(conn)
        current_map = None
        if missing:
            print(f"[S0 前置缺失] 目标列尚未创建：{missing}。")
            print("  → 请先跑 S0 迁移建列（measure_* 九列）。本脚本绝不自己建列。")
            print("  → 以下为只读预分类报告。")
            if not dry_run:
                print("[REFUSING] 目标列不存在，--apply 已拒绝（先跑 S0 迁移）。")
                sys.exit(4)
        else:
            rows = await conn.fetch(
                f"SELECT id, {', '.join(WRITE_COLS)} FROM {TABLE}")
            current_map = {r["id"]: {c: _dec(r[c]) for c in WRITE_COLS}
                           for r in rows}

        # 组装 write_plans（T1/T2 且与当前不同的行），附 old 值供幂等/备份
        write_plans = []
        for p in plans:
            if p["tier"] == "T3":
                continue
            old = current_map.get(p["id"]) if current_map else None
            if old is None:
                old = {c: None for c in WRITE_COLS}
            p["old"] = old
            tgt = p["target"]
            if any(old[c] != tgt[c] for c in WRITE_COLS):
                write_plans.append(p)

        print_report(total, plans, current_map, dry_run)

        if dry_run:
            print(f"\n[dry-run] 未写库、未落盘备份。将改动 {len(write_plans)} 行。")
            print("确认后执行：")
            print("  python scripts/backfill_activity_measures.py --apply --yes-i-know")
            return
        await backup(write_plans)
        await apply(conn, write_plans)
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
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批九列")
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
