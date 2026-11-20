# -*- coding: utf-8 -*-
"""task-7 本草 tcm_herbs 本地富集（诚实补全范式）。

只写本地库 localhost:5432/rmfood，不碰生产。dry-run 默认，--apply 才写。
只填空字段（only-fill 幂等），绝不覆盖已有非空值。

富集项：
  1. functions            <- symmap_herbs.function_cn   (真功效；name_cn JOIN)
  2. properties           <- rmchm_herbs.nature_cn      (性味；name_cn JOIN)
     meridian_tropism     <- rmchm_herbs.meridians_cn   (归经)
     toxicity             <- rmchm_herbs.is_toxic       (毒性 bool->文本)
  3. chemical_composition <- tcm_herb_compounds->tcm_compounds 聚合成分名 (herb_id)
  4. contraindications    <- pharmacopoeia_cautions_v2.json + bencaogangmu_cautions.json (name_cn)

用法:
  python backend/scripts/enrich_tcm_herbs_local.py            # dry-run（默认，不写库）
  python backend/scripts/enrich_tcm_herbs_local.py --apply    # 写本地库
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import psycopg2
import psycopg2.extras

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
DATA = Path(__file__).resolve().parent.parent / "data"

def load_cautions():
    """返回 name_cn -> contraindication 文本（合并两个典籍源）。"""
    out = {}
    p1 = DATA / "pharmacopoeia_cautions_v2.json"
    if p1.exists():
        d = json.load(open(p1, encoding="utf-8"))
        for name, v in d.items():
            notes = v.get("note") if isinstance(v, dict) else None
            if notes:
                txt = "；".join(notes) if isinstance(notes, list) else str(notes)
                out.setdefault(name, []).append(f"【药典】{txt}")
    p2 = DATA / "bencaogangmu_cautions.json"
    if p2.exists():
        d = json.load(open(p2, encoding="utf-8"))
        for name, entries in d.items():
            hits = []
            if isinstance(entries, list):
                for e in entries:
                    if isinstance(e, dict):
                        hits.extend(e.get("hits", []))
            hits = [h for h in hits if h]
            if hits:
                txt = "；".join(dict.fromkeys(hits))
                out.setdefault(name, []).append(f"【本草纲目】{txt}")
    return {k: "\n".join(v) for k, v in out.items()}

def main(apply: bool):
    conn = psycopg2.connect(DB_DSN)
    conn.autocommit = False
    cur = conn.cursor()
    cautions = load_cautions()

    # only-fill: 对每个目标字段，仅当 tcm_herbs 该字段 IS NULL 才填
    # 1) functions <- symmap
    q_functions = """
        UPDATE tcm_herbs h SET functions = s.function_cn, source_url =
            CASE WHEN h.source_url IS NULL THEN 'SYMMAP' ELSE h.source_url END
        FROM symmap_herbs s
        WHERE h.name = s.name_cn AND h.functions IS NULL AND s.function_cn IS NOT NULL
    """
    # 2) properties/meridian_tropism/toxicity <- rmchm
    q_props = """
        UPDATE tcm_herbs h SET
            properties = r.nature_cn,
            meridian_tropism = COALESCE(h.meridian_tropism, r.meridians_cn),
            toxicity = CASE
                WHEN h.toxicity IS NOT NULL THEN h.toxicity
                WHEN r.is_toxic IS TRUE THEN '有毒'
                WHEN r.is_toxic IS FALSE THEN '无毒'
                ELSE NULL END,
            source_url = CASE WHEN h.source_url IS NULL THEN 'RMCHM' ELSE h.source_url END
        FROM rmchm_herbs r
        WHERE h.name = r.name_cn
          AND (h.properties IS NULL OR h.meridian_tropism IS NULL OR h.toxicity IS NULL)
          AND (r.nature_cn IS NOT NULL OR r.meridians_cn IS NOT NULL OR r.is_toxic IS NOT NULL)
    """
    # 3) chemical_composition <- 聚合成分名
    q_chem = """
        UPDATE tcm_herbs h SET chemical_composition = sub.comp, source_url =
            CASE WHEN h.source_url IS NULL THEN 'TCMSP' ELSE h.source_url END
        FROM (
            SELECT hc.herb_id, ('成分: ' || string_agg(DISTINCT tc.name, '、' ORDER BY tc.name)) AS comp
            FROM tcm_herb_compounds hc JOIN tcm_compounds tc ON hc.compound_id = tc.id
            WHERE tc.name IS NOT NULL
            GROUP BY hc.herb_id
        ) sub
        WHERE h.id = sub.herb_id AND h.chemical_composition IS NULL
    """
    stats = {}

    def run_and_count(label, q, params=None):
        # dry-run: 用 SELECT 模拟将更新的行数
        sel = q.replace("UPDATE tcm_herbs h SET", "SELECT h.id FROM tcm_herbs h").split(" FROM ",1)
        # simpler: count candidate rows via a SELECT mirroring the WHERE
        return q

    # 因为 only-fill 的 UPDATE...FROM 在 PG 里难以直接 dry-run 计数，改用逐条 Python 计数 + apply 批量执行
    # --- 收集候选（dry-run 与 apply 共用）---
    def candidates_functions():
        cur.execute("""SELECT h.id, s.function_cn FROM tcm_herbs h JOIN symmap_herbs s ON h.name=s.name_cn
                       WHERE h.functions IS NULL AND s.function_cn IS NOT NULL""")
        return cur.fetchall()
    def candidates_props():
        cur.execute("""SELECT h.id, r.nature_cn, r.meridians_cn, r.is_toxic FROM tcm_herbs h JOIN rmchm_herbs r ON h.name=r.name_cn
                       WHERE (h.properties IS NULL OR h.meridian_tropism IS NULL OR h.toxicity IS NULL)
                         AND (r.nature_cn IS NOT NULL OR r.meridians_cn IS NOT NULL OR r.is_toxic IS NOT NULL)""")
        return cur.fetchall()
    def candidates_chem():
        cur.execute("""SELECT h.id, string_agg(DISTINCT tc.name, '、' ORDER BY tc.name)
                       FROM tcm_herbs h JOIN tcm_herb_compounds hc ON h.id=hc.herb_id
                       JOIN tcm_compounds tc ON hc.compound_id=tc.id
                       WHERE h.chemical_composition IS NULL AND tc.name IS NOT NULL
                       GROUP BY h.id""")
        return cur.fetchall()
    def candidates_caut():
        cur.execute("SELECT id, name FROM tcm_herbs WHERE contraindications IS NULL")
        rows = cur.fetchall()
        return [(rid, cautions[nm]) for rid, nm in rows if nm in cautions]

    cf = candidates_functions()
    cp = candidates_props()
    cc = candidates_chem()
    cct = candidates_caut()
    cur.execute("SELECT count(*) FROM tcm_herbs"); total = cur.fetchone()[0]

    print(f"tcm_herbs 总行数: {total}")
    print("\n=== DRY-RUN 统计（only-fill，仅填空）===")
    print(f"functions            <- symmap.function_cn : 将填 {len(cf)}/{total} ({100*len(cf)/total:.0f}%)")
    for _,v in cf[:3]: print(f"    抽样 functions: {v[:60]}")
    print(f"properties/归经/毒性 <- rmchm             : 将填 {len(cp)}/{total} ({100*len(cp)/total:.0f}%)")
    for _,nat,mer,tox in cp[:3]: print(f"    抽样 性味={nat} 归经={mer} 毒性={tox}")
    print(f"chemical_composition <- 成分聚合          : 将填 {len(cc)}/{total} ({100*len(cc)/total:.0f}%)")
    for _,v in cc[:3]: print(f"    抽样 chem: {str(v)[:70]}")
    print(f"contraindications    <- 药典+本草纲目      : 将填 {len(cct)}/{total} ({100*len(cct)/total:.0f}%)")
    for _,v in cct[:3]: print(f"    抽样 contra: {v[:70]}")

    if not apply:
        print("\n[DRY-RUN] 未写库。加 --apply 才写本地。")
        conn.rollback(); conn.close(); return

    # --- apply ---
    cur.execute("BEGIN")
    for rid, v in cf:
        cur.execute("UPDATE tcm_herbs SET functions=%s, source_url=COALESCE(source_url,'SYMMAP') WHERE id=%s AND functions IS NULL", (v, rid))
    for rid, nat, mer, tox in cp:
        toxv = '有毒' if tox is True else ('无毒' if tox is False else None)
        cur.execute("""UPDATE tcm_herbs SET
            properties=COALESCE(properties,%s), meridian_tropism=COALESCE(meridian_tropism,%s),
            toxicity=COALESCE(toxicity,%s), source_url=COALESCE(source_url,'RMCHM') WHERE id=%s""",
            (nat, mer, toxv, rid))
    for rid, comp in cc:
        cur.execute("UPDATE tcm_herbs SET chemical_composition=%s, source_url=COALESCE(source_url,'TCMSP') WHERE id=%s AND chemical_composition IS NULL", (f"成分: {comp}", rid))
    for rid, v in cct:
        cur.execute("UPDATE tcm_herbs SET contraindications=%s WHERE id=%s AND contraindications IS NULL", (v, rid))
    conn.commit()
    print("\n[APPLY] 已写本地库。回读非空率：")
    for c in ["functions","properties","meridian_tropism","toxicity","chemical_composition","contraindications"]:
        cur.execute(f'SELECT count(*),count("{c}") FROM tcm_herbs'); a,b=cur.fetchone()
        print(f"  {c}: {b}/{a} ({100*b/a:.0f}%)")
    conn.close()

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="写本地库（默认 dry-run）")
    a = ap.parse_args()
    main(a.apply)
