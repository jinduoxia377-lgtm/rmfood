# -*- coding: utf-8 -*-
"""D1 受控词表扩码 + 定义缺陷修复（peptide_type_categories，dimension='peptide_type'）。

背景（实测，见 dry-run 与 lead 简报）：
    bioactive_peptides 共 8451 行，peptide_type_code 已填 7307（86.46%），NULL 1144 行。
    NULL 中 412 行判为 AMBIGUOUS —— 其中相当一部分**不是真的判不清**，而是词表缺码：
    软体动物（Mussel/Oyster 97 行）、鱼卵（Roe protein 51 行）、酵母（Yeast extract 1 行）、
    其它种子/坚果（Amaranth/Chia/Hemp/Walnut 4 行）四类在现有 18 码中**无语义对应**，
    被迫留 NULL。同时 ALB / MEAT 两条 definition 存在**外延与内涵不一致**的缺陷：
    curated 白名单已把 Hemoglobin/Bovine blood/Porcine hemoglobin 归 ALB、把 Myoglobin 归
    MEAT，但 live DB 的 definition 未点名血液源蛋白与肌红蛋白，导致「按定义可判」的映射
    在审计上缺依据。

本脚本做什么（仅数据操作，**绝不建/改 alembic 迁移**，不改表结构）：
    (A) 扩码：新增 4 个码 —— MOLLUSK / FISH-ROE / YEAST / SEED-OTHER。
        每码写全 name_cn/name_en/definition/examples/parent_code/sort_order/is_active/source；
        definition 写可判别特征（与现有码的边界），避免语义重叠。
    (B) 定义修复：仅改 ALB / MEAT 的 definition 文本（**不改 code/name_cn/parent_code**）。
    (C) 其余 18 码的 code 字段与文本**逐字不动**。

parent_code 兼容性（重要，已实测）：
    peptide_type_categories.parent_code 是**软层级标签，表上无 FK、也非独立行**
    （whitelist sidecar 的 parent_legend 明示『仅软标签，不插入为独立行』）。
    现有取值集合（dimension='peptide_type'）= {ANIMAL, PLANT, ALGAE, MILK}。
    本脚本新增行**只用这 4 个既有取值**，不新建父级层级；apply 前强制校验越界即拒绝。
    YEAST 落 PLANT 是**归组口径妥协**（真菌独立于植物界），已在 definition 内逐字说明，
    并在 dry-run 报告中作为 [PARENT-COMPROMISE] 显式标注交 lead 复核。

非破坏 / 幂等 / 可回滚：
    - 只写 peptide_type_categories 一行一码；只 INSERT 4 个新 code 或 UPDATE 2 处 definition
      （+ updated_at 簿记列；该表无 updated_at 触发器，不显式写会留错的审计时间）。
    - 幂等：新码按 code 取现有行逐字段比对，全等则跳过；ALB/MEAT 用
      `definition IS DISTINCT FROM $2` 守卫 → 重跑 0 变化。
    - 漂移守卫：ALB/MEAT 若 live 文本既不等于预期旧文、也不等于目标新文，判为他人已改，
      [DRIFT] 跳过（--force 可强制覆盖）。防止覆盖并发 seed。
    - --apply 前把将改动行（id + code + 旧 definition/updated_at）备份到
      expand_vocab_backup.json；--rollback 按备份精确还原 definition 或删除本批新增行。
    - 删除新增行前**先查引用**：若已有 bioactive_peptides 行引用该 code，拒绝删除
      （FK 是 ON DELETE SET NULL，硬删会把已重映射行的值静默抹成 NULL）——
      须先跑 remap_ambiguous_types.py --rollback。

绝不伪造：
    definition/examples 只写分类学与可判别特征（蛋白家族/来源组织/特征残基/边界），
    不含任何具体肽序列、活性值、PMID/DOI，也不写「某 code 有 N 条肽」。

用法:
  python scripts/expand_peptide_type_vocab.py                        # dry-run（默认）
  python scripts/expand_peptide_type_vocab.py --apply --yes-i-know   # 写库（先备份）
  python scripts/expand_peptide_type_vocab.py --rollback --yes-i-know # 按备份还原本批
"""
import argparse
import asyncio
import difflib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import asyncpg

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

_HERE = Path(__file__).resolve().parent
DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
BACKUP = _HERE / "expand_vocab_backup.json"
VOCAB_TABLE = "peptide_type_categories"
PEPTIDES_TABLE = "bioactive_peptides"
DIMENSION = "peptide_type"
VOCAB_VERSION = "peptide_type_vocab_v2"
BASE_ROW_COUNT = 18  # 扩码前基线（dry-run 用于自检）

# 既有 parent_code 取值集合（实测 dimension='peptide_type' 全部取值）。
# 硬约束：新增行只准落在这 4 个既有软标签上，绝不新建父级层级。
ALLOWED_PARENTS = ("ANIMAL", "PLANT", "ALGAE", "MILK")

# ---------------------------------------------------------------------------
# (A) 新增 4 码。definition 逐条写「可判别特征 + 边界」，与现有码不重叠。
#     依据：食品蛋白化学常识（来源组织 / 特征蛋白 / 特征残基 / 分类学位置）。
# ---------------------------------------------------------------------------
NEW_CODES = [
    {
        "code": "MOLLUSK",
        "name_cn": "软体动物蛋白",
        "name_en": "Mollusk protein",
        "parent_code": "ANIMAL",
        "sort_order": 190,
        "definition": (
            "来自软体动物门（Mollusca）双壳纲（贻贝/牡蛎/扇贝/蛤）及腹足纲（鲍/螺）"
            "的肌肉或组织蛋白，以肌球蛋白 myosin / 肌动蛋白 actin 及双壳类特征性的"
            "副肌球蛋白 paramyosin 为代表，典型不含羟脯氨酸。"
            "判别边界：来源须是软体动物组织蛋白；胶原/明胶语境仍归 COL"
            "（如 Fish skin collagen / Sea cucumber collagen 均属 COL，不归本码）；"
            "棘皮动物（海参 Sea cucumber）与刺胞动物（水母 Jellyfish）非软体动物，"
            "不归本码。"
        ),
        "examples": (
            "软体动物组织蛋白源肽（贻贝/牡蛎/扇贝/蛤），含副肌球蛋白 paramyosin 特征"
        ),
        "is_active": True,
        "source": "curated",
    },
    {
        "code": "FISH-ROE",
        "name_cn": "鱼卵蛋白",
        "name_en": "Fish roe protein",
        "parent_code": "ANIMAL",
        "sort_order": 200,
        "definition": (
            "来自鱼类卵巢/鱼卵（roe）的蛋白，以卵黄蛋白原衍生蛋白"
            "（卵黄脂磷蛋白 lipovitellin、卵黄高磷蛋白 phosvitin）及卵膜蛋白"
            "（chorion 类）为代表，富含磷酸化丝氨酸。"
            "判别边界：禽蛋黄（egg yolk）不归本码，归 EGG-Y；"
            "鱼卵语境下明确点名胶原（collagen）者仍归 COL。"
        ),
        "examples": (
            "鱼卵蛋白源肽（鲑/鳕/鲱鱼籽），富卵黄高磷蛋白 phosvitin 的磷酸化 Ser"
        ),
        "is_active": True,
        "source": "curated",
    },
    {
        "code": "YEAST",
        "name_cn": "酵母蛋白",
        "name_en": "Yeast protein",
        "parent_code": "PLANT",
        "sort_order": 210,
        "definition": (
            "来自酵母（Saccharomyces cerevisiae 等真菌 Fungi）菌体或抽提物的蛋白，"
            "以酵母抽提物（yeast extract）中的酶解蛋白/核苷酸伴生蛋白及酵母"
            "甘露糖蛋白 mannoprotein 为代表。"
            "判别边界：来源为酵母/真菌发酵物；藻类归 ALG，不归本码。"
            "分类学说明：真菌独立于植物界与动物界，本表软层级无 FUNGAL 节点，"
            "parent_code 暂挂 PLANT 仅按食品原料『植物性原料』归组，"
            "不代表植物学归属。"
        ),
        "examples": "酵母抽提物/酵母菌体蛋白源肽（Saccharomyces）",
        "is_active": True,
        "source": "curated",
    },
    {
        "code": "SEED-OTHER",
        "name_cn": "其它种子/坚果蛋白",
        "name_en": "Other seed/nut protein",
        "parent_code": "PLANT",
        "sort_order": 220,
        "definition": (
            "未被现有植物码（SOY/WHT/ZEIN/CORN/RICE/OAT/PEA/MUNG/LENTIL/SES）覆盖的"
            "种子与坚果储藏蛋白，以 11S/7S 球蛋白、2S 白蛋白及油料坚果蛋白"
            "（苋菜籽 amaranth、奇亚籽 chia、火麻仁 hemp、核桃 walnut）为代表。"
            "判别边界：须为植物种子/坚果来源且不落入任何已命名作物专属码；"
            "凡已知作物（大豆/小麦/玉米/大米/燕麦/豌豆/绿豆/扁豆/芝麻）必须用其专属码，"
            "本码不作兜底。"
        ),
        "examples": (
            "其它种子/坚果蛋白源肽（苋菜籽/奇亚籽/火麻仁/核桃），以 11S/7S 球蛋白为主"
        ),
        "is_active": True,
        "source": "curated",
    },
]

NEW_CODE_FIELDS = (
    "code", "name_cn", "name_en", "parent_code", "definition", "examples",
    "sort_order", "is_active", "source",
)

# ---------------------------------------------------------------------------
# (B) 定义缺陷修复：仅 definition 文本。code / name_cn / parent_code 一律不动。
#     expected_pre 用于漂移守卫（live 文本与之不符且也不等于目标 → 判为他人已改）。
# ---------------------------------------------------------------------------
DEF_FIXES = {
    "ALB": {
        "expected_pre": (
            "来自血浆/血清白蛋白（BSA）的球状蛋白家族；特征为不含羟脯氨酸（无 Hyp）、"
            "含二硫键。须与胶原（COL）严格区分。"
        ),
        "definition": (
            "血液源球状蛋白家族（血清白蛋白 BSA / 血红蛋白 hemoglobin 等血液源蛋白）；"
            "特征为不含羟脯氨酸（无 Hyp）。须与胶原（COL）严格区分。"
            "判别边界：肌红蛋白 myoglobin 为肌肉源，归 MEAT 不归本码；"
            "纤维蛋白原 fibrinogen 等凝血因子属非球状聚合蛋白，不外推至本码。"
        ),
        "why": (
            "curated 白名单已把 Hemoglobin / Bovine blood / Porcine hemoglobin 归 ALB，"
            "但 live definition 只写『血浆/血清白蛋白（BSA）』，外延窄于实际用法；"
            "同时补入 myoglobin→MEAT、fibrinogen 不外推两条边界，防止 ALB 被当血液蛋白兜底。"
        ),
    },
    "MEAT": {
        "expected_pre": (
            "来自畜/鱼肉肌原纤维蛋白（肌球蛋白/肌动蛋白）的蛋白家族，经酶解产生。"
        ),
        "definition": (
            "来自畜/禽/鱼肉肌原纤维蛋白（肌球蛋白 myosin / 肌动蛋白 actin）及"
            "肌肉源球蛋白（肌红蛋白 myoglobin）的蛋白家族，经酶解产生。"
            "判别边界：软体动物组织蛋白归 MOLLUSK、鱼卵/鱼籽蛋白归 FISH-ROE；"
            "血液源血红蛋白归 ALB 不归本码。"
        ),
        "why": (
            "curated 白名单已把 Myoglobin / Tropomyosin 归 MEAT，但 live definition 只写"
            "『肌原纤维蛋白（肌球蛋白/肌动蛋白）』，未含肌浆蛋白 myoglobin；"
            "同时补入与新增 MOLLUSK / FISH-ROE / ALB 的三条边界，避免肌源码与软体/鱼卵/血液互串。"
        ),
    },
}


def _now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _char_diff(old, new):
    """字符级差异片段（中文友好），供 dry-run 展示 definition 变化。"""
    sm = difflib.SequenceMatcher(None, old or "", new or "")
    out = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            continue
        if tag in ("replace", "delete"):
            out.append(("-", old[i1:i2]))
        if tag in ("replace", "insert"):
            out.append(("+", new[j1:j2]))
    return out


async def load_vocab(conn):
    """读 dimension='peptide_type' 全部行 + 全表 code→dimension（查跨维度撞码）。"""
    rows = await conn.fetch(
        f"SELECT id, code, name_cn, name_en, parent_code, dimension, definition, "
        f"examples, sort_order, is_active, source, updated_at "
        f"FROM {VOCAB_TABLE} WHERE dimension=$1 ORDER BY sort_order, code", DIMENSION)
    vocab = {r["code"]: dict(r) for r in rows}
    all_codes = await conn.fetch(f"SELECT code, dimension FROM {VOCAB_TABLE}")
    return vocab, {r["code"]: r["dimension"] for r in all_codes}


async def count_refs(conn, code):
    """该 code 当前被多少条 bioactive_peptides 引用（删除前必查）。"""
    return await conn.fetchval(
        f"SELECT count(*) FROM {PEPTIDES_TABLE} WHERE peptide_type_code=$1", code)


def plan_changes(vocab, code_dimension):
    """算出 (inserts, updates, skips, problems, drift)。纯只读规划。"""
    inserts, updates, skips, problems, drift = [], [], [], [], []
    for nc in NEW_CODES:
        code = nc["code"]
        if code in code_dimension and code not in vocab:
            problems.append(
                f"{code}: 全表已存在同 code 但 dimension={code_dimension[code]!r}"
                f"（code 列全局 UNIQUE）——拒绝写入，交人工处理")
            continue
        cur = vocab.get(code)
        if cur is None:
            inserts.append(nc)
            continue
        diffs = {f: (cur.get(f), nc[f]) for f in NEW_CODE_FIELDS
                 if cur.get(f) != nc[f]}
        if diffs:
            updates.append({"code": code, "old": cur, "new": nc, "diff_fields": diffs})
        else:
            skips.append(code)

    for code, fix in DEF_FIXES.items():
        cur = vocab.get(code)
        if cur is None:
            problems.append(f"{code}: 词表不存在该码，无法修 definition（不新建）")
            continue
        live = cur["definition"]
        if live == fix["definition"]:
            skips.append(f"{code}(definition 已是目标值)")
        elif live.strip() == fix["expected_pre"].strip():
            updates.append({"code": code, "old": cur, "new": fix,
                            "diff_fields": {"definition": (live, fix["definition"])}})
        else:
            drift.append({"code": code, "live": live,
                          "expected_pre": fix["expected_pre"],
                          "target": fix["definition"]})

    parents_bad = [nc["code"] for nc in NEW_CODES
                   if nc["parent_code"] not in ALLOWED_PARENTS]
    for code in parents_bad:
        parents_bad_code = next(n for n in NEW_CODES if n["code"] == code)
        problems.append(
            f"{code}: parent_code={parents_bad_code['parent_code']!r} 不在既有软标签集合 "
            f"{list(ALLOWED_PARENTS)} 内（禁止新建父级层级）")
    return inserts, updates, skips, problems, drift


def print_report(vocab, inserts, updates, skips, problems, drift, refs, dry_run, force):
    mode = "dry-run" if dry_run else "APPLY"
    print(f"=== D1 受控词表扩码 + 定义修复（{mode}，vocab={VOCAB_VERSION}）===")
    print(f"[范围] {VOCAB_TABLE} dimension={DIMENSION} 现有 {len(vocab)} 码"
          f"（基线 {BASE_ROW_COUNT}）→ 拟新增 {len(inserts)} 码，修 definition {len(updates)} 处。")
    print("[硬约束] 本脚本不建/不改任何 alembic 迁移；不改表结构；只写词表行。")

    # ---- (A) 新码定义全文 ----
    parent_dist = {}
    for r in vocab.values():
        parent_dist[r["parent_code"]] = parent_dist.get(r["parent_code"], 0) + 1
    print("\n[A] 新增 4 码 —— 定义全文")
    print(f"  现有 parent_code 分布（实测，软标签无 FK）："
          f"{dict(sorted(parent_dist.items(), key=lambda kv: str(kv[0])))}")
    print(f"  既有 parent_code 取值集合 = {list(ALLOWED_PARENTS)}")
    print("  新增行是否新建父级层级：否（4 码 parent 全部落在既有取值内）\n")
    for i, nc in enumerate(NEW_CODES, 1):
        state = "将插入" if nc in inserts else (
            "已存在且字段一致（幂等跳过）" if nc["code"] in skips else "已存在但字段有差异（将更新）")
        print(f"  --- ({i}/4) {nc['code']} [{state}] ---")
        print(f"    name_cn    : {nc['name_cn']}")
        print(f"    name_en    : {nc['name_en']}")
        print(f"    parent_code: {nc['parent_code']}"
              f"  ({'既有软标签，兼容' if nc['parent_code'] in ALLOWED_PARENTS else '越界!'})")
        print(f"    sort_order : {nc['sort_order']}")
        print(f"    is_active  : {nc['is_active']}")
        print(f"    source     : {nc['source']}")
        print(f"    examples   : {nc['examples']}")
        print(f"    definition : {nc['definition']}")
        print()
    if any(n["code"] == "YEAST" for n in NEW_CODES):
        print("  [PARENT-COMPROMISE] YEAST.parent_code=PLANT：真菌独立于植物界，"
              "但既有软标签无 FUNGAL；按简报『不新建父级层级』落 PLANT，")
        print("                      已在 definition 内逐字说明『仅按食品原料植物性原料归组，"
              "不代表植物学归属』。")
        print("                      若后续前端支持 FUNGAL 分组，迁移只需改这一行的 parent_code。")

    # ---- (B) 定义 diff ----
    print("\n[B] ALB / MEAT definition 修复（仅 definition 文本；code/name_cn/parent_code 不动）")
    for code, fix in DEF_FIXES.items():
        cur = vocab.get(code)
        print(f"\n  --- {code}（{cur['name_cn'] if cur else '?'}，parent="
              f"{cur['parent_code'] if cur else '?'}）---")
        print(f"    修复依据: {fix['why']}")
        print(f"    OLD: {cur['definition'] if cur else '(缺行)'}")
        print(f"    NEW: {fix['definition']}")
        if cur:
            parts = _char_diff(cur["definition"], fix["definition"])
            print(f"    变化片段（{len(parts)} 段，-旧 / +新）:")
            for sign, txt in parts:
                print(f"      {sign} {txt}")
        print(f"    不动字段: code={code} name_cn={cur['name_cn'] if cur else '?'} "
              f"parent_code={cur['parent_code'] if cur else '?'} "
              f"sort_order={cur['sort_order'] if cur else '?'} examples（原样保留）")
    for d in drift:
        print(f"\n  [DRIFT] {d['code']}: live definition 既不等于预期旧文也不等于目标新文")
        print(f"    live        : {d['live']}")
        print(f"    expected_pre: {d['expected_pre']}")
        print(f"    → {'--force 将强制覆盖' if force else '将跳过（防覆盖并发 seed）；如确需覆盖加 --force'}")

    # ---- (C) 写入计划 ----
    print("\n[C] 写入计划")
    print(f"  INSERT 新码      : {len(inserts)} 行 -> "
          f"{[n['code'] for n in inserts] or '（无，已全部存在）'}")
    upd_new = [u for u in updates if u["code"] in {n["code"] for n in NEW_CODES}]
    upd_fix = [u for u in updates if u["code"] in DEF_FIXES]
    print(f"  UPDATE 新码字段  : {len(upd_new)} 行 -> "
          f"{[u['code'] for u in upd_new] or '（无）'}")
    print(f"  UPDATE definition: {len(upd_fix)} 行 -> "
          f"{[u['code'] for u in upd_fix] or '（无）'}")
    print(f"  幂等跳过         : {len(skips)} 项 -> {skips or '（无）'}")
    print(f"  硬问题           : {len(problems)} 项"
          + ("" if not problems else "（存在则 --apply 拒绝）"))
    for p in problems:
        print(f"    [ERR] {p}")

    # ---- references ----
    print("\n[引用核查] 新码当前被引用行数（apply 后用于删除守卫）：")
    for nc in NEW_CODES:
        n = refs.get(nc["code"], 0)
        print(f"    {nc['code']:11} {n} 行"
              + ("  <-- 已被引用，rollback 删除会被拒绝（须先回滚 remap）" if n else ""))

    print(f"\n[列保护确认] 只动 {VOCAB_TABLE} 的行：INSERT 4 新码（每码 9 字段）"
          "+ UPDATE 2 处 definition（另写 updated_at 簿记列，该表无 updated_at 触发器）。")
    print("  **不动** 既有 18 码的 code/name_cn/parent_code/sort_order/examples/is_active/source；")
    print("  **不动** bioactive_peptides 任何列（重映射是 remap_ambiguous_types.py 的职责）；")
    print("  **不动** 任何 alembic 迁移文件、不改表结构。")
    return [u for u in updates]


async def apply(conn, inserts, updates):
    """INSERT 新码 + UPDATE 定义；返回备份条目。"""
    entries = []
    for nc in inserts:
        new_id = await conn.fetchval(
            f"INSERT INTO {VOCAB_TABLE} "
            "(code,name_cn,name_en,dimension,parent_code,definition,examples,"
            "sort_order,is_active,source) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
            nc["code"], nc["name_cn"], nc["name_en"], DIMENSION, nc["parent_code"],
            nc["definition"], nc["examples"], nc["sort_order"], nc["is_active"],
            nc["source"])
        entries.append({"action": "insert", "code": nc["code"], "id": new_id,
                        "old": None})
        print(f"  [INSERT] {nc['code']} ({nc['name_cn']}) id={new_id}")

    for u in updates:
        code = u["code"]
        old = u["old"]
        if code in DEF_FIXES:
            new_def = DEF_FIXES[code]["definition"]
            res = await conn.fetchval(
                f"UPDATE {VOCAB_TABLE} SET definition=$2, updated_at=now() "
                "WHERE code=$1 AND definition IS DISTINCT FROM $2 RETURNING id",
                code, new_def)
            entries.append({"action": "update_definition", "code": code, "id": old["id"],
                            "old": {"definition": old["definition"],
                                    "updated_at": str(old["updated_at"])}})
            print(f"  [UPDATE-DEF] {code} id={res if res else old['id']} "
                  f"（definition 已更新，旧值已备份）")
        else:
            nc = u["new"]
            res = await conn.fetchval(
                f"UPDATE {VOCAB_TABLE} SET name_cn=$2, name_en=$3, parent_code=$4, "
                "definition=$5, examples=$6, sort_order=$7, is_active=$8, source=$9, "
                "updated_at=now() WHERE code=$1 RETURNING id",
                code, nc["name_cn"], nc["name_en"], nc["parent_code"], nc["definition"],
                nc["examples"], nc["sort_order"], nc["is_active"], nc["source"])
            entries.append({"action": "update_new_code", "code": code, "id": old["id"],
                            "old": {f: old[f] for f in NEW_CODE_FIELDS}})
            print(f"  [UPDATE-NEW] {code} id={res} （字段对齐到目标值）")
    return entries


async def rollback(conn):
    """按备份还原：update_* 还原旧值；insert 删除，但引用非零则拒绝。"""
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("updated", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    restored, deleted, refused = 0, 0, []
    for e in reversed(entries):
        code = e["code"]
        if e["action"] == "insert":
            n = await count_refs(conn, code)
            if n:
                refused.append((code, n))
                print(f"  [ROLLBACK-REFUSE] {code}: 仍被 {n} 行 bioactive_peptides 引用，"
                      f"拒绝删除（FK ON DELETE SET NULL 会静默抹成 NULL）")
                continue
            res = await conn.fetchval(
                f"DELETE FROM {VOCAB_TABLE} WHERE code=$1 AND dimension=$2 RETURNING id",
                code, DIMENSION)
            if res is not None:
                deleted += 1
                print(f"  [ROLLBACK] 删除本批新增 {code} id={res}")
            continue
        old = e["old"]
        if e["action"] == "update_definition":
            res = await conn.fetchval(
                f"UPDATE {VOCAB_TABLE} SET definition=$2::text, "
                "updated_at=$3::timestamptz WHERE code=$1 RETURNING id",
                code, old["definition"], old["updated_at"])
        else:
            res = await conn.fetchval(
                f"UPDATE {VOCAB_TABLE} SET name_cn=$2, name_en=$3, parent_code=$4, "
                "definition=$5, examples=$6, sort_order=$7, is_active=$8, source=$9 "
                "WHERE code=$1 RETURNING id",
                code, old["name_cn"], old["name_en"], old["parent_code"],
                old["definition"], old["examples"], old["sort_order"],
                old["is_active"], old["source"])
        if res is not None:
            restored += 1
            print(f"  [ROLLBACK] 还原 {code} 旧值 id={res}")
    print(f"[ROLLBACK] 还原 {restored} 行、删除本批新增 {deleted} 行"
          f"（被引用拒绝删除 {len(refused)} 个 -> {[c for c, _ in refused]}）。")
    if refused:
        print("[ROLLBACK] 提示：请先跑 `remap_ambiguous_types.py --rollback --yes-i-know` "
              "把引用清空，再重跑本回滚。")


async def _run(dry_run, force):
    conn = await asyncpg.connect(DB_DSN)
    try:
        vocab, code_dimension = await load_vocab(conn)
        inserts, updates, skips, problems, drift = plan_changes(vocab, code_dimension)
        refs = {nc["code"]: await count_refs(conn, nc["code"]) for nc in NEW_CODES}

        if drift and force:
            for d in drift:
                cur = vocab[d["code"]]
                updates.append({"code": d["code"], "old": cur, "new": DEF_FIXES[d["code"]],
                                "diff_fields": {"definition": (d["live"],
                                                               d["target"])}})
        # --force 时把 drift 项并入写入计划
        force_codes = {d["code"] for d in drift} if force else set()

        upd = print_report(vocab, inserts, updates, skips, problems, drift, refs,
                           dry_run, force)

        if dry_run:
            print(f"\n[dry-run] 未写库、未落备份。将 INSERT {len(inserts)} 行、"
                  f"UPDATE {len(upd)} 行定义。")
            if problems:
                print("[WARN] 存在硬问题（见 [ERR]），--apply 会被拒绝。")
            print("确认后执行：")
            print("  python scripts/expand_peptide_type_vocab.py --apply --yes-i-know")
            return

        if problems:
            print("\n[REFUSING] 预检未通过（见 [ERR]），--apply 已拒绝。")
            sys.exit(4)

        entries = await apply(conn, inserts, updates)
        BACKUP.write_text(json.dumps({
            "note": "expand_peptide_type_vocab.py apply 前状态备份（供 --rollback 精确还原）",
            "vocab_version": VOCAB_VERSION,
            "generated_at": _now(),
            "table": VOCAB_TABLE,
            "dimension": DIMENSION,
            "force_codes": sorted(force_codes),
            "updated": entries,
        }, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
        print(f"\n[BACKUP] {len(entries)} 条改动记录 -> {BACKUP.name}")
        print(f"[APPLY] INSERT {len(inserts)} 码 + 更新 {len(upd)} 处定义；"
              f"幂等：重跑将 0 变化。")
        print("[APPLY] 只写词表行；bioactive_peptides 未触碰；未建/未改迁移文件。")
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
    ap.add_argument("--force", action="store_true",
                    help="ALB/MEAT live 文本漂移时强制覆盖（默认跳过防误改）")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(_rollback())
        return
    asyncio.run(_run(dry_run=not args.apply, force=args.force))


if __name__ == "__main__":
    main()
