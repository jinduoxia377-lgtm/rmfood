# -*- coding: utf-8 -*-
"""从 bioactive_peptides.activity_unit 纯确定性派生 potency_direction（S1 切片）。

背景（实测有据）：
    bioactive_peptides 共 8451 行。potency_direction 描述「活性数值方向」——
    即数值越大越强(HIGHER_IS_STRONGER) 还是越小越强(LOWER_IS_STRONGER)。
    它是**单位语义**：由 activity_unit 的度量家族确定性决定，与来源(provenance)无关。

派生规则（纯确定性，**不依赖 measure_type 文献核对**，方案 §S1/§8）：
    对每行按 activity_unit 字符串归类（大小写不敏感；μ(U+03BC)/µ(U+00B5) 先归一成 u 再匹配）：
    1) HIGHER_IS_STRONGER：unit 含 '%'（percent 家族：抑制率/存活率/增殖率/摄取率等）。
       —— percent 家族**优先于** concentration 判定：形如 '%DPPH@0.5mg/mL' 的 unit 里
          '@' 后面是 assay 剂量条件(0.5mg/mL)，被度量本身是 '%'，故仍是 HIGHER。
    2) LOWER_IS_STRONGER：unit 含 IC50/Ki/EC50/MIC/MBC 关键词，或匹配 concentration 家族
       （μM/µM/uM、mM、nM、μmol/L、mmol/L、nmol/L、μg/mL、ug/mL、ng/mL、mg/mL 等
       摩尔/质量-体积浓度）。浓度越低=活性越强（IC50/Ki/MIC 越小越有效）。
    3) UNSPECIFIED：IU/fold/×/NULL/吃不准。若该行 activity_value 有可解析数值但方向不明，
       则同时 needs_review=true（交专家复核方向）。绝不把吃不准的猜成 LOWER/HIGHER。

诚实口径（关键，务必理解）：
    - 方向是**单位语义**，**合成行(synthetic_unverified) 也能正确判方向**——合成行的 unit
      是合成时写定的（如 ACE 全 μmol/L→LOWER、Antioxidant 全 %→HIGHER），故 potency_direction
      对**全表 8451 行**派生，**不像 measure_type 那样跳过合成行**。这是本切片可先落地的根因。
    - UNSPECIFIED 一律诚实保留，绝不猜方向。

非破坏 / 幂等 / 可回滚 / 控范围：
    - 只 UPDATE potency_direction / needs_review 两列。
    - 绝不 UPDATE activity_value / activity_unit / sequence / peptide_type_code /
      provenance / measure_type / activity_type 等任何其它列；不改表结构（不加列，S0 负责）。
    - 幂等：目标值是 activity_unit 的纯函数（本脚本从不改 activity_unit），已等于目标的行
      重跑 0 变化（apply 前逐行 re-check 当前两列，相同则跳过）。
    - --apply 前把将改动的行(id + 旧两列值)备份到 derive_potency_backup.json。
    - --rollback：读本备份，把本批行的两列精确还原为备份旧值（仅本批 id 集合）。

依赖前置（S0）：
    需 potency_direction / needs_review 两列已存在（由并行流 S0 迁移负责）。本脚本**绝不建列**。
    若 dry-run 时列未建：仍打印只读预分类报告（不查目标列），并显著提示「先跑 S0 迁移」。
    若 --apply/--rollback 时列未建：直接拒绝退出，绝不建列、绝不动表结构。

用法:
  python scripts/derive_potency_direction.py                        # dry-run（默认）
  python scripts/derive_potency_direction.py --apply --yes-i-know   # 写库（先备份）
  python scripts/derive_potency_direction.py --rollback --yes-i-know # 按备份还原本批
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
BACKUP = Path(__file__).resolve().parent / "derive_potency_backup.json"
TABLE = "bioactive_peptides"
TARGET_COLS = ("potency_direction", "needs_review")

# 三类方向 + 未映射哨兵（未映射按 UNSPECIFIED 落库，但单独报告供人工归类）
LOWER = "LOWER_IS_STRONGER"
HIGHER = "HIGHER_IS_STRONGER"
UNSPEC = "UNSPECIFIED"

# ---- 确定性正则（在归一化后的 unit 字符串上匹配）----
# 归一化：μ(U+03BC)/µ(U+00B5) → u，再 lower()。故 μM/µM/uM → um，μg → ug。
RE_PERCENT = re.compile(r"%")                                  # percent 家族（最高优先）
# 度量关键词：IC50/EC50/MBC/MIC 直接子串；Ki 用词边界避免误伤
RE_METRIC_KEYWORD = re.compile(r"ic50|ec50|\bmbc\b|\bmic\b|\bki\b")
# concentration 家族：摩尔(\b um/mm/nm/pm/fm \b) 或 /L 摩尔 或 质量/体积浓度
RE_CONCENTRATION = re.compile(
    r"\b(?:um|mm|nm|pm|fm)\b"            # μM/mM/nM/pM/fM（归一后 um/mm/...）
    r"|\b(?:umol|mmol|nmol|pmol)/l\b"    # μmol/L 等
    r"|\b(?:ug|ng|mg|g)/(?:ml|l)\b"      # μg/mL、ng/mL、mg/mL、g/mL
    r"|\b(?:ug|ng|mg)/l\b"               # μg/L 等
)
# 已知「方向不明」家族：IU / fold / 倍数× —— 显式归 UNSPECIFIED（非未映射）
RE_KNOWN_UNSPEC = re.compile(r"\biu\b|\bfold\b|×|x倍|倍")

RE_NUMERIC_PREFIX = re.compile(r"^\s*[\d.]+")  # activity_value 是否有可解析数值前缀


def normalize_unit(unit):
    """归一化 unit 用于匹配：μ/µ→u，转小写。None → ''。"""
    if unit is None:
        return ""
    return unit.replace("\u03bc", "u").replace("\u00b5", "u").lower()


def parse_value_has_number(val):
    """activity_value 是否含可解析数值（用于 UNSPECIFIED 行决定 needs_review）。"""
    if val is None:
        return False
    return RE_NUMERIC_PREFIX.match(str(val)) is not None


def classify_unit(unit):
    """对 activity_unit 做纯确定性方向归类。

    返回 (direction, is_unmapped)：
      - direction ∈ {LOWER, HIGHER, UNSPEC}
      - is_unmapped=True 表示 unit 归不进任何已知家族（落 UNSPEC，但需人工归类报告）
    """
    norm = normalize_unit(unit)

    if not norm:                       # NULL unit → 方向不明
        return UNSPEC, False

    # percent 家族优先（防止 '%DPPH@0.5mg/mL' 被 mg/mL 误判成 LOWER）
    if RE_PERCENT.search(norm):
        return HIGHER, False

    # 度量关键词 / concentration 家族 → 浓度越低越强
    if RE_METRIC_KEYWORD.search(norm) or RE_CONCENTRATION.search(norm):
        return LOWER, False

    # 已知方向不明：IU / fold / × —— 诚实 UNSPECIFIED（非未映射）
    if RE_KNOWN_UNSPEC.search(norm):
        return UNSPEC, False

    # 其余：真正未映射（既非浓度/百分比，也非已知 IU/fold）→ UNSPEC + 人工归类
    return UNSPEC, True


def target_for_row(unit, value):
    """给定 (activity_unit, activity_value)，返回目标 (potency_direction, needs_review)。

    needs_review 仅在 direction==UNSPEC 且 value 有可解析数值（方向不明但有数）时为 True；
    LOWER/HIGHER 已确定方向 → False；UNSPEC 且无数值 → False（无方向也无值可复核）。
    未映射 unit 同样按 UNSPEC 落库（is_unmapped 只影响报告，不影响落库方向）。
    """
    direction, _unmapped = classify_unit(unit)
    needs_review = (direction == UNSPEC) and parse_value_has_number(value)
    return direction, bool(needs_review)


async def columns_exist(conn):
    """检查目标两列是否已存在（S0 迁移负责建列）。返回缺失列名列表。"""
    rows = await conn.fetch(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name=$1 AND column_name=ANY($2)",
        TABLE, list(TARGET_COLS))
    have = {r["column_name"] for r in rows}
    return [c for c in TARGET_COLS if c not in have]


async def scan(conn):
    """只读扫描（不查目标列，故 S0 未建列时也能预分类）。返回 per-row 派生计划。"""
    rows = await conn.fetch(
        "SELECT id, activity_unit, activity_value, provenance "
        f"FROM {TABLE} ORDER BY id")
    plans = []
    for r in rows:
        unit = r["activity_unit"]
        direction, unmapped = classify_unit(unit)
        nr = (direction == UNSPEC) and parse_value_has_number(r["activity_value"])
        plans.append({
            "id": r["id"],
            "unit": unit,
            "value": r["activity_value"],
            "provenance": r["provenance"],
            "direction": direction,
            "needs_review": bool(nr),
            "unmapped": unmapped,
        })
    return len(rows), plans


def print_report(total, plans, current_map, dry_run):
    """打印三类计数 + unmapped 清单 + 合成行方向抽样 + 列保护确认。

    current_map: {id: (cur_direction, cur_needs_review)} 或 None（S0 未建列时）。
    """
    mode = "dry-run" if dry_run else "APPLY"
    print(f"=== 派生 potency_direction（{mode}）===")
    print(f"[范围] {TABLE} 总行={total}。方向为 activity_unit 的纯函数（单位语义，全表派生）。")

    lower = [p for p in plans if p["direction"] == LOWER]
    higher = [p for p in plans if p["direction"] == HIGHER]
    unspec = [p for p in plans if p["direction"] == UNSPEC]
    review = [p for p in plans if p["needs_review"]]
    unmapped = [p for p in plans if p["unmapped"]]

    print("\n[三类方向计数]")
    print(f"  LOWER_IS_STRONGER  (浓度越低越强 IC50/Ki/MIC/μM…) : {len(lower)} 行")
    print(f"  HIGHER_IS_STRONGER (百分比越高越强 %…)           : {len(higher)} 行")
    print(f"  UNSPECIFIED        (IU/fold/×/NULL 吃不准)       : {len(unspec)} 行"
          f"（其中 needs_review=true {len(review)} 行）")
    print(f"  合计 = {len(lower)+len(higher)+len(unspec)}")

    # unmapped：归不进两族的 unit 模式及计数（供人工归类）
    print(f"\n[unmapped] 归不进 concentration/percent/IU/fold 任何已知家族的 unit 模式"
          f"（{len(unmapped)} 行）：")
    if not unmapped:
        print("  （无）—— 当前所有 unit 均已确定性归类。")
    else:
        um_units = {}
        for p in unmapped:
            um_units[p["unit"]] = um_units.get(p["unit"], 0) + 1
        for u, n in sorted(um_units.items(), key=lambda kv: (-kv[1], str(kv[0]))):
            print(f"    unit={u!r}: {n} 行  ← 需人工归类方向")

    # 合成行方向抽样（验证合成行也能正确判方向，不跳过）
    print("\n[合成行方向抽样] provenance=synthetic_unverified 的方向分布"
          "（验证合成行 unit 语义可判）：")
    syn = [p for p in plans if p["provenance"] == "synthetic_unverified"]
    syn_dir = {}
    for p in syn:
        syn_dir[p["direction"]] = syn_dir.get(p["direction"], 0) + 1
    for d in (LOWER, HIGHER, UNSPEC):
        print(f"    {d}: {syn_dir.get(d, 0)} 行")
    # 抽样：合成行里 concentration 家族 vs percent 家族 各举 3 个 unit
    syn_lower_units = sorted({p["unit"] for p in syn if p["direction"] == LOWER})[:3]
    syn_higher_units = sorted({p["unit"] for p in syn if p["direction"] == HIGHER})[:3]
    syn_unspec_units = sorted({p["unit"] for p in syn if p["direction"] == UNSPEC})[:3]
    print(f"    合成 LOWER 抽样 unit: {[u for u in syn_lower_units]}")
    print(f"    合成 HIGHER 抽样 unit: {[u for u in syn_higher_units]}")
    print(f"    合成 UNSPEC 抽样 unit: {[u for u in syn_unspec_units]}")

    # 全表方向 × 来源 交叉（说明合成/文献一致判方向）
    print("\n[方向 × 来源 交叉] （验证对全表派生、不跳过合成行）：")
    provs = sorted({p["provenance"] for p in plans}, key=lambda x: str(x))
    for prov in provs:
        sub = [p for p in plans if p["provenance"] == prov]
        d = {}
        for p in sub:
            d[p["direction"]] = d.get(p["direction"], 0) + 1
        print(f"    {prov}: 共{len(sub)} = L{d.get(LOWER,0)} / H{d.get(HIGHER,0)}"
              f" / U{d.get(UNSPEC,0)}")

    # 待写入 / 已一致
    if current_map is not None:
        to_write = [p for p in plans
                    if current_map.get(p["id"]) != (p["direction"], p["needs_review"])]
        print(f"\n[写入计划] 当前两列已存在：将 UPDATE {len(to_write)} 行"
              f"（其余 {total-len(to_write)} 行已等于目标，幂等跳过）。")
    else:
        print(f"\n[写入计划] 目标两列当前不存在（S0 未跑）：dry-run 仅做只读预分类，"
              f"不查/不写目标列。S0 建列后 --apply 将初始化全部 {total} 行。")

    print("\n[列保护确认] 只 UPDATE potency_direction / needs_review 两列；")
    print("  activity_value / activity_unit / sequence / peptide_type_code / provenance /")
    print("  measure_type / activity_type 等一律不触碰；不改表结构（不加列，S0 负责）。")
    print("  方向是单位语义，对全表派生，不跳过合成行（合成行 unit 写定时已含方向信息）。")
    return to_write if current_map is not None else plans


async def backup(plans, targets):
    data = {
        "note": "derive_potency_direction.py apply 前备份（供 --rollback 精确还原两列）",
        "derived": [{"id": p["id"], "old": targets[p["id"]]} for p in plans],
    }
    BACKUP.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[BACKUP] 将改动行的旧两列值 -> {BACKUP.name}（{len(plans)} 行）")


async def apply(conn, plans):
    applied = 0
    for p in plans:
        cur = await conn.fetchrow(
            f"SELECT potency_direction, needs_review FROM {TABLE} WHERE id=$1", p["id"])
        if cur is None:
            continue
        cur_dir = cur["potency_direction"]
        cur_nr = cur["needs_review"]
        # 幂等 re-check：当前两列仍等于规划时旧值才写（防并发漂移）
        if cur_dir == p["old"]["potency_direction"] and cur_nr == p["old"]["needs_review"]:
            await conn.execute(
                f"UPDATE {TABLE} SET potency_direction=$2, needs_review=$3 "
                "WHERE id=$1",
                p["id"], p["new"]["potency_direction"], p["new"]["needs_review"])
            applied += 1
            if applied <= 20:
                print(f"  [APPLY] id={p['id']} unit={p['unit']!r} -> "
                      f"{p['new']['potency_direction']}, needs_review="
                      f"{p['new']['needs_review']}")
        else:
            print(f"  [SKIP-DRIFT] id={p['id']} 当前两列已变，跳过（幂等/防误改）")
    print(f"\n[APPLY] 实际改动 {applied}/{len(plans)} 行；备份 -> {BACKUP.name}")
    print("[APPLY] 只 UPDATE potency_direction/needs_review 两列，其余列未触碰。")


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
        print(f"[ROLLBACK] 拒绝：目标列缺失 {missing}，请先跑 S0 迁移。绝不建列。")
        sys.exit(4)
    n = 0
    for e in entries:
        old = e["old"]
        res = await conn.fetchval(
            f"UPDATE {TABLE} SET potency_direction=$2, needs_review=$3 "
            "WHERE id=$1 RETURNING id",
            e["id"], old["potency_direction"], old["needs_review"])
        if res is not None:
            n += 1
    print(f"[ROLLBACK] 已还原本批 {n}/{len(entries)} 行的两列为备份旧值（仅本批 id）。")


async def _run(dry_run):
    conn = await asyncpg.connect(DB_DSN)
    try:
        missing = await columns_exist(conn)
        total, plans = await scan(conn)
        if missing:
            print(f"[S0 前置缺失] 目标列尚未创建：{missing}。")
            print("  → 请先跑 S0 迁移建列（potency_direction / needs_review）。")
            print("  → 本脚本绝不自己建列、绝不动表结构。以下为只读预分类报告。")
            if not dry_run:
                print("[REFUSING] 目标列不存在，--apply 已拒绝（先跑 S0 迁移）。")
                sys.exit(4)
            print()
            current_map = None
        else:
            rows = await conn.fetch(
                f"SELECT id, potency_direction, needs_review FROM {TABLE}")
            current_map = {r["id"]: (r["potency_direction"], r["needs_review"])
                           for r in rows}

        targets = {p["id"]: {"potency_direction": p["direction"],
                             "needs_review": p["needs_review"]} for p in plans}
        print_report(total, plans, current_map, dry_run)

        if dry_run:
            print("\n[dry-run] 未写库、未落盘备份。确认后执行：")
            print("  python scripts/derive_potency_direction.py --apply --yes-i-know")
            return
        # apply：只备份将改动的行（含旧两列值）
        write_plans = []
        for p in plans:
            new = targets[p["id"]]
            old = current_map.get(p["id"]) or (None, None)
            write_plans.append({
                "id": p["id"], "unit": p["unit"],
                "old": {"potency_direction": old[0], "needs_review": old[1]},
                "new": new,
            })
        write_plans = [w for w in write_plans
                       if (w["old"]["potency_direction"], w["old"]["needs_review"])
                       != (w["new"]["potency_direction"], w["new"]["needs_review"])]
        await backup(write_plans, {w["id"]: w["old"] for w in write_plans})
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
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批两列")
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
