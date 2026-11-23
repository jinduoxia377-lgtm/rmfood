# -*- coding: utf-8 -*-
"""D1 重映射：把可确定性归类的 AMBIGUOUS NULL 行落到新扩的 4 码（MOLLUSK/FISH-ROE/YEAST/SEED-OTHER）。

背景（实测）：
    bioactive_peptides 8451 行，peptide_type_code 已填 7307（86.46%），NULL 1144 行：
    其中 source_protein IS NULL 625 行、OUT_OF_SCOPE 107 行、AMBIGUOUS 412 行。
    AMBIGUOUS 里有 153 行**不是判不清，是词表缺码**——扩码（expand_peptide_type_vocab.py
    新增 MOLLUSK/FISH-ROE/YEAST/SEED-OTHER）后这 153 行的归属变成确定性判定：
        MOLLUSK    97 行：Mussel protein 48 / Blue mussel 4 / Oyster protein 44 / Oyster 1
        FISH-ROE   51 行：Roe protein 51
        YEAST       1 行：Yeast extract 1
        SEED-OTHER  4 行：Amaranth protein 1 / Chia seed protein 1 / Hemp seed 1 /
                          Walnut protein 1
    合计 153 行。

为什么这是「定义性映射」不是猜：
    source_protein 字段本身即来源蛋白声明；把这 10 个精确全称归入词表已定义的同名蛋白
    家族（MOLLUSK 定义逐字写软体动物门双壳/腹足纲；FISH-ROE 写鱼类卵巢/鱼卵；
    YEAST 写酵母菌体/抽提物；SEED-OTHER 写未被已命名作物码覆盖的种子坚果），
    每条都可逐字引用 peptide_type_categories.definition。不新增任何事实断言，
    也不推断肽的活性/结构/证据等级。

仍然 NULL（**故意不归**，逐值记录在 sidecar v2 的 keep_null）：
    - 跨码冲突：Prolamin 91（ZEIN/WHT）、Chicken egg 1（EGG-W/EGG-Y）
    - ECM/结构蛋白：Laminin 8、Elastin 2、Fibronectin 2、Keratin 1、Keratin-derived 1
    - 核蛋白：Histone H2A 9、Histone H4 1
    - 血浆非白蛋白：Fibrinogen 18（ALB 定义限血液源**球状**蛋白，凝血因子不外推）
    - 物种泛称（组织/蛋白家族不可判定）：Salmon 20、Alaska pollock 20、Tuna 11、
      Chum salmon 2、Sardinelle 1、Turkey 1
    - 组织泛称（未点名 collagen）：Scale protein 49、Fish scale 4、Fish skin 1
    - 分类学不对口：Sea cucumber 12（棘皮动物，非软体动物）、Jellyfish 2（刺胞动物）
    - 其它：Bovine brain 1、Defensin-like peptide 1、source_protein IS NULL 625
    - OUT_OF_SCOPE 107（合成/设计 CPP/非食用生物来源，绝不塞食源码）
    扩码后仍 NULL = 1144 - 153 = 991 行。

非破坏 / 幂等 / 可回滚（照 backfill_synthetic_measures.py 范式）：
    - 只 UPDATE **peptide_type_code 一列**，WHERE **恒带 `peptide_type_code IS NULL`**：
      已填的 7307 行物理不可达、绝不覆盖；不碰 source_protein / 词表 / measure_* /
      potency_direction / activity_types；**刻意不写 updated_at**（有 updated_at 列，
      但严守「只写一列」，与 backfill_peptide_type_code.py 口径一致）。
    - 幂等：写入条件恒为 IS NULL → 重跑 0 变化。
    - --apply 前把将改动行（id + 旧值 NULL + 新 code）备份到 remap_ambiguous_backup.json。
    - --rollback：仅按备份 id 集合、且当前值仍等于本脚本写入的 code 的行，精确还原为 NULL。
    - FK 预检：写入 code 必须 ⊆ 当前词表（含新增 4 码）；缺码则拒绝并提示先跑扩码脚本。
    - 映射缺口守卫：DB 若出现 REMAP/KEEP_NULL 都未覆盖的 NULL 值 → [MAPPING GAP] 退出 5
      （不允许「未分类」悄悄混成默认值；--allow-gaps 降级为警告）。

用法（先扩码，再重映射）:
  python scripts/expand_peptide_type_vocab.py --apply --yes-i-know
  python scripts/remap_ambiguous_types.py                            # dry-run（默认）
  python scripts/remap_ambiguous_types.py --apply --yes-i-know       # 写库（先备份）
  python scripts/remap_ambiguous_types.py --rollback --yes-i-know    # 按备份还原
"""
import argparse
import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import asyncpg

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

_HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(_HERE))

from expand_peptide_type_vocab import DEF_FIXES, NEW_CODES  # noqa: E402

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
SIDECAR = _HERE / "peptide_type_mapping_sidecar_v2.json"
BACKUP = _HERE / "remap_ambiguous_backup.json"
TABLE = "bioactive_peptides"
VOCAB_TABLE = "peptide_type_categories"
DIMENSION = "peptide_type"
CODE_COLUMN = "peptide_type_code"
MAPPING_VERSION = "ambiguous_remap_v2"

NULL_LABEL = "(source_protein IS NULL)"

# ---------------------------------------------------------------------------
# 重映射表：source_protein（exact，与 DB 逐字一致）→ (code, reason)
#   仅这 10 个值；全部当前 peptide_type_code IS NULL。
# ---------------------------------------------------------------------------
REMAP = {
    "Mussel protein": (
        "MOLLUSK",
        "贻贝（双壳纲软体动物）组织蛋白；MOLLUSK 定义逐字覆盖双壳纲肌肉/组织蛋白。"
        "原 AMBIGUOUS 理由『MEAT 限畜/禽/鱼肉肌源性、软体动物无对应码』已被扩码消解"),
    "Blue mussel": (
        "MOLLUSK",
        "紫贻贝 Mytilus edulis（双壳纲软体动物）物种名，用于软体动物蛋白语境；"
        "MOLLUSK 定义含双壳纲"),
    "Oyster protein": (
        "MOLLUSK",
        "牡蛎（双壳纲软体动物）蛋白；MOLLUSK 定义逐字列举牡蛎"),
    "Oyster": (
        "MOLLUSK",
        "牡蛎（双壳纲软体动物）物种名，组织即定义材料；MOLLUSK 定义逐字列举牡蛎"),
    "Roe protein": (
        "FISH-ROE",
        "鱼卵蛋白（卵黄脂磷蛋白/卵黄高磷蛋白为主）；FISH-ROE 定义逐字覆盖鱼类卵巢/鱼卵，"
        "且明确『禽蛋黄归 EGG-Y，不归本码』，故不与 EGG-Y 冲突"),
    "Yeast extract": (
        "YEAST",
        "酵母抽提物（真菌源）；YEAST 定义逐字覆盖酵母菌体/抽提物蛋白。"
        "原 AMBIGUOUS 理由『ALG 限藻类，真菌无对应码』已被扩码消解"),
    "Amaranth protein": (
        "SEED-OTHER",
        "苋菜籽（Amaranthus，非禾本科作物）种子储藏蛋白；SEED-OTHER 定义逐字列举苋菜籽"),
    "Chia seed protein": (
        "SEED-OTHER",
        "奇亚籽（Salvia hispanica）种子储藏蛋白；SEED-OTHER 定义逐字列举奇亚籽"),
    "Hemp seed": (
        "SEED-OTHER",
        "火麻仁（Cannabis sativa 籽）储藏蛋白；SEED-OTHER 定义逐字列举火麻仁"),
    "Walnut protein": (
        "SEED-OTHER",
        "核桃（坚果）储藏蛋白；SEED-OTHER 定义逐字列举核桃"),
}

# ---------------------------------------------------------------------------
# 继续留 NULL：source_protein → (category, reason)。逐值记录，供 sidecar v2 审计。
#   category 用于分组统计；reason 必须写清「为什么不能归」而不是「没查」。
# ---------------------------------------------------------------------------
KEEP_NULL = {
    NULL_LABEL: (
        "NO_SOURCE_FIELD",
        "source_protein 为空，无任何来源声明；永不推断（625 行）。"),
    "Prolamin": (
        "CROSS_CODE_CONFLICT",
        "醇溶蛋白泛称：玉米 ZEIN 定义括注 prolamin，小麦 WHT 的 gliadin 亦属醇溶蛋白；"
        "仅此值无法判定作物，跨码冲突故留 NULL。"),
    "Chicken egg": (
        "CROSS_CODE_CONFLICT",
        "整蛋泛称，未区分蛋清（EGG-W）与蛋黄（EGG-Y），跨码冲突；"
        "不因新增 FISH-ROE 而变（本值非鱼卵）。"),
    "Fibrinogen": (
        "PLASMA_NON_ALBUMIN",
        "纤维蛋白原为凝血因子、纤维状聚合蛋白；ALB 定义限『血液源球状蛋白家族"
        "（BSA/血红蛋白等）』并显式写『凝血因子不外推』，故不归 ALB。"),
    "Histone H2A": (
        "NUCLEAR_PROTEIN",
        "组蛋白（核蛋白），非任何食源蛋白家族码；留 NULL 记词表缺口。"),
    "Histone H4": (
        "NUCLEAR_PROTEIN",
        "组蛋白 H4（核蛋白），同上；词表无对应。"),
    "Laminin": (
        "ECM_STRUCTURAL",
        "层粘连蛋白（基底膜 ECM 糖蛋白），词表无对应；不属 COL（非 Gly-Pro-Hyp 三螺旋）。"),
    "Elastin": (
        "ECM_STRUCTURAL",
        "弹性蛋白（ECM 结构蛋白），无 Gly-Pro-Hyp 三螺旋，不归 COL；词表无对应。"),
    "Fibronectin": (
        "ECM_STRUCTURAL",
        "纤连蛋白（ECM/血浆糖蛋白），词表无对应。"),
    "Keratin": (
        "NON_FOOD_STRUCTURAL",
        "角蛋白（毛发/羽/表皮结构蛋白），非食源蛋白家族；词表无对应。"),
    "Keratin-derived peptide": (
        "NON_FOOD_STRUCTURAL",
        "角蛋白源肽，同上；非食源性来源蛋白。"),
    "Salmon": (
        "SPECIES_GENERIC",
        "仅物种名：鱼肉→MEAT 与鱼皮/鱼骨胶原→COL 皆常见，蛋白家族不可判定。"),
    "Chum salmon": (
        "SPECIES_GENERIC",
        "大麻哈鱼物种名，未指明组织/蛋白家族。"),
    "Alaska pollock": (
        "SPECIES_GENERIC",
        "狭鳕物种名；鱼糜/鱼肉→MEAT 与鱼皮鱼骨胶原→COL 均常见。"),
    "Tuna": (
        "SPECIES_GENERIC",
        "金枪鱼物种名，未指明组织。"),
    "Sardinelle": (
        "SPECIES_GENERIC",
        "沙丁鱼属物种名，未指明组织。"),
    "Turkey": (
        "SPECIES_GENERIC",
        "仅物种名（火鸡），未指明肌肉组织；Turkey breast/muscle 已单列→MEAT。"),
    "Scale protein": (
        "TISSUE_GENERIC",
        "仅『鳞片蛋白』组织泛称；鱼鳞虽以 I 型胶原为主但未点名 collagen，"
        "胶原语境才归 COL，故不归。"),
    "Fish scale": (
        "TISSUE_GENERIC",
        "组织名（鱼鳞），非 collagen 明确语境；Fish scale collagen 已单列→COL。"),
    "Fish skin": (
        "TISSUE_GENERIC",
        "组织名（鱼皮），同上；Fish skin collagen 已单列→COL。"),
    "Sea cucumber": (
        "TAXONOMY_NO_MATCH",
        "海参为棘皮动物（Echinodermata），**非软体动物**，不归 MOLLUSK；"
        "体壁胶原→COL，库中 Sea cucumber collagen 已单列→COL。"),
    "Jellyfish": (
        "TAXONOMY_NO_MATCH",
        "水母为刺胞动物（Cnidaria），**非软体动物**，不归 MOLLUSK；词表无对应。"),
    "Bovine brain": (
        "TISSUE_GENERIC",
        "牛脑组织，非肌肉/血液/乳/蛋任一大类；词表无对应组织码。"),
    "Defensin-like peptide": (
        "GENERIC_FAMILY",
        "防御素类抗菌肽泛称（植物/昆虫来源皆可），未指向食品蛋白家族。"),
    "Synthetic": ("NON_FOOD_OUT_OF_SCOPE", "合成肽，非食源性来源蛋白。"),
    "Synthetic analog": ("NON_FOOD_OUT_OF_SCOPE", "合成类似物，非食源性。"),
    "Artificial construct": ("NON_FOOD_OUT_OF_SCOPE", "人工构建序列，非食源性。"),
    "Modified peptide": (
        "NON_FOOD_OUT_OF_SCOPE",
        "描述化学修饰而非来源蛋白，无食源性来源信息。"),
    "Diatos": ("NON_FOOD_OUT_OF_SCOPE", "Diatos 载体肽（递送载体），非食源性。"),
    "Transportan": (
        "NON_FOOD_OUT_OF_SCOPE",
        "Transportan 设计型细胞穿透肽（galanin-mastoparan 杂合），非食源性。"),
    "Penetratin": (
        "NON_FOOD_OUT_OF_SCOPE",
        "设计型 CPP（源自 Antennapedia 同源域），非食源性。"),
    "Antennapedia": (
        "NON_FOOD_OUT_OF_SCOPE",
        "果蝇 Antennapedia 同源域肽（CPP 原型），非食源性。"),
    "HIV Tat": ("NON_FOOD_OUT_OF_SCOPE", "HIV Tat 蛋白转导域，病毒来源，非食源性。"),
    "Tat": ("NON_FOOD_OUT_OF_SCOPE", "同上（Tat 缩写）。"),
    "Maurocalcine": ("NON_FOOD_OUT_OF_SCOPE", "蝎毒肽（Scorpio maurus），非食源性。"),
    "Hirudin": ("NON_FOOD_OUT_OF_SCOPE", "水蛭素（医蛭唾液抗凝肽），非食源性。"),
    "Cecropin precursor": ("NON_FOOD_OUT_OF_SCOPE", "天蚕素前体（昆虫抗菌肽），非食源性。"),
    "Silk fibroin": ("NON_FOOD_OUT_OF_SCOPE", "丝素蛋白（蚕丝，纺织材料），非食源性。"),
}

CATEGORY_LABEL = {
    "NO_SOURCE_FIELD": "无来源字段（永不推断）",
    "CROSS_CODE_CONFLICT": "跨码冲突",
    "PLASMA_NON_ALBUMIN": "血浆非白蛋白（不外推 ALB）",
    "NUCLEAR_PROTEIN": "核蛋白（词表缺口）",
    "ECM_STRUCTURAL": "ECM 结构蛋白（词表缺口）",
    "NON_FOOD_STRUCTURAL": "非食源结构蛋白",
    "SPECIES_GENERIC": "物种泛称（组织不可判定）",
    "TISSUE_GENERIC": "组织泛称（未点名胶原）",
    "TAXONOMY_NO_MATCH": "分类学不对口（非软体动物）",
    "GENERIC_FAMILY": "泛称肽家族（非食品蛋白）",
    "NON_FOOD_OUT_OF_SCOPE": "非食源性（OUT_OF_SCOPE）",
}


def _now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


async def load_vocab(conn):
    rows = await conn.fetch(
        f"SELECT code, name_cn, definition FROM {VOCAB_TABLE} "
        f"WHERE dimension=$1 AND is_active IS NOT FALSE", DIMENSION)
    return {r["code"]: {"name_cn": r["name_cn"], "definition": r["definition"]}
            for r in rows}


async def scan_null(conn):
    """只读扫描：peptide_type_code IS NULL 行按 source_protein 汇总。"""
    rows = await conn.fetch(
        f"SELECT source_protein, count(*) AS n FROM {TABLE} "
        f"WHERE {CODE_COLUMN} IS NULL GROUP BY 1 ORDER BY n DESC, 1")
    stats = {}
    for r in rows:
        key = r["source_protein"] if r["source_protein"] is not None else NULL_LABEL
        stats[key] = r["n"]
    return stats


async def totals(conn):
    r = await conn.fetchrow(
        f"SELECT count(*) AS total, count({CODE_COLUMN}) AS filled FROM {TABLE}")
    return dict(r)


async def filled_among_targets(conn):
    """目标值里已填行数——必须为 0，否则说明会与既有值冲突。"""
    return await conn.fetchval(
        f"SELECT count(*) FROM {TABLE} "
        f"WHERE {CODE_COLUMN} IS NOT NULL AND source_protein = ANY($1)",
        [k for k in REMAP if k != NULL_LABEL])


async def sample_rows(conn, wanted):
    if not wanted:
        return {}
    rows = await conn.fetch(
        f"SELECT DISTINCT ON (source_protein) id, source_protein FROM {TABLE} "
        f"WHERE {CODE_COLUMN} IS NULL AND source_protein = ANY($1) "
        f"ORDER BY source_protein, id", wanted)
    return {r["source_protein"]: r["id"] for r in rows}


def validate(stats, allowed):
    """FK + 覆盖校验。返回 (pending_new, real_err, gaps, stale)。

    pending_new = 目标 code 尚未写入词表，但**属于本批新增 4 码** —— 属预期，
                  只需先跑 expand_peptide_type_vocab.py --apply（不是真越界）。
    real_err    = 既不在词表、也不是本批新增码 —— 真越界，apply 必被 FK 拒。
    """
    new_codes = {n["code"] for n in NEW_CODES}
    pending_new, real_err = [], []
    for sp, (code, _r) in REMAP.items():
        if code in allowed:
            continue
        (pending_new if code in new_codes else real_err).append(f"{sp} -> {code}")
    gaps = [sp for sp in stats if sp not in REMAP and sp not in KEEP_NULL]
    stale = [sp for sp in list(REMAP) + list(KEEP_NULL) if sp not in stats]
    return pending_new, real_err, gaps, stale


def print_report(stats, tot, vocab, allowed, samples, pending_new, real_err, gaps,
                 stale, already_filled, dry_run):
    mode = "dry-run" if dry_run else "APPLY"
    total_rows, filled = tot["total"], tot["filled"]
    null_rows = total_rows - filled

    print(f"=== D1 AMBIGUOUS 重映射（{mode}，mapping={MAPPING_VERSION}）===")
    print(f"[范围] {TABLE} 共 {total_rows} 行；{CODE_COLUMN} 已填 {filled}"
          f"（{filled / total_rows * 100:.2f}%），NULL {null_rows} 行。")
    print(f"[词表] {VOCAB_TABLE} dimension={DIMENSION} 共 {len(allowed)} 码（只读）：")
    print("       " + ", ".join(sorted(allowed)))
    new_codes = [n["code"] for n in NEW_CODES]
    present = [c for c in new_codes if c in allowed]
    missing = [c for c in new_codes if c not in allowed]
    print(f"[扩码就绪] 新 4 码在词表内: {present}"
          + (f"  ⚠ 缺失 {missing}（需先跑 expand 脚本 --apply）" if missing else "（已就绪）"))

    # ---- 重映射计划 ----
    per_code = {c: {"rows": 0, "vals": []} for c in sorted(set(
        code for code, _ in REMAP.values()))}
    for sp, (code, _reason) in REMAP.items():
        n = stats.get(sp, 0)
        per_code[code]["rows"] += n
        if n:
            per_code[code]["vals"].append((sp, n))
    will = sum(v["rows"] for v in per_code.values())

    print(f"\n[C] 将重映射 {will} 行（只对 {CODE_COLUMN} IS NULL 行；"
          f"已填的 {filled} 行物理不可达）")
    print(f"  {'code':11} {'name_cn':18} {'将写':>5}  来源值（行数）")
    for code in sorted(per_code, key=lambda c: (-per_code[code]["rows"], c)):
        v = per_code[code]
        name = vocab.get(code, {}).get("name_cn", "(词表缺此码)")
        vs = "、".join(f"{sp} {n}" for sp, n in
                       sorted(v["vals"], key=lambda kv: -kv[1])) or "（本批无行）"
        print(f"  {code:11} {name:18} {v['rows']:>5}  {vs}")
    print(f"  {'合计':11} {'':18} {will:>5}")
    print(f"\n  目标值已填行数（必须为 0）= {already_filled}"
          + ("  ✓ 全部为 NULL 行，不会覆盖既有值" if already_filled == 0
             else "  ⚠ 异常！存在已填行，需人工复核"))

    # ---- 抽样 ----
    print("\n[C-抽样] 每个 code 取 1 行（最小 id）：")
    shown = set()
    for code in sorted(per_code):
        for sp, _n in per_code[code]["vals"]:
            if sp in samples and code not in shown:
                print(f"  id={samples[sp]:<5} source_protein={sp!r:<22} -> {code}")
                shown.add(code)
                break

    # ---- 仍 NULL ----
    keep_rows = sum(n for sp, n in stats.items() if sp in KEEP_NULL)
    by_cat = {}
    for sp, n in stats.items():
        if sp in KEEP_NULL:
            by_cat.setdefault(KEEP_NULL[sp][0], []).append((sp, n))
    print(f"\n[D] 仍留 NULL {keep_rows} 行（= 1144 - {will} = {null_rows - will} 行；逐值记因）")
    for cat in sorted(by_cat, key=lambda c: -sum(n for _s, n in by_cat[c])):
        vals = sorted(by_cat[cat], key=lambda kv: -kv[1])
        print(f"  [{cat}] {CATEGORY_LABEL.get(cat, cat)} —— "
              f"{sum(n for _s, n in vals)} 行 / {len(vals)} 值")
        for sp, n in vals:
            print(f"      {sp!r:52} {n:>5} 行  {KEEP_NULL[sp][1]}")

    # ---- 覆盖率 ----
    after = filled + will
    print(f"\n[E-覆盖率] {filled}/{total_rows} = {filled / total_rows * 100:.2f}%"
          f"  →  {after}/{total_rows} = {after / total_rows * 100:.2f}%"
          f"（+{will} 行，全部为 IS NULL 行）")
    print(f"  仍 NULL = {null_rows - will} 行（{(null_rows - will) / total_rows * 100:.2f}%）；"
          f"其中 AMBIGUOUS {keep_rows - stats.get(NULL_LABEL, 0) - _oos_rows(stats)} 行、"
          f"OUT_OF_SCOPE {_oos_rows(stats)} 行、"
          f"source_protein IS NULL {stats.get(NULL_LABEL, 0)} 行")

    # ---- FK / 覆盖校验 ----
    print(f"\n[F-FK 预检] 写入 code 必须 ⊆ 词表 {len(allowed)} 码"
          f"（FK: {TABLE}.{CODE_COLUMN} → {VOCAB_TABLE}.code）：")
    print(f"  映射写入 code 去重 = {sorted({c for c, _ in REMAP.values()})}")
    print(f"  待扩码（属本批新增 4 码，尚未写入词表 → 属预期，先跑 expand --apply）: "
          f"{len(pending_new)} 项")
    for p in pending_new:
        print(f"    [PENDING-VOCAB] {p}")
    print(f"  真越界（既非词表码、也非本批新增码）: {len(real_err)} 项"
          + (f" -> {real_err}" if real_err else "（无）"))
    print(f"  [MAPPING GAP] DB 有 NULL 行但 REMAP/KEEP_NULL 都未覆盖: {len(gaps)} 个"
          + ("" if gaps else "（覆盖完整）"))
    for g in gaps:
        print(f"    [GAP] {g!r} （{stats[g]} 行）")
    if stale:
        print(f"  [STALE] 表内有、DB 已无 NULL 行: {len(stale)} 个 -> {stale}")

    # ---- 保护确认 ----
    print("\n[G-写入范围] 只 UPDATE 一列 peptide_type_code，WHERE 恒含 "
          f"`{CODE_COLUMN} IS NULL`；**不写 updated_at**（严守只写一列）。")
    print("  **不动** source_protein / 词表 / measure_* / potency_direction / "
          "activity_types / value_* / 任何 alembic 迁移；不改表结构。")
    print("  幂等：目标值只由 source_protein 决定，写入条件恒为 IS NULL → 重跑 0 变化。")
    return will, per_code


def _oos_rows(stats):
    return sum(n for sp, n in stats.items()
               if sp in KEEP_NULL and KEEP_NULL[sp][0] == "NON_FOOD_OUT_OF_SCOPE")


async def apply(conn, backup_entries):
    """按 code 分组 UPDATE，恒带 IS NULL 守卫；返回实际写入行数。"""
    applied = 0
    by_code = {}
    for sp, (code, _reason) in REMAP.items():
        if sp == NULL_LABEL:
            continue
        by_code.setdefault(code, []).append(sp)
    for code, sps in sorted(by_code.items()):
        res = await conn.fetch(
            f"UPDATE {TABLE} SET {CODE_COLUMN}=$2 "
            f"WHERE {CODE_COLUMN} IS NULL AND source_protein = ANY($1) "
            "RETURNING id, source_protein", sps, code)
        applied += len(res)
        for r in res:
            backup_entries.append({"id": r["id"], "source_protein": r["source_protein"],
                                   "new_code": code, "old_code": None})
        if res:
            print(f"  [APPLY] {code}: {len(res)} 行 <- "
                  f"{sps if len(sps) <= 4 else sps[:4] + ['…']}")
    return applied


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("updated", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    by_code = {}
    for e in entries:
        by_code.setdefault(e["new_code"], []).append(e)
    restored = 0
    for code, es in sorted(by_code.items()):
        ids = [e["id"] for e in es]
        res = await conn.fetch(
            f"UPDATE {TABLE} SET {CODE_COLUMN}=NULL "
            f"WHERE id = ANY($1) AND {CODE_COLUMN} = $2 RETURNING id", ids, code)
        restored += len(res)
        skipped = len(ids) - len(res)
        print(f"  [ROLLBACK] {code}: 还原 {len(res)} 行"
              + (f"，跳过 {skipped} 行（当前值已非本脚本写入值/行已变更）" if skipped else ""))
    print(f"[ROLLBACK] 共还原 {restored}/{len(entries)} 行为 NULL"
          f"（仅本批 id，仅 {CODE_COLUMN} 一列）。")


def write_sidecar(stats, tot, allowed, per_code, will, pending_new, real_err, gaps,
                  stale, dry_run, applied_rows):
    """落盘 sidecar v2：逐值记录 remap / keep-NULL 理由 + 词表变更 + 覆盖度。"""
    mappings = {}
    for sp, (code, reason) in REMAP.items():
        n = stats.get(sp, 0)
        mappings[sp] = {
            "code": code,
            "decision": "REMAP",
            "confidence": "CERTAIN",
            "reason": reason,
            "basis": f"{code}『{allowed.get(code, {}).get('name_cn', code)}』definition",
            "rows": n,
            "rows_null": n,
            "rows_applied": applied_rows.get(sp, 0) if not dry_run else 0,
            "applied": bool(not dry_run and applied_rows.get(sp, 0) > 0),
        }
    for sp, (cat, reason) in KEEP_NULL.items():
        n = stats.get(sp, 0)
        mappings[sp] = {
            "code": None,
            "decision": "KEEP_NULL",
            "confidence": "AMBIGUOUS" if cat != "NON_FOOD_OUT_OF_SCOPE" else "OUT_OF_SCOPE",
            "category": cat,
            "category_label": CATEGORY_LABEL.get(cat, cat),
            "reason": reason,
            "basis": None,
            "rows": n,
            "rows_null": n,
            "rows_applied": 0,
            "applied": False,
        }
        if cat == "NON_FOOD_OUT_OF_SCOPE":
            mappings[sp]["out_of_scope"] = True

    total_rows, filled = tot["total"], tot["filled"]
    remapped = sum(v["rows"] for v in per_code.values()) if dry_run else sum(
        applied_rows.values())
    amb = {sp: e for sp, e in mappings.items()
           if e["decision"] == "KEEP_NULL" and e.get("confidence") == "AMBIGUOUS"}
    oos = {sp: e for sp, e in mappings.items() if e.get("out_of_scope")}

    summary = {
        "mode": "dry-run" if dry_run else "apply",
        "mapping_version": MAPPING_VERSION,
        "table": TABLE,
        "column": CODE_COLUMN,
        "basis": "peptide_type_categories.name_cn/definition",
        "rows_total": total_rows,
        "rows_filled_before": filled,
        "coverage_before_pct": round(filled / total_rows * 100, 2),
        "rows_remapped": remapped,
        "rows_filled_after": filled + remapped,
        "coverage_after_pct": round((filled + remapped) / total_rows * 100, 2),
        "rows_still_null": total_rows - filled - remapped,
        "still_null_breakdown": {
            "ambiguous_rows": sum(e["rows"] for e in amb.values()),
            "out_of_scope_rows": sum(e["rows"] for e in oos.values()),
            "source_protein_null_rows": stats.get(NULL_LABEL, 0),
        },
        "rows_by_new_code": {c: v["rows"] for c, v in sorted(per_code.items()) if v["rows"]},
        "remap_values": sorted(REMAP),
        "keep_null_values": sorted(sp for sp in KEEP_NULL if sp != NULL_LABEL),
        "keep_null_by_category": {
            cat: {"rows": sum(n for sp, n in stats.items()
                              if sp in KEEP_NULL and KEEP_NULL[sp][0] == cat),
                  "values": sorted(sp for sp in KEEP_NULL
                                   if sp != NULL_LABEL and KEEP_NULL[sp][0] == cat)}
            for cat in CATEGORY_LABEL
        },
        "vocab_codes_total": len(allowed),
        "pending_vocab_codes": pending_new,
        "real_vocab_err": real_err,
        "mapping_gaps": gaps,
        "stale_mapping_keys": stale,
        "protected_existing_rows": filled,
        "vocab_changes": {
            "version": "peptide_type_vocab_v2",
            "new_codes": [{"code": n["code"], "name_cn": n["name_cn"],
                           "name_en": n["name_en"], "parent_code": n["parent_code"],
                           "definition": n["definition"], "examples": n["examples"]}
                          for n in NEW_CODES],
            "definition_fixes": [{"code": code, "definition": fx["definition"],
                                  "why": fx["why"]}
                                 for code, fx in DEF_FIXES.items()],
            "applied_by": "expand_peptide_type_vocab.py",
        },
        "notes": [
            "只写 peptide_type_code 一列，且仅 IS NULL 行；不写 updated_at。",
            "已填的 7307 行物理不可达（WHERE 恒带 IS NULL），绝不覆盖。",
            "重映射为定义性映射：每值可逐字引用 peptide_type_categories.definition。",
            "KEEP_NULL 逐值记因：ECM/核蛋白/跨码/物种泛称/组织泛称/非食源一律留 NULL。",
            "YEAST.parent_code=PLANT 为归组妥协（真菌独立于植物界），definition 内已说明。",
        ],
        "_lead_review": [
            "YEAST 父级：既有软标签无 FUNGAL，暂挂 PLANT；"
            "若前端新增 FUNGAL 分组，只需改 expand 脚本中该行 parent_code。",
            "ALB definition 已扩至含 hemoglobin，但 name_cn 仍为『血清白蛋白』"
            "（本次按约束不改 name_cn）——是否改名由 lead 决定。",
            "Sea cucumber / Jellyfish 虽新增 MOLLUSK 仍留 NULL（棘皮/刺胞动物，非软体动物）。",
            "Fibrinogen 18 行仍 NULL：ALB 定义已显式排除凝血因子。",
        ],
    }
    data = {
        "generated_at": _now(),
        "basis": "peptide_type_categories.name_cn/definition",
        "mapping_version": MAPPING_VERSION,
        "mode": "dry-run" if dry_run else "apply",
        "mappings": mappings,
        "summary": summary,
    }
    SIDECAR.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=False),
                       encoding="utf-8")
    print(f"\n[SIDECAR] 审计 sidecar v2 -> {SIDECAR.name}"
          f"（{len(mappings)} 个值：REMAP {len(REMAP)} / KEEP_NULL {len(KEEP_NULL)}）")
    return data


async def _run(dry_run, allow_gaps):
    conn = await asyncpg.connect(DB_DSN)
    try:
        vocab = await load_vocab(conn)
        allowed = set(vocab)
        stats = await scan_null(conn)
        tot = await totals(conn)
        already = await filled_among_targets(conn)
        pending_new, real_err, gaps, stale = validate(stats, allowed)
        samples = await sample_rows(conn, [k for k in REMAP if k != NULL_LABEL])

        will, per_code = print_report(stats, tot, vocab, allowed, samples, pending_new,
                                      real_err, gaps, stale, already, dry_run)

        hard_fail = bool(real_err) or bool(pending_new) or (gaps and not allow_gaps) \
            or already != 0
        if hard_fail and not dry_run:
            print("\n[REFUSING] 预检未通过（真越界 / 待扩码 / 映射缺口 / 目标值已有已填行），"
                  "--apply 已拒绝。")
            sys.exit(4)

        if dry_run:
            write_sidecar(stats, tot, vocab, per_code, will, pending_new, real_err,
                          gaps, stale, True, {})
            print(f"\n[dry-run] 未写库、未落备份。将重映射 {will} 行"
                  f"（{len(REMAP)} 个 source_protein 值）。")
            if real_err or (gaps and not allow_gaps):
                print("[WARN] 存在真越界/映射缺口（见上），--apply 会被拒绝。")
                sys.exit(5)
            if pending_new:
                print("[顺序] 新 4 码尚未写入词表 —— 属预期；须先 apply 扩码脚本，"
                      "再 apply 本脚本（否则 FK 会拒）。")
            print("确认后执行：")
            print("  python scripts/expand_peptide_type_vocab.py --apply --yes-i-know")
            print("  python scripts/remap_ambiguous_types.py --apply --yes-i-know")
            return

        backup_entries = []
        applied = await apply(conn, backup_entries)
        BACKUP.write_text(json.dumps({
            "note": "remap_ambiguous_types.py apply 前状态备份（供 --rollback 精确还原）",
            "mapping_version": MAPPING_VERSION,
            "generated_at": _now(),
            "column": CODE_COLUMN,
            "updated": backup_entries,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n[BACKUP] {len(backup_entries)} 行 (id + source_protein + new_code, "
              f"old_code=NULL) -> {BACKUP.name}")
        applied_rows = {}
        for e in backup_entries:
            applied_rows[e["source_protein"]] = applied_rows.get(
                e["source_protein"], 0) + 1
        write_sidecar(stats, tot, vocab, per_code, will, pending_new, real_err, gaps,
                      stale, False, applied_rows)
        print(f"[APPLY] 实际写入 {applied}/{will} 行（只写 {CODE_COLUMN} 一列，"
              f"未写 updated_at）；幂等：重跑将 0 变化。")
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
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批")
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚 二次确认硬守卫")
    ap.add_argument("--allow-gaps", action="store_true",
                    help="允许映射缺口（DB 出现未覆盖 NULL 值时不退出 5，仅警告）")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(_rollback())
        return
    asyncio.run(_run(dry_run=not args.apply, allow_gaps=args.allow_gaps))


if __name__ == "__main__":
    main()
