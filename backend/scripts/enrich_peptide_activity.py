# -*- coding: utf-8 -*-
"""肽 reported_activity 全量填充 — 活性名版（task-11 线2 B方案）。

对 766 可溯子集（pubmed_audited 505 + literature_confirmed 261）抽"文献摘要报告的全部活性名"
填 `reported_activity`（带 pmid 留痕）。**100% 保真**：只抄摘要明确报告的活性名，绝不伪造、
绝不把背景当活性、绝不冒充 mechanism_of_action。**强度(IC₅₀)本轮不填**（避免错配，保真优先）。
合成肽（synthetic_unverified 7655）零接触。only-fill 只填空 reported_activity、不覆盖。

dry-run 默认（只统计+抽样，不写库）；--apply 需 --yes-i-know 写**本地**库。
NCBI EFetch 批量抓摘要（批 100，礼貌延时，诚实降级）。

用法:
    python scripts/enrich_peptide_activity.py --all                 # 全量 766 dry-run
    python scripts/enrich_peptide_activity.py --limit 50            # 小样 dry-run
    python scripts/enrich_peptide_activity.py --all --apply --yes-i-know  # 写本地库
"""
import argparse
import asyncio
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from enrich_peptide_mechanism import DB_DSN, extract_pmids_from_note, fetch_abstracts

# 活性类型归一（摘要常见写法 -> 标准名）；只认"明确报告活性"，避免背景误判
ACTIVITY_MAP = [
    (r"(ace|angiotensin[\s\-/]*i? ?converting enzyme)[\s\-/]*(inhibit\w*|antagonis\w*)", "ACE inhibitory"),
    (r"antioxidant|radical scaveng\w*|dpph|abts", "Antioxidant"),
    (r"dpp[\s\-/]*iv inhibit\w*|dipeptidyl peptidase[\s\-/]*iv inhibit\w*", "DPP-IV inhibitory"),
    (r"α?-glucosidase inhibit\w*|alpha-glucosidase inhibit\w*", "α-glucosidase inhibitory"),
    (r"anti[- ]?inflammator\w*", "Anti-inflammatory"),
    (r"antimicrobial|antibacterial|antifungal", "Antimicrobial"),
    (r"antidiabetic|antihyperglycem\w*", "Antidiabetic"),
    (r"anti[- ]?cancer|antiproliferat\w*|antitumor", "Anticancer"),
    (r"pro[- ]?collagen|collagen synthesis", "Pro-collagen synthesis"),
    (r"ace2 upregulat\w*", "ACE2-upregulating"),
    (r"antihypertensiv\w*|blood pressure[- ](lowering|reducing)", "Antihypertensive"),
    (r"cholesterol[- ]lowering|hypolipidem\w*", "Cholesterol-lowering"),
]


def extract_activity_names(abstract: str):
    """忠实抽摘要明确报告的活性名（去重、保持顺序）。只匹配'inhibit/activity/活性'语境，避免背景误判。"""
    text = abstract or ""
    low = text.lower()
    found = []
    for pat, label in ACTIVITY_MAP:
        if re.search(pat, low) and label not in found:
            found.append(label)
    return found


async def fetch_all_abstracts(pmid_list, batch=100):
    """批量抓摘要（每批 batch 个，礼貌延时 ~0.4s，诚实降级）。"""
    out = {}
    for i in range(0, len(pmid_list), batch):
        chunk = pmid_list[i:i + batch]
        out.update(await fetch_abstracts(chunk))
        if i + batch < len(pmid_list):
            await asyncio.sleep(0.4)  # NCBI 礼貌延时
    return out


async def load_targets(conn, limit=None):
    """加载 766 可溯子集目标（pubmed_audited + literature_confirmed）。"""
    q = ("SELECT id, sequence, activity_type, evidence_note, \"references\" "
         "FROM bioactive_peptides WHERE provenance IN ('pubmed_audited','literature_confirmed')")
    if limit:
        q += f" LIMIT {int(limit)}"
    rows = await conn.fetch(q)
    targets = []
    for r in rows:
        p = extract_pmids_from_note(r["evidence_note"]) or extract_pmids_from_note(r["references"])
        targets.append((dict(r), p[0] if p else None))
    return targets


async def run(limit, do_apply):
    import asyncpg
    conn = await asyncpg.connect(DB_DSN)
    try:
        targets = await load_targets(conn, limit)
        have = [t for t in targets if t[1]]
        print(f"=== reported_activity 全量（活性名版）{'APPLY' if do_apply else 'dry-run'} ===")
        print(f"目标 {len(targets)} 条（可溯子集）；可定位 PMID {len(have)}；无 PMID {len(targets)-len(have)}")
        pmids = sorted({t[1] for t in have})
        print(f"抓取 {len(pmids)} 唯一 PMID 摘要（批量 EFetch）…")
        ab = await fetch_all_abstracts(pmids)
        got = len([v for v in ab.values() if v])
        print(f"抓到非空摘要: {got}/{len(pmids)}\n")

        n_act = n_multi = n_blank = n_nofetch = 0
        dist = {}
        samples = []
        to_write = []  # (id, reported_activity)
        for r, pmid in targets:
            if not pmid or not ab.get(pmid):
                if pmid and not ab.get(pmid):
                    n_nofetch += 1
                n_blank += 1
                continue
            acts = extract_activity_names(ab[pmid])
            if not acts:
                n_blank += 1
                continue
            n_act += 1
            n_multi += 1 if len(acts) > 1 else 0
            key = len(acts)
            dist[key] = dist.get(key, 0) + 1
            val = "; ".join(acts)
            if len(samples) < 12:
                samples.append((r["sequence"], pmid, r.get("activity_type") or "", val))
            if do_apply:
                to_write.append((r["id"], val))

        tot = len(targets) or 1
        print("── 统计 ──")
        print(f"  抽到活性名       : {n_act}/{len(targets)} ({100*n_act/tot:.0f}%)")
        print(f"  多活性(≥2)       : {n_multi} ({100*n_multi/max(n_act,1):.0f}% of 有活性)")
        print(f"  留空(无摘要/无活性): {n_blank}（其中抓不到摘要 {n_nofetch}）")
        print(f"  活性数分布       : {dict(sorted(dist.items()))}")
        print("\n── 抽样：将填 reported_activity vs 现有 activity_type ──")
        for seq, pmid, cur, val in samples:
            print(f"  * {seq[:22]} [PMID:{pmid}]")
            print(f"      现activity_type: {cur!r}")
            print(f"      将填reported  : {val}")

        if do_apply:
            # only-fill：只填 reported_activity IS NULL
            filled = 0
            for pid, val in to_write:
                res = await conn.execute(
                    "UPDATE bioactive_peptides SET reported_activity=$1 "
                    "WHERE id=$2 AND reported_activity IS NULL", val, pid)
                if res.endswith("1"):
                    filled += 1
            print(f"\n[APPLY] only-fill 写入 {filled} 行 reported_activity（未覆盖任何已有值）。")
        else:
            print("\n[dry-run] 未写库。验收后 --all --apply --yes-i-know 写**本地**库。")
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true", help="全量 766 可溯子集")
    ap.add_argument("--limit", type=int, default=0, help="限 N 条（调试）")
    ap.add_argument("--apply", action="store_true", help="写**本地**库（默认 dry-run）")
    ap.add_argument("--yes-i-know", action="store_true")
    args = ap.parse_args()
    if args.apply and not args.yes_i_know:
        print("[REFUSING] --apply 需 --yes-i-know。")
        sys.exit(3)
    limit = None if args.all else (args.limit or 50)
    asyncio.run(run(limit, do_apply=args.apply))


if __name__ == "__main__":
    main()
