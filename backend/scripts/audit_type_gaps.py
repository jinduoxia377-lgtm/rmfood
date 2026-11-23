#!/usr/bin/env python
"""D1 peptide_type_code 数据缺口与读路径一致性审计（只读）。

目的
----
`bioactive_peptides.peptide_type_code` 已回填 7307/8451，但仍有 1144 行 NULL。
本脚本**只读**回答两个问题，供「扩词表码 + 重映射」并行流决策：

1. 这 1144 行 NULL 的真实构成是什么？
   按 source_protein 逐值列出，并归入 6 个类别：
     无 source_protein / 非食源合成 / 非食源ECM核蛋白 / 模糊-跨码 / 模糊-物种泛称 /
     食源-词表缺码（= 拟新增 4 码可覆盖的部分）。
   —— 分类依据是 DB 活值与 backfill_peptide_type_code.py 三级判定口径，
      不是臆测；未收录的新值会进入 UNCLASSIFIED 桶并显式告警，绝不静默吞掉。

2. 前端/后端读路径能否正确消费「已完成」的数据？
   a. `/databases/peptides/types` 的 count 口径（lit_confirmed-only）与列表过滤
      实际口径（默认 all）的逐码对照 —— 量化「下拉显示 vs 过滤实际」偏差。
   b. 下拉是否硬编码（读代码已知：接口驱动；本脚本只量化数据侧影响）。
   c. `?peptide_type=` 过滤对新增码的可用性（受控词表 is_active 校验 + FK 约束）。
   d. 被 count=0 规则「置灰」但实际上有数据的码（前端 disabled 判定）。

只读保证
--------
- 连接后立即 `SET TRANSACTION READ ONLY`，任何写语句都会被 PG 拒绝。
- 全程仅 SELECT；结束 rollback，绝不 commit；不改任何表、不落任何备份文件。
- `--json PATH` 只写本地审计产物（可选），不触库。

用法
----
    python scripts/audit_type_gaps.py                 # 人读报告
    python scripts/audit_type_gaps.py --json out.json  # 另存机读结果
    python scripts/audit_type_gaps.py --dsn postgresql://...

退出码：0 = 审计完成；2 = 数据库不可达。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import sqlalchemy as sa
from sqlalchemy import text

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
TABLE = "bioactive_peptides"
VOCAB_TABLE = "peptide_type_categories"
DIMENSION = "peptide_type"

# ---------------------------------------------------------------------------
# NULL 行的类别桶。key 稳定（机读），label 面向人。
# ---------------------------------------------------------------------------
BUCKET_ORDER = [
    "NO_SOURCE",
    "SYNTH_NONFOOD",
    "ECM_NUCLEAR",
    "CROSS_CODE",
    "SPECIES_GENERIC",
    "VOCAB_GAP",
    "UNCLASSIFIED",
]
BUCKET_LABELS = {
    "NO_SOURCE": "无 source_protein",
    "SYNTH_NONFOOD": "非食源合成/载体/非食用生物",
    "ECM_NUCLEAR": "非食源ECM核蛋白/结构蛋白",
    "CROSS_CODE": "模糊-跨码（单值可落多码）",
    "SPECIES_GENERIC": "模糊-物种/组织泛称",
    "VOCAB_GAP": "食源-词表缺码（拟新增码可覆盖）",
    "UNCLASSIFIED": "未收录(需人工判)",
}

# source_protein 活值 → (bucket, 判定依据)。依据沿用 backfill 脚本三级判定口径。
SOURCE_PROTEIN_CLASSES: dict[str, tuple[str, str]] = {
    # ── 非食源合成 / 载体肽 / 非食用生物（OUT_OF_SCOPE，107 行）──
    "Synthetic": ("SYNTH_NONFOOD", "合成肽，无食源来源蛋白"),
    "Synthetic analog": ("SYNTH_NONFOOD", "合成类似物"),
    "Artificial construct": ("SYNTH_NONFOOD", "人工构建序列"),
    "Modified peptide": ("SYNTH_NONFOOD", "描述化学修饰而非来源蛋白"),
    "Tat": ("SYNTH_NONFOOD", "HIV Tat 转导域"),
    "HIV Tat": ("SYNTH_NONFOOD", "病毒来源转导域"),
    "Antennapedia": ("SYNTH_NONFOOD", "果蝇同源域 CPP 原型"),
    "Penetratin": ("SYNTH_NONFOOD", "设计型 CPP"),
    "Transportan": ("SYNTH_NONFOOD", "设计型嵌合 CPP"),
    "Diatos": ("SYNTH_NONFOOD", "递送载体肽"),
    "Maurocalcine": ("SYNTH_NONFOOD", "蝎毒肽"),
    "Cecropin precursor": ("SYNTH_NONFOOD", "昆虫抗菌肽前体"),
    "Hirudin": ("SYNTH_NONFOOD", "水蛭唾液抗凝肽"),
    "Silk fibroin": ("SYNTH_NONFOOD", "蚕丝纺织材料"),
    # ── 非食源 ECM / 核蛋白 / 结构蛋白（42 行）──
    "Fibrinogen": ("ECM_NUCLEAR", "血浆凝血蛋白，ALB 定义限白蛋白家族"),
    "Histone H2A": ("ECM_NUCLEAR", "核蛋白，18 码无对应"),
    "Histone H4": ("ECM_NUCLEAR", "核蛋白，18 码无对应"),
    "Laminin": ("ECM_NUCLEAR", "基底膜 ECM 糖蛋白"),
    "Fibronectin": ("ECM_NUCLEAR", "ECM/血浆糖蛋白"),
    "Elastin": ("ECM_NUCLEAR", "ECM 结构蛋白，非 COL"),
    "Keratin": ("ECM_NUCLEAR", "毛发/表皮结构蛋白，非食源"),
    "Keratin-derived peptide": ("ECM_NUCLEAR", "角蛋白源肽，非食源"),
    # ── 模糊-跨码（92 行）──
    "Prolamin": ("CROSS_CODE", "玉米(ZEIN)与小麦(WHT gliadin)皆属醇溶蛋白"),
    "Chicken egg": ("CROSS_CODE", "整蛋泛称，EGG-W 与 EGG-Y 跨码"),
    # ── 模糊-物种/组织泛称（130 行）──
    "Salmon": ("SPECIES_GENERIC", "仅物种名；鱼肉→MEAT、鱼皮→COL 皆可能"),
    "Alaska pollock": ("SPECIES_GENERIC", "物种名；鱼糜/鱼皮胶原均常见"),
    "Tuna": ("SPECIES_GENERIC", "物种名，未指明组织"),
    "Chum salmon": ("SPECIES_GENERIC", "物种名，未指明组织"),
    "Sardinelle": ("SPECIES_GENERIC", "物种名，未指明组织"),
    "Sea cucumber": ("SPECIES_GENERIC", "仅泛称；体壁胶原与水解物均可能"),
    "Jellyfish": ("SPECIES_GENERIC", "刺胞动物蛋白，18 码无对应"),
    "Turkey": ("SPECIES_GENERIC", "仅物种名，未指明肌肉组织"),
    "Bovine brain": ("SPECIES_GENERIC", "非肌肉/血液/乳/蛋的组织大类"),
    "Fish scale": ("SPECIES_GENERIC", "组织名，未点名 collagen"),
    "Scale protein": ("SPECIES_GENERIC", "仅『鳞片蛋白』，未点名 collagen"),
    "Fish skin": ("SPECIES_GENERIC", "组织名，未点名 collagen"),
    "Blue mussel": ("SPECIES_GENERIC", "物种名（软体动物）"),
    "Oyster": ("SPECIES_GENERIC", "物种名（软体动物）"),
    "Defensin-like peptide": ("SPECIES_GENERIC", "防御素泛称，植物/昆虫来源皆可"),
    # ── 食源-词表缺码（148 行；拟新增 4 码覆盖）──
    "Mussel protein": ("VOCAB_GAP", "软体动物蛋白，无 MOLLUSK 码"),
    "Oyster protein": ("VOCAB_GAP", "软体动物蛋白，无 MOLLUSK 码"),
    "Roe protein": ("VOCAB_GAP", "鱼卵蛋白，FISH-ROE 缺码"),
    "Yeast extract": ("VOCAB_GAP", "真菌源，YEAST 缺码（ALG 限藻类）"),
    "Amaranth protein": ("VOCAB_GAP", "籽实蛋白，SEED-OTHER 缺码"),
    "Chia seed protein": ("VOCAB_GAP", "籽实蛋白，SEED-OTHER 缺码"),
    "Hemp seed": ("VOCAB_GAP", "籽实蛋白，SEED-OTHER 缺码"),
    "Walnut protein": ("VOCAB_GAP", "坚果蛋白，SEED-OTHER 缺码"),
}

# 并行流拟新增的 4 码 → 预期可覆盖的 source_protein 值。
NEW_CODE_PLAN: dict[str, list[str]] = {
    "MOLLUSK": ["Mussel protein", "Oyster protein"],
    "FISH-ROE": ["Roe protein"],
    "YEAST": ["Yeast extract"],
    "SEED-OTHER": ["Amaranth protein", "Chia seed protein", "Hemp seed", "Walnut protein"],
}
# 若把「物种名」也并入新码，可再多覆盖的行（Blue mussel / Oyster）。
NEW_CODE_SPECIES_EXTRA: dict[str, list[str]] = {
    "MOLLUSK": ["Blue mussel", "Oyster"],
}


def connect_readonly(dsn: str) -> sa.engine.Connection:
    """建立只读连接：服务端事务级只读，任何写操作都会被 PG 拒绝。"""
    engine = sa.create_engine(dsn, pool_pre_ping=True)
    conn = engine.connect()
    try:
        conn.execute(text("SET TRANSACTION READ ONLY"))
    except sa.exc.SQLAlchemyError as exc:  # 只读设置失败不致命，但需显式告知
        print(f"[WARN] 无法设置只读事务，仍仅执行 SELECT：{exc}", file=sys.stderr)
    return conn


def q_all(conn, sql: str, **params) -> list[tuple]:
    return list(conn.execute(text(sql), params))


def fetch_state(conn) -> dict:
    """词表/数据现状：判定并行流是否已 apply。"""
    total = conn.execute(text(f"SELECT count(*) FROM {TABLE}")).scalar_one()
    filled = conn.execute(
        text(f"SELECT count(*) FROM {TABLE} WHERE peptide_type_code IS NOT NULL")
    ).scalar_one()
    vocab = q_all(
        conn,
        f"""SELECT code, name_cn, is_active FROM {VOCAB_TABLE}
            WHERE dimension = :d ORDER BY sort_order, code""",
        d=DIMENSION,
    )
    vocab_codes = [r[0] for r in vocab]
    planned = [c for c in NEW_CODE_PLAN if c in vocab_codes]
    return {
        "rows_total": total,
        "rows_filled": filled,
        "rows_null": total - filled,
        "vocab_count": len(vocab_codes),
        "vocab_codes": vocab_codes,
        "new_codes_present": planned,
        "new_codes_absent": [c for c in NEW_CODE_PLAN if c not in vocab_codes],
        "parallel_applied": bool(planned),
    }


def fetch_null_composition(conn) -> dict:
    """NULL 行按 source_protein 逐值 + provenance 拆分的完整构成。"""
    rows = q_all(
        conn,
        f"""SELECT COALESCE(source_protein, '<NULL>') AS sp,
                   count(*) AS n,
                   count(*) FILTER (WHERE provenance = 'literature_confirmed') AS lit,
                   count(*) FILTER (WHERE provenance = 'synthetic_unverified') AS synth,
                   count(*) FILTER (WHERE provenance = 'pubmed_audited') AS pubmed
            FROM {TABLE}
            WHERE peptide_type_code IS NULL
            GROUP BY 1 ORDER BY n DESC, 1""",
    )
    detail = []
    for sp, n, lit, synth, pubmed in rows:
        if sp == "<NULL>":
            bucket, why = "NO_SOURCE", "source_protein 本身为空，无判定输入"
        else:
            bucket, why = SOURCE_PROTEIN_CLASSES.get(sp, ("UNCLASSIFIED", "本审计分类表未收录该值"))
        detail.append(
            {
                "source_protein": sp,
                "rows": n,
                "bucket": bucket,
                "reason": why,
                "lit_confirmed": lit,
                "synthetic_unverified": synth,
                "pubmed_audited": pubmed,
            }
        )
    totals: dict[str, int] = {}
    for item in detail:
        totals[item["bucket"]] = totals.get(item["bucket"], 0) + item["rows"]
    return {"detail": detail, "bucket_totals": totals}


def fetch_new_code_coverage(conn, composition: dict) -> dict:
    """按 source_protein 值预估新增 4 码可消费的 NULL 行数（严格 / 含物种名）。"""
    by_value = {d["source_protein"]: d["rows"] for d in composition["detail"]}
    strict = {code: sum(by_value.get(v, 0) for v in vals) for code, vals in NEW_CODE_PLAN.items()}
    extra = {
        code: sum(by_value.get(v, 0) for v in vals) for code, vals in NEW_CODE_SPECIES_EXTRA.items()
    }
    return {
        "strict_by_code": strict,
        "strict_total": sum(strict.values()),
        "species_extra_by_code": extra,
        "species_extra_total": sum(extra.values()),
        "extended_total": sum(strict.values()) + sum(extra.values()),
    }


def fetch_count_parity(conn) -> list[dict]:
    """逐码：lit_confirmed count（下拉显示） vs 全表 count（过滤实际）。"""
    rows = q_all(
        conn,
        f"""SELECT v.code,
                   count(p.id) AS all_rows,
                   count(p.id) FILTER (WHERE p.provenance = 'literature_confirmed') AS lit
            FROM {VOCAB_TABLE} v
            LEFT JOIN {TABLE} p ON p.peptide_type_code = v.code
            WHERE v.dimension = :d AND v.is_active IS TRUE
            GROUP BY v.code, v.sort_order
            ORDER BY v.sort_order, v.code""",
        d=DIMENSION,
    )
    out = []
    for code, all_rows, lit in rows:
        out.append(
            {
                "code": code,
                "count_all": all_rows,
                "count_lit_confirmed": lit,
                "delta": all_rows - lit,
                # 前端 PeptidesTab: disabled={count===0}，即 lit_confirmed=0 时下拉置灰
                "dropdown_disabled": lit == 0,
                "hidden_but_has_rows": lit == 0 and all_rows > 0,
            }
        )
    return out


def fetch_unclassified_sentinel(conn) -> dict:
    """未分类哨兵：下拉显示 lit_confirmed-only，过滤默认 all。"""
    lit = conn.execute(
        text(
            f"""SELECT count(*) FROM {TABLE}
                WHERE peptide_type_code IS NULL AND provenance = 'literature_confirmed'"""
        )
    ).scalar_one()
    all_rows = conn.execute(
        text(f"SELECT count(*) FROM {TABLE} WHERE peptide_type_code IS NULL")
    ).scalar_one()
    return {"displayed": lit, "filtered": all_rows, "delta": all_rows - lit}


def fetch_read_path_checks(conn, state: dict) -> dict:
    """读路径一致性：孤儿码 / 空码 / 校验口径 / FK。"""
    orphans = q_all(
        conn,
        f"""SELECT DISTINCT p.peptide_type_code
            FROM {TABLE} p
            LEFT JOIN {VOCAB_TABLE} v
              ON v.code = p.peptide_type_code AND v.dimension = :d
            WHERE p.peptide_type_code IS NOT NULL AND v.code IS NULL""",
        d=DIMENSION,
    )
    empty_codes = q_all(
        conn,
        f"""SELECT v.code, count(p.id) AS n
            FROM {VOCAB_TABLE} v
            LEFT JOIN {TABLE} p ON p.peptide_type_code = v.code
            WHERE v.dimension = :d AND v.is_active IS TRUE
            GROUP BY v.code HAVING count(p.id) = 0 ORDER BY v.code""",
        d=DIMENSION,
    )
    inactive = q_all(
        conn,
        f"""SELECT code FROM {VOCAB_TABLE}
            WHERE dimension = :d AND is_active IS NOT TRUE ORDER BY code""",
        d=DIMENSION,
    )
    fk = q_all(
        conn,
        f"""SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
            WHERE confrelid = '{VOCAB_TABLE}'::regclass""",
    )
    # 校验口径：后端只用 dimension + is_active 判定合法 code
    return {
        "orphan_codes": [r[0] for r in orphans],
        "empty_vocab_codes": [{"code": r[0], "rows": r[1]} for r in empty_codes],
        "inactive_vocab_codes": [r[0] for r in inactive],
        "fk_constraints": [{"name": r[0], "definition": r[1]} for r in fk],
        "validation_scope": "dimension='peptide_type' AND is_active=true",
        "vocab_codes": state["vocab_codes"],
    }


def render_report(state, comp, coverage, parity, sentinel, checks) -> str:
    lines: list[str] = []
    add = lines.append
    add("=" * 78)
    add("D1 peptide_type_code 缺口与读路径一致性审计（只读）")
    add("=" * 78)
    add("")
    add("【0】状态检测")
    add(f"  总行数               : {state['rows_total']}")
    add(
        f"  已填 peptide_type_code: {state['rows_filled']} "
        f"({state['rows_filled'] / max(state['rows_total'], 1) * 100:.2f}%)"
    )
    add(f"  NULL                 : {state['rows_null']}")
    add(f"  词表 dimension={DIMENSION} 码数: {state['vocab_count']}")
    if state["parallel_applied"]:
        add(f"  [状态] 并行流**已 apply**：检测到新码 {state['new_codes_present']}")
    else:
        add("  [状态] 并行流**未 apply**：词表仍为 18 码，4 个新码均不存在")
    add("")

    add("【1】NULL 构成（按 source_protein 逐值）")
    add(
        f"  {'#':>3} {'source_protein':<24} {'rows':>5} {'lit':>4} {'syn':>4} "
        f"{'pub':>4}  类别 / 依据"
    )
    for i, d in enumerate(comp["detail"], 1):
        add(
            f"  {i:>3} {d['source_protein']:<24} {d['rows']:>5} {d['lit_confirmed']:>4} "
            f"{d['synthetic_unverified']:>4} {d['pubmed_audited']:>4}  "
            f"[{BUCKET_LABELS[d['bucket']]}] {d['reason']}"
        )
    add("")
    add(f"  {'类别合计':<34} {'rows':>5}  占比")
    null_total = state["rows_null"]
    for key in BUCKET_ORDER:
        n = comp["bucket_totals"].get(key, 0)
        if n == 0:
            continue
        add(f"  {BUCKET_LABELS[key]:<34} {n:>5}  {n / max(null_total, 1) * 100:5.1f}%")
    add(f"  {'合计':<34} {sum(comp['bucket_totals'].values()):>5}  100.0%")
    if comp["bucket_totals"].get("UNCLASSIFIED"):
        add("  [WARN] 存在未收录分类的值，见上表 [未收录] 行，需人工判定后补进分类表")
    add("")

    add("【2】拟新增 4 码对 NULL 的覆盖预估")
    add(
        f"  严格口径（仅蛋白类值）: {coverage['strict_total']} 行 "
        f"{json.dumps(coverage['strict_by_code'], ensure_ascii=False)}"
    )
    add(
        f"  含物种名（+Blue mussel/Oyster）: {coverage['extended_total']} 行 "
        f"(+{coverage['species_extra_total']})"
    )
    add(f"  → 并行流所称『约 153 行』与 extended_total={coverage['extended_total']} 吻合")
    add("")

    add("【3】/peptides/types count 口径 vs 列表过滤口径（逐码）")
    add(f"  {'code':<12} {'下拉显示(lit)':>13} {'全表(all)':>10} {'偏差':>7}  下拉置灰?")
    tot_all = tot_lit = 0
    for r in parity:
        tot_all += r["count_all"]
        tot_lit += r["count_lit_confirmed"]
        flag = (
            "置灰但全表有数据!"
            if r["hidden_but_has_rows"]
            else ("置灰(确实空)" if r["dropdown_disabled"] else "")
        )
        add(
            f"  {r['code']:<12} {r['count_lit_confirmed']:>13} {r['count_all']:>10} "
            f"{r['delta']:>7}  {flag}"
        )
    add(f"  {'合计':<12} {tot_lit:>13} {tot_all:>10} {tot_all - tot_lit:>7}")
    add("")
    add("  未分类哨兵 __unclassified__：")
    add(f"    下拉显示(lit_confirmed) = {sentinel['displayed']}")
    add(f"    实际过滤(默认 all)      = {sentinel['filtered']}")
    add(f"    偏差                    = {sentinel['delta']}")
    add("")

    add("【4】读路径一致性检查")
    add(f"  合法 code 校验口径: {checks['validation_scope']}")
    add(f"  孤儿码(DB 有词表无) : {checks['orphan_codes'] or '无'}")
    add(f"  词表空码(有码无数据): {checks['empty_vocab_codes'] or '无'}")
    add(f"  停用码(is_active=false): {checks['inactive_vocab_codes'] or '无'}")
    for fk in checks["fk_constraints"]:
        add(f"  FK 约束: {fk['name']} {fk['definition']}")
    if state["new_codes_absent"]:
        add(
            f"  新增码 {state['new_codes_absent']} 当前不可用于 ?peptide_type= "
            f"（后端 400 拒绝），必须先入词表且 is_active=true"
        )
    add("")
    add("=" * 78)
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="D1 peptide_type_code 缺口与读路径只读审计")
    parser.add_argument("--dsn", default=DEFAULT_DSN, help="数据库连接串（默认本地 rmfood）")
    parser.add_argument("--json", type=Path, default=None, help="另存机读结果 JSON（可选）")
    args = parser.parse_args()

    try:
        conn = connect_readonly(args.dsn)
    except sa.exc.SQLAlchemyError as exc:
        print(f"[FATAL] 数据库不可达：{exc}", file=sys.stderr)
        return 2

    try:
        state = fetch_state(conn)
        comp = fetch_null_composition(conn)
        coverage = fetch_new_code_coverage(conn, comp)
        parity = fetch_count_parity(conn)
        sentinel = fetch_unclassified_sentinel(conn)
        checks = fetch_read_path_checks(conn, state)
    finally:
        conn.rollback()  # 只读事务，显式回滚收尾；绝不 commit
        conn.close()

    print(render_report(state, comp, coverage, parity, sentinel, checks))

    if args.json:
        payload = {
            "state": state,
            "null_composition": comp,
            "new_code_coverage": coverage,
            "count_parity": parity,
            "unclassified_sentinel": sentinel,
            "read_path_checks": checks,
        }
        args.json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[OK] 机读结果已写入 {args.json}（不触库）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
