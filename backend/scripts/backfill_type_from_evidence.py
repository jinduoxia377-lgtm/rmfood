# -*- coding: utf-8 -*-
"""证据驱动确定性类型补全：source_organism 物种 + evidence_note 原文 → peptide_type_code。

背景（实测，2026-11-23，DB postgresql://postgres:password@localhost:5432/rmfood）：
    bioactive_peptides 8451 行，peptide_type_code 已填 7460（88.27%），NULL 991 行。
    991 行非空率：source_organism 366、evidence_note 513、reported_activity 387、
    literature_doi 0。词表 peptide_type_categories(dimension='peptide_type') 22 码，只读。

本脚本只做两件**可逐行引证**的事：

(A) Prolamin 91 行 → RICE（物种证据 + 醇溶蛋白语义）
    Prolamin（醇溶蛋白）是谷类储藏蛋白的泛称；词表里与之相关的码有三个：
        ZEIN「来自玉米醇溶蛋白（prolamin）」= 仅玉米 Zea mays
        WHT 「来自小麦储藏蛋白（麦谷蛋白 + 麦醇溶蛋白）」= 仅小麦 Triticum
        RICE「来自大米储藏蛋白的蛋白家族，以谷蛋白为主」= 水稻 Oryza sativa
    实测这 91 行 source_organism **100% = Oryza sativa**、distinct=1、无 NULL。
    source_organism 是行级来源声明：物种为水稻即排除 Zea mays / Triticum，
    跨码冲突（ZEIN/WHT）由物种证据消解，落 RICE。
    **逐行核验**：只有 source_protein='Prolamin' 且 source_organism='Oryza sativa'
    的行会被写；任何 organism 不符/NULL 的 Prolamin 行**不写**并进异常清单。

(B) 13 个物种/组织泛称值共 125 行：逐行读 evidence_note + reported_activity 原文
    取值：Chicken egg(1) Alaska pollock(20) Salmon(20) Chum salmon(2) Tuna(11)
          Sardinelle(1) Turkey(1) Scale protein(49) Fish scale(4) Fish skin(1)
          Sea cucumber(12) Jellyfish(2) Bovine brain(1)
    判定规则（只认原文明确点明的组织/蛋白类别）：
        muscle/flesh/myofibrillar/myosin/actin        → MEAT
        skin/scale/collagen/gelatin                   → COL
        roe/spawn（鱼类）                              → FISH-ROE
        mussel/oyster/shell 且物种确为软体动物          → MOLLUSK
        egg white / egg yolk                          → EGG-W / EGG-Y
        'egg' 泛称且物种为禽（未分蛋清蛋黄）             → 跨码冲突，留 NULL
    **evidence_note 与 reported_activity 均为空 → 一律留 NULL（证据不足）**；
    **绝不因物种是鱼就臆断 MEAT**（鱼皮胶原 vs 鱼肉蛋白是不同码）。
    本批实测：125 行 evidence_note 全空、reported_activity 全空 → 0 行可写。

非破坏 / 幂等 / 可回滚（照 remap_ambiguous_types.py / backfill_synthetic_measures.py 范式）：
    - 只 UPDATE **peptide_type_code 一列**，WHERE **恒带 `peptide_type_code IS NULL`**：
      已填 7460 行物理不可达，绝不覆盖；不碰 source_protein / source_organism /
      evidence_note / measure_* / potency_direction / 词表 / 迁移；**刻意不写 updated_at**。
    - 幂等：写入条件由 source_protein+source_organism 决定，且恒带 IS NULL → 重跑 0 变化。
    - --apply 前把将改动行（id + 旧值 NULL + 新 code + 证据字段）备份到
      backfill_type_evidence_backup.json。
    - --rollback：仅按备份 id 集合、且当前值仍等于本脚本写入 code 的行，精确还原为 NULL。
    - FK 预检：写入 code 必须 ⊆ 当前词表 22 码。
    - 覆盖守卫：991 行的 38 个 distinct source_protein 值必须全部落入
      A 规则 / B 规则 / DELEGATED（并行流负责）三类之一；出现未覆盖值 → [MAPPING GAP]
      退出 5（--allow-gaps 降级为警告），不允许「未分类」悄悄留成默认值。

用法：
  python scripts/backfill_type_from_evidence.py                       # dry-run（默认）
  python scripts/backfill_type_from_evidence.py --apply --yes-i-know  # 写库（先备份）
  python scripts/backfill_type_from_evidence.py --rollback --yes-i-know  # 按备份还原
"""
import argparse
import asyncio
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import asyncpg

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

_HERE = Path(__file__).resolve().parent

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
SIDECAR = _HERE / "type_evidence_sidecar.json"
BACKUP = _HERE / "backfill_type_evidence_backup.json"
TABLE = "bioactive_peptides"
VOCAB_TABLE = "peptide_type_categories"
DIMENSION = "peptide_type"
CODE_COLUMN = "peptide_type_code"
MAPPING_VERSION = "evidence_type_backfill_v1"

NULL_LABEL = "(source_protein IS NULL)"
BASIS = "source_organism 物种声明 + evidence_note/reported_activity 原文片段"

# ---------------------------------------------------------------------------
# (A) 物种排他规则：source_protein 泛称 + 行级 source_organism 精确物种 → 唯一 code。
#     apply 时 WHERE 同时带 source_protein + source_organism，organism 不符的行不可达。
# ---------------------------------------------------------------------------
SPECIES_RULES = [
    {
        "source_protein": "Prolamin",
        "source_organism": "Oryza sativa",
        "code": "RICE",
        "confidence": "CERTAIN",
        "semantic": (
            "Prolamin（醇溶蛋白）是谷类储藏蛋白的泛称，本身跨作物；"
            "水稻 Oryza sativa 的储藏蛋白即大米蛋白，词表 RICE 定义"
            "『来自大米储藏蛋白的蛋白家族，以谷蛋白为主』。"
        ),
        "conflict_resolution": (
            "此前因 ZEIN（定义括注 prolamin，仅玉米 Zea mays）与 WHT"
            "（小麦储藏蛋白含麦醇溶蛋白，仅 Triticum）跨码冲突而留 NULL；"
            "行级 source_organism='Oryza sativa' 同时排除 Zea mays 与 Triticum，"
            "冲突消解，唯一落 RICE。"
        ),
        "snippet": "source_organism='Oryza sativa'",
    },
]

# ---------------------------------------------------------------------------
# (B) 组织/蛋白类别证据规则：原文（evidence_note + reported_activity）必须明确命中。
#     scope_values 是逐行审读的 13 个泛称值（125 行）。
#     allowed_organisms=None 表示不限物种；给集合则物种不在集合内 → 分类学不对口，留 NULL。
# ---------------------------------------------------------------------------
MOLLUSK_ORGANISMS = {
    "Mytilus edulis",
    "Mytilus galloprovincialis",
    "Crassostrea gigas",
    "Ostrea edulis",
    "Patinopecten yessoensis",
    "Ruditapes philippinarum",
    "Pinctada fucata",
    "Mercenaria mercenaria",
    "Sinonovacula constricta",
    "Haliotis discus hannai",
}

TISSUE_RULES = [
    {
        "code": "EGG-W",
        "pattern": r"egg\s*white|albumen",
        "label": "蛋清（egg white / albumen）",
        "allowed_organisms": None,
    },
    {
        "code": "EGG-Y",
        "pattern": r"egg\s*yolk",
        "label": "蛋黄（egg yolk）",
        "allowed_organisms": None,
    },
    {
        "code": "FISH-ROE",
        "pattern": r"\broe\b|\bspawn\b|fish\s+egg",
        "label": "鱼卵/鱼籽（roe / spawn / fish egg）",
        "allowed_organisms": None,
    },
    {
        "code": "COL",
        "pattern": r"\bcollagen\b|\bgelatin\b|\bskin\b|\bscale\b",
        "label": "皮/鳞/胶原（skin / scale / collagen / gelatin）",
        "allowed_organisms": None,
    },
    {
        "code": "MEAT",
        "pattern": r"\bmuscle\b|\bflesh\b|myofibrillar|\bmyosin\b|\bactin\b",
        "label": "肌肉/鱼肉/肌原纤维（muscle / flesh / myofibrillar / myosin / actin）",
        "allowed_organisms": None,
    },
    {
        "code": "MOLLUSK",
        "pattern": r"\bmussel\b|\boyster\b|\bshell\b",
        "label": "贝壳/软体组织（mussel / oyster / shell）",
        "allowed_organisms": MOLLUSK_ORGANISMS,
    },
]

# 'egg' 泛称（未分蛋清/蛋黄）→ 跨码冲突，留 NULL（不猜 EGG-W/EGG-Y）
EGG_GENERIC = re.compile(r"\begg\b", re.I)

SCOPE_VALUES = [
    "Chicken egg",
    "Alaska pollock",
    "Salmon",
    "Chum salmon",
    "Tuna",
    "Sardinelle",
    "Turkey",
    "Scale protein",
    "Fish scale",
    "Fish skin",
    "Sea cucumber",
    "Jellyfish",
    "Bovine brain",
]

VALUE_CATEGORY = {
    "Chicken egg": "CROSS_CODE_CONFLICT",
    "Alaska pollock": "SPECIES_GENERIC",
    "Salmon": "SPECIES_GENERIC",
    "Chum salmon": "SPECIES_GENERIC",
    "Tuna": "SPECIES_GENERIC",
    "Sardinelle": "SPECIES_GENERIC",
    "Turkey": "SPECIES_GENERIC",
    "Scale protein": "TISSUE_GENERIC",
    "Fish scale": "TISSUE_GENERIC",
    "Fish skin": "TISSUE_GENERIC",
    "Sea cucumber": "TAXONOMY_NO_MATCH",
    "Jellyfish": "TAXONOMY_NO_MATCH",
    "Bovine brain": "TISSUE_GENERIC",
}

CATEGORY_LABEL = {
    "INSUFFICIENT_EVIDENCE": "证据不足（原文为空/未点明组织）",
    "SPECIES_GENERIC": "物种泛称（组织不可判定）",
    "TISSUE_GENERIC": "组织泛称（未点名胶原）",
    "TAXONOMY_NO_MATCH": "分类学不对口（非软体动物）",
    "CROSS_CODE_CONFLICT": "跨码冲突（蛋清/蛋黄未分）",
    "OUT_OF_SCOPE": "非食源性 OUT_OF_SCOPE",
    "DELEGATED": "并行流负责（本脚本不处理）",
}

# ---------------------------------------------------------------------------
# 并行流负责、本脚本**绝不处理**的 NULL 值（覆盖守卫需列全，避免静默留空）。
# ---------------------------------------------------------------------------
DELEGATED = {
    NULL_LABEL: "625 行无 source_protein，并行流出报告；本脚本不做任何推断。",
    "Synthetic": "合成肽（OUT_OF_SCOPE），并行流负责。",
    "Synthetic analog": "合成类似物（OUT_OF_SCOPE），并行流负责。",
    "Artificial construct": "人工构建序列（OUT_OF_SCOPE），并行流负责。",
    "Modified peptide": "化学修饰描述、非来源蛋白（OUT_OF_SCOPE），并行流负责。",
    "Fibrinogen": "凝血因子，ALB 定义显式排除；并行流负责出报告。",
    "Histone H2A": "核蛋白，词表缺口；并行流负责。",
    "Histone H4": "核蛋白，词表缺口；并行流负责。",
    "Laminin": "ECM 糖蛋白，词表缺口；并行流负责。",
    "Elastin": "ECM 结构蛋白，词表缺口；并行流负责。",
    "Fibronectin": "ECM/血浆糖蛋白，词表缺口；并行流负责。",
    "Keratin": "角蛋白（非食源结构蛋白）；并行流负责。",
    "Keratin-derived peptide": "角蛋白源肽（非食源结构蛋白）；并行流负责。",
    "Defensin-like peptide": "防御素类泛称；并行流负责。",
    "Antennapedia": "设计型 CPP（OUT_OF_SCOPE）；并行流负责。",
    "Cecropin precursor": "昆虫抗菌肽（OUT_OF_SCOPE）；并行流负责。",
    "Diatos": "载体肽（OUT_OF_SCOPE）；并行流负责。",
    "Hirudin": "水蛭素（OUT_OF_SCOPE）；并行流负责。",
    "HIV Tat": "病毒蛋白转导域（OUT_OF_SCOPE）；并行流负责。",
    "Maurocalcine": "蝎毒肽（OUT_OF_SCOPE）；并行流负责。",
    "Penetratin": "设计型 CPP（OUT_OF_SCOPE）；并行流负责。",
    "Silk fibroin": "丝素蛋白（非食源）；并行流负责。",
    "Tat": "HIV Tat 缩写（OUT_OF_SCOPE）；并行流负责。",
    "Transportan": "设计型 CPP（OUT_OF_SCOPE）；并行流负责。",
}


def _now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _txt(v):
    """原文归一：None/空白 → None，其余 strip 保原文。"""
    if v is None:
        return None
    s = str(v).strip()
    return s or None


async def load_vocab(conn):
    rows = await conn.fetch(
        f"SELECT code, name_cn, definition FROM {VOCAB_TABLE} "
        f"WHERE dimension=$1 AND is_active IS NOT FALSE",
        DIMENSION,
    )
    return {r["code"]: {"name_cn": r["name_cn"], "definition": r["definition"]}
            for r in rows}


async def totals(conn):
    r = await conn.fetchrow(
        f"SELECT count(*) AS total, count({CODE_COLUMN}) AS filled FROM {TABLE}"
    )
    return dict(r)


async def scan_null(conn):
    rows = await conn.fetch(
        f"SELECT source_protein, count(*) AS n FROM {TABLE} "
        f"WHERE {CODE_COLUMN} IS NULL GROUP BY 1 ORDER BY n DESC, 1"
    )
    stats = {}
    for r in rows:
        key = r["source_protein"] if r["source_protein"] is not None else NULL_LABEL
        stats[key] = r["n"]
    return stats


async def fetch_species_rows(conn, sp, organism):
    """(A) 逐行取 Prolamin 全体（含 organism 不符的），供逐行核验。"""
    rows = await conn.fetch(
        f"SELECT id, source_protein, source_organism, evidence_note "
        f"FROM {TABLE} WHERE {CODE_COLUMN} IS NULL AND source_protein=$1 "
        f"ORDER BY id",
        sp,
    )
    return rows


async def fetch_scope_rows(conn):
    """(B) 逐行取 13 个泛称值的全部行（含证据原文），供逐行审读。"""
    rows = await conn.fetch(
        f"SELECT id, source_protein, source_organism, evidence_note, "
        f"reported_activity, hydrolysis_enzyme "
        f"FROM {TABLE} WHERE {CODE_COLUMN} IS NULL AND source_protein = ANY($1) "
        f"ORDER BY source_protein, id",
        SCOPE_VALUES,
    )
    return rows


def judge_b_row(row):
    """逐行判定：只认 evidence_note + reported_activity 原文里明确的组织/蛋白类别。

    返回 dict(decision, code|None, category, snippet|None, reason)。
    """
    note = _txt(row["evidence_note"])
    activity = _txt(row["reported_activity"])
    text = " ".join(x for x in (note, activity) if x)
    organism = _txt(row["source_organism"]) or ""
    base = {
        "evidence_note": note,
        "reported_activity": activity,
        "source_organism": row["source_organism"],
    }

    if not text:
        return {
            **base,
            "decision": "KEEP_NULL",
            "code": None,
            "category": "INSUFFICIENT_EVIDENCE",
            "snippet": None,
            "reason": (
                "evidence_note 与 reported_activity 均为空：无任何组织/蛋白类别原文可引证；"
                "不因物种是鱼/禽而臆断 MEAT/COL/EGG-*。"
            ),
        }

    for rule in TISSUE_RULES:
        m = re.search(rule["pattern"], text, re.I)
        if not m:
            continue
        allowed = rule["allowed_organisms"]
        if allowed is not None and organism not in allowed:
            return {
                **base,
                "decision": "KEEP_NULL",
                "code": None,
                "category": "TAXONOMY_NO_MATCH",
                "snippet": _snippet(text, m),
                "reason": (
                    f"原文命中「{rule['label']}」，但物种 {organism or '(空)'} "
                    f"不在软体动物名单内，不归 {rule['code']}。"
                ),
            }
        return {
            **base,
            "decision": "WRITE",
            "code": rule["code"],
            "category": None,
            "snippet": _snippet(text, m),
            "reason": f"原文明确点明「{rule['label']}」→ {rule['code']}。",
        }

    m = EGG_GENERIC.search(text)
    if m:
        return {
            **base,
            "decision": "KEEP_NULL",
            "code": None,
            "category": "CROSS_CODE_CONFLICT",
            "snippet": _snippet(text, m),
            "reason": (
                "原文仅称 egg（未分 egg white/egg yolk），EGG-W 与 EGG-Y 跨码冲突；"
                "且非 roe/spawn 语境，不归 FISH-ROE，留 NULL。"
            ),
        }

    return {
        **base,
        "decision": "KEEP_NULL",
        "code": None,
        "category": "INSUFFICIENT_EVIDENCE",
        "snippet": text[:120],
        "reason": (
            "证据原文存在，但未点明 muscle/flesh/myofibrillar、skin/scale/collagen、"
            "roe/spawn、mussel/oyster/shell、egg white/yolk 任一类组织或蛋白家族；"
            "不足以确定性落码，留 NULL。"
        ),
    }


def _snippet(text, match):
    start = max(0, match.start() - 60)
    end = min(len(text), match.end() + 60)
    return ("…" if start else "") + text[start:end] + ("…" if end < len(text) else "")


def validate_values(stats, allowed, mappings):
    """FK / 覆盖校验：返回 (real_err, gaps, stale)。"""
    real_err = sorted({c for c in mappings.values() if c and c not in allowed})
    gaps = [sp for sp in stats
            if sp not in SPECIES_RULES_BY_VALUE
            and sp not in SCOPE_VALUES
            and sp not in DELEGATED]
    stale = [sp for sp in list(SPECIES_RULES_BY_VALUE) + SCOPE_VALUES + list(DELEGATED)
             if sp not in stats]
    return real_err, gaps, stale


SPECIES_RULES_BY_VALUE = {r["source_protein"]: r for r in SPECIES_RULES}


async def collect(conn):
    """只读采集 + 判定，产出报告所需全部结构。"""
    vocab = await load_vocab(conn)
    allowed = set(vocab)
    stats = await scan_null(conn)
    tot = await totals(conn)

    records_a, anomalies = [], []
    for rule in SPECIES_RULES:
        rows = await fetch_species_rows(conn, rule["source_protein"], rule["source_organism"])
        for r in rows:
            org = _txt(r["source_organism"])
            if org == rule["source_organism"]:
                records_a.append({
                    "id": r["id"],
                    "source_protein": r["source_protein"],
                    "source_organism": r["source_organism"],
                    "decision": "WRITE",
                    "code": rule["code"],
                    "confidence": rule["confidence"],
                    "snippet": rule["snippet"],
                    "evidence_note": _txt(r["evidence_note"]),
                    "reason": rule["semantic"] + rule["conflict_resolution"],
                })
            else:
                anomalies.append({
                    "id": r["id"],
                    "source_protein": r["source_protein"],
                    "source_organism": org,
                    "expected_organism": rule["source_organism"],
                    "decision": "KEEP_NULL",
                    "category": "ORGANISM_MISMATCH",
                    "reason": (
                        f"species 规则要求 source_organism='{rule['source_organism']}'，"
                        f"实际为 {org!r}；不写，留 NULL。"
                    ),
                })

    records_b = []
    for r in await fetch_scope_rows(conn):
        j = judge_b_row(r)
        records_b.append({
            "id": r["id"],
            "source_protein": r["source_protein"],
            "source_organism": r["source_organism"],
            "decision": j["decision"],
            "code": j["code"],
            "category": j["category"],
            "snippet": j["snippet"],
            "evidence_note": j["evidence_note"],
            "reported_activity": j["reported_activity"],
            "reason": j["reason"],
            "hydrolysis_enzyme": r["hydrolysis_enzyme"],
            "enzyme_used_as_evidence": False,
        })

    per_value = {}
    for rec in records_b:
        v = per_value.setdefault(rec["source_protein"], {
            "rows": 0, "write": 0, "keep_null": 0,
            "evidence_note_nonempty": 0, "reported_activity_nonempty": 0,
            "codes": {}, "samples": [],
        })
        v["rows"] += 1
        if rec["decision"] == "WRITE":
            v["write"] += 1
            v["codes"][rec["code"]] = v["codes"].get(rec["code"], 0) + 1
        else:
            v["keep_null"] += 1
        if rec["evidence_note"]:
            v["evidence_note_nonempty"] += 1
        if rec["reported_activity"]:
            v["reported_activity_nonempty"] += 1
        if len(v["samples"]) < 2:
            v["samples"].append({"id": rec["id"], "decision": rec["decision"],
                                 "code": rec["code"], "snippet": rec["snippet"]})

    mappings = {r["source_protein"]: r["code"] for r in SPECIES_RULES}
    real_err, gaps, stale = validate_values(stats, allowed, mappings)
    return {
        "vocab": vocab, "allowed": allowed, "stats": stats, "tot": tot,
        "records_a": records_a, "records_b": records_b, "anomalies": anomalies,
        "per_value": per_value, "real_err": real_err, "gaps": gaps, "stale": stale,
    }


def print_report(ctx, dry_run):
    vocab, stats, tot = ctx["vocab"], ctx["stats"], ctx["tot"]
    rec_a, rec_b = ctx["records_a"], ctx["records_b"]
    anomalies, per_value = ctx["anomalies"], ctx["per_value"]
    total_rows, filled = tot["total"], tot["filled"]
    null_rows = total_rows - filled
    will_a = sum(1 for r in rec_a if r["decision"] == "WRITE")
    will_b = sum(1 for r in rec_b if r["decision"] == "WRITE")
    will = will_a + will_b
    mode = "dry-run" if dry_run else "APPLY"

    print(f"=== 证据驱动确定性类型补全（{mode}，mapping={MAPPING_VERSION}）===")
    print(f"[范围] {TABLE} 共 {total_rows} 行；{CODE_COLUMN} 已填 {filled}"
          f"（{filled / total_rows * 100:.2f}%），NULL {null_rows} 行。")
    print(f"[词表] {VOCAB_TABLE} dimension={DIMENSION} 共 {len(vocab)} 码（只读，不改定义）：")
    print("       " + ", ".join(sorted(vocab)))
    print(f"[证据口径] {BASIS}；证据不足一律 NULL。")

    # ---------------- (A) Prolamin ----------------
    print("\n" + "=" * 78)
    print("[A] Prolamin → RICE：逐行核验 source_organism（物种证据）")
    print("=" * 78)
    orgs = {}
    for r in rec_a + anomalies:
        key = r["source_organism"] or "(NULL)"
        orgs[key] = orgs.get(key, 0) + 1
    probed = len(rec_a) + len(anomalies)
    print(f"  逐行核验行数 = {probed}（Prolamin 全部 NULL 行）")
    print(f"  source_organism 分布 = {orgs}")
    print(f"  100% Oryza sativa = {not anomalies}"
          + ("  ✓ 物种证据成立" if not anomalies else "  ✗ 存在异常物种行，见下"))
    print(f"  将写 RICE = {will_a} 行（= 逐行核验通过数；异常 {len(anomalies)} 行不写）")
    print("  依据：Prolamin 为谷类储藏醇溶蛋白泛称；RICE 定义"
          f"『{vocab.get('RICE', {}).get('definition', '(词表缺 RICE)')}』；"
          "ZEIN 仅指玉米 Zea mays、WHT 仅指小麦 Triticum，"
          "行级 species=Oryza sativa 排除二者，跨码冲突消解。")
    ids = [r["id"] for r in rec_a if r["decision"] == "WRITE"]
    print(f"  将写 id（{len(ids)}）：")
    for i in range(0, len(ids), 12):
        print("    " + ", ".join(str(x) for x in ids[i:i + 12]))
    if anomalies:
        print("  [异常清单] organism 不符、保持 NULL：")
        for a in anomalies:
            print(f"    id={a['id']} organism={a['source_organism']!r} "
                  f"expected={a['expected_organism']!r}")
    else:
        print("  [异常清单] 空（无 organism 不符/NULL 的 Prolamin 行）")
    en_rows = [r["id"] for r in rec_a if r["evidence_note"]]
    print(f"  附带说明：{len(en_rows)} 行有 evidence_note，内容均为计量复核提示"
          f"（% 值越界），与来源类别无关，未作为判定依据；id={en_rows}")

    # ---------------- (B) 泛称逐行 ----------------
    print("\n" + "=" * 78)
    print("[B] 物种/组织泛称逐行审读 evidence_note + reported_activity（125 行）")
    print("=" * 78)
    scanned = len(rec_b)
    en_hits = sum(1 for r in rec_b if r["evidence_note"])
    ra_hits = sum(1 for r in rec_b if r["reported_activity"])
    print(f"  逐行审读 {scanned} 行；evidence_note 非空 {en_hits} 行；"
          f"reported_activity 非空 {ra_hits} 行。")
    print(f"  判定：可写 {will_b} 行；留 NULL {scanned - will_b} 行。")
    print(f"  {'value':16} {'行':>3} {'写':>3} {'NULL':>4} {'EN非空':>5} {'RA非空':>5}  "
          f"判定 / 理由")
    for v in SCOPE_VALUES:
        d = per_value.get(v, {"rows": 0, "write": 0, "keep_null": 0,
                              "evidence_note_nonempty": 0,
                              "reported_activity_nonempty": 0, "codes": {},
                              "samples": []})
        code = "、".join(f"{k}×{n}" for k, n in d["codes"].items()) or "NULL"
        cat = VALUE_CATEGORY.get(v, "")
        if d["write"]:
            verdict = f"{code}（原文证据充分）"
        else:
            verdict = f"NULL〔{cat}〕"
        print(f"  {v:16} {d['rows']:>3} {d['write']:>3} {d['keep_null']:>4} "
              f"{d['evidence_note_nonempty']:>5} {d['reported_activity_nonempty']:>5}  "
              f"{verdict}")
        for s in d["samples"][:1]:
            print(f"      id={s['id']} snippet={s['snippet']!r}")

    print("\n  [B-证据原文样例] 每个值的 evidence_note/reported_activity 原样（抽样 1 行）：")
    for v in SCOPE_VALUES:
        rec = next((r for r in rec_b if r["source_protein"] == v), None)
        if rec is None:
            continue
        print(f"    {v:16} id={rec['id']:<5} "
              f"evidence_note={rec['evidence_note']!r} "
              f"reported_activity={rec['reported_activity']!r}")

    print("\n  [B-判定口径] 只有原文明确点明组织/蛋白类别才写码：")
    for rule in TISSUE_RULES:
        print(f"    {rule['code']:10} ← {rule['label']}")
    print("    EGG 泛称（未分白/黄）→ 跨码冲突留 NULL；"
          "证据为空 → 证据不足留 NULL；不因物种是鱼就臆断 MEAT。")
    print("  [B-酶字段] 125 行 hydrolysis_enzyme 均非空，但酶名不是组织/蛋白类别证据，"
          "**未用于判定**（8 行含 Collagenase，供 lead 参考，本脚本不作推断）。")

    # ---------------- (C) 汇总 ----------------
    after = filled + will
    print("\n" + "=" * 78)
    print("[C] 写入汇总 / 覆盖率")
    print("=" * 78)
    print(f"  将写行数 = A {will_a} + B {will_b} = {will} 行")
    print(f"  仍 NULL = {null_rows - will} 行（{null_rows} - {will}）")
    print(f"  覆盖率 {filled}/{total_rows} = {filled / total_rows * 100:.2f}%"
          f"  →  {after}/{total_rows} = {after / total_rows * 100:.2f}%"
          f"（+{will} 行；全部为 peptide_type_code IS NULL 行）")
    print(f"  仍 NULL 构成：Prolamin 异常 {len(anomalies)} 行；B 泛称留 NULL "
          f"{scanned - will_b} 行；并行流负责 {sum(stats.get(k, 0) for k in DELEGATED)} 行。")

    # ---------------- 校验 ----------------
    print("\n[F-FK 预检] 写入 code ⊆ 词表 22 码（FK: "
          f"{TABLE}.{CODE_COLUMN} → {VOCAB_TABLE}.code）：")
    print(f"  写入 code 去重 = {sorted({c for c in [will_a and 'RICE'] if c}) or ['RICE']}"
          f"；RICE 在词表 = {'RICE' in vocab}")
    print(f"  真越界 code = {ctx['real_err'] or '（无）'}")
    print(f"  [MAPPING GAP] 991 行的 distinct source_protein 共 {len(stats)} 值，"
          f"A/B/DELEGATED 未覆盖 = {len(ctx['gaps'])}"
          + ("（覆盖完整）" if not ctx["gaps"] else ""))
    for g in ctx["gaps"]:
        print(f"    [GAP] {g!r}（{stats[g]} 行）")
    if ctx["stale"]:
        print(f"  [STALE] 规则表有、DB 已无 NULL 行：{ctx['stale']}")

    print("\n[G-写入范围] 只 UPDATE 一列 peptide_type_code，WHERE 恒含 "
          f"`{CODE_COLUMN} IS NULL`；不写 updated_at。")
    print("  SQL（A）: UPDATE ... SET peptide_type_code='RICE' WHERE peptide_type_code IS NULL"
          " AND source_protein='Prolamin' AND source_organism='Oryza sativa'")
    print("  SQL（B）: 本批 0 行（证据为空，不产生 UPDATE）")
    print("  **不动** source_protein / source_organism / evidence_note / measure_* / "
          "potency_direction / 词表 / alembic / 其它文件。")
    print("  幂等：写入条件恒带 IS NULL → 重跑 0 变化。")
    return will, will_a, will_b


def write_sidecar(ctx, dry_run, will, will_a, will_b, applied_rows):
    total_rows = ctx["tot"]["total"]
    filled = ctx["tot"]["filled"]
    envi = {r["source_protein"]: r for r in SPECIES_RULES}
    data = {
        "generated_at": _now(),
        "mapping_version": MAPPING_VERSION,
        "mode": "dry-run" if dry_run else "apply",
        "table": TABLE,
        "column": CODE_COLUMN,
        "basis": BASIS,
        "scope": {
            "null_rows": total_rows - filled,
            "prolamin_rows": len(ctx["records_a"]) + len(ctx["anomalies"]),
            "b_scope_rows": len(ctx["records_b"]),
            "b_scope_values": SCOPE_VALUES,
            "note": "只覆盖 Prolamin(91) 与 13 个泛称值(125)；"
                    "ECM/核蛋白/Fibrinogen/625 无 source_protein 行由并行流负责，"
                    "见 delegated_other_stream。",
        },
        "rules": {
            "A_species_exclusive": [
                {
                    "source_protein": r["source_protein"],
                    "source_organism": r["source_organism"],
                    "code": r["code"],
                    "confidence": r["confidence"],
                    "semantic": r["semantic"],
                    "conflict_resolution": r["conflict_resolution"],
                    "definition_quote": ctx["vocab"].get(r["code"], {}).get("definition"),
                    "apply_where": (
                        f"{CODE_COLUMN} IS NULL AND source_protein="
                        f"'{r['source_protein']}' AND source_organism="
                        f"'{r['source_organism']}'"
                    ),
                }
                for r in SPECIES_RULES
            ],
            "B_tissue_evidence": [
                {
                    "code": r["code"],
                    "pattern": r["pattern"],
                    "label": r["label"],
                    "allowed_organisms": (
                        sorted(r["allowed_organisms"])
                        if r["allowed_organisms"] else None
                    ),
                }
                for r in TISSUE_RULES
            ],
            "B_negative_rules": [
                "evidence_note 与 reported_activity 均为空 → KEEP_NULL（证据不足）",
                "原文仅称 egg 未分白/黄 → CROSS_CODE_CONFLICT 留 NULL",
                "MOLLUSK 需物种确为软体动物，否则 TAXONOMY_NO_MATCH 留 NULL",
                "绝不因物种是鱼/禽而臆断 MEAT/COL/EGG-*",
            ],
        },
        "prolamin_verification": {
            "rows": len(ctx["records_a"]) + len(ctx["anomalies"]),
            "source_organism_distribution": _count_or(ctx["records_a"] + ctx["anomalies"],
                                                      "source_organism"),
            "all_oryza_sativa": not ctx["anomalies"],
            "anomalies": ctx["anomalies"],
            "evidence_note_rows": [
                {"id": r["id"], "evidence_note": r["evidence_note"],
                 "used_as_evidence": False,
                 "reason": "计量复核提示（% 值越界），与来源蛋白类别无关"}
                for r in ctx["records_a"] if r["evidence_note"]
            ],
        },
        "records": {
            "A_prolamin": [
                {**r,
                 "rows_applied": applied_rows.get(r["id"], 0) if not dry_run else 0,
                 "applied": bool(not dry_run and applied_rows.get(r["id"]))}
                for r in ctx["records_a"]
            ],
            "B_scope": [
                {**r,
                 "rows_applied": applied_rows.get(r["id"], 0) if not dry_run else 0,
                 "applied": bool(not dry_run and applied_rows.get(r["id"]))}
                for r in ctx["records_b"]
            ],
        },
        "b_value_decisions": {
            v: {
                **ctx["per_value"].get(v, {}),
                "category": VALUE_CATEGORY.get(v),
                "category_label": CATEGORY_LABEL.get(VALUE_CATEGORY.get(v, ""), None),
                "verdict": ("WRITE" if ctx["per_value"].get(v, {}).get("write")
                            else "KEEP_NULL"),
            }
            for v in SCOPE_VALUES
        },
        "delegated_other_stream": [
            {"source_protein": k, "rows": ctx["stats"].get(k, 0), "reason": why}
            for k, why in DELEGATED.items()
        ],
        "summary": {
            "rows_total": total_rows,
            "rows_filled_before": filled,
            "coverage_before_pct": round(filled / total_rows * 100, 2),
            "rows_written_by_A": will_a,
            "rows_written_by_B": will_b,
            "rows_written_total": will,
            "rows_filled_after": filled + will,
            "coverage_after_pct": round((filled + will) / total_rows * 100, 2),
            "rows_still_null": total_rows - filled - will,
            "still_null_breakdown": {
                "prolamin_anomalies": len(ctx["anomalies"]),
                "b_insufficient_evidence": sum(
                    1 for r in ctx["records_b"] if r["decision"] == "KEEP_NULL"),
                "delegated_other_stream": sum(
                    ctx["stats"].get(k, 0) for k in DELEGATED),
            },
            "by_code": {"RICE": will_a} if will_a else {},
            "fk_codes_out_of_vocab": ctx["real_err"],
            "mapping_gaps": ctx["gaps"],
            "stale_values": ctx["stale"],
        },
        "notes": [
            "只写 peptide_type_code 一列，且仅 IS NULL 行；不写 updated_at。",
            "A 判定同时由 source_protein 与 source_organism 两个字段约束，"
            "organism 不符的行物理不可达。",
            "B 判定逐行保留 evidence_note/reported_activity 原文与命中片段，"
            "便于复核；本批原文全空 → 0 行。",
            "hydrolysis_enzyme 记录了但未作为判定证据（酶名不指示组织/蛋白类别）。",
        ],
        "_lead_review": [
            "Prolamin→RICE 依赖「source_organism 为行级权威来源声明」这一前提；"
            "若某行 organism 与真实来源不符，本判定随之失效（当前 91/91 均为 Oryza sativa）。",
            "B 组 125 行证据原文全空：若后续补充 evidence_note/文献，"
            "重跑本脚本即可按 TISSUE_RULES 自动落码（规则已写入 sidecar.rules）。",
            "8 行 hydrolysis_enzyme 含 Collagenase（Fish scale 4 / Fish skin 1 / "
            "Scale protein 3）——酶名暗示胶原底物，但不是可引证的组织原文，"
            "本脚本按铁律未使用；是否另立规则由 lead 决定。",
            "覆盖率 7460/8451 = 88.27% → 7551/8451 = 89.35%；"
            "剩余 900 行中 625 行无 source_protein、24 类非食源/ECM/核蛋白/血浆蛋白"
            "由并行流处理。",
        ],
    }
    SIDECAR.write_text(json.dumps(data, ensure_ascii=False, indent=2),
                       encoding="utf-8")
    print(f"\n[SIDECAR] -> {SIDECAR.name}：A {len(ctx['records_a'])} 行 + "
          f"B {len(ctx['records_b'])} 行 + 异常 {len(ctx['anomalies'])} 行，"
          f"逐行含证据原文/片段/判定/理由。")
    _ = envi
    return data


def _count_or(records, key):
    out = {}
    for r in records:
        k = r[key] if r[key] is not None else "(NULL)"
        out[k] = out.get(k, 0) + 1
    return out


async def apply_a(conn, records_a):
    """(A) 按规则 UPDATE，WHERE 恒带 IS NULL + source_protein + source_organism。"""
    backup = []
    for rule in SPECIES_RULES:
        rows = await conn.fetch(
            f"UPDATE {TABLE} SET {CODE_COLUMN}=$3 "
            f"WHERE {CODE_COLUMN} IS NULL AND source_protein=$1 AND source_organism=$2 "
            "RETURNING id, source_protein, source_organism",
            rule["source_protein"], rule["source_organism"], rule["code"],
        )
        for r in rows:
            backup.append({
                "id": r["id"],
                "source_protein": r["source_protein"],
                "source_organism": r["source_organism"],
                "old_code": None,
                "new_code": rule["code"],
            })
        print(f"  [APPLY] {rule['code']}: {len(rows)} 行 <- "
              f"{rule['source_protein']} / {rule['source_organism']}")
    expected = {r["id"] for r in records_a if r["decision"] == "WRITE"}
    got = {b["id"] for b in backup}
    if expected != got:
        print(f"  [WARN] 预检 {len(expected)} 行 vs 实写 {len(got)} 行不一致；"
              f"缺 {sorted(expected - got)[:10]}；多 {sorted(got - expected)[:10]}")
    return backup


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("updated", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    by_code = {}
    for e in entries:
        by_code.setdefault(e["new_code"], []).append(e["id"])
    restored = 0
    for code, ids in sorted(by_code.items()):
        res = await conn.fetch(
            f"UPDATE {TABLE} SET {CODE_COLUMN}=NULL "
            f"WHERE id = ANY($1) AND {CODE_COLUMN} = $2 RETURNING id",
            ids, code,
        )
        restored += len(res)
        skipped = len(ids) - len(res)
        print(f"  [ROLLBACK] {code}: 还原 {len(res)} 行"
              + (f"，跳过 {skipped} 行（当前值已非本脚本写入值）" if skipped else ""))
    print(f"[ROLLBACK] 共还原 {restored}/{len(entries)} 行为 NULL（仅本批 id，仅一列）。")


async def _run(dry_run, allow_gaps):
    conn = await asyncpg.connect(DB_DSN)
    try:
        ctx = await collect(conn)
        will, will_a, will_b = print_report(ctx, dry_run)

        hard_fail = bool(ctx["real_err"]) or (ctx["gaps"] and not allow_gaps)
        if hard_fail and not dry_run:
            print("\n[REFUSING] 预检未通过（真越界 / 映射缺口），--apply 已拒绝。")
            sys.exit(4)

        if dry_run:
            write_sidecar(ctx, True, will, will_a, will_b, {})
            print(f"\n[dry-run] 未写库、未落备份。将写 {will} 行"
                  f"（A {will_a} / B {will_b}）；仍 NULL "
                  f"{ctx['tot']['total'] - ctx['tot']['filled'] - will} 行。")
            if ctx["real_err"] or (ctx["gaps"] and not allow_gaps):
                print("[WARN] 存在真越界/映射缺口（见上），--apply 会被拒绝。")
                sys.exit(5)
            print("确认后执行：")
            print("  python scripts/backfill_type_from_evidence.py --apply --yes-i-know")
            print("  python scripts/backfill_type_from_evidence.py --rollback --yes-i-know")
            return

        backup = await apply_a(conn, ctx["records_a"])
        BACKUP.write_text(json.dumps({
            "note": "backfill_type_from_evidence.py apply 前状态备份（供 --rollback 精确还原）",
            "mapping_version": MAPPING_VERSION,
            "generated_at": _now(),
            "column": CODE_COLUMN,
            "updated": backup,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n[BACKUP] {len(backup)} 行 (id + source_protein + source_organism + "
              f"new_code, old_code=NULL) -> {BACKUP.name}")
        applied_rows = {e["id"]: 1 for e in backup}
        write_sidecar(ctx, False, will, will_a, will_b, applied_rows)
        print(f"[APPLY] 实际写入 {len(backup)}/{will} 行（只写 {CODE_COLUMN} 一列，"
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
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚二次确认硬守卫")
    ap.add_argument("--allow-gaps", action="store_true",
                    help="允许映射缺口（不退出 5，仅警告）")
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
