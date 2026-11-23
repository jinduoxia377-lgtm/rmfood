# -*- coding: utf-8 -*-
"""规范化 bioactive_peptides.activity_value 的脏格式 + 标记越界 % 数据（数据卫生）。

背景（审计团队实测，全部有据）：
    bioactive_peptides 共 8451 行。其中：
    A) 5 行脏 activity_value（全为 literature_confirmed 最高价值数据）：
       - 4 行「均值±SD」：如 10.54±1.38（unit=μM）。→ value 规范成纯数值，
         不确定度(SD) 追加记入 evidence_note，unit 不变。
       - 1 行「度量前缀+单位塞进值」：IC50=233.178 uM（unit=NULL）。→ 去前缀，
         value=233.178，unit 由 NULL 补成 μM（uM→μM 归一），前缀信息记入 evidence_note。
    B) 392 行 % 类 unit 的 value 越界 [0,100]（实为倍数被错标 %）：
       只在 evidence_note 追加「待复核」标记，绝不 UPDATE activity_value 本身，
       绝不猜原意。

绝不猜（诚实边界）：
    - A) 的 ±SD 分离 / 去 IC50 前缀 是**确定性正则**（有显式证据确定度量），可自动改。
    - B) 越界 % 只标记，绝不改数值、绝不猜原意（原值是倍数还是别的，交专家复核）。

非破坏 / 幂等 / 可回滚 / 控范围：
    - 只 UPDATE activity_value / activity_unit / evidence_note 三列。
    - 绝不 UPDATE sequence / peptide_type_code / provenance / activity_type /
      literature_doi 等任何其它列；不改表结构（不加列）。
    - 幂等：已规范化(纯数值+标记已在 note)或已标记过的行重跑 0 变化（先查当前值，相同则跳过）。
    - --apply 前把将改动的行（id + 旧三列值）备份到 normalize_activity_backup.json。
    - --rollback：读本备份，把本批行的三列精确还原为备份旧值（仅本批 id 集合）。

用法:
  python scripts/normalize_activity_values.py                        # dry-run（默认）
  python scripts/normalize_activity_values.py --apply --yes-i-know   # 写库（先备份）
  python scripts/normalize_activity_values.py --rollback --yes-i-know # 按备份还原本批
"""
import argparse
import asyncio
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import asyncpg  # noqa: E402

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
BACKUP = Path(__file__).resolve().parent / "normalize_activity_backup.json"

# 确定性正则（有据才动）
RE_PLUSMINUS_SD = re.compile(r"^([\d.]+)±([\d.]+)$")          # 均值±SD
RE_METRIC_PREFIX = re.compile(r"^(IC50|Ki|MIC|EC50)\s*=\s*", re.IGNORECASE)  # 度量前缀
# uM / um / UM / uM 等写法 → 规范 μM（仅在前缀行 unit 为 NULL 时补，且值本身带 uM）
RE_UM_UNIT = re.compile(r"^(uM|μM|um|UM|Um)$")
# % 类 unit：形如 %xxx 或以 % 开头（unit 值本身含 %）
RE_PERCENT_UNIT = re.compile(r"%")

# 待复核标记（B 类，只标记不改值）
OUT_OF_RANGE_MARK = ("; 待复核: %值越界[0,100]，疑为倍数被错标%(原值=")
OUT_OF_RANGE_MARK_END = ")"

PURE_NUMERIC = re.compile(r"^\d+(\.\d+)?$")


def is_percent_unit(unit):
    return unit is not None and RE_PERCENT_UNIT.search(unit) is not None


def parse_number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def plan_row(row):
    """对单行规划改动。返回 dict 或 None（无需改）。

    返回字段：kind, id, old(value,unit,note), new(value,unit,note), detail
    只读不写；越界 % 行绝不改 activity_value。
    """
    pid = row["id"]
    val = row["activity_value"]
    unit = row["activity_unit"]
    note = row["evidence_note"]
    old = {"activity_value": val, "activity_unit": unit, "evidence_note": note}

    # ---- B 类：越界 % 行（最高优先，绝不改 activity_value） ----
    if is_percent_unit(unit):
        num = parse_number(val)
        if num is not None and (num < 0 or num > 100):
            note_new = note if note else ""
            # 幂等：标记已存在则跳过
            if "待复核: %值越界" in note_new:
                return None
            mark = (f"{OUT_OF_RANGE_MARK}{val}{OUT_OF_RANGE_MARK_END}")
            note_new = (note_new + mark) if note_new else mark.lstrip("; ")
            return {
                "kind": "flag_out_of_range_pct",
                "id": pid,
                "old": old,
                "new": {"activity_value": val, "activity_unit": unit,
                        "evidence_note": note_new},
                "detail": f"%unit={unit} value={val} 越界[0,100]（只标记，不改值）",
            }
        return None  # % unit 但未越界 → 不动

    # ---- A 类 1：均值±SD 分离 ----
    m = RE_PLUSMINUS_SD.match(val.strip()) if val else None
    if m:
        mean, sd = m.group(1), m.group(2)
        if "已分离" in (note or ""):
            return None  # 幂等：已处理
        add = f"; 原值{mean}±{sd}(SD={sd})，已分离"
        note_new = ((note + add) if note else add.lstrip("; "))
        return {
            "kind": "split_pm_sd",
            "id": pid,
            "old": old,
            "new": {"activity_value": mean, "activity_unit": unit,
                    "evidence_note": note_new},
            "detail": f"{val} -> {mean}（SD={sd} 记入 note；unit 保持 {unit}）",
        }

    # ---- A 类 2：去度量前缀 + unit 由 NULL 补 μM ----
    m = RE_METRIC_PREFIX.match(val.strip()) if val else None
    if m:
        prefix = m.group(1)
        rest = val.strip()[m.end():].strip()
        # rest 可能是 "233.178 uM" 或纯 "233.178"
        parts = rest.split()
        num = parts[0] if parts else ""
        unit_in_val = parts[1] if len(parts) > 1 else None
        new_unit = unit
        unit_note = ""
        if unit is None and unit_in_val and RE_UM_UNIT.match(unit_in_val):
            new_unit = "μM"
            unit_note = f"；unit 由 NULL 补为 μM（原值内嵌 {unit_in_val}）"
        if "已去前缀" in (note or ""):
            return None  # 幂等
        add = f"; 原值{val}（去度量前缀 {prefix}=），已规范为 {num}{unit_note}"
        note_new = ((note + add) if note else add.lstrip("; "))
        detail = f"{val} -> value={num}, unit={new_unit}（前缀 {prefix} 记入 note）"
        return {
            "kind": "strip_metric_prefix",
            "id": pid,
            "old": old,
            "new": {"activity_value": num, "activity_unit": new_unit,
                    "evidence_note": note_new},
            "detail": detail,
        }

    return None  # 已是纯数值且非越界 % → 不动


async def scan(conn):
    rows = await conn.fetch(
        "SELECT id, activity_value, activity_unit, evidence_note "
        "FROM bioactive_peptides ORDER BY id")
    total = len(rows)
    plans = []
    for r in rows:
        p = plan_row(r)
        if p:
            plans.append(p)
    return total, plans


def print_report(total, plans, dry_run):
    mode = "dry-run" if dry_run else "APPLY"
    norm = [p for p in plans if p["kind"] != "flag_out_of_range_pct"]
    flags = [p for p in plans if p["kind"] == "flag_out_of_range_pct"]
    print(f"=== 规范化 activity_value（{mode}）===")
    print(f"[范围] bioactive_peptides 总行={total}；将规范化={len(norm)} 行；"
          f"将标记越界%={len(flags)} 行；其余不动。")

    print(f"\n[A 类] 脏格式规范化明细（{len(norm)} 行，改 activity_value/unit/evidence_note）：")
    for p in norm:
        print(f"  [{p['kind']}] id={p['id']}: {p['detail']}")
        print(f"      note 追加 -> {p['new']['evidence_note'][-60:]!r}")

    print(f"\n[B 类] 越界 % 标记（{len(flags)} 行，只追加 evidence_note，绝不改 activity_value）：")
    pct_units = {}
    for p in flags:
        u = p["old"]["activity_unit"]
        pct_units[u] = pct_units.get(u, 0) + 1
    for u, n in sorted(pct_units.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        vals = [p["old"]["activity_value"] for p in flags if p["old"]["activity_unit"] == u]
        print(f"    unit={u!r}: {n} 行，value 区间 [{min(map(float, vals))}, "
              f"{max(map(float, vals))}]")

    print("\n[列保护确认] 只 UPDATE activity_value / activity_unit / evidence_note 三列；")
    print("  sequence / peptide_type_code / provenance / activity_type / literature_doi 等")
    print("  一律不触碰；不改表结构（不加列）。B 类绝不 UPDATE activity_value。")
    return norm, flags


async def backup(plans, norm, flags):
    data = {
        "note": "normalize_activity_values.py apply 前备份（供 --rollback 精确还原三列）",
        "normalized": [{"id": p["id"], "old": p["old"]} for p in norm],
        "flagged": [{"id": p["id"], "old": p["old"]} for p in flags],
    }
    BACKUP.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[BACKUP] 将改动行的旧值三列 -> {BACKUP.name} "
          f"(规范化 {len(norm)} + 标记 {len(flags)} = {len(plans)} 行)")


async def apply(conn, plans):
    applied = []
    for p in plans:
        cur = await conn.fetchrow(
            "SELECT activity_value, activity_unit, evidence_note "
            "FROM bioactive_peptides WHERE id=$1", p["id"])
        # 幂等 re-check：当前三列仍等于规划时旧值才写（防并发漂移）
        if cur is None:
            continue
        if (cur["activity_value"] == p["old"]["activity_value"]
                and cur["activity_unit"] == p["old"]["activity_unit"]
                and cur["evidence_note"] == p["old"]["evidence_note"]):
            await conn.execute(
                "UPDATE bioactive_peptides SET activity_value=$2, activity_unit=$3, "
                "evidence_note=$4, updated_at=NOW() WHERE id=$1",
                p["id"], p["new"]["activity_value"], p["new"]["activity_unit"],
                p["new"]["evidence_note"])
            applied.append({"id": p["id"], "kind": p["kind"]})
            print(f"  [APPLY] id={p['id']} [{p['kind']}] {p['detail']}")
        else:
            print(f"  [SKIP-DRIFT] id={p['id']} 当前值已变，跳过（幂等/防误改）")
    print(f"\n[APPLY] 实际改动 {len(applied)} 行；备份 -> {BACKUP.name}")
    print("[APPLY] 只 UPDATE activity_value/activity_unit/evidence_note 三列。")


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("normalized", []) + data.get("flagged", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    n = 0
    for e in entries:
        old = e["old"]
        res = await conn.fetchval(
            "UPDATE bioactive_peptides SET activity_value=$2, activity_unit=$3, "
            "evidence_note=$4, updated_at=NOW() WHERE id=$1 RETURNING id",
            e["id"], old["activity_value"], old["activity_unit"], old["evidence_note"])
        if res is not None:
            n += 1
            print(f"  [ROLLBACK] id={e['id']} 三列已还原为备份旧值。")
    print(f"[ROLLBACK] 已还原本批 {n}/{len(entries)} 行（仅本批 id）。")


async def _run(dry_run):
    conn = await asyncpg.connect(DB_DSN)
    try:
        total, plans = await scan(conn)
        norm, flags = print_report(total, plans, dry_run)
        if dry_run:
            print("\n[dry-run] 未写库、未落盘备份。确认后执行：")
            print("  python scripts/normalize_activity_values.py --apply --yes-i-know")
            return
        await backup(plans, norm, flags)
        await apply(conn, plans)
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
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批三列")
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
