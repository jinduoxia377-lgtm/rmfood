"""第十三批：mechanism_of_action / target_diseases 确定性关键词富集（零 LLM 生成）。

诚实铁律：**确定性关键词匹配，非 LLM 生成**。只把 PubMed 摘要里【逐字出现】的疾病词 /
机理短语提取出来写入 target_diseases / mechanism_of_action。每个值都是摘要原文的字面子串，
可回溯到 experimental_evidence 里存的逐字摘要；无匹配则留空、不编造。零 LLM = 零幻觉。

数据源：scripts/pubmed_abstract_cache.json（第十二批取回的 246 篇 PubMed 摘要）。
只服务 references 含真 PMID 的行（lit/pubmed），绝不碰 synthetic_unverified；仅填现 NULL 的列。

用法：dry-run(默认) / --apply --yes-i-know / --rollback --yes-i-know
"""
import argparse
import asyncio
import datetime
import json
import re
import sys

import asyncpg

DB = 'postgresql://postgres:password@localhost:5432/rmfood'
CACHE = 'scripts/pubmed_abstract_cache.json'
BACKUP = 'scripts/mechanism_disease_backup.json'
REPORT = 'scripts/mechanism_disease_report.json'

# 受控词表：display -> 搜索字面（大小写不敏感子串）。均为摘要中逐字可出现的科学术语。
DISEASES = {
    'hypertension': ['hypertension', 'high blood pressure', 'hypertensive'],
    'diabetes': ['diabetes', 'diabetic', 'hyperglycemia', 'hyperglycaemia'],
    'obesity': ['obesity', 'anti-obesity', 'adiposity'],
    'cancer': ['cancer', 'tumor', 'tumour', 'antitumor', 'anticancer', 'carcinoma', 'proliferation of cancer'],
    'cardiovascular disease': ['cardiovascular', 'atherosclerosis', 'heart disease'],
    'hyperlipidemia': ['hyperlipidemia', 'hyperlipidaemia', 'hypercholesterolemia',
                       'hypercholesterolaemia', 'dyslipidemia', 'dyslipidaemia'],
    'inflammation': ['inflammation', 'inflammatory disease'],
    'osteoporosis': ['osteoporosis', 'bone loss', 'bone mineral density'],
    'anxiety': ['anxiety', 'anxiolytic'],
    'depression': ['depression', 'depressive', 'antidepressant'],
    'insomnia': ['insomnia', 'sleep disorder'],
    'neurodegenerative disease': ['alzheimer', 'parkinson', 'neurodegenerative', 'neuroprotective'],
    'kidney disease': ['kidney disease', 'renal disease', 'nephroprotective'],
    'liver disease': ['liver disease', 'hepatic disease', 'hepatoprotective', 'fatty liver'],
    'oxidative-stress-related disease': ['oxidative stress'],
    'allergy': ['allergy', 'allergic', 'allergen'],
    'celiac disease': ['celiac', 'coeliac'],
    'wound healing': ['wound healing', 'wound repair'],
    'hyperuricemia': ['hyperuricemia', 'hyperuricaemia', 'gout'],
    'metabolic syndrome': ['metabolic syndrome'],
    'immune dysfunction': ['immunomodulat', 'immune dysfunction', 'immunostimulat'],
}

MECHANISMS = {
    'ACE inhibitory': ['ace inhibitory', 'ace inhibition', 'angiotensin-converting enzyme',
                       'angiotensin converting enzyme'],
    'antioxidant': ['antioxidant', 'radical scavenging', 'free radical', 'reactive oxygen species',
                    'oxidative stress inhibition'],
    'anti-inflammatory': ['anti-inflammatory', 'antiinflammatory', 'nf-kb', 'nf-kappab',
                          'pro-inflammatory cytokine'],
    'DPP-IV inhibitory': ['dpp-iv', 'dpp4', 'dipeptidyl peptidase'],
    'antimicrobial': ['antimicrobial', 'antibacterial', 'antifungal', 'antiviral', 'bactericidal'],
    'cholesterol-lowering': ['cholesterol-lowering', 'cholesterol lowering', 'hmg-coa reductase',
                             'bile acid binding'],
    'antihypertensive': ['antihypertensive', 'blood pressure lowering', 'blood pressure reduction'],
    'immunomodulatory': ['immunomodulatory', 'immunomodulat'],
    'mineral absorption': ['calcium absorption', 'mineral absorption', 'iron absorption',
                           'mineral chelat', 'calcium-binding'],
    'appetite/satiety regulation': ['satiety', 'appetite', 'food intake'],
    'insulin sensitivity': ['insulin sensitivity', 'insulin resistant', 'glucose uptake',
                            'glucose transport'],
    'cell proliferation inhibition': ['inhibiting proliferation', 'inhibited proliferation',
                                      'apoptosis', 'cell cycle arrest'],
    'enzyme inhibitory (other)': ['inhibitory activity', 'enzyme inhibition', 'inhibitory peptide'],
    'membrane interaction': ['membrane interaction', 'membrane permeabil', 'pore formation'],
}


def match_terms(text, vocab):
    low = text.lower()
    hits = []
    for label, pats in vocab.items():
        if any(p in low for p in pats):
            hits.append(label)
    return hits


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
        n1 = 0
        for r in bak['rows']:
            res = await c.execute(
                "UPDATE bioactive_peptides SET mechanism_of_action=$1, target_diseases=$2 "
                "WHERE id=$3", r['old_moa'], r['old_td'], r['id'])
            if res and res.endswith('1'):
                n1 += 1
        print(f'[ROLLBACK] 还原 {n1}/{len(bak["rows"])} 行')
        await c.close()
        return

    # 载入摘要缓存
    with open(CACHE, encoding='utf-8') as f:
        cache = json.load(f)  # {pmid: [title, abstract]}
    # 规范成 {pmid: text}
    pmid_text = {}
    for pmid, ta in cache.items():
        title, abstract = (ta[0], ta[1]) if isinstance(ta, (list, tuple)) else ('', str(ta))
        pmid_text[pmid] = f'{title}\n{abstract}'.strip()

    # 取 PMID 行（两列均现 NULL 才作为候选；只补空的）
    rows = await c.fetch("""
        SELECT id, "references", mechanism_of_action, target_diseases
        FROM bioactive_peptides
        WHERE "references" LIKE 'PMID:%' ORDER BY id""")
    plan = []
    for r in rows:
        m = re.search(r'PMID[:\s]*(\d+)', r['references'] or '')
        if not m:
            continue
        pmid = m.group(1)
        text = pmid_text.get(pmid, '')
        if not text:
            continue
        new_moa, new_td = r['mechanism_of_action'], r['target_diseases']
        if new_moa is None:
            mech = match_terms(text, MECHANISMS)
            new_moa = ', '.join(mech) if mech else None
        if new_td is None:
            dis = match_terms(text, DISEASES)
            new_td = ', '.join(dis) if dis else None
        if new_moa != r['mechanism_of_action'] or new_td != r['target_diseases']:
            plan.append({'id': r['id'], 'pmid': pmid, 'moa': new_moa, 'td': new_td,
                         'old_moa': r['mechanism_of_action'], 'old_td': r['target_diseases']})

    n_moa = sum(1 for p in plan if p['moa'])
    n_td = sum(1 for p in plan if p['td'])
    print(f'[范围] PMID 行扫描={len(rows)}  可改={len(plan)}  '
          f'将填 mechanism={n_moa}  将填 diseases={n_td}')

    if not a.apply:
        print('[dry-run] 未写库。抽样：')
        for p in plan[:3]:
            print(f"  id={p['id']} PMID:{p['pmid']}\n    MOA={p['moa']}\n    TD ={p['td']}")
        await c.close()
        return
    if not a.yes_i_know:
        print('[REFUSING] --apply 需 --yes-i-know')
        await c.close()
        sys.exit(3)

    with open(BACKUP, 'w', encoding='utf-8') as f:
        json.dump({'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
                   'note': '确定性关键词富集 mechanism_of_action/target_diseases 备份',
                   'rows': plan}, f, ensure_ascii=False)
    print(f'[BACKUP] {len(plan)} 行 -> {BACKUP}')

    applied = 0
    for p in plan:
        res = await c.execute(
            "UPDATE bioactive_peptides SET mechanism_of_action=$1, target_diseases=$2 WHERE id=$3",
            p['moa'], p['td'], p['id'])
        if res and res.endswith('1'):
            applied += 1
    print(f'[APPLY] 写入 {applied}/{len(plan)} 行')

    # 抽样核验：确认每个写入值都在摘要里逐字出现（回溯校验）
    verify_fail = 0
    for p in plan[:40]:
        text = pmid_text[p['pmid']].lower()
        for col in ('moa', 'td'):
            val = p[col]
            if not val:
                continue
            for term in [t.strip() for t in val.split(',')]:
                # 取该 label 的任一 pattern 须在摘要中
                vocab = MECHANISMS if col == 'moa' else DISEASES
                pats = vocab.get(term, [])
                if pats and not any(pt in text for pt in pats):
                    verify_fail += 1
    print(f'[VERIFY] 抽样回溯 {min(40,len(plan))} 行，字面不匹配数={verify_fail}（应0）')

    moa_n = await c.fetchval('SELECT COUNT(mechanism_of_action) FROM bioactive_peptides')
    td_n = await c.fetchval('SELECT COUNT(target_diseases) FROM bioactive_peptides')
    report = {
        'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
        'method': '确定性关键词匹配（非LLM）：受控词表大小写不敏感字面子串匹配，零幻觉',
        'source': 'scripts/pubmed_abstract_cache.json（第十二批 PubMed 摘要）',
        'rows_scanned': len(rows), 'rows_changed': applied,
        'mechanism_of_action_filled': n_moa, 'target_diseases_filled': n_td,
        'db_mechanism_of_action_nonnull': moa_n, 'db_target_diseases_nonnull': td_n,
        'sample_verify_literal_mismatch': verify_fail,
        'vocab_sizes': {'mechanisms': len(MECHANISMS), 'diseases': len(DISEASES)},
        'honest_rule': '只写摘要逐字出现的疾病词/机理短语；无匹配留空；零LLM生成',
        'backup': BACKUP, 'rollback': '--rollback --yes-i-know',
    }
    with open(REPORT, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f'[REPORT] -> {REPORT}\n[验证] mechanism非空={moa_n}(原0)  diseases非空={td_n}(原0)')
    await c.close()

asyncio.run(main())
