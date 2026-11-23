# -*- coding: utf-8 -*-
"""P0 收尾三件套：残余 measure_type 专家判定 + activity_types 确定性解析 + 非食源数据质量报告。

背景（已实测，见 dry-run 输出）：
    rmfood.bioactive_peptides 共 8451 行。本脚本处理三块互不重叠的范围：

    (1) 文献层残余 measure_type（**仅 4 行**，实测）：
        measure_type='UNSPECIFIED' 且 activity_value IS NOT NULL 的行只有 4 行，
        unit 全为 'μM'：id=704（Rice protein / ACE inhibitory / 12.5）、
        id=7941、id=7942（β-Casein / ACE inhibitory / 5.0、9.0，evidence_note 为空）、
        id=7966（β-Casein / DPP-IV inhibitory / 49.6，evidence_note 点名 Ile-Pro-Ile=Diprotin A）。

        判定铁律（无证据绝不猜）：
          * 有可溯源证据（PMID+全文核验 / 具体分子名+经典 IC50 文献）→ ACCEPT_IC50：
            measure_type='IC50'、measure_source='derived'（**不是** 'literature'——
            原文并未逐字写 IC50，这是领域推断），measure_evidence 逐字记录推断依据。
          * evidence_note 为空、无任何可把「单一 μM 值」绑定到 IC50 的证据 → WITHHELD：
            **留 measure_type='UNSPECIFIED' + needs_review=true，绝不猜**。

    (2) activity_types 解析：
        现状 0/8451 填充。activity_type 100% 填充，实测 28 个 distinct 值，
        其中仅 1 行含分隔符（id=126 'Anticancer/Cholesterol-lowering'），
        当前**没有**任何行含分号（';' 规则为将来多值预留，非现网形态）。
        本脚本对 activity_type 做**确定性切分**，不臆造活动名、不翻译、不做同义词归一。

        ⚠ 列类型与任务书不符（实测 information_schema）：
          bioactive_peptides.activity_types 的 data_type='text'（**不是 JSONB**），
          且已有 btree 索引 ix_bioactive_peptides_activity_types。
          因此本脚本写入的是**紧凑 JSON 数组文本**（如 '["ACE inhibitory"]'），
          语义等价于 JSON 数组、可被 `activity_types::jsonb` 无损转换，
          但它在库里是 text。若需要真正的 JSONB 语义（jsonb 操作符/路径索引），
          必须先做列类型迁移——**不在本脚本范围（禁止改表结构）**。

    (3) 非食源性合成肽数据质量发现：**只出报告，不写库**。
        source_protein ∈ {Synthetic 29, Synthetic analog 29, Artificial construct 24,
        Modified peptide 15, Diatos 1, Transportan 1} 共 99 行，provenance 全为
        'synthetic_unverified'。它们不是食源性多肽，混在「食源性多肽库」里属数据质量问题。
        本脚本把 99 行 + 其它非食源线索写进 data_quality_findings.json，
        并给出建议（迁移/打标），**不执行任何迁移或删除**。

非破坏 / 幂等 / 可回滚 / 控范围：
    - (1) 只 UPDATE 3 列：measure_type / measure_source / measure_evidence（仅 4 行 id）。
      **绝不碰** potency_direction（另一流 S1 已填）、value_numeric/value_unit、
      activity_value/activity_unit、sequence、peptide_type_code、source_protein、
      needs_review（默认不动，见 dry-run 说明）、assay_* 等列。
    - (2) 只 UPDATE 1 列：activity_types（目标值 = 纯函数(activity_type)，重跑 0 变化）。
    - (3) 只写 report 文件，**零 UPDATE**。
    - 不改表结构、不建列、不删行、不碰 alembic/models/api/frontend。
    - --apply 前把将改动行的旧值备份到 finalize_residual_backup.json；
      --rollback 按备份精确还原（含把 activity_types 还原为 NULL）。
    - 幂等：apply 前逐行 re-check 当前值是否仍等于备份旧值，漂移则 SKIP（防覆盖并行流的写入）。

用法:
  python scripts/finalize_residual_measures.py                          # dry-run（默认，只读）
  python scripts/finalize_residual_measures.py --apply --yes-i-know     # 写库（先备份）
  python scripts/finalize_residual_measures.py --rollback --yes-i-know  # 按备份还原本批
"""
import argparse
import asyncio
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import asyncpg

_HERE = Path(__file__).resolve().parent
DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
TABLE = "bioactive_peptides"
BACKUP = _HERE / "finalize_residual_backup.json"
REPORT = _HERE / "data_quality_findings.json"

MEASURE_COLS = ("measure_type", "measure_source", "measure_evidence")

# ---------------------------------------------------------------------------
# (1) 4 行残余 measure_type 的专家判定
#     basis   = 该行**实际存在**的事实（可核对，不夸大）
#     inference = 领域推断（明确标注为推断，不是原文断言）
# ---------------------------------------------------------------------------
MEASURE_DECISIONS = (
    {
        "id": 704,
        "sequence": "LRA",
        "source_protein": "Rice protein",
        "activity_type": "ACE inhibitory",
        "value": "12.5",
        "unit": "μM",
        "decision": "ACCEPT_IC50",
        "target_measure_type": "IC50",
        "target_measure_source": "derived",
        "target_measure_evidence": (
            "expert: ACE inhibitory single μM value in food-peptide paper convention = IC50; "
            "source PMID 33036355 (PMC7600238) table; evidence_note records table extraction + "
            "full-text verification + topic match; DOI 10.3390/nu12103060. "
            "Domain inference (single μM ACE-inhibitory value reported as IC50 in the field), "
            "NOT a verbatim IC50 string in this row."
        ),
        "basis": (
            "evidence_note 记录「PMC7600238 (PMID 33036355) 大米肽论文表格抽取+全文核验+主题匹配」；"
            "literature_doi=10.3390/nu12103060 在库（该 DOI 共 2 行）。"
        ),
        "inference": (
            "食源肽 ACE inhibitory 论文报单一 μM 值，惯例是 IC50；有 PMID+全文核验 → "
            "采纳 IC50，但记为 derived（推断来源），不是 literature（原文逐字）。"
        ),
        "needs_review": (True, "不变（IC50 属领域推断，保留复核标记；如需置 false 请裁定）"),
    },
    {
        "id": 7966,
        "sequence": "Ile-Pro-Ile",
        "source_protein": "β-Casein",
        "activity_type": "DPP-IV inhibitory",
        "value": "49.6",
        "unit": "μM",
        "decision": "ACCEPT_IC50",
        "target_measure_type": "IC50",
        "target_measure_source": "derived",
        "target_measure_evidence": (
            "expert: Ile-Pro-Ile (Diprotin A) DPP-IV inhibitory μM value = IC50; Diprotin A "
            "IC50 against DPP-IV is a literature-established classic value (Rahfeld et al. 1991, "
            "Biochim Biophys Acta 1076(2):314-6, PMID 1671823, DOI 10.1016/0167-4838(91)90284-7); "
            "evidence_note identifies the exact molecule. Domain inference from the identified "
            "molecule, NOT a verbatim IC50 string in this row."
        ),
        "basis": (
            "evidence_note 逐字点名「Ile-Pro-Ile=Diprotin A」，并给出 DOI=10.1016/"
            "0167-4838(91)90284-7 / PMID 1671823（专门表征 Diprotin A 与 DPP-IV 关系）；"
            "序列 Ile-Pro-Ile 与分子名一致。"
        ),
        "inference": (
            "Diprotin A 的 DPP-IV IC50 是该文献确证的经典值；有具体分子名+DOI → 采纳 IC50，"
            "仍记 derived。"
        ),
        "needs_review": (True, "不变（IC50 属领域推断，保留复核标记；如需置 false 请裁定）"),
    },
    {
        "id": 7941,
        "sequence": "Ile-Pro-Pro",
        "source_protein": "β-Casein",
        "activity_type": "ACE inhibitory",
        "value": "5.0",
        "unit": "μM",
        "decision": "WITHHELD",
        "target_measure_type": None,  # → 保持 UNSPECIFIED
        "target_measure_source": None,  # → 保持 none
        "target_measure_evidence": (
            "expert review: activity_value=5.0 μM (ACE inhibitory) with EMPTY evidence_note; "
            "the only literature linkage is a shared literature_doi 10.1016/"
            "j.foodchem.2018.02.012 (shared by exactly this row and id=7942), which does not "
            "assert in-row that this value is IC50. A single μM value alone cannot establish "
            "the measure type. measure_type withheld as UNSPECIFIED, needs_review stays true."
        ),
        "basis": (
            "evidence_note 为 NULL、reported_activity 为 NULL；仅有 literature_doi="
            "10.1016/j.foodchem.2018.02.012（全库该 DOI 只覆盖 7941/7942 两行，无逐行注记）。"
        ),
        "inference": (
            "无任何可把「5.0 μM」绑定到 IC50 的行内证据 → 留 UNSPECIFIED + needs_review=true。"
            "（评审附注：IPP 的数值与文献常见 IC50 量级巧合，但巧合不构成证据，按铁律不采纳。）"
        ),
        "needs_review": (True, "保持 true"),
    },
    {
        "id": 7942,
        "sequence": "Val-Pro-Pro",
        "source_protein": "β-Casein",
        "activity_type": "ACE inhibitory",
        "value": "9.0",
        "unit": "μM",
        "decision": "WITHHELD",
        "target_measure_type": None,
        "target_measure_source": None,
        "target_measure_evidence": (
            "expert review: activity_value=9.0 μM (ACE inhibitory) with EMPTY evidence_note; "
            "the only literature linkage is a shared literature_doi 10.1016/"
            "j.foodchem.2018.02.012 (shared by exactly this row and id=7941), which does not "
            "assert in-row that this value is IC50. A single μM value alone cannot establish "
            "the measure type. measure_type withheld as UNSPECIFIED, needs_review stays true."
        ),
        "basis": (
            "evidence_note 为 NULL、reported_activity 为 NULL；仅有 literature_doi="
            "10.1016/j.foodchem.2018.02.012（全库该 DOI 只覆盖 7941/7942 两行，无逐行注记）。"
        ),
        "inference": (
            "无任何可把「9.0 μM」绑定到 IC50 的行内证据 → 留 UNSPECIFIED + needs_review=true。"
            "（评审附注：VPP 的数值与文献常见 IC50 量级巧合，但巧合不构成证据，按铁律不采纳。）"
        ),
        "needs_review": (True, "保持 true"),
    },
)

# ---------------------------------------------------------------------------
# (2) activity_types 确定性解析
#     分隔符：分号（半角/全角）+ 斜杠。**绝不**在连字符上切分
#     （'DPP-IV' 的 '-' 是词内连字符，不是分隔符）。
#     保留原文英文串：不翻译、不归一、不去括号、不合并同义词。
# ---------------------------------------------------------------------------
ACTIVITY_SPLIT = re.compile(r"[;；/]")

# 外部消费事实（2026-11-23 全仓 grep 核对，见脚本 docstring / 交付说明）：
#   * 后端没有任何代码读写 bioactive_peptides.activity_types 这一列
#     （ORM BioactivePeptide 未映射该列；无 raw SQL SELECT/UPDATE 该列）；
#   * 名为 activity_types 的 API 字段全部来自 activity_type（单值列）：
#     /databases/peptides/activity-types、search 统计、DFBP 客户端、herb_peptide_bridge；
#   * 前端 frontend/src 中的 activity_types 只是上述 API 响应的 key。
#   → 填充该列**不影响现有任何功能**，仅供未来多值检索用。
CONSUMPTION_NOTE = (
    "consumers: none for the DB column; all API/UI fields named activity_types are derived "
    "from activity_type (single-value column). Fill is forward-looking only."
)

# ---------------------------------------------------------------------------
# (3) 非食源线索
# ---------------------------------------------------------------------------
NON_FOOD_PRIMARY = (
    "Synthetic",
    "Synthetic analog",
    "Artificial construct",
    "Modified peptide",
    "Diatos",
    "Transportan",
)
# 99 行之外的附加非食源/非食用蛋白来源（只作 advisory，不计入 99）
NON_FOOD_ADVISORY = (
    "Tat",
    "HIV Tat",
    "Antennapedia",
    "Penetratin",
    "Maurocalcine",
    "Hirudin",
    "Cecropin precursor",
    "Defensin-like peptide",
    "Silk fibroin",
    "Keratin",
    "Keratin-derived peptide",
    "Histone H2A",
    "Histone H4",
    "Fibronectin",
    "Laminin",
    "Bovine brain",
)
# sequence 列里装的是商品名/俗名而不是序列（数据质量缺陷，不是非食源判定）
TRADE_NAME_SEQUENCES = ("Argireline", "Leuphasyl", "Matrixyl", "Carnosine")
# 非天然/罕见残基代码（Hyp=4-羟脯氨酸是天然翻译后修饰，单独归类为「良性」）
NON_NATURAL_RESIDUES = ("Aib", "Orn", "Nle", "Nva", "Cha", "Sec", "Pyr", "Ahx", "Dab", "Bip", "Nal", "Tic", "Hcy")


def _ensure_utf8_stdout():
    """Windows 控制台默认 cp936，强制 UTF-8 打印（不改数据）。"""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
        except (AttributeError, ValueError):
            pass


def parse_activity_types(raw):
    """确定性切分 activity_type → list[str]；空/None → None。

    只在明确分隔符 [;；/] 处切分，逐段 strip，去空段，去重（保持原序）。
    不做任何内容改写：括号限定词（'ACE inhibitory (PubMed-audited)'）原样保留。
    """
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    parts = []
    for chunk in ACTIVITY_SPLIT.split(text):
        item = chunk.strip()
        if item and item not in parts:
            parts.append(item)
    return parts or None


def encode_activity_types(parts):
    """list[str] → 紧凑 JSON 数组文本（列是 text，写入 JSON 文本而非 jsonb）。"""
    return json.dumps(parts, ensure_ascii=False)


async def columns_exist(conn):
    rows = await conn.fetch(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name=$1 AND column_name=ANY($2)",
        TABLE,
        ["activity_types", *MEASURE_COLS, "needs_review"],
    )
    return {r["column_name"] for r in rows}


async def scan_residual(conn):
    """只读：取出本脚本负责的 4 行（SQL 硬过滤，别的一行都进不来）。"""
    ids = [d["id"] for d in MEASURE_DECISIONS]
    rows = await conn.fetch(
        f"SELECT id, sequence, source_protein, activity_type, activity_value, activity_unit, "
        f"measure_type, measure_source, measure_evidence, needs_review, evidence_note, "
        f"literature_doi, provenance FROM {TABLE} WHERE id = ANY($1) ORDER BY id",
        ids,
    )
    return {r["id"]: dict(r) for r in rows}


async def scan_activity(conn):
    """只读：全表 activity_type + 当前 activity_types，产出解析计划。"""
    rows = await conn.fetch(
        f"SELECT id, activity_type, activity_types FROM {TABLE} ORDER BY id"
    )
    plans = []
    for r in rows:
        parts = parse_activity_types(r["activity_type"])
        plans.append(
            {
                "id": r["id"],
                "raw": r["activity_type"],
                "current": r["activity_types"],
                "parts": parts,
                "target": encode_activity_types(parts) if parts else None,
            }
        )
    return plans


async def scan_nonfood(conn):
    """只读：99 行 + 附加非食源线索 + 序列形态异常。"""
    primary = await conn.fetch(
        f"SELECT id, sequence, name, source_protein, source_organism, activity_type, "
        f"provenance, literature_doi, evidence_note, peptide_type_code FROM {TABLE} "
        f"WHERE source_protein = ANY($1) ORDER BY source_protein, id",
        list(NON_FOOD_PRIMARY),
    )
    advisory = await conn.fetch(
        f"SELECT id, sequence, source_protein, source_organism, activity_type, provenance "
        f"FROM {TABLE} WHERE source_protein = ANY($1) ORDER BY source_protein, id",
        list(NON_FOOD_ADVISORY),
    )
    lower = await conn.fetch(
        f"SELECT id, sequence, source_protein, activity_type FROM {TABLE} "
        f"WHERE sequence ~ '^[A-Za-z]+$' AND sequence ~ '[a-z]' ORDER BY id"
    )
    d_residue = await conn.fetch(
        f"SELECT id, sequence FROM {TABLE} WHERE sequence ~ '(^|-)D-[A-Za-z]' ORDER BY id"
    )
    hyp = await conn.fetch(
        f"SELECT id, sequence, source_protein FROM {TABLE} WHERE sequence ~ 'Hyp' ORDER BY id"
    )
    unnatural = await conn.fetch(
        f"SELECT id, sequence, source_protein FROM {TABLE} "
        f"WHERE sequence ~ $1 ORDER BY id",
        "(" + "|".join(NON_NATURAL_RESIDUES) + ")",
    )
    return {
        "primary": [dict(r) for r in primary],
        "advisory": [dict(r) for r in advisory],
        "lowercase": [dict(r) for r in lower],
        "d_residue": [dict(r) for r in d_residue],
        "hyp": [dict(r) for r in hyp],
        "unnatural": [dict(r) for r in unnatural],
    }


def _fmt(v):
    return "NULL" if v is None else str(v)


def print_section1(residual):
    print("\n" + "=" * 78)
    print("(1) 残余 measure_type 专家判定 —— 4 行逐行（仅这 4 行，SQL 硬过滤）")
    print("=" * 78)
    accepted = [d for d in MEASURE_DECISIONS if d["decision"] == "ACCEPT_IC50"]
    withheld = [d for d in MEASURE_DECISIONS if d["decision"] == "WITHHELD"]
    print("实测范围: measure_type='UNSPECIFIED' AND activity_value IS NOT NULL → 4 行，unit 全 'μM'")
    print(f"判定汇总: ACCEPT_IC50 {len(accepted)} 行 / WITHHELD 留 UNSPECIFIED {len(withheld)} 行")
    for d in MEASURE_DECISIONS:
        cur = residual.get(d["id"], {})
        print(f"\n  id={d['id']}  {d['source_protein']}  {d['activity_type']}  "
              f"{d['value']} {d['unit']}  seq={d['sequence']}")
        print(f"    现状: measure_type={_fmt(cur.get('measure_type'))}  "
              f"measure_source={_fmt(cur.get('measure_source'))}  "
              f"needs_review={_fmt(cur.get('needs_review'))}  "
              f"provenance={_fmt(cur.get('provenance'))}")
        print(f"    evidence_note: {_fmt(cur.get('evidence_note'))[:120]}")
        print(f"    literature_doi: {_fmt(cur.get('literature_doi'))}")
        print(f"    依据(fact): {d['basis']}")
        print(f"    推断(domain inference): {d['inference']}")
        print(f"    >> 判定: {d['decision']}")
        if d["target_measure_type"]:
            print(f"       -> measure_type={d['target_measure_type']}  "
                  f"measure_source={d['target_measure_source']}")
        else:
            print("       -> measure_type 保持 UNSPECIFIED / measure_source 保持 none（不猜）")
        print(f"       -> measure_evidence: {d['target_measure_evidence']}")
        print(f"       -> needs_review: {d['needs_review'][1]}")
    print("\n  [披露·请裁定] id=7941/7942 的 literature_doi 非空（10.1016/j.foodchem.2018.02.012，"
          "该 DOI 全库只覆盖这两行），但无逐行注记证明 5.0/9.0 μM 即 IC50；")
    print("  按铁律不回填。ACCEPT 两行 needs_review 默认保持 true（推断≠原文断言），如需置 false 请指示。")


def print_section2(plans, current_filled):
    print("\n" + "=" * 78)
    print("(2) activity_types 确定性解析")
    print("=" * 78)
    total = len(plans)
    multi = [p for p in plans if p["parts"] and len(p["parts"]) > 1]
    single = [p for p in plans if p["parts"] and len(p["parts"]) == 1]
    none = [p for p in plans if not p["parts"]]
    raw_dist = Counter(p["raw"] for p in plans)
    split_dist = Counter(len(p["parts"]) for p in plans if p["parts"])
    print(f"表内总行数: {total}；activity_types 当前已填: {current_filled} 行")
    print(f"activity_type 非空: {total - len(none)} 行；distinct 原值: {len(raw_dist)} 个")
    print(f"将解析(写 activity_types): {len(single) + len(multi)} 行"
          f"（单值 {len(single)} 行 / 多值 {len(multi)} 行 / 无值 {len(none)} 行）")
    print(f"切分后元素个数分布: {dict(sorted(split_dist.items()))}")
    print(f"含分隔符 [;；/] 的行: {len(multi)} 行")
    for p in multi:
        print(f"  id={p['id']}  {p['raw']!r}  ->  {p['parts']}  => activity_types={p['target']}")
    print("\n  解析规则（确定性，不臆造）：仅按 [;；/] 切分 → strip → 去空段 → 保序去重；")
    print("  绝不按连字符切分（'DPP-IV' 完好）；保留原文英文串（不翻译/不归一/保留括号限定词）；")
    print("  示例 'ACE inhibitory (PubMed-audited)' 整段保留为单元素。")
    print("\n  [列类型披露] information_schema 实测 activity_types data_type='text'（非 JSONB），")
    print("  故写入紧凑 JSON 数组文本（如 '[\"ACE inhibitory\"]'），可无损 ::jsonb 转换；")
    print("  该列已有 btree 索引 ix_bioactive_peptides_activity_types。")
    print(f"\n  [消费面 grep 结论] {CONSUMPTION_NOTE}")
    print("    - backend/app: 0 处读写该列（ORM 未映射；无 raw SQL）；")
    print("      /databases/peptides/activity-types、search 统计、dfbp_client、herb_peptide_bridge")
    print("      取的都是 activity_type（单值列）。")
    print("    - frontend/src: activity_types 仅指上述 API 响应字段，非本列。")
    print("    → 填充仅供未来多值检索，不影响现有功能（前端不会读到新值）。")


def print_section3(nonfood, total):
    prim = nonfood["primary"]
    print("\n" + "=" * 78)
    print("(3) 非食源性合成肽数据质量（只出报告，不写库）")
    print("=" * 78)
    print(f"主清单: source_protein ∈ {list(NON_FOOD_PRIMARY)} → {len(prim)} 行"
          f"（全库 {total} 行的 {len(prim) / total * 100:.2f}%）")
    by_sp = Counter(r["source_protein"] for r in prim)
    by_act = Counter(r["activity_type"] for r in prim)
    by_prov = Counter(r["provenance"] for r in prim)
    print("  按 source_protein:")
    for k in NON_FOOD_PRIMARY:
        print(f"    {k:<22} {by_sp.get(k, 0):>3} 行")
    print(f"  按 provenance: {dict(by_prov)}")
    print("  按 activity_type:")
    for k, n in by_act.most_common():
        print(f"    {k:<24} {n:>3} 行")
    print(f"\n  附加非食源/非食用蛋白来源（advisory，不计入 {len(prim)} 行）: "
          f"{len(nonfood['advisory'])} 行")
    adv = Counter(r["source_protein"] for r in nonfood["advisory"])
    for k, n in adv.most_common():
        print(f"    {k:<24} {n:>3} 行")
    trade = [r for r in nonfood["lowercase"] if r["sequence"] in TRADE_NAME_SEQUENCES]
    print(f"\n  序列形态异常（sequence 列非序列）: {len(trade)} 行")
    for r in trade:
        print(f"    id={r['id']}  sequence={r['sequence']!r}  source={r['source_protein']!r}")
    print(f"  D-氨基酸(小写单字母) 编码: {len(nonfood['d_residue'])} 行"
          f"（小写单字母命中 {len(nonfood['lowercase'])} 行，全部为商品名/俗名，非 D-AA 序列）")
    print(f"  罕见/非天然残基代码 {list(NON_NATURAL_RESIDUES)}: {len(nonfood['unnatural'])} 行")
    print(f"  其中 Hyp(4-羟脯氨酸): {len(nonfood['hyp'])} 行（天然胶原翻译后修饰 → 属良性，非缺陷）")
    print(f"\n  报告文件: {REPORT.name}（99 行逐行 + advisory + 建议；只读产出，零 UPDATE）")
    print("  建议(不执行): 迁移到合成肽库 / 增设 is_synthetic_peptide 或 source_origin 维度；")
    print("  修正 sequence 列的商品名行为真实序列；不接受删除（这些是合法合成肽，只是错域）。")


def write_report(residual, plans, nonfood, current_filled, db_ok):
    """产出 data_quality_findings.json（(3) 的数据质量报告，含 (1)(2) 现状快照）。"""
    prim = nonfood["primary"]
    by_sp = Counter(r["source_protein"] for r in prim)
    by_act = Counter(r["activity_type"] for r in prim)
    trade = [r for r in nonfood["lowercase"] if r["sequence"] in TRADE_NAME_SEQUENCES]
    multi = [p for p in plans if p["parts"] and len(p["parts"]) > 1]
    payload = {
        "report": "data_quality_findings",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "database": DB_DSN.replace("password", "***").rsplit("/", 1)[-1],
        "table": TABLE,
        "read_only": True,
        "note": (
            "本文件由 backend/scripts/finalize_residual_measures.py 生成；task (3) 只出报告、"
            "不写库、不迁移、不删除。task (1)(2) 的 apply 也由同脚本负责（默认 dry-run）。"
        ),
        "schema_caveat": {
            "column": "activity_types",
            "actual_type": "text",
            "expected_by_task_brief": "jsonb",
            "impact": (
                "写入的是紧凑 JSON 数组文本，可在迁移时 activity_types::jsonb 无损转换；"
                "当前无法使用 jsonb 操作符/路径索引，现有 btree 索引为 text 索引。"
            ),
        },
        "summary": {
            "total_rows": len(plans),
            "residual_measure_type_rows": len(MEASURE_DECISIONS),
            "accepted_ic50": sum(1 for d in MEASURE_DECISIONS if d["decision"] == "ACCEPT_IC50"),
            "withheld_unspecified": sum(
                1 for d in MEASURE_DECISIONS if d["decision"] == "WITHHELD"
            ),
            "activity_types_currently_filled": current_filled,
            "activity_types_rows_to_fill": sum(1 for p in plans if p["parts"]),
            "activity_types_multi_value_rows": len(multi),
            "non_food_synthetic_rows": len(prim),
            "non_food_advisory_rows": len(nonfood["advisory"]),
        },
        "finding_1_residual_measure_type": [
            {
                "id": d["id"],
                "sequence": d["sequence"],
                "source_protein": d["source_protein"],
                "activity_type": d["activity_type"],
                "activity_value": d["value"],
                "activity_unit": d["unit"],
                "current": {
                    k: residual.get(d["id"], {}).get(k)
                    for k in (*MEASURE_COLS, "needs_review", "provenance", "literature_doi")
                },
                "evidence_note": residual.get(d["id"], {}).get("evidence_note"),
                "decision": d["decision"],
                "justification_fact": d["basis"],
                "justification_inference": d["inference"],
                "target": {
                    "measure_type": d["target_measure_type"],
                    "measure_source": d["target_measure_source"],
                    "measure_evidence": d["target_measure_evidence"],
                    "needs_review": d["needs_review"][0],
                },
            }
            for d in MEASURE_DECISIONS
        ],
        "finding_2_activity_types_parse": {
            "rule": (
                "deterministic split on [;；/] only; strip; drop empty; order-preserving dedupe; "
                "keep original English strings (no translation, no synonym merge, no hyphen split)"
            ),
            "column_type": "text (JSON array serialized as text)",
            "consumers": CONSUMPTION_NOTE,
            "distinct_activity_type_values": len(Counter(p["raw"] for p in plans)),
            "multi_value_examples": [
                {"id": p["id"], "raw": p["raw"], "parsed": p["parts"]} for p in multi
            ],
            "semicolon_rows": sum(1 for p in plans if ";" in str(p["raw"])),
            "slash_rows": sum(1 for p in plans if "/" in str(p["raw"])),
        },
        "finding_3_non_food_synthetic_peptides": {
            "definition": (
                "source_protein ∈ 6 个合成/人工来源类别 → 非食源性多肽，混入食源性多肽库"
            ),
            "total": len(prim),
            "by_category": {k: by_sp.get(k, 0) for k in NON_FOOD_PRIMARY},
            "by_activity_type": dict(by_act.most_common()),
            "by_provenance": dict(Counter(r["provenance"] for r in prim)),
            "rows": [
                {
                    "id": r["id"],
                    "source_protein": r["source_protein"],
                    "source_organism": r["source_organism"],
                    "sequence": r["sequence"],
                    "activity_type": r["activity_type"],
                    "provenance": r["provenance"],
                    "literature_doi": r["literature_doi"],
                    "evidence_note": r["evidence_note"],
                    "peptide_type_code": r["peptide_type_code"],
                }
                for r in prim
            ],
            "additional_non_food_clues": {
                "advisory_source_proteins": {
                    r["source_protein"]: r["id"] for r in nonfood["advisory"]
                },
                "advisory_rows": [
                    {
                        "id": r["id"],
                        "source_protein": r["source_protein"],
                        "source_organism": r["source_organism"],
                        "sequence": r["sequence"],
                        "activity_type": r["activity_type"],
                        "provenance": r["provenance"],
                    }
                    for r in nonfood["advisory"]
                ],
                "sequence_is_product_name_not_sequence": [
                    {
                        "id": r["id"],
                        "sequence": r["sequence"],
                        "source_protein": r["source_protein"],
                        "activity_type": r["activity_type"],
                    }
                    for r in trade
                ],
                "d_amino_acid_lowercase_rows": len(nonfood["d_residue"]),
                "non_natural_residue_rows": [
                    {"id": r["id"], "sequence": r["sequence"], "source_protein": r["source_protein"]}
                    for r in nonfood["unnatural"]
                ],
                "hyp_rows_note": (
                    f"{len(nonfood['hyp'])} 行含 Hyp(4-羟脯氨酸)，属天然胶原翻译后修饰，"
                    "不是数据质量问题"
                ),
            },
            "recommendations": [
                "将这些行迁移到独立的合成肽数据集/表，或新增 is_synthetic_peptide 布尔列"
                "（需迁移，不在本任务范围，未执行）。",
                "在来源蛋白维度引入 source_origin 受控词表（food_protein / synthetic / "
                "designed / non_food_biological），避免自由文本混域。",
                "修正 sequence 列中的商品名/俗名行（Argireline/Leuphasyl/Matrixyl/Carnosine）"
                "为规范序列或改用 name 字段承载商品名。",
                "不要删除这些行：它们是合法合成肽，问题只在「域归属」，删除会造成数据丢失。",
                "填充 activity_types 后，未来可支持多值活动检索；当前前端/API 不消费该列。",
            ],
            "not_executed": [
                "no DELETE", "no INSERT", "no schema migration", "no model/API/frontend change",
            ],
        },
        "db_available": db_ok,
    }
    REPORT.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, default=str), encoding="utf-8"
    )
    return payload


async def backup(measure_plans, activity_plans):
    data = {
        "note": (
            "finalize_residual_measures.py --apply 前备份（供 --rollback 精确还原）："
            "measure rows 恢复 3 列旧值；activity_types rows 恢复旧值（本批旧值全为 NULL）"
        ),
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "measure_rows": [
            {"id": p["id"], "old": {c: p["old"][c] for c in MEASURE_COLS}} for p in measure_plans
        ],
        "activity_types_rows": [{"id": p["id"], "old": p["current"]} for p in activity_plans],
    }
    BACKUP.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(f"\n[BACKUP] measure {len(measure_plans)} 行 + activity_types {len(activity_plans)} 行 "
          f"旧值 -> {BACKUP.name}")


async def apply_measure(conn, plans):
    applied = 0
    for p in plans:
        cur = await conn.fetchrow(
            f"SELECT {', '.join(MEASURE_COLS)} FROM {TABLE} WHERE id=$1", p["id"]
        )
        if cur is None:
            print(f"  [SKIP-MISSING] id={p['id']} 行不存在")
            continue
        if any(cur[c] != p["old"][c] for c in MEASURE_COLS):
            print(f"  [SKIP-DRIFT] id={p['id']} 3 列已变（并行流写入？），跳过以防覆盖")
            continue
        t = p["target"]
        if t["measure_type"] is None:
            await conn.execute(
                f"UPDATE {TABLE} SET measure_evidence=$2 WHERE id=$1",
                p["id"],
                t["measure_evidence"],
            )
            print(f"  [APPLY-WITHHOLD] id={p['id']} 仅写 measure_evidence（measure_type 仍 UNSPECIFIED）")
        else:
            await conn.execute(
                f"UPDATE {TABLE} SET measure_type=$2, measure_source=$3, measure_evidence=$4 "
                f"WHERE id=$1",
                p["id"],
                t["measure_type"],
                t["measure_source"],
                t["measure_evidence"],
            )
            print(f"  [APPLY] id={p['id']} measure_type={t['measure_type']} "
                  f"measure_source={t['measure_source']}")
        applied += 1
    print(f"[APPLY] measure 实际改动 {applied}/{len(plans)} 行")
    return applied


async def apply_activity(conn, plans):
    if not plans:
        return 0
    await conn.executemany(
        f"UPDATE {TABLE} SET activity_types=$1 WHERE id=$2",
        [(p["target"], p["id"]) for p in plans],
    )
    print(f"[APPLY] activity_types 实际改动 {len(plans)} 行（JSON 数组文本）")
    return len(plans)


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    m_entries = data.get("measure_rows", [])
    a_entries = data.get("activity_types_rows", [])
    n_measure = 0
    for e in m_entries:
        old = e["old"]
        res = await conn.execute(
            f"UPDATE {TABLE} SET measure_type=$2, measure_source=$3, measure_evidence=$4 "
            f"WHERE id=$1",
            e["id"],
            old["measure_type"],
            old["measure_source"],
            old["measure_evidence"],
        )
        if res.startswith("UPDATE 1"):
            n_measure += 1
    n_act = 0
    if a_entries:
        await conn.executemany(
            f"UPDATE {TABLE} SET activity_types=$1 WHERE id=$2",
            [(e["old"], e["id"]) for e in a_entries],
        )
        n_act = len(a_entries)
    print(f"[ROLLBACK] measure {n_measure}/{len(m_entries)} 行、"
          f"activity_types {n_act}/{len(a_entries)} 行已还原为备份旧值。")


async def _run(dry_run):
    conn = await asyncpg.connect(DB_DSN)
    try:
        have = await columns_exist(conn)
        missing = [c for c in ("activity_types", *MEASURE_COLS) if c not in have]
        if missing:
            print(f"[REFUSING] 目标列缺失 {missing}（不做建列/迁移）。")
            if not dry_run:
                sys.exit(4)

        residual = await scan_residual(conn)
        plans = await scan_activity(conn)
        nonfood = await scan_nonfood(conn)
        total = len(plans)

        print(f"=== P0 收尾：残余度量 + activity_types 解析 + 非食源质量报告 "
              f"({'dry-run' if dry_run else 'APPLY'}) ===")
        print(f"[DB] {DB_DSN.rsplit('/', 1)[0].split('@')[-1]}/{DB_DSN.rsplit('/', 1)[-1]}  "
              f"表 {TABLE} 共 {total} 行")

        print_section1(residual)
        current_filled = sum(1 for p in plans if p["current"] not in (None, ""))
        print_section2(plans, current_filled)
        print_section3(nonfood, total)

        # ---- 写入计划 ----
        measure_plans = []
        for d in MEASURE_DECISIONS:
            cur = residual.get(d["id"])
            if cur is None:
                continue
            old = {c: cur.get(c) for c in MEASURE_COLS}
            target = {
                "measure_type": d["target_measure_type"] or old["measure_type"],
                "measure_source": d["target_measure_source"] or old["measure_source"],
                "measure_evidence": d["target_measure_evidence"],
            }
            if any(old[c] != target[c] for c in MEASURE_COLS):
                measure_plans.append({"id": d["id"], "old": old, "target": target})
        activity_plans = [p for p in plans if p["target"] != p["current"]]

        print("\n" + "=" * 78)
        print("[写入计划]")
        print("=" * 78)
        print(f"  (1) measure 3 列: 将 UPDATE {len(measure_plans)} 行"
              f"（{sorted(p['id'] for p in measure_plans)}）")
        for p in measure_plans:
            print(f"      id={p['id']}  {p['old']}  ->  {p['target']}")
        print(f"  (2) activity_types: 将 UPDATE {len(activity_plans)} 行"
              f"（目标=纯函数(activity_type)，已幂等跳过 {total - len(activity_plans)} 行）")
        print(f"  (3) 数据质量报告: 写 {REPORT.name}（只读产出，零 UPDATE）")
        print("\n  [列保护] 只写 measure_type/measure_source/measure_evidence + activity_types；")
        print("  **不碰** potency_direction / peptide_type_code / source_protein / needs_review /")
        print("  value_numeric / value_unit / activity_value / activity_unit / sequence / assay_*；")
        print("  不改表结构、不删行、不碰 alembic/models/api/frontend。")

        payload = write_report(residual, plans, nonfood, current_filled, db_ok=True)
        print(f"\n[REPORT] {REPORT}（(3) 数据质量报告；"
              f"99 行={payload['summary']['non_food_synthetic_rows']}）")

        if dry_run:
            print("\n[dry-run] 未写库、未落盘备份、未改任何列。")
            print("确认后执行：")
            print("  python scripts/finalize_residual_measures.py --apply --yes-i-know")
            return

        if not measure_plans and not activity_plans:
            print("\n[APPLY] 目标值已全部就位（幂等），无需写库。")
            return
        await backup(measure_plans, activity_plans)
        # 单事务：中断则整体回滚，避免 activity_types 半填充；重跑幂等。
        async with conn.transaction():
            await apply_measure(conn, measure_plans)
            await apply_activity(conn, activity_plans)
        print("\n[APPLY] 完成。activity_types 已填充；4 行 measure 判定已落库；"
              "数据质量仅报告未改库。")
    finally:
        await conn.close()


async def _rollback():
    conn = await asyncpg.connect(DB_DSN)
    try:
        await rollback(conn)
    finally:
        await conn.close()


def main():
    _ensure_utf8_stdout()
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批")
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
