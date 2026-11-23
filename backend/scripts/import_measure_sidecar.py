# -*- coding: utf-8 -*-
"""S3b sidecar 导入：把专家填好的 measure_type sidecar 诚实回填进 bioactive_peptides。

打通「导出(needs_review_queue/measure_type_sidecar.json) → 专家逐条核对填写 → 导入回填」闭环。

诚实铁律（绝不猜 measure_type）：
    - 专家显式填了 measure_type（非 null）→ 采纳，但必须能解析到受控词表
      peptide_measure_types.code（FK 权威）；解析不到/非法 → **报错并跳过该行**，
      绝不猜、绝不落一个不在词表里的值。
    - 专家显式填了 value_unit（非 null）→ 采纳，必须命中 peptide_value_units.code；
      非法 → 报错并跳过该行。
    - 专家仍留 measure_type=null（没填/无法判定）→ **诚实兜底**：
      measure_type='UNSPECIFIED' + needs_review=true，绝不猜成 IC50/Ki/…。
    - measure_source 一律 'literature'（专家回填本质是溯源文献原文确认；CHECK 约束
      ck_bp_measure_source 只允许 {literature,parsed_regex,derived,none}，'expert_review'
      会违反约束，故用 'literature' 区别于自动流的 parsed_regex / none）。
    - measure_evidence 记专家 note（如 `expert sidecar: note='...'`）。

范围 / 非破坏：
    - 只 UPDATE 文献层(provenance∈{literature_confirmed,pubmed_audited}) 且出现在
      sidecar rows 里的 id 行，且只写五列：measure_type / value_unit /
      measure_source / measure_evidence / needs_review。
    - **不碰 potency_direction / value_numeric / activity_value / activity_unit /
      sequence / peptide_type_code / provenance 等任何其它列**；合成行
      (synthetic_unverified) 即便误入 sidecar 也**跳过不写**并告警。
    - value_unit：专家填了才改；留 null 则**保留该行现有 value_unit**（不覆盖）。

幂等 / 可回滚：
    - 目标值是 sidecar 行的纯函数；apply 前逐行 re-check 当前列，已等于目标则跳过。
    - --apply 前把将改动行的旧五列值备份到 sidecar 同目录的
      import_measure_sidecar_backup.json（以 sidecar 文件名区分）。
    - --rollback 读该备份，把本批 id 的五列精确还原为备份旧值。

词表校验（FK 友好报错，不给裸 FK 错）：
    - 启动即从 peptide_measure_types / peptide_value_units 读权威 code 集；
      measure_type 做大小写不敏感解析（sidecar 用 'Ki'，词表 code 是 'KI'，
      归一到词表真实 code 再写入，保证 FK 必命中）。

用法:
    python scripts/import_measure_sidecar.py                          # dry-run（默认）
    python scripts/import_measure_sidecar.py --sidecar <path>          # 指定 sidecar
    python scripts/import_measure_sidecar.py --apply --yes-i-know      # 写库（先备份）
    python scripts/import_measure_sidecar.py --rollback --yes-i-know   # 按备份还原
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(_HERE.parent))

import asyncpg  # noqa: E402

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
TABLE = "bioactive_peptides"
DEFAULT_SIDECAR = _HERE / "needs_review_queue" / "measure_type_sidecar.json"

# 本脚本读 + 写的五列（绝不碰 potency_direction / value_numeric 等）
WRITE_COLS = (
    "measure_type", "value_unit", "measure_source", "measure_evidence",
    "needs_review",
)

LIT_PROVENANCE = ("literature_confirmed", "pubmed_audited")
SYNTH_PROVENANCE = "synthetic_unverified"

MEASURE_SOURCE_EXPERT = "literature"  # CHECK 约束只允许 literature/parsed_regex/derived/none
FALLBACK_MEASURE_TYPE = "UNSPECIFIED"


async def load_vocab(conn):
    """读两张受控词表的权威 code 集。返回 (measure_type_codes:set, value_unit_codes:set)。

    measure_type 额外返回大小写不敏感映射 upper->真实 code（sidecar 'Ki'→词表 'KI'）。
    """
    mt_rows = await conn.fetch("SELECT code FROM peptide_measure_types")
    vu_rows = await conn.fetch("SELECT code FROM peptide_value_units")
    mt_codes = {r["code"] for r in mt_rows}
    vu_codes = {r["code"] for r in vu_rows}
    mt_ci = {c.upper(): c for c in mt_codes}
    return mt_codes, mt_ci, vu_codes


def load_sidecar(path):
    """读 sidecar JSON，返回 (dimension, allowed_values, rows_dict)。"""
    data = json.loads(path.read_text(encoding="utf-8"))
    rows = data.get("rows", {})
    instr = data.get("_instructions", {}) or {}
    allowed = instr.get("allowed_values", []) or []
    dimension = data.get("dimension", "")
    return dimension, allowed, rows


def build_plan(pid, row, mt_ci, vu_codes):
    """对单个 sidecar row 计算 (status, target, detail)。

    status ∈ {'adopt','fallback','reject'}：
      adopt    专家显式填了合法 measure_type → 采纳
      fallback measure_type=null → UNSPECIFIED + needs_review=True
      reject   measure_type 或 value_unit 非法 → 跳过不写（报错）
    target = {五列目标值}；reject 时 target=None。
    value_unit 目标：专家填了合法值才用，否则 None 表示「保留现有」。
    """
    expert_mt = row.get("measure_type", None)
    expert_vu = row.get("value_unit", None)
    note = row.get("note", "") or ""

    # --- measure_type 校验 ---
    if expert_mt is None:
        # 诚实兜底：专家没填 → UNSPECIFIED + needs_review
        target_mt = FALLBACK_MEASURE_TYPE
        status = "fallback"
    else:
        if not isinstance(expert_mt, str) or expert_mt.strip() == "":
            return ("reject", None,
                    f"measure_type={expert_mt!r} 非法（空/非字符串），跳过")
        resolved = mt_ci.get(expert_mt.strip().upper())
        if resolved is None:
            return ("reject", None,
                    f"measure_type={expert_mt!r} 不在受控词表 peptide_measure_types，跳过")
        target_mt = resolved
        status = "adopt"

    # --- value_unit 校验（专家填了才校验）---
    target_vu = None  # None => 保留现有 value_unit
    if expert_vu is not None:
        if not isinstance(expert_vu, str) or expert_vu.strip() == "":
            return ("reject", None,
                    f"value_unit={expert_vu!r} 非法（空/非字符串），跳过")
        if expert_vu.strip() not in vu_codes:
            return ("reject", None,
                    f"value_unit={expert_vu!r} 不在受控词表 peptide_value_units，跳过")
        target_vu = expert_vu.strip()

    evidence = f"expert sidecar: note='{note}'" if note else "expert sidecar"
    needs_review = (status == "fallback")  # 显式采纳→False；兜底→True
    target = {
        "measure_type": target_mt,
        "value_unit": target_vu,  # 可能 None=保留
        "measure_source": MEASURE_SOURCE_EXPERT,
        "measure_evidence": evidence,
        "needs_review": needs_review,
    }
    return (status, target, "")


async def plan_all(conn, rows, mt_ci, vu_codes):
    """对 sidecar 全部 rows 产出计划，附 provenance 过滤与现存值。返回 plans 列表。"""
    ids = []
    for k in rows:
        try:
            ids.append(int(k))
        except (TypeError, ValueError):
            continue
    if not ids:
        return []
    cur_rows = await conn.fetch(
        f"SELECT id, provenance, {', '.join(WRITE_COLS)} FROM {TABLE} "
        f"WHERE id = ANY($1)", ids)
    cur_map = {r["id"]: r for r in cur_rows}

    plans = []
    for key, row in rows.items():
        try:
            pid = int(key)
        except (TypeError, ValueError):
            plans.append({"id": key, "status": "reject", "target": None,
                          "detail": f"sidecar key={key!r} 不是整数 id，跳过",
                          "cur": None})
            continue
        cur = cur_map.get(pid)
        if cur is None:
            plans.append({"id": pid, "status": "reject", "target": None,
                          "detail": "id 不在 bioactive_peptides 表中，跳过",
                          "cur": None})
            continue
        prov = cur["provenance"]
        if prov == SYNTH_PROVENANCE:
            plans.append({"id": pid, "status": "reject", "target": None,
                          "detail": f"合成行(provenance={prov})绝不写，跳过",
                          "cur": None})
            continue
        if prov not in LIT_PROVENANCE:
            plans.append({"id": pid, "status": "reject", "target": None,
                          "detail": f"非文献层(provenance={prov})跳过",
                          "cur": None})
            continue
        status, target, detail = build_plan(pid, row, mt_ci, vu_codes)
        plans.append({"id": pid, "status": status, "target": target,
                      "detail": detail, "provenance": prov,
                      "cur": {c: cur[c] for c in WRITE_COLS}})
    return plans


def _fmt(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return str(v)
    return str(v)


def print_report(plans, sidecar_path, dry_run, total_rows):
    mode = "dry-run" if dry_run else "APPLY"
    print(f"=== S3b sidecar 导入 measure_* （{mode}）===")
    print(f"[sidecar] {sidecar_path}  (rows={total_rows})")

    adopt = [p for p in plans if p["status"] == "adopt"]
    fb = [p for p in plans if p["status"] == "fallback"]
    rej = [p for p in plans if p["status"] == "reject"]

    print("\n[三类分支计数]")
    print(f"  adopt    显式采纳(专家填了合法 measure_type) : {len(adopt)} 行")
    print(f"  fallback 诚实兜底(measure_type=null→UNSPECIFIED+nr) : {len(fb)} 行")
    print(f"  reject   非法/越界跳过(校验拒绝,不写)      : {len(rej)} 行")

    if adopt:
        print("\n[adopt 明细] 每行专家值→目标五列：")
        for p in adopt:
            t = p["target"]
            vu = t["value_unit"] if t["value_unit"] is not None else "(保留现有)"
            print(f"  id={p['id']} prov={p.get('provenance','')}")
            print(f"    -> measure_type={t['measure_type']}  value_unit={vu}  "
                  f"measure_source={t['measure_source']}  "
                  f"needs_review={t['needs_review']}")
            print(f"       measure_evidence={t['measure_evidence']!r}")

    if fb:
        print(f"\n[fallback 明细] measure_type=null → UNSPECIFIED+needs_review=True"
              f"（共 {len(fb)} 行，列前 20）：")
        for p in fb[:20]:
            t = p["target"]
            print(f"  id={p['id']} prov={p.get('provenance','')} "
                  f"-> mt=UNSPECIFIED needs_review=True "
                  f"evidence={t['measure_evidence']!r}")
        if len(fb) > 20:
            print(f"  …（其余 {len(fb)-20} 行同规则，略）")

    if rej:
        print(f"\n[reject 明细] 校验拒绝/越界跳过（共 {len(rej)} 行）：")
        for p in rej:
            print(f"  id={p['id']} -> {p['detail']}")

    # 写入计划（adopt+fallback 且与当前不同的行）
    to_write = []
    for p in adopt + fb:
        cur = p.get("cur")
        if cur is None:
            continue
        t = p["target"]
        diff = False
        for c in WRITE_COLS:
            tv = t[c]
            if tv is None and c == "value_unit":
                continue  # 保留现有，不参与比较
            if cur[c] != tv:
                diff = True
                break
        if diff:
            to_write.append(p)
    print(f"\n[写入计划] 将 UPDATE {len(to_write)} 行"
          f"（adopt+fallback 中尚未等于目标的；其余已幂等跳过）。reject {len(rej)} 行不写。")

    print("\n[列保护确认] 只 UPDATE 五列：measure_type/value_unit/measure_source/")
    print("  measure_evidence/needs_review。**不碰 potency_direction**；不碰 value_numeric/")
    print("  activity_value/activity_unit/sequence/peptide_type_code/provenance；不改表结构。")
    print("  合成行与非文献层即便误入 sidecar 也跳过不写；measure_type=null 一律")
    print("  UNSPECIFIED+needs_review，绝不猜；非法 measure_type/value_unit 校验拒绝。")
    return to_write


def backup_path_for(sidecar_path):
    """备份文件落在 sidecar 同目录，名字带 sidecar 主名以区分。"""
    stem = sidecar_path.stem
    return sidecar_path.parent / f"import_measure_sidecar_backup_{stem}.json"


async def write_backup(plans, sidecar_path):
    bp = backup_path_for(sidecar_path)
    if not plans:
        # 幂等重跑：无可写行时不覆盖已有备份（否则会把上次的合法备份清空，导致无法回滚）
        if bp.exists():
            print(f"\n[BACKUP] 无可写行，保留现有备份 {bp.name}（不覆盖）。")
        else:
            print("\n[BACKUP] 无可写行，未生成备份。")
        return bp
    data = {
        "note": "import_measure_sidecar.py apply 前备份（供 --rollback 精确还原五列）",
        "sidecar": str(sidecar_path),
        "updated": [
            {"id": p["id"], "old": {c: p["cur"][c] for c in WRITE_COLS}}
            for p in plans
        ],
    }
    bp.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str),
                  encoding="utf-8")
    print(f"\n[BACKUP] 将改动行的旧五列值 -> {bp.name}（{len(plans)} 行）")
    return bp


async def apply(conn, write_plans, sidecar_path):
    applied = 0
    for p in write_plans:
        cur = await conn.fetchrow(
            f"SELECT {', '.join(WRITE_COLS)} FROM {TABLE} WHERE id=$1", p["id"])
        if cur is None:
            continue
        # 幂等 re-check：当前值仍等于规划时旧值才写（防并发漂移）
        drifted = any(cur[c] != p["cur"][c] for c in WRITE_COLS)
        if drifted:
            print(f"  [SKIP-DRIFT] id={p['id']} 当前列已变，跳过（幂等/防误改）")
            continue
        t = p["target"]
        # value_unit=None 表示保留现有 -> 用当前值占位，绝不写 NULL 覆盖
        vu = t["value_unit"] if t["value_unit"] is not None else cur["value_unit"]
        await conn.execute(
            f"UPDATE {TABLE} SET "
            "measure_type=$2, value_unit=$3, measure_source=$4, "
            "measure_evidence=$5, needs_review=$6 WHERE id=$1",
            p["id"], t["measure_type"], vu, t["measure_source"],
            t["measure_evidence"], t["needs_review"])
        applied += 1
        if applied <= 20:
            print(f"  [APPLY] id={p['id']} {p['status']} -> measure_type="
                  f"{t['measure_type']}, needs_review={t['needs_review']}")
    bp = backup_path_for(sidecar_path)
    print(f"\n[APPLY] 实际改动 {applied}/{len(write_plans)} 行；备份 -> {bp.name}")
    print("[APPLY] 只 UPDATE 五列 measure_*，potency_direction 及其它列未触碰；"
          "合成行/非文献层/非法行未写。")


async def rollback(conn, sidecar_path):
    bp = backup_path_for(sidecar_path)
    if not bp.exists():
        print(f"[ROLLBACK] 未找到备份 {bp.name}，无本批记录可回滚。")
        return
    data = json.loads(bp.read_text(encoding="utf-8"))
    entries = data.get("updated", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    n = 0
    for e in entries:
        old = e["old"]
        res = await conn.fetchval(
            f"UPDATE {TABLE} SET "
            "measure_type=$2, value_unit=$3, measure_source=$4, "
            "measure_evidence=$5, needs_review=$6 WHERE id=$1 RETURNING id",
            e["id"], old["measure_type"], old["value_unit"],
            old["measure_source"], old["measure_evidence"], old["needs_review"])
        if res is not None:
            n += 1
    print(f"[ROLLBACK] 已还原本批 {n}/{len(entries)} 行的五列为备份旧值（仅本批 id）。")


async def _run(dry_run, sidecar_path):
    if not sidecar_path.exists():
        print(f"[ERROR] sidecar 不存在：{sidecar_path}")
        sys.exit(2)
    conn = await asyncpg.connect(DB_DSN)
    try:
        mt_codes, mt_ci, vu_codes = await load_vocab(conn)
        print(f"[词表] measure_types({len(mt_codes)}): {sorted(mt_codes)}")
        print(f"[词表] value_units({len(vu_codes)}): {sorted(vu_codes)}")
        if FALLBACK_MEASURE_TYPE not in mt_codes:
            print(f"[ERROR] 词表缺少兜底值 {FALLBACK_MEASURE_TYPE}，请先播种词表。")
            sys.exit(4)

        dimension, allowed, rows = load_sidecar(sidecar_path)
        print(f"[sidecar] dimension={dimension!r} allowed_values={allowed}")
        plans = await plan_all(conn, rows, mt_ci, vu_codes)
        write_plans = print_report(plans, sidecar_path, dry_run, len(rows))

        if dry_run:
            print(f"\n[dry-run] 未写库、未落盘备份。将改动 {len(write_plans)} 行。")
            print("确认后执行：")
            print(f"  python scripts/import_measure_sidecar.py "
                  f"--sidecar {sidecar_path.name} --apply --yes-i-know")
            return
        await write_backup(write_plans, sidecar_path)
        await apply(conn, write_plans, sidecar_path)
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sidecar", default=str(DEFAULT_SIDECAR),
                    help="sidecar JSON 路径（默认 needs_review_queue/measure_type_sidecar.json）")
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批五列")
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚 二次确认硬守卫")
    args = ap.parse_args()
    sidecar_path = Path(args.sidecar).resolve()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(rollback_sync(sidecar_path))
        return
    asyncio.run(_run(dry_run=not args.apply, sidecar_path=sidecar_path))


async def rollback_sync(sidecar_path):
    conn = await asyncpg.connect(DB_DSN)
    try:
        await rollback(conn, sidecar_path)
    finally:
        await conn.close()


if __name__ == "__main__":
    main()
