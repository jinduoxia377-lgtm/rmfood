# -*- coding: utf-8 -*-
"""填补 food_materials 171(芝麻肽)/172(扁豆肽) 的 literature_confirmed 序列级确证肽（绝不伪造）。

背景：
  food_materials 中 15 行「食源性多肽」原料（id 161-175）此前回填序列级确证肽时，
  唯独 id=171(芝麻肽 Sesamum indicum) 与 id=172(扁豆肽 Lens culinaris) 两行
  在 bioactive_peptides 中没有任何 provenance='literature_confirmed' 的肽（0 条），
  与同级 161-170/173-175（均有 1-42 条确证肽）形成数据缺口。

本脚本做一件事：
  把【真实发表、可溯源 DOI/PMID】的芝麻 / 扁豆活性肽序列，作为新增
  bioactive_peptides(provenance='literature_confirmed') 行插入，挂到 food_material_id 171/172。
  序列与 DOI 均来自欧洲 PubMed Central (Europe PMC) 全文/摘要逐字抽取并核对，
  绝不臆造序列、绝不挂不相关文献。

数据源（每条均经 Europe PMC REST 摘要/全文逐字核对，序列在原文中明确出现）：
  芝麻 171 — Lu X. et al., Foods 2026, 15(2):279.
      "Preparation, Separation, and Identification of Low-Bitter ACE-Inhibitory Peptides
       from Sesame (Sesamum indicum L.) Protein"
      DOI 10.3390/foods15020279 | PMID 41596878 | PMC12841349
      摘要原文：「APQLGR and APWLR exhibited high ACE-inhibitory activity and minimal
      bitterness among the seventeen identified peptides.」→ 两条序列 + ACE 抑制活性。
  扁豆 172 — Tonini S. et al., Microb Biotechnol 2024, 17(1):e14387.
      "Lentils protein isolate as a fermenting substrate for the production of bioactive
       peptides by lactic acid bacteria and neglected yeast species"
      DOI 10.1111/1751-7915.14387 | PMID 38263855 | PMC10832563
      摘要原文：「The amino acid sequences LVR and LVL, identified in the fermented RLPI,
      represent novel findings... KVI, another BP highly characteristic of RLPI-SY1, was
      previously observed only in dried bonito.」→ 三条序列（红扁豆蛋白分离物发酵活性肽，
      所在低分子量组分实测具抗氧化(ABTS 抗自由基)与 ACE 抑制活性）。
      注：原文摘要未对每条序列单独指派单一活性，故 activity_type 诚实取通用词 'Bioactive'
      （与库内 45 条既有确认行同口径），并在 evidence_note 里写明所属组分的抗氧化+ACE 抑制活性。

绝不伪造铁律：
  - 每条肽必须有 literature_doi（真实可解析 DOI）+ evidence_note(PMID/PMC) 双留痕，否则拒写。
  - 序列从文献逐字抄录（大写、去空格/连字符），绝不改写、绝不补齐。
  - 无法核实真实序列+DOI 的肽一律不入库——宁少勿滥，诚实优先于数量。

幂等 only-insert：
  - 已存在同 (sequence, food_material_id, provenance='literature_confirmed') 行 → 跳过，绝不重复插入、
    绝不覆盖既有行（不碰 161-175 任何已有肽行）。
  - 不存在 → INSERT 新行。
  - 重跑 0 新增。

硬约束（沿用项目规范 seed_pubmed_ace_peptides.py / seed_food_peptides_100plus.py）：
  dry-run 默认；--apply 必须同时带 --yes-i-know，否则 [REFUSING] sys.exit(3)；
  --rollback --yes-i-know 按 source_version=BATCH_TAG 删除本批插入行（可逆）。
  只写本地库（读 .env DATABASE_URL），不碰生产。

用法:
  python scripts/seed_confirmed_peptides_171_172.py                        # dry-run
  python scripts/seed_confirmed_peptides_171_172.py --apply --yes-i-know   # 写本地库
  python scripts/seed_confirmed_peptides_171_172.py --rollback --yes-i-know # 回滚本批
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

PROVENANCE = "literature_confirmed"
BATCH_TAG = "pep_171_172_b1"   # 批次标记，存 source_version（供 --rollback 精确回滚）
QUALITY_SCORE = 0.55           # 与 173 等既有确认行同口径
IS_FOOD_SAFETY = False         # 序列级肽默认 False（沿用既有确认行）

# 单字母残基单同质量（Da）—— 与 enrich_peptide_fields.py / seed_pubmed_ace_peptides.py 完全一致
RES = {"A": 71.03711, "R": 156.10111, "N": 114.04293, "D": 115.02694, "C": 103.00919,
       "E": 129.04259, "Q": 128.05858, "G": 57.02146, "H": 137.05891, "I": 113.08406,
       "L": 113.08406, "K": 128.09496, "M": 131.04049, "F": 147.06841, "P": 97.05276,
       "S": 87.03203, "T": 101.04768, "W": 186.07931, "Y": 163.06333, "V": 99.06842}
WATER = 18.01056


def calc_mw(seq: str):
    """单字母序列 -> 分子量（残基单同质量和 + H2O）。含非标准残基/无法解析返回 None（不猜）。"""
    seq = seq.strip().upper()
    if not seq or not all(ch in RES for ch in seq):
        return None
    return round(sum(RES[ch] for ch in seq) + WATER, 2)


def normalize_seq(raw: str) -> str:
    return (raw or "").upper().replace("-", "").replace(" ", "").strip()


# ── 待插入数据（每条均逐字核对 Europe PMC 摘要/全文）──
# 字段：sequence, source_protein, source_organism, activity_type, literature_doi,
#       pmid, pmcid, evidence_note, food_material_id
PEPTIDES = [
    # ── 芝麻肽 171 — Lu 2026 Foods, DOI 10.3390/foods15020279, PMID 41596878 ──
    dict(
        sequence="APQLGR",
        source_protein="Sesame protein",
        source_organism="Sesamum indicum",
        activity_type="ACE inhibitory",
        literature_doi="10.3390/foods15020279",
        pmid="41596878",
        pmcid="PMC12841349",
        evidence_note="来源 PMC12841349 (PMID 41596878) 摘要序列抽取+主题匹配：Lu 2026 芝麻蛋白"
                      "低苦味 ACE 抑制肽，APQLGR 为 17 条鉴定肽中高 ACE 抑制活性且低苦味者之一",
        food_material_id=171,
    ),
    dict(
        sequence="APWLR",
        source_protein="Sesame protein",
        source_organism="Sesamum indicum",
        activity_type="ACE inhibitory",
        literature_doi="10.3390/foods15020279",
        pmid="41596878",
        pmcid="PMC12841349",
        evidence_note="来源 PMC12841349 (PMID 41596878) 摘要序列抽取+主题匹配：Lu 2026 芝麻蛋白"
                      "低苦味 ACE 抑制肽，APWLR 为 17 条鉴定肽中高 ACE 抑制活性且低苦味者之一"
                      "（另与 ACE S2 口袋额外相互作用）",
        food_material_id=171,
    ),
    # ── 扁豆肽 172 — Tonini 2024 Microb Biotechnol, DOI 10.1111/1751-7915.14387, PMID 38263855 ──
    dict(
        sequence="LVR",
        source_protein="Red lentil protein isolate",
        source_organism="Lens culinaris",
        activity_type="Bioactive",
        literature_doi="10.1111/1751-7915.14387",
        pmid="38263855",
        pmcid="PMC10832563",
        evidence_note="来源 PMC10832563 (PMID 38263855) 摘要序列抽取+主题匹配：Tonini 2024 红扁豆"
                      "蛋白分离物(RLPI)发酵活性肽，LVR 为发酵新检出序列；所属低分子量组分实测具"
                      "抗氧化(ABTS)与 ACE 抑制活性",
        food_material_id=172,
    ),
    dict(
        sequence="LVL",
        source_protein="Red lentil protein isolate",
        source_organism="Lens culinaris",
        activity_type="Bioactive",
        literature_doi="10.1111/1751-7915.14387",
        pmid="38263855",
        pmcid="PMC10832563",
        evidence_note="来源 PMC10832563 (PMID 38263855) 摘要序列抽取+主题匹配：Tonini 2024 红扁豆"
                      "蛋白分离物(RLPI)发酵活性肽，LVL 为发酵新检出序列；所属低分子量组分实测具"
                      "抗氧化(ABTS)与 ACE 抑制活性",
        food_material_id=172,
    ),
    dict(
        sequence="KVI",
        source_protein="Red lentil protein isolate",
        source_organism="Lens culinaris",
        activity_type="Bioactive",
        literature_doi="10.1111/1751-7915.14387",
        pmid="38263855",
        pmcid="PMC10832563",
        evidence_note="来源 PMC10832563 (PMID 38263855) 摘要序列抽取+主题匹配：Tonini 2024 红扁豆"
                      "蛋白分离物(RLPI)发酵活性肽，KVI 为 RLPI-SY1 特征性 BP（此前仅见于木鱼花）；"
                      "所属低分子量组分实测具抗氧化(ABTS)与 ACE 抑制活性",
        food_material_id=172,
    ),
]


def build_record(p: dict):
    """把一条 PEPTIDES 条目规范为待写记录；铁律缺 DOI/序列非法返回 (None, reason)。"""
    seq = normalize_seq(p["sequence"])
    if len(seq) < 2:
        return None, "seq_too_short"
    if not all(ch in RES for ch in seq):
        return None, "non_standard_residue"
    if not p.get("literature_doi"):
        return None, "no_doi"   # 铁律：无可溯源 DOI 拒写
    rec = {
        "sequence": seq,
        "source_protein": p["source_protein"],
        "source_organism": p["source_organism"],
        "length": len(seq),
        "molecular_weight": calc_mw(seq),
        "activity_type": p["activity_type"],
        "literature_doi": p["literature_doi"],
        "source_url": f"https://doi.org/{p['literature_doi']}",
        "evidence_note": p["evidence_note"],
        "provenance": PROVENANCE,
        "food_material_id": p["food_material_id"],
        "quality_score": QUALITY_SCORE,
        "is_food_safety": IS_FOOD_SAFETY,
        "source_version": BATCH_TAG,
    }
    return rec, None


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def run(dry_run: bool):
    conn = await _conn()
    try:
        mode = "dry-run" if dry_run else "APPLY"
        print(f"=== 填补 171(芝麻肽)/172(扁豆肽) literature_confirmed 序列级确证肽（{mode}）===")
        print(f"待插候选: {len(PEPTIDES)} 条；幂等键=(sequence, food_material_id, provenance={PROVENANCE})\n")

        to_insert, skipped, rejected = [], [], []
        for p in PEPTIDES:
            rec, reason = build_record(p)
            if rec is None:
                rejected.append((normalize_seq(p["sequence"]), reason))
                continue
            existing = await conn.fetchrow(
                "SELECT id FROM bioactive_peptides "
                "WHERE sequence=$1 AND food_material_id=$2 AND provenance=$3",
                rec["sequence"], rec["food_material_id"], PROVENANCE)
            if existing:
                skipped.append((rec["sequence"], rec["food_material_id"], existing["id"]))
            else:
                to_insert.append(rec)

        print("── 统计 ──")
        print(f"  将新增(INSERT) : {len(to_insert)}")
        print(f"  已存在(跳过)   : {len(skipped)}")
        print(f"  拒写(铁律)     : {len(rejected)}")

        print("\n── 将 INSERT 明细 ──")
        for rec in to_insert:
            print(f"  fm={rec['food_material_id']} seq={rec['sequence']:8s} len={rec['length']:2d} "
                  f"mw={rec['molecular_weight']:>8} | {rec['source_organism']} | "
                  f"{rec['activity_type']} | doi={rec['literature_doi']}")
            print(f"      source_protein={rec['source_protein']}")
            print(f"      source_url={rec['source_url']}")
            print(f"      evidence_note={rec['evidence_note']}")
        for seq, fid, pid in skipped:
            print(f"  [跳过] fm={fid} seq={seq} 已存在 id={pid}")
        for seq, reason in rejected:
            print(f"  [拒写] seq={seq} 原因={reason}")

        # 现状快照
        snap = await conn.fetch(
            "SELECT food_material_id, count(*) AS n, "
            "array_agg(DISTINCT activity_type) AS acts "
            "FROM bioactive_peptides WHERE food_material_id IN (171,172) "
            "AND provenance='literature_confirmed' GROUP BY food_material_id ORDER BY food_material_id")
        print("\n── 现状(before) 171/172 literature_confirmed ──")
        if not snap:
            print("  (171/172 现各 0 条确证肽 —— 本次将填补)")
        for r in snap:
            print(f"  fm={r['food_material_id']} n={r['n']} acts={r['acts']}")

        if dry_run:
            print("\n[dry-run] 未写库。核对无误后执行 --apply --yes-i-know 写本地库。")
            return

        ins = 0
        for rec in to_insert:
            # 写前再 re-check 一次保证幂等（并发安全）
            dup = await conn.fetchrow(
                "SELECT id FROM bioactive_peptides "
                "WHERE sequence=$1 AND food_material_id=$2 AND provenance=$3",
                rec["sequence"], rec["food_material_id"], PROVENANCE)
            if dup:
                continue
            await conn.execute(
                "INSERT INTO bioactive_peptides "
                "(sequence, source_protein, source_organism, length, molecular_weight, "
                " activity_type, literature_doi, source_url, evidence_note, provenance, "
                " food_material_id, quality_score, is_food_safety, source_version, "
                " created_at, updated_at) "
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NOW(),NOW())",
                rec["sequence"], rec["source_protein"], rec["source_organism"],
                rec["length"], rec["molecular_weight"], rec["activity_type"],
                rec["literature_doi"], rec["source_url"], rec["evidence_note"],
                rec["provenance"], rec["food_material_id"], rec["quality_score"],
                rec["is_food_safety"], rec["source_version"])
            ins += 1
        print(f"\n[APPLY] 新增 {ins} 行, 跳过(已存在) {len(skipped)} 行, 拒写 {len(rejected)} 条。")
        print(f"[APPLY] 全部 source_version={BATCH_TAG}（可用 --rollback 精确回滚）。")

        # 验证
        print("\n=== VERIFY (after) 171/172 literature_confirmed ===")
        v = await conn.fetch(
            "SELECT food_material_id, count(*) AS n, "
            "array_agg(DISTINCT activity_type) AS acts "
            "FROM bioactive_peptides WHERE food_material_id IN (171,172) "
            "AND provenance='literature_confirmed' GROUP BY food_material_id ORDER BY food_material_id")
        for r in v:
            print(f"  fm={r['food_material_id']} n={r['n']} acts={r['acts']}")
    finally:
        await conn.close()


async def rollback():
    conn = await _conn()
    try:
        deleted = await conn.fetch(
            "DELETE FROM bioactive_peptides WHERE source_version=$1 RETURNING id, sequence, food_material_id",
            BATCH_TAG)
        print(f"[ROLLBACK] 删除本批(source_version={BATCH_TAG})插入的肽 {len(deleted)} 条：")
        for r in deleted:
            print(f"  id={r['id']} fm={r['food_material_id']} seq={r['sequence']}")
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写本地库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="回滚本批插入的行")
    ap.add_argument("--yes-i-know", action="store_true", help="--apply/--rollback 二次确认硬守卫")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(rollback())
        return
    asyncio.run(run(dry_run=not args.apply))


if __name__ == "__main__":
    main()
