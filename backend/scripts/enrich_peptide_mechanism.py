# -*- coding: utf-8 -*-
"""肽 P1 机理抽取 — dry-run（task-11 线2，只读不入库）。

对 766 条可溯子集（pubmed_audited 505 + literature_confirmed 261）抽 mechanism_of_action /
target_diseases。**守肽库铁律**：每条机理源自该肽已验证文献摘要，强制挂 pmid + 原文 span；
L1 原文照抄（不改写，近零伪造）；L2 LLM 仅补漏（本 dry-run 先跑 L1）；无源留空；
合成肽（synthetic_unverified 7655）零接触。

本脚本 dry-run 默认**只抓摘要 + 抽取 + 打印质量报告，不写库**。
--apply 需 --yes-i-know（本阶段未启用写入，写库留待 lead 验收后）。

用法:
    python scripts/enrich_peptide_mechanism.py --limit 50          # dry-run 50 条
    python scripts/enrich_peptide_mechanism.py --limit 3           # 连通性小样
"""
import argparse
import asyncio
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"

# 机理句式（L1 确定性）：句中含活性/作用动词 + 途径/靶点线索，原文照抄
MECH_PAT = re.compile(
    r"(inhibit\w*|suppress\w*|reduc\w*|lower\w*|block\w*|modulat\w*|activat\w*|"
    r"regulat\w*|protect\w*| scaveng\w*|neutraliz\w*|attenuat\w*|prevent\w*)",
    re.I)
# 途径/机制线索（提高机理句置信度，区别于单纯"有活性"）
PATHWAY_CUE = re.compile(
    r"(via |through |by (inhibiting|activating|suppressing|reducing|modulating|scavenging)|"
    r"pathway|enzyme|receptor|signal\w*|angiotensin|ace |ras |nf-?kb|mapk|pi3k|akt|"
    r"oxidative stress|free radical|ros |reactive oxygen)", re.I)
# 疾病/适应症词表
DISEASE_TERMS = {
    "hypertension": "hypertension", "blood pressure": "hypertension",
    "diabet": "diabetes", "obes": "obesity", "cancer": "cancer",
    "tumor": "cancer", "inflammation": "inflammation", "inflammatory": "inflammation",
    "cardiovascular": "cardiovascular disease", "atheroscler": "atherosclerosis",
    "oxidative stress": "oxidative stress", "antioxidant": "oxidative stress",
    "immune": "immune disorder", "infect": "infection", "viral": "viral infection",
    "bacterial": "bacterial infection", "hyperlipid": "hyperlipidemia",
    "hypercholester": "hypercholesterolemia", "osteoporos": "osteoporosis",
}


def extract_pmids_from_note(note: str):
    return re.findall(r"PMID[:\s]*(\d{6,9})", note or "", re.I)


async def sample_peptides(conn, limit: int):
    """取 dry-run 样本：一半 pubmed_audited（优先机理线索）、一半 literature_confirmed（有 PMID）。"""
    half = limit // 2
    pub = await conn.fetch(
        "SELECT id, sequence, activity_type, evidence_note, \"references\" "
        "FROM bioactive_peptides WHERE provenance='pubmed_audited' "
        "ORDER BY id LIMIT $1", half)
    lit = await conn.fetch(
        "SELECT id, sequence, activity_type, literature_doi, evidence_note, \"references\" "
        "FROM bioactive_peptides WHERE provenance='literature_confirmed' "
        "ORDER BY id LIMIT $1", half)
    return pub, lit


def l1_extract(abstract: str):
    """L1 确定性抽取：从摘要原文抽机理句（原文照抄）+ 疾病词。返回 (mech_sents, diseases)。

    打分偏向"分子机理"句（酶/途径/ROS/受体等 cue），压低"临床结果"句（decreased/effect/trial），
    以避免把「疗效/活性」误当「机理」凑数（铁律：活性≠机理）。
    """
    mech_cue = re.compile(
        r"(via |through |by (inhibiting|activating|suppressing|reducing|modulating|scavenging)|"
        r"pathway|enzyme|receptor|signal\w*|angiotensin|ace |ace-|ras |nf-?kb|mapk|pi3k|akt|"
        r"oxidative stress|free radical|ros |reactive oxygen|scaveng\w*|inhibit\w* .{0,30}(enzyme|pathway|receptor)|"
        r"mechanism)", re.I)
    outcome_cue = re.compile(
        r"(randomi[sz]ed|placebo|clinical trial|double-blind|subjects|patients|"
        r"significant\w* (decrease|increase|reduction)|sbp|dbp|blood pressure (decreased|lowered))", re.I)
    scored = []
    for sent in re.split(r"(?<=[.;])\s+", abstract or ""):
        s = sent.strip()
        if len(s) < 30 or not MECH_PAT.search(s):
            continue
        score = 0
        if mech_cue.search(s):
            score += 2
        if outcome_cue.search(s):
            score -= 2
        if score > 0:
            scored.append((score, s))
    scored.sort(key=lambda x: -x[0])
    mech_sents = [s for _, s in scored[:2]]
    low = (abstract or "").lower()
    diseases = []
    for kw, label in DISEASE_TERMS.items():
        if kw in low and label not in diseases:
            diseases.append(label)
    return mech_sents, diseases[:4]  # 最多2机理句/4疾病


async def fetch_abstracts(pmid_list):
    """按 PMID 批量抓完整摘要（NCBI EFetch）。

    注意：复用的 rag/pubmed_adapter._parse_pubmed_xml 用 `.//Text` 找摘要，
    但 PubMed XML 实际用 <AbstractText> → 摘要恒为空（adapter bug，非本任务改）。
    此处本地正确解析 <AbstractText>，行为只读、诚实降级。
    """
    import xml.etree.ElementTree as ET
    from urllib.parse import urlencode
    from urllib.request import Request, urlopen

    out = {}
    url = ("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?" +
           urlencode({"db": "pubmed", "id": ",".join(pmid_list), "retmode": "xml"}))
    try:
        req = Request(url, headers={"User-Agent": "RMFOODFP/1.0"})
        with urlopen(req, timeout=20) as resp:
            xml_content = resp.read().decode("utf-8")
        root = ET.fromstring(xml_content)
        for art in root.findall(".//PubmedArticle"):
            pmid = art.findtext(".//MedlineCitation/PMID")
            if not pmid:
                continue
            parts = [t.text for t in art.findall(".//Abstract/AbstractText") if t.text]
            out[pmid] = " ".join(parts).strip()
    except Exception as e:
        print(f"[抓取失败] {e} —— 诚实降级：返回空（不伪造）。")
    return out


async def run(limit: int, review: bool = False):
    import asyncpg

    conn = await asyncpg.connect(DB_DSN)
    try:
        pub, lit = await sample_peptides(conn, limit)
        print(f"=== 肽机理抽取 dry-run（{limit} 条：pubmed_audited {len(pub)} + "
              f"literature_confirmed {len(lit)}）===")
        # 组装 (peptide, pmid)
        targets = []
        for r in pub:
            pmids = extract_pmids_from_note(r["evidence_note"]) or \
                    extract_pmids_from_note(r["references"])
            targets.append((r, pmids[0] if pmids else None))
        for r in lit:
            pmids = extract_pmids_from_note(r["evidence_note"]) or \
                    extract_pmids_from_note(r["references"])
            targets.append((r, pmids[0] if pmids else None))

        have_pmid = [t for t in targets if t[1]]
        no_pmid = [t for t in targets if not t[1]]
        print(f"可定位 PMID: {len(have_pmid)}/{len(targets)}；无 PMID(将留空): {len(no_pmid)}")

        pmid_list = sorted({t[1] for t in have_pmid})
        print(f"抓取 {len(pmid_list)} 个 PMID 的完整摘要（NCBI EFetch，本地正确解析 AbstractText）…")
        abs_by_pmid = await fetch_abstracts(pmid_list)
        print(f"成功抓到非空摘要: {len([v for v in abs_by_pmid.values() if v])}/{len(pmid_list)}\n")

        # L1 抽取 + 统计
        n_fetched = n_mech = n_dis = n_blank = 0
        spot = []  # 抽检样本 (seq, pmid, mech_sent)
        for r, pmid in targets:
            if not pmid:
                n_blank += 1
                continue
            ab = abs_by_pmid.get(pmid, "")
            if not ab:
                n_blank += 1
                continue
            n_fetched += 1
            mech, dis = l1_extract(ab)
            if mech:
                n_mech += 1
                spot.append((r["sequence"], pmid, mech[0]))
            else:
                n_blank += 1
            if dis:
                n_dis += 1

        tot = len(targets) or 1
        print("── L1 dry-run 统计 ──")
        print(f"  抓到摘要           : {n_fetched}/{len(targets)}")
        print(f"  抽到机理句(原文照抄): {n_mech} ({100*n_mech/tot:.0f}%)")
        print(f"  抽到疾病           : {n_dis} ({100*n_dis/tot:.0f}%)")
        print(f"  留空(无摘要/无机理): {n_blank}")
        print("\n── 机理句抽检样本(原文 span，前10) ──")
        for seq, pmid, sent in spot[:10]:
            print(f"  * {seq} [PMID:{pmid}] {sent[:170]}")

        # 供人工抽检：全量导出（--review 导出全部机理句到文件）
        if review:
            review_path = Path(__file__).resolve().parent.parent / "_deploy_tmp" / "mechanism_dryrun_review.txt"
            review_path.parent.mkdir(parents=True, exist_ok=True)
            with open(review_path, "w", encoding="utf-8") as f:
                for seq, pmid, sent in spot:
                    f.write(f"{seq}\tPMID:{pmid}\t{sent}\n")
            print(f"\n[review] 全量 {len(spot)} 条机理句已导出: {review_path}")
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--review", action="store_true", help="导出全部机理句到文件供人工抽检")
    ap.add_argument("--apply", action="store_true", help="(本阶段未启用写入)")
    ap.add_argument("--yes-i-know", action="store_true")
    args = ap.parse_args()
    if args.apply:
        print("[REFUSING] 本阶段仅 dry-run（只读），写库待 lead 验收后启用。")
        sys.exit(3)
    asyncio.run(run(args.limit, review=args.review))


if __name__ == "__main__":
    main()
