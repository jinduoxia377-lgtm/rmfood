# -*- coding: utf-8 -*-
"""并入 PubMed 审计真实 ACE 抑制肽（第三阶段B · 肽 P0）。

数据源：backend/ml_artifacts/ace_real_peptides_final.json
    每条 {seq, pmid, cue, snippet} —— 来自真实 PubMed 摘要共现（Step B 审计产物），
    559 条实测**全部带可验证 pmid**。provenance 标 `pubmed_audited`。

守肽库铁律（绝不伪造、宁少勿滥、真实可溯 PMID）：
    - 硬校验：pmid 缺失的条目**拒写**（无任何可溯源来源）。
    - 序列精确规范化抄录（大写、去空格/连字符），绝不臆造序列。
    - snippet + pmid 全量留痕到 evidence_note / references / source_url（可审计，
      防「挂了个不相关文献」）。
    - 本步 P0 **只并入肽 + pmid + snippet 留痕**，**不从 snippet 抽 mechanism**（属 P1）。

幂等 only-fill（按 sequence + activity_type）：
    - 已存在同 (sequence, activity_type) 行 → **只补空字段**（references / source_url /
      evidence_note / molecular_weight / length），**绝不覆盖已有值**、不重复插入。
    - 不存在 → INSERT 新行。
    - 重跑 0 新增、0 覆盖。

合成肽不碰：7655 条 synthetic_unverified 完全不动、不污染。

硬约束（沿用既有规范 seed_peptide_categories.py）：
    dry-run 默认；--apply 需 --yes-i-know（缺则 [REFUSING] exit=3）；
    --rollback 删除本批插入行（按 source_version=BATCH_TAG）。
    只写**本地库**（localhost/rmfood），绝不碰生产。

用法:
    python scripts/seed_pubmed_ace_peptides.py                        # dry-run
    python scripts/seed_pubmed_ace_peptides.py --apply --yes-i-know   # 写本地库
    python scripts/seed_pubmed_ace_peptides.py --rollback --yes-i-know # 回滚本批
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
DATASET = Path(__file__).resolve().parents[1] / "ml_artifacts" / "ace_real_peptides_final.json"
BATCH_TAG = "pep_pubmed_ace_b1"  # 批次标记，存 source_version（varchar(20)，供回滚）
ACTIVITY_TYPE = "ACE inhibitory (PubMed-audited)"
PROVENANCE = "pubmed_audited"

# 单字母残基单同质量（Da）—— 与 enrich_peptide_fields.py 一致，用于确定性算 MW
RES = {"A": 71.03711, "R": 156.10111, "N": 114.04293, "D": 115.02694, "C": 103.00919,
       "E": 129.04259, "Q": 128.05858, "G": 57.02146, "H": 137.05891, "I": 113.08406,
       "L": 113.08406, "K": 128.09496, "M": 131.04049, "F": 147.06841, "P": 97.05276,
       "S": 87.03203, "T": 101.04768, "W": 186.07931, "Y": 163.06333, "V": 99.06842}
WATER = 18.01056


def calc_mw(seq: str):
    """单字母序列 -> 分子量（残基和 + H2O）。含非标准残基/无法解析返回 None（不猜）。"""
    seq = seq.strip().upper()
    if not seq or not all(ch in RES for ch in seq):
        return None
    return round(sum(RES[ch] for ch in seq) + WATER, 2)


def load_dataset():
    with open(DATASET, encoding="utf-8") as f:
        data = json.load(f)
    pairs = data.get("pairs") or data.get("peptides") or []
    return pairs


def normalize_seq(raw: str) -> str:
    return (raw or "").upper().replace("-", "").replace(" ", "").strip()


def build_record(p: dict):
    """把一条 json pair 规范化为待写记录；返回 (seq, pmid, fields) 或 (None, None, reason)。"""
    seq = normalize_seq(p.get("seq") or p.get("sequence"))
    pmid = (p.get("pmid") or "").strip() if isinstance(p.get("pmid"), str) else p.get("pmid")
    pmid = str(pmid).strip() if pmid else ""
    if len(seq) < 2:
        return None, None, "seq_too_short"
    if not pmid:
        return None, None, "no_pmid"  # 铁律：无可溯源 PMID 拒写
    cue = (p.get("cue") or "").strip()
    snippet = (p.get("snippet") or "").strip()
    fields = {
        "sequence": seq,
        "activity_type": ACTIVITY_TYPE,
        "length": len(seq),
        "molecular_weight": calc_mw(seq),
        "references": f"PMID:{pmid}",
        "source_url": f"https://www.ncbi.nlm.nih.gov/pubmed/{pmid}/",
        "evidence_note": f"PubMed PMID:{pmid}" + (f" | cue='{cue}'" if cue else "")
                         + (f" | snippet: {snippet}" if snippet else ""),
        "provenance": PROVENANCE,
        "source_version": BATCH_TAG,
    }
    return seq, pmid, fields


async def run(dry_run: bool):
    import asyncpg
    pairs = load_dataset()
    conn = await asyncpg.connect(DB_DSN)
    try:
        mode = "dry-run" if dry_run else "APPLY"
        print(f"=== 并入 PubMed 审计真实 ACE 肽（{mode}）===")
        print(f"数据集: {DATASET.name} 共 {len(pairs)} 条\n")

        to_insert = []   # (seq, fields) 不存在 -> INSERT
        to_fill = []     # (id, seq, fillfields) 已存在 -> 只补空字段
        rejected = []    # 拒写原因
        seen_seq = {}    # 本批内 sequence 去重
        seq_collide = 0  # 命中库中已存在(将走补字段)

        for p in pairs:
            seq, pmid, fields = build_record(p)
            if seq is None:
                rejected.append((normalize_seq(p.get("seq") or ""), fields))
                continue
            if seq in seen_seq:
                # 本批内同 sequence 重复（不同 pmid）：仅保留首条，其余跳过（宁少勿滥）
                rejected.append((seq, "dup_in_batch"))
                continue
            seen_seq[seq] = pmid

            existing = await conn.fetchrow(
                'SELECT id, "references", source_url, evidence_note, molecular_weight, length '
                "FROM bioactive_peptides WHERE sequence=$1 AND activity_type=$2",
                seq, ACTIVITY_TYPE)
            if existing:
                seq_collide += 1
                # only-fill：逐字段判断是否为空，需补才收集
                fill = {}
                for col in ("references", "source_url", "evidence_note",
                            "molecular_weight", "length"):
                    if existing[col] is None and fields.get(col) is not None:
                        fill[col] = fields[col]
                if fill:
                    to_fill.append((existing["id"], seq, fill))
                # 否则已完整，无需动
            else:
                to_insert.append((seq, fields))

        # ── 报告 ──
        print("── dry-run 统计 ──" if dry_run else "── 应用统计 ──")
        print(f"  将新增(INSERT)        : {len(to_insert)}")
        print(f"  命中已存在(补空字段)  : {len(to_fill)}  (撞 sequence 共 {seq_collide})")
        print(f"  拒写(无PMID/过短/批内重复): {len(rejected)}")
        print(f"  本批去重后 sequence 数 : {len(seen_seq)}")
        print(f"  可溯源集预计: 现literature_confirmed 261 -> 261 + {len(to_insert)}(新增 pubmed_audited)\n")

        if to_insert:
            print("── 将 INSERT 抽样(前5) ──")
            for seq, f in to_insert[:5]:
                print(f"  seq={seq:12} len={f['length']:3} mw={f['molecular_weight']} "
                      f"{f['references']} provenance={f['provenance']}")
        if to_fill:
            print("── 将补字段抽样(前5) ──")
            for pid, seq, fill in to_fill[:5]:
                print(f"  id={pid} seq={seq:12} 补字段={list(fill.keys())}")
        if rejected:
            print("── 拒写原因分布 ──")
            from collections import Counter
            reasons = Counter(r for _, r in rejected)
            for reason, n in reasons.items():
                print(f"  {reason}: {n}")

        if dry_run:
            print("\n[dry-run] 未写库。核对无误后执行 "
                  "--apply --yes-i-know 写**本地**库。")
            return

        # ── 实际写库（仅 --apply）──
        ins = 0
        for seq, f in to_insert:
            await conn.execute(
                'INSERT INTO bioactive_peptides '
                '(sequence, activity_type, length, molecular_weight, "references", source_url, '
                ' evidence_note, provenance, source_version, created_at, updated_at) '
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),NOW())",
                f["sequence"], f["activity_type"], f["length"], f["molecular_weight"],
                f["references"], f["source_url"], f["evidence_note"],
                f["provenance"], f["source_version"])
            ins += 1
        filled = 0
        for pid, seq, fill in to_fill:
            if not fill:
                continue
            sets = ", ".join(f'"{col}"=${i+1}' for i, col in enumerate(fill.keys()))
            vals = list(fill.values()) + [pid]
            await conn.execute(
                f"UPDATE bioactive_peptides SET {sets}, updated_at=NOW() WHERE id=${len(vals)}",
                *vals)
            filled += 1
        print(f"\n[APPLY] 新增 {ins} 行, 补字段 {filled} 行, 拒写 {len(rejected)} 条。")
        print(f"[APPLY] 全部 source_version={BATCH_TAG}（可用 --rollback 回滚）。")
    finally:
        await conn.close()


async def rollback():
    import asyncpg
    conn = await asyncpg.connect(DB_DSN)
    try:
        deleted = await conn.fetch(
            "DELETE FROM bioactive_peptides WHERE source_version=$1 RETURNING id", BATCH_TAG)
        print(f"[ROLLBACK] 删除本批(pubmed_audited)插入的肽 {len(deleted)} 条。")
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写**本地**库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="回滚本批插入的行")
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚 二次确认硬守卫")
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
