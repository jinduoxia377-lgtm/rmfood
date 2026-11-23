# -*- coding: utf-8 -*-
"""扩充 food_materials 最薄弱 5 行的 literature_confirmed 序列级确证肽（绝不伪造）。

背景：
  food_materials 中 id=170(燕麦肽)/171(芝麻肽)/172(扁豆肽)/174(螺旋藻肽)/175(绿豆肽)
  的 literature_confirmed 确证肽覆盖最薄弱（实测 SQL：175=1、171=2、174=2、172=3、170=9）。
  本脚本为目标行新增【真实发表、可溯源 DOI/PMID、摘要逐字核对】的肽序列。

数据源（每条序列均经 PubMed/Europe PMC 摘要逐字核对，序列在摘要中明确出现）：
  绿豆 175 —
    (a) Sonklin C. et al., Molecules 2021, 26(6):1515. DOI 10.3390/molecules26061515
        PMID 33802127 | PMC7999109
        摘要原文："Twelve antioxidant peptides, namely, HC, CGN, LAN, CTN, LAF, CSGD,
        MMGW, QFAAD, ERF, EYW, FLQL, and QFAW were identified and assayed for
        antioxidant properties." → 取文献明确报告最高抗氧化活性的子集
        (CTN/HC/CGN/CSGD 为最有效 DPPH·/羟基/超氧阴离子清除者)。
    (b) Chunkao S. et al., Foods 2020, 9(10):1406. DOI 10.3390/foods9101406
        PMID 33022976 | PMC7600763
        摘要原文：PAIDL/LLLLG/LLGIL/AIVIL 等铁结合抗氧化肽（LLLG/LLGIL 金属螯合最强，
        PAIDL/LLGIL DPPH·最强）。
  芝麻 171 — Du T. et al., Food Chem 2024, 437(Pt 2):137921. DOI 10.1016/j.foodchem.2023.137921
        PMID 37944395
        摘要原文："eight peptides were identified from fermented black sesame seed
        hydrolysates as ITAPHW, SLPNYHPSPR, QYLPR, IRPNGL, YHNAPIL, LSYPR, GFAGDDAPRA,
        and LDPNPRSF with IC50 values..."（均为 ACE 抑制肽）。
  螺旋藻 174 — Safitri NM, Hsu JL., Mar Biotechnol (NY) 2025, 27(2):61.
        DOI 10.1007/s10126-025-10437-w | PMID 40067533
        摘要原文："FY11 (FSESSAPEQHY) and IR5 (ILLYR) were established... IR5 ... ACE
        inhibitor"（热解蛋白酶 Arthrospira platensis 水解物 ACE 抑制肽）。
  扁豆 172 / 燕麦 170 — 本轮 PubMed/Europe PMC 摘要检索未新检出【可逐字核对】的新序列
        （扁豆命中多为酚类/水扁豆(浮萍)无关研究；燕麦命中多为转录因子等无关研究）。
        遵循诚实优先于数量：这两个材料本轮 0 新增，绝不伪造。既有 172/170 行不动。

绝不伪造铁律：
  - 每条肽必须有 literature_doi（真实可解析 DOI）+ evidence_note(PMID/PMC) 双留痕。
  - 序列从文献摘要逐字抄录（大写、去空格/连字符），绝不改写、绝不补齐。
  - 无法核实真实序列+DOI 的肽一律不入库——宁少勿滥。

幂等 only-insert：
  - 已存在同 (sequence, food_material_id, provenance='literature_confirmed') 行 → 跳过。
  - 不碰 161-175 任何已有肽行。重跑 0 新增。

硬约束（沿用 seed_confirmed_peptides_171_172.py 模式）：
  dry-run 默认；--apply 必须同时带 --yes-i-know，否则 [REFUSING] sys.exit(3)；
  --rollback --yes-i-know 按 source_version=BATCH_TAG 删除本批插入行（可逆）。

用法:
  python scripts/seed_confirmed_peptides_thin_rows.py                        # dry-run
  python scripts/seed_confirmed_peptides_thin_rows.py --apply --yes-i-know   # 写本地库
  python scripts/seed_confirmed_peptides_thin_rows.py --rollback --yes-i-know# 回滚本批
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

PROVENANCE = "literature_confirmed"
BATCH_TAG = "pep_thin_expand_b1"   # 批次标记，存 source_version（供 --rollback 精确回滚）
QUALITY_SCORE = 0.55               # 与 173 等既有确认行同口径
IS_FOOD_SAFETY = False             # 序列级肽默认 False（沿用既有确认行）

# 单字母残基单同质量（Da）—— 与 enrich_peptide_fields.py / seed_confirmed_peptides_171_172.py 完全一致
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


# ── 待插入数据（每条均逐字核对 PubMed 摘要）──
# 字段：sequence, source_protein, source_organism, activity_type, literature_doi,
#       pmid, pmcid, evidence_note, food_material_id
PEPTIDES = [
    # ── 绿豆肽 175 — Sonklin 2021 Molecules, DOI 10.3390/molecules26061515, PMID 33802127 ──
    dict(sequence="CTN", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白溴菠萝蛋白酶水解物(MMPH)抗氧化肽，CTN 为含 Cys 最有效 DPPH·清除肽之一"
                       "(EC50=0.30 mg/mL)",
         food_material_id=175),
    dict(sequence="HC", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白水解物抗氧化肽，HC 为含 Cys 最有效 DPPH·清除肽之一(EC50=0.29 mg/mL)",
         food_material_id=175),
    dict(sequence="CGN", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白水解物抗氧化肽，CGN 为含 Cys 最有效 DPPH·清除肽之一(EC50=0.28 mg/mL)",
         food_material_id=175),
    dict(sequence="CSGD", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白水解物抗氧化肽，CSGD 为含 Cys 最有效 DPPH·清除肽之一(EC50=0.30 mg/mL)",
         food_material_id=175),
    dict(sequence="MMGW", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白水解物抗氧化肽，MMGW 为 12 条鉴定肽之一（含 Trp，抗氧化活性）",
         food_material_id=175),
    dict(sequence="FLQL", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白水解物抗氧化肽，FLQL 为 12 条鉴定肽之一",
         food_material_id=175),
    dict(sequence="QFAW", source_protein="Mung bean meal protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/molecules26061515",
         pmid="33802127", pmcid="PMC7999109",
         evidence_note="来源 PMC7999109 (PMID 33802127) 摘要序列抽取+主题匹配：Sonklin 2021 绿豆"
                       "粉蛋白水解物抗氧化肽，QFAW 为 12 条鉴定肽之一（含 Phe/Trp 疏水残基）",
         food_material_id=175),
    # ── 绿豆肽 175 — Chunkao 2020 Foods, DOI 10.3390/foods9101406, PMID 33022976 ──
    dict(sequence="PAIDL", source_protein="Mung bean protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/foods9101406",
         pmid="33022976", pmcid="PMC7600763",
         evidence_note="来源 PMC7600763 (PMID 33022976) 摘要序列抽取+主题匹配：Chunkao 2020 绿豆"
                       "蛋白铁结合抗氧化肽，PAIDL 铁结合能力最高且 DPPH·/羟基自由基清除最强之一"
                       "(羟基 EC50=0.09 mM)",
         food_material_id=175),
    dict(sequence="LLLLG", source_protein="Mung bean protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/foods9101406",
         pmid="33022976", pmcid="PMC7600763",
         evidence_note="来源 PMC7600763 (PMID 33022976) 摘要序列抽取+主题匹配：Chunkao 2020 绿豆"
                       "蛋白铁结合抗氧化肽，LLLLG 金属螯合活性最强之一（C 端 Leu 贡献抗氧化）",
         food_material_id=175),
    dict(sequence="LLGIL", source_protein="Mung bean protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/foods9101406",
         pmid="33022976", pmcid="PMC7600763",
         evidence_note="来源 PMC7600763 (PMID 33022976) 摘要序列抽取+主题匹配：Chunkao 2020 绿豆"
                       "蛋白铁结合抗氧化肽，LLGIL 金属螯合最强且 DPPH·清除最强之一(81.27%，羟基 EC50=0.37 mM)",
         food_material_id=175),
    dict(sequence="AIVIL", source_protein="Mung bean protein", source_organism="Vigna radiata",
         activity_type="Antioxidant", literature_doi="10.3390/foods9101406",
         pmid="33022976", pmcid="PMC7600763",
         evidence_note="来源 PMC7600763 (PMID 33022976) 摘要序列抽取+主题匹配：Chunkao 2020 绿豆"
                       "蛋白铁结合抗氧化肽，AIVIL 超氧阴离子清除 EC50 最低之一(0.07 mM)",
         food_material_id=175),
    # ── 芝麻肽 171 — Du 2024 Food Chem, DOI 10.1016/j.foodchem.2023.137921, PMID 37944395 ──
    dict(sequence="ITAPHW", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白酸蛋白酶"
                       "水解物 ACE 抑制肽，ITAPHW IC50=51.69 μM（8 条鉴定肽中最强）且兼具高抗氧化活性，"
                       "非竞争性抑制、分子对接作用于 ACE Zn2+",
         food_material_id=171),
    dict(sequence="SLPNYHPSPR", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白水解物 ACE"
                       "抑制肽，SLPNYHPSPR IC50=146.67 μM 且兼具高抗氧化活性，非竞争性抑制、作用于 ACE Zn2+",
         food_material_id=171),
    dict(sequence="QYLPR", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白水解物 ACE"
                       "抑制肽，QYLPR IC50=655.02 μM",
         food_material_id=171),
    dict(sequence="IRPNGL", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白水解物 ACE"
                       "抑制肽，IRPNGL IC50=752.60 μM",
         food_material_id=171),
    dict(sequence="YHNAPIL", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白水解物 ACE"
                       "抑制肽，YHNAPIL IC50=1.02 mM",
         food_material_id=171),
    dict(sequence="LSYPR", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白水解物 ACE"
                       "抑制肽，LSYPR IC50=2.01 mM",
         food_material_id=171),
    dict(sequence="LDPNPRSF", source_protein="Black sesame protein", source_organism="Sesamum indicum",
         activity_type="ACE inhibitory", literature_doi="10.1016/j.foodchem.2023.137921",
         pmid="37944395", pmcid=None,
         evidence_note="来源 PMID 37944395 摘要序列抽取+主题匹配：Du 2024 发酵黑芝麻籽蛋白水解物 ACE"
                       "抑制肽，LDPNPRSF IC50=3.43 mM",
         food_material_id=171),
    # ── 螺旋藻肽 174 — Safitri & Hsu 2025 Mar Biotechnol, DOI 10.1007/s10126-025-10437-w, PMID 40067533 ──
    dict(sequence="FSESSAPEQHY", source_protein="Arthrospira platensis protein",
         source_organism="Arthrospira platensis",
         activity_type="ACE inhibitory", literature_doi="10.1007/s10126-025-10437-w",
         pmid="40067533", pmcid=None,
         evidence_note="来源 PMID 40067533 摘要序列抽取+主题匹配：Safitri 2025 螺旋藻(Arthrospira "
                       "platensis)热解蛋白酶水解物 ACE 抑制肽，FY11=FSESSAPEQHY (m/z 1281.54)，"
                       "LC-MS/MS 数据库辅助+de novo 双法确证",
         food_material_id=174),
    dict(sequence="ILLYR", source_protein="Arthrospira platensis protein",
         source_organism="Arthrospira platensis",
         activity_type="ACE inhibitory", literature_doi="10.1007/s10126-025-10437-w",
         pmid="40067533", pmcid=None,
         evidence_note="来源 PMID 40067533 摘要序列抽取+主题匹配：Safitri 2025 螺旋藻(Arthrospira "
                       "platensis)热解蛋白酶水解物 ACE 抑制肽，IR5=ILLYR (m/z 677.37)，IC50=10.54±1.38 μM，"
                       "非竞争性抑制（作用于 ACE 活性位点外）",
         food_material_id=174),
    # 注：扁豆 172 / 燕麦 170 本轮未检出可逐字核对的新序列，诚实 0 新增，不伪造。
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


TARGET_FMS = (170, 171, 172, 174, 175)


async def run(dry_run: bool):
    conn = await _conn()
    try:
        mode = "dry-run" if dry_run else "APPLY"
        print(f"=== 扩充薄弱行 170/171/172/174/175 literature_confirmed 序列级确证肽（{mode}）===")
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
            print(f"  fm={rec['food_material_id']} seq={rec['sequence']:12s} len={rec['length']:2d} "
                  f"mw={rec['molecular_weight']:>8} | {rec['source_organism']} | "
                  f"{rec['activity_type']} | doi={rec['literature_doi']}")
            print(f"      source_protein={rec['source_protein']}")
            print(f"      source_url={rec['source_url']}")
            print(f"      evidence_note={rec['evidence_note']}")
        for seq, fid, pid in skipped:
            print(f"  [跳过] fm={fid} seq={seq} 已存在 id={pid}")
        for seq, reason in rejected:
            print(f"  [拒写] seq={seq} 原因={reason}")

        # 现状快照(before)
        snap = await conn.fetch(
            "SELECT food_material_id, count(*) AS n, "
            "array_agg(DISTINCT activity_type) AS acts "
            "FROM bioactive_peptides WHERE food_material_id IN (170,171,172,174,175) "
            "AND provenance='literature_confirmed' GROUP BY food_material_id ORDER BY food_material_id")
        print("\n── 现状(before) 170/171/172/174/175 literature_confirmed ──")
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

        # 验证(after)
        print("\n=== VERIFY (after) 170/171/172/174/175 literature_confirmed ===")
        v = await conn.fetch(
            "SELECT food_material_id, count(*) AS n, "
            "array_agg(DISTINCT activity_type) AS acts "
            "FROM bioactive_peptides WHERE food_material_id IN (170,171,172,174,175) "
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
