"""第八批 C 部分：非食源性数据质量审计（只读，零 UPDATE）。

用 source_organism + source_protein 双线索识别非食源/非食用物种/非生物来源数据，
扩展第六批已有的 99 行合成/人工发现，给出 id 清单、去重合并、合规建议。
判定口径（诚实铁律）：牛/鸡/鱼/海参/海蜇等**可食用物种不算非食源**；
人源/模式生物/毒物来源/纯合成/人工构建算非食源。
产出 nonfood_findings.json。绝不写库。
"""
import asyncio
import datetime
import json

import asyncpg

DB = 'postgresql://postgres:password@localhost:5432/rmfood'

# 已有 99 行发现的 source_protein（第六批 data_quality_findings.json）
KNOWN_SYNTH_SP = ('Synthetic', 'Synthetic analog', 'Artificial construct',
                  'Modified peptide', 'Diatos', 'Transportan')
# 非食用物种（模式生物/毒物来源，非食品原料）
NONFOOD_ORG = {
    'Homo sapiens': '人源，非食品原料，需合规审查',
    'Drosophila melanogaster': '果蝇，模式生物，非食品',
    'Bombyx mori': '家蚕，昆虫实验材料，非食品原料',
    'Hyalophora cecropia': '天蚕蛾，抗菌肽实验来源，非食品',
    'Scorpio maurus': '蝎，毒液来源，非食品',
}
# 非生物来源（合成/人工/体外）
NONFOOD_SOURCE = {'Synthetic', 'Artificial', 'In vitro', 'Chemical'}
# 可食用物种（明确排除，不得误判为非食源）
EDIBLE_NOTE = '可食用物种（明确排除，不算非食源）'


async def main():
    c = await asyncpg.connect(DB)
    out = {'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
           'readonly_audit': True}

    print('[1] 全表非食源识别（source_organism / source_protein 双线索）')

    # 非食用物种
    nonfood_sp_rows = await c.fetch(
        "SELECT id, source_protein, source_organism, peptide_type_code FROM bioactive_peptides "
        "WHERE source_organism = ANY($1) ORDER BY id", list(NONFOOD_ORG.keys()))
    nonfood_species = {}
    for sp, reason in NONFOOD_ORG.items():
        ids = [r['id'] for r in nonfood_sp_rows if r['source_organism'] == sp]
        if ids:
            nonfood_species[sp] = {'count': len(ids), 'reason': reason, 'ids': ids}
            print(f'   {sp:26s}: {len(ids):3d} 行 — {reason}')

    # 非生物来源（全表，含已填行）
    synth_sp_rows = await c.fetch(
        "SELECT id, source_protein, source_organism, peptide_type_code FROM bioactive_peptides "
        "WHERE source_protein = ANY($1) ORDER BY id", list(KNOWN_SYNTH_SP))
    synth_by_sp = {}
    for sp in KNOWN_SYNTH_SP:
        ids = [r['id'] for r in synth_sp_rows if r['source_protein'] == sp]
        if ids:
            synth_by_sp[sp] = len(ids)
    # source_organism 也标注合成/人工的（可能重叠）
    org_synth_ids = set()
    for org in NONFOOD_SOURCE:
        rows = await c.fetch(
            "SELECT id, peptide_type_code FROM bioactive_peptides WHERE source_organism = $1", org)
        if rows:
            org_synth_ids |= {r['id'] for r in rows}
            synth_by_sp[f'organism={org}'] = len(rows)

    print(f'\n[2] 非生物来源(source_protein/organism 合成人工): {synth_by_sp}')

    # 合并去重
    all_nonfood_ids = set(org_synth_ids)
    for sp in KNOWN_SYNTH_SP:
        all_nonfood_ids |= {r['id'] for r in synth_sp_rows if r['source_protein'] == sp}
    for sp, v in nonfood_species.items():
        all_nonfood_ids |= set(v['ids'])
    out['nonfood_species'] = nonfood_species
    out['nonbio_synth_by_field'] = synth_by_sp
    out['merged_total_nonfood_ids'] = sorted(all_nonfood_ids)
    out['merged_total_count'] = len(all_nonfood_ids)
    print(f'   合并去重后非食源总行数 = {len(all_nonfood_ids)}')

    # 已有 99 行对照
    known_ids = set(r['id'] for r in synth_sp_rows)
    new_ids = all_nonfood_ids - known_ids
    overlap_ids = all_nonfood_ids & known_ids
    out['overlap_with_prev99'] = len(overlap_ids)
    out['newly_added_beyond_prev99'] = len(new_ids)
    print(f'   与已有 99 行重叠 = {len(overlap_ids)}；新增(主要是非食用物种) = {len(new_ids)}')

    # 可食用物种排除说明
    edible_sp_rows = await c.fetch(
        "SELECT source_organism, COUNT(*) n FROM bioactive_peptides "
        "WHERE source_organism IN ('Bos taurus','Gallus gallus','Salmo salar','Thunnus thynnus',"
        "'Theragra chalcogramma','Oncorhynchus keta','Sardinella aurita','Stichopus japonicus',"
        "'Rhopilema esculentum','Oryza sativa','Meleagris gallopavo','Lates calcarifer',"
        "'Cyprinus carpio','Scophthalmus maximus') GROUP BY 1 ORDER BY n DESC")
    out['edible_species_excluded'] = {r['source_organism']: r['n'] for r in edible_sp_rows}
    print('\n[3] 可食用物种（明确排除，不算非食源）：')
    for k, v in out['edible_species_excluded'].items():
        print(f'   {k:26s}: {v:3d} 行 — {EDIBLE_NOTE}')

    # 625 行无 source_protein 构成
    no_sp = await c.fetchval(
        "SELECT COUNT(*) FROM bioactive_peptides WHERE source_protein IS NULL AND peptide_type_code IS NULL")
    print(f'\n[4] 无 source_protein 且类型仍 NULL 的行 = {no_sp}，构成分析：')
    rows = await c.fetch("""
        SELECT COALESCE(source_organism,'(org NULL)') o,
               provenance,
               LEFT(COALESCE(sequence,''),30) seq,
               COUNT(*) n
        FROM bioactive_peptides
        WHERE source_protein IS NULL AND peptide_type_code IS NULL
        GROUP BY 1,2,3 ORDER BY n DESC LIMIT 20""")
    for r in rows:
        print(f'   org={r["o"]:24s} prov={r["provenance"]:22s} seq={r["seq"]!r:34s} n={r["n"]}')
    out['no_source_protein_total'] = no_sp
    out['no_source_protein_sample'] = [
        {'organism': r['o'], 'provenance': r['provenance'], 'seq': r['seq'], 'n': r['n']}
        for r in rows]

    # 合规建议
    out['recommendations'] = [
        {'action': '增设 is_food_derived / source_origin 列',
         'reason': '非食源数据混入食源活性肽库，缺机器可读的来源界标记',
         'affected_rows': len(all_nonfood_ids)},
        {'action': '迁移纯合成/人工肽到独立 synthetic_peptides 库',
         'reason': 'Synthetic/Artificial/Modified peptide 非食源性',
         'affected_rows': sum(v for k, v in synth_by_sp.items() if not k.startswith('organism='))},
        {'action': '人源数据标记合规审查',
         'reason': 'Homo sapiens 涉及人体来源合规',
         'affected_rows': nonfood_species.get('Homo sapiens', {}).get('count', 0)},
        {'action': '保留可食用物种在食源库',
         'reason': '牛/鸡/鱼/海参/海蜇等是合法食源，不得误删',
         'affected_rows': sum(out['edible_species_excluded'].values())},
    ]

    with open('scripts/nonfood_findings.json', 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print('\n[DONE] 报告 -> scripts/nonfood_findings.json（只读，未写库）')
    await c.close()

asyncio.run(main())
