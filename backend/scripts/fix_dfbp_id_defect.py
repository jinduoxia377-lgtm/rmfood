"""第十一批：修复 dfbp_id 编造缺陷。

坐实的编造证据：
  - 生成器 backend/app/services/data_sources/generate_peptides.py:323
    `def format_dfbp_id(index): return f"DFBP{index:05d}"`，注释「格式化 DFBP 编号，从 DFBP00365 开始」；
    generate_single_peptide 自标 is_synthetic=True / provenance="synthetic_programmatic" /
    synthetic_note「非真实 DFBP 数据库记录」。
  - 库内 synthetic_unverified 7633 行 dfbp_id 为连续编号 1..7504（样本 [1,2,3,3,4]...[7500..7504]）；
    真 DFBP 仅 6276 条（合法编号 1..6276），其中 1228 个编号>6276 必假，其余亦为顺序自动生成、非策展 accession。
  - dfbp_id 经 API 暴露给用户（peptides.py:714 列表 / :765 详情 / dashboard.py:695），构成误导性溯源。

修复：把 provenance='synthetic_unverified' 行的编造 dfbp_id 置 NULL（消除误导性溯源）；
      保留 provenance IN ('literature_confirmed','pubmed_audited') 的真 dfbp_id（DFBP00001 等真 accession）。
非破坏/幂等/可回滚：先备份被清 dfbp_id；只改 dfbp_id 一列；--rollback 按备份精确还原。
用法：dry-run(默认) / --apply --yes-i-know / --rollback --yes-i-know
"""
import argparse
import asyncio
import datetime
import json
import sys

import asyncpg

DB = 'postgresql://postgres:password@localhost:5432/rmfood'
BACKUP = 'scripts/dfbp_id_fix_backup.json'
REPORT = 'scripts/dfbp_id_defect_report.json'


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--rollback', action='store_true')
    ap.add_argument('--yes-i-know', action='store_true')
    a = ap.parse_args()

    c = await asyncpg.connect(DB)

    if a.rollback:
        if not a.yes_i_know:
            print('[REFUSING] --rollback 需 --yes-i-know')
            await c.close()
            sys.exit(3)
        with open(BACKUP, encoding='utf-8') as f:
            bak = json.load(f)
        rows = bak['rows']
        # 精确还原：逐 id 恢复原 dfbp_id（仅当当前为 NULL）
        restored = 0
        for r in rows:
            n = await c.execute(
                "UPDATE bioactive_peptides SET dfbp_id=$1 "
                "WHERE id=$2 AND dfbp_id IS NULL", r['old_dfbp_id'], r['id'])
            if n and n.endswith('1'):
                restored += 1
        print(f'[ROLLBACK] 还原 {restored}/{len(rows)} 行 dfbp_id')
        await c.close()
        return

    # 勘察：将被清的编造 dfbp_id
    syn_rows = await c.fetch("""
        SELECT id, dfbp_id FROM bioactive_peptides
        WHERE dfbp_id IS NOT NULL AND provenance='synthetic_unverified'
        ORDER BY id""")
    # 保留的真 accession
    keep_rows = await c.fetch("""
        SELECT provenance, dfbp_id, COUNT(*) n FROM bioactive_peptides
        WHERE dfbp_id IS NOT NULL AND provenance IN ('literature_confirmed','pubmed_audited')
        GROUP BY 1,2 ORDER BY 2""")
    tot = await c.fetchval("SELECT COUNT(*) FROM bioactive_peptides")

    print(f'[范围] 总行={tot}  合成层编造 dfbp_id={len(syn_rows)}  真 accession 保留={len(keep_rows)} 项')
    print('[将保留的真 dfbp_id（lit/pubmed）]:')
    for r in keep_rows:
        print(f'   {r["dfbp_id"]:14s} ({r["provenance"]}, x{r["n"]})')

    if not a.apply:
        print('\n[dry-run] 未写库。将置 NULL 的编造 dfbp_id 行数 =', len(syn_rows))
        print('  样本:', [r['dfbp_id'] for r in syn_rows[:5]], '...', [r['dfbp_id'] for r in syn_rows[-3:]])
        await c.close()
        return

    if not a.yes_i_know:
        print('[REFUSING] --apply 需 --yes-i-know（先 dry-run 核对）')
        await c.close()
        sys.exit(3)

    # 备份
    with open(BACKUP, 'w', encoding='utf-8') as f:
        json.dump({
            'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
            'note': '合成层编造 dfbp_id 置 NULL 备份；原值全为 format_dfbp_id(index) 生成值',
            'rows': [{'id': r['id'], 'old_dfbp_id': r['dfbp_id']} for r in syn_rows],
        }, f, ensure_ascii=False, indent=2)
    print(f'[BACKUP] {len(syn_rows)} 行 -> {BACKUP}')

    # 置 NULL（恒带 provenance='synthetic_unverified' AND dfbp_id IS NOT NULL，幂等）
    n = await c.execute("""
        UPDATE bioactive_peptides SET dfbp_id=NULL
        WHERE provenance='synthetic_unverified' AND dfbp_id IS NOT NULL""")
    print(f'[APPLY] 置 NULL 编造 dfbp_id: {n}')

    # 审计报告
    ids = [int(r['dfbp_id'][4:]) for r in syn_rows if r['dfbp_id'][4:].isdigit()]
    over = [x for x in ids if x > 6276]
    report = {
        'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
        'defect': 'synthetic_unverified 行 dfbp_id 为 format_dfbp_id(index) 顺序生成值，非真 DFBP accession，误导性溯源',
        'evidence': {
            'generator': 'backend/app/services/data_sources/generate_peptides.py:323 format_dfbp_id -> f"DFBP{index:05d}"',
            'generator_self_label': 'is_synthetic=True, provenance=synthetic_programmatic, synthetic_note=非真实 DFBP 数据库记录',
            'api_exposure': ['peptides.py:714 列表', 'peptides.py:765 详情', 'dashboard.py:695'],
            'synthetic_dfbp_count': len(ids),
            'sequential_range': [min(ids), max(ids)] if ids else None,
            'real_dfbp_total_entries': 6276,
            'ids_over_real_max_6276': len(over),
            'sample_ids': sorted(ids)[:5] + sorted(ids)[-5:],
        },
        'fix': {
            'nulled_rows': len(syn_rows),
            'kept_real_accessions': [{'dfbp_id': r['dfbp_id'], 'provenance': r['provenance'], 'n': r['n']} for r in keep_rows],
            'backup': BACKUP,
            'rollback': '--rollback --yes-i-know',
        },
        'external_enrichment_impact': {
            'honest_enrichable_rows': 796,
            'note': '真文献行 lit_confirmed291+pubmed_audited505=796（DOI790/PMID505）；dfbp_id 不可用作 join 键（合成层已证编造）',
            'zero_pct_annotation_cols_needing_external': ['name','mechanism_of_action','target_diseases',
                'experimental_evidence','clinical_studies','patents','safety_profile','stability',
                'bioavailability','enzyme','toxicity','solubility','dfbp_version'],
        },
    }
    with open(REPORT, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f'[REPORT] -> {REPORT}')

    # 验证
    remain_syn = await c.fetchval(
        "SELECT COUNT(*) FROM bioactive_peptides WHERE provenance='synthetic_unverified' AND dfbp_id IS NOT NULL")
    remain_keep = await c.fetchval("""
        SELECT COUNT(*) FROM bioactive_peptides
        WHERE dfbp_id IS NOT NULL AND provenance IN ('literature_confirmed','pubmed_audited')""")
    print(f'\n[验证] 合成层残留 dfbp_id={remain_syn}（应0）  真 accession 保留={remain_keep}')
    await c.close()

asyncio.run(main())
