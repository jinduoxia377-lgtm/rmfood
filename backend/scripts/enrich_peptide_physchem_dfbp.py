# -*- coding: utf-8 -*-
"""
肽 bioactive_peptides 富集（第三阶段A，release-manager）
========================================================
本阶段**只写本地库**（localhost:5432/rmfood），不碰生产。

两个独立步骤：

【步骤1】物理化学字段 ← sequence 确定性计算（零伪造，100% 覆盖目标）
  - length            : 残基个数（三字母按 '-'/' ' 切分计数；单字母按字符数）
  - molecular_weight  : 复用 enrich_peptide_fields.calc_mw（残基和 + H2O，Hyp 特判）
  - net_charge        : pH 7.4 净电荷（标准 pKa：N端9.69/C端2.34/D3.65/E4.25/
                        C8.18/Y10.07/H6.00/K10.53/R12.48；Hyp 视为 P，不带电）
  - isoelectric_point : 等电点 pI（对 net_charge(pH) 单调函数二分求根，clamp 0~14）
  - hydrophobicity    : Kyte & Doolittle (1982) 平均疏水值（Hyp→P 近似）
  这些是**序列的确定性函数**，给定序列唯一确定，无伪造风险。
  守卫：**只填空（only-fill）**，绝不覆盖已有非空值（molecular_weight 已 7880/7916，不动）。

【步骤2】DFBP 权威字段 ← 内置 DFBP_PEPTIDE_DATABASE（7540条，真 dfbp_id）
  填：activity_type / activity_value / activity_unit / source_protein / source_organism /
      hydrolysis_enzyme / dfbp_id / literature_doi
  匹配键：序列归一化（三字母→单字母）**精确相等**；仅用 DFBP 中 is_synthetic=False 的真实记录。
  守卫：
    - only-fill：只填空字段，绝不覆盖已有非空值（dfbp_id 已 7660/7916、activity_type 已全满）
    - 合成肽不污染：DFBP 中 is_synthetic=True 的记录**不用于**填充真实权威字段
    - 歧义不猜：若同一序列在真实 DFBP 中对应多条**不同 activity_type** 记录 → 整组跳过（列歧义）
    - 不改 provenance（是否把 synthetic_unverified 升级为 literature_confirmed 由 lead 决策，本脚本不动）

铁律：绝不伪造肽序列/来源；宁少勿滥（查不到留空 + 报告）；每条真实可溯（DFBP 权威 id / DOI）。

用法（工作目录 backend 或设 PYTHONPATH）：
    backend\\venv\\Scripts\\python.exe backend\\scripts\\enrich_peptide_physchem_dfbp.py            # dry-run
    backend\\venv\\Scripts\\python.exe backend\\scripts\\enrich_peptide_physchem_dfbp.py --apply --yes-i-know  # 写本地库
"""
from __future__ import annotations

import argparse
import asyncio
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, BACKEND)

DB = "postgresql://postgres:password@localhost:5432/rmfood"

# ── 复用现有 MW 计算范式（残基单同质量）───────────────────────────────
from enrich_peptide_fields import THREE, calc_mw  # noqa: E402

# ──Kyte & Doolittle (1982) 疏水标度 ───────────────────────────────────
KD = {"A": 1.8, "R": -4.5, "N": -3.5, "D": -3.5, "C": 2.5, "Q": -3.5, "E": -3.5,
      "G": -0.4, "H": -3.2, "I": 4.5, "L": 3.8, "K": -3.9, "M": 1.9, "F": 2.8,
      "P": -1.6, "S": -0.8, "T": -0.7, "W": -0.9, "Y": -1.3, "V": 4.2}

# ── 标准 pKa（用于净电荷/pI）──────────────────────────────────────────
PKA = {"Cterm": 2.34, "Nterm": 9.69, "D": 3.65, "E": 4.25, "C": 8.18,
       "Y": 10.07, "H": 6.00, "K": 10.53, "R": 12.48}
PH_PHYSIO = 7.4


def parse_seq(seq: str):
    """
    序列 -> 单字母串（用于电荷/疏水计算）；无法解析返回 None。
    支持：单字母 "VPP"、三字母 "Val-Pro-Pro"（'-' 或空格分隔）、含 Hyp。
    返回 (single_letter_str, residue_count)；Hyp 计入计数、按 P 参与电荷/疏水。
    """
    if not seq:
        return None
    seq = seq.strip()
    out = []
    if " " in seq or "-" in seq:
        parts = [p for p in re.split(r"[- ]", seq) if p]
        if not parts:
            return None
        for p in parts:
            cap = p.capitalize()
            if cap == "Hyp":
                out.append("P")          # 羟脯氨酸按脯氨酸近似（不带电、疏水同 P）
            elif cap in THREE:
                out.append(THREE[cap])
            else:
                return None              # 未知残基 -> 不猜
        return "".join(out), len(parts)
    # 单字母
    for ch in seq:
        if ch == "U" or ch == "O":       # 硒代/吡咯赖氨酸：不参与 KD/pKa，跳过电荷
            continue
        if ch not in KD:
            return None
        out.append(ch)
    return "".join(out), len(seq)


def net_charge(single: str, ph: float = PH_PHYSIO) -> float:
    """pH 下净电荷（Henderson-Hasselbalch）。Hyp 已按 P 计入（P 不带电）。"""
    def pos(pka):
        return 1.0 / (1.0 + 10 ** (ph - pka))
    def neg(pka):
        return -1.0 / (1.0 + 10 ** (pka - ph))
    q = pos(PKA["Nterm"]) + neg(PKA["Cterm"])
    for ch in single:
        if ch in ("K", "R", "H"):
            q += pos(PKA[ch])
        elif ch in ("D", "E", "C", "Y"):
            q += neg(PKA[ch])
    return round(q, 3)


def isoelectric_point(single: str) -> float | None:
    """pI：net_charge(pH) 关于 pH 单调递减，二分求零点。全酸/全碱 clamp 到端点。"""
    lo, hi = 0.0, 14.0
    f_lo, f_hi = net_charge(single, lo), net_charge(single, hi)
    if f_lo <= 0:
        return round(lo, 2)
    if f_hi >= 0:
        return round(hi, 2)
    for _ in range(200):
        mid = (lo + hi) / 2
        f_mid = net_charge(single, mid)
        if f_mid > 0:
            lo = mid
        else:
            hi = mid
        if hi - lo < 1e-4:
            break
    return round((lo + hi) / 2, 2)


def hydrophobicity(single: str) -> float | None:
    """Kyte-Doolittle 平均疏水值（残基均值）。无可评分残基返回 None。"""
    vals = [KD[c] for c in single if c in KD]
    if not vals:
        return None
    return round(sum(vals) / len(vals), 4)


# ── DFBP 真实记录索引（按归一化序列）──────────────────────────────────
def build_dfbp_index():
    from app.services.data_sources.dfbp_client import DFBP_PEPTIDE_DATABASE
    real_by_seq: dict[str, list[dict]] = {}
    n_synth = 0
    for p in DFBP_PEPTIDE_DATABASE:
        if p.get("is_synthetic"):
            n_synth += 1
            continue                       # 合成肽不用于填充真实权威字段
        parsed = parse_seq(p.get("sequence", ""))
        if not parsed:
            continue
        key = parsed[0]
        real_by_seq.setdefault(key, []).append(p)
    return real_by_seq, n_synth


# ── 主流程 ────────────────────────────────────────────────────────────
async def run(apply: bool):
    import asyncpg
    conn = await asyncpg.connect(DB)
    rows = await conn.fetch(
        "SELECT id, sequence, length, molecular_weight, isoelectric_point, net_charge, "
        "hydrophobicity, dfbp_id, activity_type, activity_value, activity_unit, "
        "source_protein, source_organism, hydrolysis_enzyme, literature_doi, provenance "
        "FROM bioactive_peptides ORDER BY id")

    real_by_seq, dfbp_synth_skipped = build_dfbp_index()

    # 统计
    s_len = s_mw = s_pi = s_q = s_hyd = 0
    s_unparsable = 0
    s_dfbp_rows = 0            # 命中真实 DFBP 的行数
    s_dfbp_fields = 0          # 实际填充的 DFBP 字段数
    s_ambiguous = []           # 歧义序列（真实 DFBP 中同序列多 activity_type）
    s_synth_db_skipped = 0     # DB synthetic_unverified 行（DFBP 步默认跳过）
    samples = {"pi": [], "q": [], "hyd": [], "len": []}
    dfbp_match_samples = []

    for r in rows:
        parsed = parse_seq(r["sequence"])
        single, nres = parsed if parsed else (None, None)

        # ── 步骤1：理化确定性计算（only-fill，对所有行，含合成行——确定性无伪造）──
        sets, vals, i = [], [], 1
        if single is None:
            s_unparsable += 1
        else:
            if r["length"] is None:
                sets.append(f"length=${i}"); vals.append(nres); i += 1; s_len += 1
                if len(samples["len"]) < 3: samples["len"].append((r["sequence"], nres))
            if r["molecular_weight"] is None:
                mw = calc_mw(r["sequence"])
                if mw:
                    sets.append(f"molecular_weight=${i}"); vals.append(mw); i += 1; s_mw += 1
            if r["isoelectric_point"] is None:
                pi = isoelectric_point(single)
                if pi is not None:
                    sets.append(f"isoelectric_point=${i}"); vals.append(pi); i += 1; s_pi += 1
                    if len(samples["pi"]) < 3: samples["pi"].append((r["sequence"], pi))
            if r["net_charge"] is None:
                q = net_charge(single)
                sets.append(f"net_charge=${i}"); vals.append(q); i += 1; s_q += 1
                if len(samples["q"]) < 3: samples["q"].append((r["sequence"], q))
            if r["hydrophobicity"] is None:
                hyd = hydrophobicity(single)
                if hyd is not None:
                    sets.append(f"hydrophobicity=${i}"); vals.append(hyd); i += 1; s_hyd += 1
                    if len(samples["hyd"]) < 3: samples["hyd"].append((r["sequence"], hyd))

        # ── 步骤2：DFBP 权威字段（only-fill；合成 DB 行默认跳过；歧义不猜）──────
        # 说明：合成肽(synthetic_unverified)不应用真实 DFBP 权威活性/来源，避免污染。
        #       理化字段（上面）是确定性计算，与合成与否无关，已对所有行执行。
        if r["provenance"] == "synthetic_unverified":
            s_synth_db_skipped += 1
        elif single is not None and single in real_by_seq:
            cands = real_by_seq[single]
            types = {c.get("activity_type") for c in cands}
            if len(types) > 1:
                s_ambiguous.append((r["sequence"], sorted(t for t in types if t)))
            else:
                src = cands[0]
                n_before = len(sets)
                if not r["dfbp_id"] and src.get("dfbp_id"):
                    sets.append(f"dfbp_id=${i}"); vals.append(src["dfbp_id"]); i += 1
                if not r["activity_type"] and src.get("activity_type"):
                    sets.append(f"activity_type=${i}"); vals.append(src["activity_type"]); i += 1
                if not r["activity_value"] and src.get("activity_value") is not None:
                    sets.append(f"activity_value=${i}")
                    vals.append(str(src["activity_value"])); i += 1
                if not r["activity_unit"] and src.get("activity_unit"):
                    sets.append(f"activity_unit=${i}"); vals.append(src["activity_unit"]); i += 1
                if not r["source_protein"] and src.get("source_protein"):
                    sets.append(f"source_protein=${i}"); vals.append(src["source_protein"]); i += 1
                if not r["source_organism"] and src.get("source_organism"):
                    sets.append(f"source_organism=${i}"); vals.append(src["source_organism"]); i += 1
                if not r["hydrolysis_enzyme"] and src.get("hydrolysis_enzyme"):
                    sets.append(f"hydrolysis_enzyme=${i}"); vals.append(src["hydrolysis_enzyme"]); i += 1
                if not r["literature_doi"] and src.get("literature_doi"):
                    sets.append(f"literature_doi=${i}"); vals.append(src["literature_doi"]); i += 1
                if len(sets) > n_before:
                    s_dfbp_rows += 1
                    s_dfbp_fields += len(sets) - n_before
                    if len(dfbp_match_samples) < 5:
                        dfbp_match_samples.append((r["sequence"], src.get("dfbp_id"),
                                                   src.get("activity_type"), src.get("source_protein")))

        if sets and apply:
            await conn.execute(
                f"UPDATE bioactive_peptides SET {', '.join(sets)}, updated_at=NOW() WHERE id=${i}",
                *vals, r["id"])

    tag = "已写本地库" if apply else "[dry-run] 未写库"
    print("=" * 64)
    print(f"肽富集报告（{tag}）  总行数 = {len(rows)}")
    print("-" * 64)
    print("【步骤1】理化确定性计算（only-fill，覆盖所有可解析序列行）：")
    print(f"  length            将填 {s_len:5}  (现有 15，目标 100%)")
    print(f"  molecular_weight  将填 {s_mw:5}  (现有 7880)")
    print(f"  isoelectric_point 将填 {s_pi:5}  (现有 0)")
    print(f"  net_charge        将填 {s_q:5}  (现有 0)")
    print(f"  hydrophobicity    将填 {s_hyd:5}  (现有 0)")
    print(f"  序列无法解析(跳过) = {s_unparsable}")
    print("  抽样：")
    print(f"    length   : {samples['len']}")
    print(f"    pI       : {samples['pi']}")
    print(f"    net_charge(pH7.4): {samples['q']}")
    print(f"    hydrophobicity(KD): {samples['hyd']}")
    print("-" * 64)
    print("【步骤2】DFBP 权威字段（only-fill；真实(is_synthetic=False)DFBP；合成不污染）：")
    print(f"  DFBP 合成记录(载入时跳过) = {dfbp_synth_skipped}")
    print(f"  DB synthetic_unverified 行(DFBP步跳过) = {s_synth_db_skipped}")
    print(f"  命中真实 DFBP 并有新字段可填的行 = {s_dfbp_rows}（填 {s_dfbp_fields} 个字段）")
    print(f"  歧义序列(真实DFBP同序列多activity_type，跳过) = {len(s_ambiguous)}")
    for a in s_ambiguous[:10]:
        print(f"    - {a[0]} -> {a[1]}")
    print("  匹配抽样：")
    for m in dfbp_match_samples:
        print(f"    seq={m[0]} dfbp_id={m[1]} activity={m[2]} protein={m[3]}")
    print("=" * 64)
    await conn.close()


def main():
    ap = argparse.ArgumentParser(description="肽理化+DFBP富集（dry-run 默认，--apply 写本地库）")
    ap.add_argument("--apply", action="store_true", help="写本地库（默认 dry-run）")
    ap.add_argument("--yes-i-know", action="store_true", help="--apply 硬守卫")
    a = ap.parse_args()
    if a.apply and not a.yes_i_know:
        print("[REFUSING] --apply 需 --yes-i-know（防误写）。")
        sys.exit(3)
    asyncio.run(run(apply=a.apply))


if __name__ == "__main__":
    main()
