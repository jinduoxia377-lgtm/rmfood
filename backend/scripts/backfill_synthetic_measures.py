# -*- coding: utf-8 -*-
"""S3c 合成层(synthetic_unverified)诚实回填 value_numeric/value_unit + 逐字点名的 measure_type。

背景（实测有据，见 dry-run / _probe）：
    bioactive_peptides 共 8451 行，其中合成层 provenance='synthetic_unverified' 7655 行。
    合成层现状：value_numeric 全 NULL(7655)、value_unit 全 NULL(7655)、measure_type 全
    NULL(7655)。但 activity_value 7655/7655 含前导数、activity_unit 7655/7655 全非空。
    potency_direction 已 100% 覆盖全表（另一脚本 S1 已回填），本脚本**绝不碰它**。
    文献层(literature/pubmed)由 S3a backfill_activity_measures.py 负责，本脚本**绝不碰**。

任务（方案 §4.4 合成层分流，严格诚实铁律）——对合成层 7655 行确定性回填：

    T-A 确定性 value 归一（全部 7655 行）：
        value_numeric ← 解析 activity_value 前导数（'28.0'→28.0、'5.0±0.3'→5.0，取前导数）。
        value_unit    ← 归一 activity_unit（复用 resolver.normalize_unit：μ/µ→u、μM→uM、
                        μg/mL→ug/mL、%→% 等）。
        **measure_type 仍留 NULL**（合成行无文献证据，绝不猜实验语义——activity_type='ACE
          inhibitory' ≠ IC50）、**measure_source 仍 'none'**。

    T-B 诚实 measure_type 回填（仅 activity_unit 逐字含度量关键词的行，实测 MIC 608 +
        IC50 3 = 611 行）：
        词边界匹配（大小写不敏感，除 KI）：
            \bMIC\b→MIC、\bIC\\s*-?\\s*50\b→IC50、\bEC\\s*-?\\s*50\b|\bED\\s*-?\\s*50\b→EC50、
            \bMBC\b→MBC、\bIC\\s*-?\\s*90\b→IC90、\bEC\\s*-?\\s*90\b→EC90、\bKi\b|\bKI\b→KI。
        这些行 activity_unit **逐字点名了度量**（如 'μg/mL MIC' 明确是 MIC；'mM COX-2 IC50'
        明确是 IC50）——属**确定性提取不是猜**。按文献层 T1 同规则回填：
            measure_type=对应 code + measure_source='parsed_regex' +
            measure_evidence='parsed from activity_unit=… (synthetic, word-boundary keyword …)'。
        value_numeric/value_unit 同 T-A 一并填。

    无度量关键词的合成行（约 7655-611 = 7044 行）measure_type **仍 NULL、绝不猜**
    （哪怕 activity_type='ACE inhibitory' 也不等于 IC50）。

词边界策略（避免误命中）：
    每个关键词编译成「\b 词边界 + 大小写不敏感（KI 除外）」正则：
      - \bMIC\b 只在 'MIC' 前后均为非词字符时命中；'Antimicrobial'(mic 在词中，前为字母)、
        'microsome'、'micro' 均**不**命中；'μg/mL MIC'(MIC 独立成词)才命中。
      - \bMBC\b 同理，'antibiotic' 不命中。
      - IC50/IC90/EC50/EC90 形态固定，\b 包裹 + \\s*-?\\s* 兼容 'IC 50'/'IC-50'。
      - KI 特例用**大小写敏感** \bKi\b|\bKI\b：大小写不敏感的 \bki\b 会误命中 'skill'/
        'King'/'Kiwi' 等普通词；Ki(抑制剂常数)/KI 形态固定，敏感匹配宁少勿滥。
      - 特异度顺序 IC50>IC90>EC50>EC90>KI>MIC>MBC，命中即返回（一单位极少同时含两个度量词；
        实测合成层 MIC 608 / IC50 3 无重叠）。'%' 太泛（scavenging/inhibition/proliferation
        任一），**不**在此表 → 维持 measure_type=NULL（方向已由 potency_direction 覆盖）。

非破坏 / 幂等 / 可回滚 / 控范围：
    - 只 UPDATE 五列：value_numeric/value_unit/measure_type/measure_source/measure_evidence。
    - **绝不 UPDATE potency_direction（S1 已填，本脚本只读它做报告）**；绝不触碰
      activity_value/activity_unit/sequence/peptide_type_code/provenance/needs_review/
      assay_dose/assay_dose_unit/assay_substrate 等列；不改表结构（列由 S0 迁移建好）。
    - 范围：只处理 provenance='synthetic_unverified'（SQL 硬过滤）；文献层 796 行物理不可达。
    - 幂等：目标值是 (activity_value, activity_unit) 的纯函数；apply 前逐行 re-check 当前五列，
      已等于目标则跳过（重跑 0 变化）。
    - --apply 前把将改动的行(id + 旧五列值)备份到 backfill_synthetic_backup.json。
    - --rollback：读本备份，把本批行的五列精确还原为备份旧值（仅本批 id 集合）。

用法:
  python scripts/backfill_synthetic_measures.py                         # dry-run（默认）
  python scripts/backfill_synthetic_measures.py --apply --yes-i-know    # 写库（先备份）
  python scripts/backfill_synthetic_measures.py --rollback --yes-i-know # 按备份还原本批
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
    normalize_unit,
)

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
BACKUP = _HERE / "backfill_synthetic_backup.json"
TABLE = "bioactive_peptides"

# 本脚本读 + 写的五列（potency_direction 只读做报告；assay_*/needs_review 不碰）
WRITE_COLS = (
    "value_numeric", "value_unit", "measure_type", "measure_source", "measure_evidence",
)

SYNTH_PROVENANCE = "synthetic_unverified"
MEASURE_SOURCE_PARSED = "parsed_regex"
MEASURE_SOURCE_NONE = "none"

# ---- 度量关键词（词边界；仅 activity_unit 逐字点名才回填 measure_type）----
#   特异度顺序：IC50>IC90>EC50>EC90>KI>MIC>MBC（先特异后泛化；一单位极少同时含两个度量词）。
#   KI 用大小写敏感（\bKi\b|\bKI\b）避免 \bki\b 误命中 skill/King/Kiwi；其余大小写不敏感。
_MEASURE_KEYWORDS = (
    ("IC50", re.compile(r"\bic\s*-?\s*50\b", re.I)),
    ("IC90", re.compile(r"\bic\s*-?\s*90\b", re.I)),
    ("EC50", re.compile(r"\bec\s*-?\s*50\b|\bed\s*-?\s*50\b", re.I)),
    ("EC90", re.compile(r"\bec\s*-?\s*90\b", re.I)),
    ("KI", re.compile(r"\bKi\b|\bKI\b")),  # 大小写敏感！
    ("MIC", re.compile(r"\bmic\b", re.I)),
    ("MBC", re.compile(r"\bmbc\b", re.I)),
)


def detect_measure_keyword(unit):
    """对 activity_unit 做词边界度量关键词匹配（逐字点名才算）。

    命中返回 (code, 正则)；无命中返回 (None, None)。'%' 太泛不在此表（不猜子类）。
    """
    u = unit if isinstance(unit, str) else ("" if unit is None else str(unit))
    if not u.strip():
        return None, None
    for code, pat in _MEASURE_KEYWORDS:
        if pat.search(u):
            return code, pat
    return None, None


def classify_row(value, unit):
    """对一行合成记录算五列目标值。返回 (has_measure, target_dict)。

    has_measure=True  → T-B：unit 逐字点名度量，回填 measure_type+parsed_regex。
    has_measure=False → T-A：只填 value_numeric/value_unit，measure_type=NULL、source='none'。
    target_dict 的键 = WRITE_COLS。
    """
    unit_s = unit if isinstance(unit, str) else ("" if unit is None else str(unit))
    value_s = value if isinstance(value, str) else ("" if value is None else str(value))

    num = _parse_number_from_value(value_s)
    vunit = normalize_unit(unit_s) if unit_s.strip() else None
    code, _pat = detect_measure_keyword(unit_s)

    if code:
        evidence = (f"parsed from activity_unit={unit_s!r} "
                    f"(synthetic, word-boundary keyword {code})")
        return True, {
            "value_numeric": num,
            "value_unit": vunit,
            "measure_type": code,
            "measure_source": MEASURE_SOURCE_PARSED,
            "measure_evidence": evidence,
        }

    # T-A：无度量关键词 → 绝不猜 measure_type，留 NULL
    return False, {
        "value_numeric": num,
        "value_unit": vunit,
        "measure_type": None,
        "measure_source": MEASURE_SOURCE_NONE,
        "measure_evidence": None,
    }


async def columns_exist(conn):
    """检查目标五列是否已存在（S0 迁移负责建列）。返回缺失列名列表。"""
    rows = await conn.fetch(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name=$1 AND column_name=ANY($2)",
        TABLE, list(WRITE_COLS))
    have = {r["column_name"] for r in rows}
    return [c for c in WRITE_COLS if c not in have]


async def load_allowed_codes(conn):
    """读受控词表合法 code（value_unit/measure_type 有 FK），供 dry-run 预检 + apply 守卫。"""
    vu = await conn.fetch("SELECT code FROM peptide_value_units")
    mt = await conn.fetch("SELECT code FROM peptide_measure_types")
    return ({r["code"] for r in vu}, {r["code"] for r in mt})


async def scan(conn):
    """只读扫描合成层，产出每行 (id, activity_value, activity_unit, potency_direction,
    has_measure, target)。"""
    rows = await conn.fetch(
        f"SELECT id, activity_value, activity_unit, potency_direction "
        f"FROM {TABLE} WHERE provenance=$1 ORDER BY id",
        SYNTH_PROVENANCE)
    plans = []
    for r in rows:
        has_measure, target = classify_row(r["activity_value"], r["activity_unit"])
        plans.append({
            "id": r["id"],
            "value": r["activity_value"],
            "unit": r["activity_unit"],
            "potency_direction": r["potency_direction"],
            "has_measure": has_measure,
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
        return f"{float(v):.6f}".rstrip("0").rstrip(".")
    return str(v)


def _dec(v):
    """asyncpg 取出的 NUMERIC→Decimal/None，供备份/比较统一。"""
    return v


def print_report(total, plans, current_map, allowed_vu, allowed_mt, dry_run):
    """打印 T-A/T-B 计数 + measure_type 分布 + value_unit 分布 + 抽样 + 列保护确认。"""
    mode = "dry-run" if dry_run else "APPLY"
    print(f"=== S3c 合成层诚实回填 measure/value（{mode}）===")
    print(f"[范围] {TABLE} provenance={SYNTH_PROVENANCE} 共 {total} 行"
          f"（SQL 硬过滤，文献层 796 行物理不可达）。")

    tb = [p for p in plans if p["has_measure"]]
    ta = [p for p in plans if not p["has_measure"]]

    print("\n[T-A/T-B 计数]")
    print(f"  T-A 确定性 value 归一(全合成行)        : {len(ta)+len(tb)} 行"
          f"  (value_numeric+value_unit；measure_type 留 NULL)")
    print(f"    ├ 其中 unit 逐字点名度量 → 升级 T-B  : {len(tb)} 行"
          f"  (额外回填 measure_type+parsed_regex)")
    print(f"    └ 纯 value 归一、measure_type 仍 NULL : {len(ta)} 行  (绝不猜度量)")
    print(f"  合计 = {len(ta)+len(tb)} (= 合成层总行数 {total})")

    # T-B 按 measure_type 分组
    print(f"\n[T-B 各 measure_type 分布]（共 {len(tb)} 行，源=activity_unit 逐字点名）：")
    if not tb:
        print("  （无）")
    mt_count = {}
    for p in tb:
        mt_count[p["target"]["measure_type"]] = mt_count.get(
            p["target"]["measure_type"], 0) + 1
    for mt, n in sorted(mt_count.items(), key=lambda kv: (-kv[1], kv[0])):
        print(f"    {mt}: {n} 行")

    # 仍 measure_type=NULL 行数（= T-A）
    print(f"\n[仍 measure_type=NULL 行数] {len(ta)} 行"
          f"（合成层无度量关键词，绝不猜；含 activity_type='ACE inhibitory' 等也不填）。")

    # value_unit 分布（T-A+T-B 全体归一结果）
    vunit_dist = {}
    for p in plans:
        vu = p["target"]["value_unit"] or "NULL"
        vunit_dist[vu] = vunit_dist.get(vu, 0) + 1
    print("\n[value_unit 分布]（normalize_unit 归一，全 7655 行）：")
    for vu, n in sorted(vunit_dist.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        flag = "" if (vu == "NULL" or vu in allowed_vu) else "  <-- ⚠ 非受控 code，apply 会被 FK 拒"
        print(f"    {vu}: {n} 行{flag}")

    # value_numeric 可填性
    num_ok = sum(1 for p in plans if p["target"]["value_numeric"] is not None)
    print(f"\n[value_numeric 可填(有前导数)] {num_ok}/{total} 行"
          f"（解析 activity_value 前导数，非猜）。")

    # T-B 抽样（611 行较多，列前 15 行；先 MIC 后 IC50，覆盖两种形态）
    if tb:
        print(f"\n[T-B 抽样] activity_unit 逐字点名度量（共 {len(tb)} 行，列前 15 行，"
              f"先 MIC 后 IC50）：")
        mic_rows = [p for p in tb if p["target"]["measure_type"] != "IC50"]
        ic50_rows = [p for p in tb if p["target"]["measure_type"] == "IC50"]
        for p in mic_rows[:12] + ic50_rows[:3]:
            t = p["target"]
            print(f"  id={p['id']}  activity_unit={p['unit']!r}  activity_value={p['value']!r}")
            print(f"    -> measure_type={t['measure_type']}  "
                  f"value_numeric={_fmt(t['value_numeric'])}  "
                  f"value_unit={_fmt(t['value_unit'])}")
            print(f"       measure_source={t['measure_source']}  "
                  f"measure_evidence={t['measure_evidence']!r}")

    # T-A 抽样（覆盖各 value_unit 形态，尤其 'μg/mL MIC' 的 unit 剥度量词、'μM TEAC'、'%' 带 @）
    print("\n[T-A 抽样] 纯 value 归一（列 15 行，覆盖 μM / %…@剂量 / μg/mL / IU/mg / μM TEAC 等）：")
    seen_forms = set()
    shown = 0
    for p in ta:
        t = p["target"]
        vu = t["value_unit"] or "NULL"
        key = vu
        if key in seen_forms and shown >= 15:
            continue
        seen_forms.add(key)
        print(f"  id={p['id']}  unit={p['unit']!r}  value={p['value']!r} "
              f"-> num={_fmt(t['value_numeric'])} vunit={vu!r} mt=NULL")
        shown += 1
        if shown >= 15:
            break
    if len(ta) > shown:
        print(f"  …（其余 {len(ta)-shown} 行同规则，略）")

    # potency_direction 只读确认（不碰）
    print("\n[potency_direction 只读确认] 本脚本绝不 UPDATE 该列（S1 已填），仅读取做交叉报告：")
    pd_count = {}
    for p in plans:
        pd_count[p["potency_direction"]] = pd_count.get(p["potency_direction"], 0) + 1
    for k in sorted(pd_count, key=lambda x: str(x)):
        print(f"    {k}: {pd_count[k]} 行（现状，不改动）")

    # 写入计划
    if current_map is not None:
        to_write = []
        for p in plans:
            cur = current_map.get(p["id"], {})
            tgt = p["target"]
            if any(cur.get(c) != tgt[c] for c in WRITE_COLS):
                to_write.append(p)
        print(f"\n[写入计划] 将 UPDATE {len(to_write)} 行"
              f"（五列尚未等于目标的；其余已幂等跳过）。")
    else:
        to_write = list(plans)
        print("\n[写入计划] 目标列当前不存在（S0 未跑）：dry-run 仅只读预分类。")

    # FK 预检
    mt_bad = [p for p in tb if p["target"]["measure_type"] not in allowed_mt]
    vu_bad = [p for p in plans
              if p["target"]["value_unit"] is not None
              and p["target"]["value_unit"] not in allowed_vu]
    print("\n[FK 预检] measure_type/value_unit 为受控 FK，预检目标值是否均在受控词表内：")
    print(f"    measure_type 越界: {len(mt_bad)} 行（受控="
          f"{sorted(allowed_mt)}）")
    print(f"    value_unit   越界: {len(vu_bad)} 行（受控="
          f"{sorted(allowed_vu)}）")
    if mt_bad or vu_bad:
        print("    ⚠ 存在越界值，--apply 会被 FK 拒；请先扩词表（不在本脚本范围）。")

    print("\n[列保护确认] 只 UPDATE 五列：value_numeric/value_unit/measure_type/"
          "measure_source/measure_evidence。")
    print("  **不碰 potency_direction**（S1 已填，仅读）；不碰 activity_value/activity_unit/")
    print("  sequence/peptide_type_code/provenance/needs_review/assay_* 等列；不改表结构。")
    print("  合成行无度量关键词绝不猜 measure_type（ACE inhibitory ≠ IC50）；")
    print("  仅 unit 逐字点名(MIC/IC50/…)才确定性回填；'%' 太泛不猜子类，维持 NULL。")
    return to_write


async def backup(write_plans):
    """apply 前备份将改动行的旧五列值（供 --rollback 精确还原）。"""
    data = {
        "note": "backfill_synthetic_measures.py apply 前备份（供 --rollback 精确还原五列）",
        "updated": [
            {"id": p["id"], "old": {c: _dec(p["old"][c]) for c in WRITE_COLS}}
            for p in write_plans
        ],
    }
    BACKUP.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str),
                      encoding="utf-8")
    print(f"\n[BACKUP] 将改动行的旧五列值 -> {BACKUP.name}（{len(write_plans)} 行）")


async def apply(conn, write_plans):
    """逐行幂等 re-check 后 UPDATE 五列。"""
    applied = 0
    for p in write_plans:
        cur = await conn.fetchrow(
            f"SELECT {', '.join(WRITE_COLS)} FROM {TABLE} WHERE id=$1", p["id"])
        if cur is None:
            continue
        drifted = any(cur[c] != p["old"][c] for c in WRITE_COLS)
        if drifted:
            print(f"  [SKIP-DRIFT] id={p['id']} 当前五列已变，跳过（幂等/防误改）")
            continue
        t = p["target"]
        await conn.execute(
            f"UPDATE {TABLE} SET "
            "value_numeric=$2, value_unit=$3, measure_type=$4, "
            "measure_source=$5, measure_evidence=$6 "
            "WHERE id=$1",
            p["id"], t["value_numeric"], t["value_unit"], t["measure_type"],
            t["measure_source"], t["measure_evidence"])
        applied += 1
        if applied <= 20:
            print(f"  [APPLY] id={p['id']} has_measure={p['has_measure']} -> "
                  f"measure_type={t['measure_type']}, value_unit={t['value_unit']}, "
                  f"value_numeric={_fmt(t['value_numeric'])}")
    print(f"\n[APPLY] 实际改动 {applied}/{len(write_plans)} 行；备份 -> {BACKUP.name}")
    print("[APPLY] 只 UPDATE 五列 value_*/measure_*，potency_direction 及其它列未触碰；"
          "文献层未触碰。")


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
            "value_numeric=$2, value_unit=$3, measure_type=$4, "
            "measure_source=$5, measure_evidence=$6 "
            "WHERE id=$1 RETURNING id",
            e["id"], old["value_numeric"], old["value_unit"], old["measure_type"],
            old["measure_source"], old["measure_evidence"])
        if res is not None:
            n += 1
    print(f"[ROLLBACK] 已还原本批 {n}/{len(entries)} 行的五列为备份旧值（仅本批 id）。")


async def _run(dry_run):
    conn = await asyncpg.connect(DB_DSN)
    try:
        missing = await columns_exist(conn)
        total, plans = await scan(conn)
        allowed_vu, allowed_mt = await load_allowed_codes(conn)
        current_map = None
        if missing:
            print(f"[S0 前置缺失] 目标列尚未创建：{missing}。")
            print("  → 请先跑 S0 迁移建列（value_*/measure_* 列）。本脚本绝不自己建列。")
            print("  → 以下为只读预分类报告。")
            if not dry_run:
                print("[REFUSING] 目标列不存在，--apply 已拒绝（先跑 S0 迁移）。")
                sys.exit(4)
        else:
            rows = await conn.fetch(
                f"SELECT id, {', '.join(WRITE_COLS)} FROM {TABLE} WHERE provenance=$1",
                SYNTH_PROVENANCE)
            current_map = {r["id"]: {c: _dec(r[c]) for c in WRITE_COLS}
                           for r in rows}

        write_plans = []
        for p in plans:
            old = current_map.get(p["id"]) if current_map else None
            if old is None:
                old = {c: None for c in WRITE_COLS}
            p["old"] = old
            tgt = p["target"]
            if any(old[c] != tgt[c] for c in WRITE_COLS):
                write_plans.append(p)

        print_report(total, plans, current_map, allowed_vu, allowed_mt, dry_run)

        if dry_run:
            print(f"\n[dry-run] 未写库、未落盘备份。将改动 {len(write_plans)} 行。")
            print("确认后执行：")
            print("  python scripts/backfill_synthetic_measures.py --apply --yes-i-know")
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
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批五列")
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
